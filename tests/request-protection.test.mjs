import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import Database from "libsql";

const directory = mkdtempSync(path.join(os.tmpdir(), "dm-request-test-"));
process.env.REQUEST_PROTECTION_DB = path.join(directory, "limits.sqlite");
const { issueFormToken, protectRequest, readLeadBody, requestClientIp } = await import("../src/shared/lib/request-mail/request-protection.ts");
const { parseHelloLead } = await import("../src/shared/lib/request-mail/hello-lead.ts");
const request = (ip = "203.0.113.1") => new Request("https://hello.dm-merch.ru/api/leads", { headers: { "x-real-ip": ip, "x-forwarded-for": "fake-ip" } });

test("trusts nginx IP and rejects token reuse, premature submission and different IP", () => {
  assert.equal(requestClientIp(request()), "203.0.113.1");
  const token = issueFormToken(request());
  assert.equal(protectRequest(request(), "hello", "79999999999", token).status, 400);
  const db = new Database(process.env.REQUEST_PROTECTION_DB);
  db.prepare("UPDATE request_tokens SET ts=? WHERE token=?").run(Date.now() - 3000, token);
  assert.equal(protectRequest(request("203.0.113.2"), "hello", "79999999999", token).status, 400);
  assert.equal(protectRequest(request(), "hello", "79999999999", token).allowed, true);
  assert.equal(protectRequest(request(), "hello", "79999999999", token).status, 400);
  db.close();
});

test("persists limits across connections and blocks repeated phones from different IPs", () => {
  assert.equal(protectRequest(request("203.0.113.3"), "hello", "79999999999").status, 429);
  const db = new Database(process.env.REQUEST_PROTECTION_DB);
  assert.ok(db.prepare("SELECT COUNT(*) AS count FROM request_limits").get().count > 0);
  db.close();
  assert.equal(protectRequest(request(), "max-one", undefined, undefined, 1).allowed, true);
  assert.equal(protectRequest(request(), "max-one", undefined, undefined, 1).status, 429);
});

test("rejects malformed, oversized and wrong content type bodies", async () => {
  const post = (body, contentType = "application/json") => new Request("https://hello.dm-merch.ru", { method: "POST", headers: { "Content-Type": contentType }, body });
  for (const body of ["null", "[]", "{", JSON.stringify({ value: "x".repeat(33000) })]) await assert.rejects(() => readLeadBody(post(body)));
  await assert.rejects(() => readLeadBody(post("{}", "text/plain")));
  assert.deepEqual(await readLeadBody(post('{"name":"Иван"}')), { name: "Иван" });
});

test("preserves shortlist, quantity range and attribution; validates consent and honeypot", () => {
  const input = { name: "Иван", phone: "8 (999) 123-45-67", consent: true, antispam: { trap: "" }, qty: "100-300", contact_method: "telegram", collection: "Мерч", utm_source: "yandex", items: [{ category: "Одежда", title: "Худи", variant: "Синий", price_from: 1500 }] };
  const payload = parseHelloLead(input);
  assert.equal(payload.phone, "+79991234567");
  assert.match(payload.context, /Худи.*Синий.*1500/);
  assert.match(payload.message, /100-300/);
  assert.equal(payload.attribution.utmSource, "yandex");
  assert.throws(() => parseHelloLead({ ...input, consent: false }));
  assert.throws(() => parseHelloLead({ ...input, phone: "123" }));
  assert.throws(() => parseHelloLead({ ...input, antispam: { trap: "bot" } }));
});

test.after(() => {
  // The process owns the open production-style singleton; remove on Unix, or
  // let the OS temp cleaner remove the directory on Windows after process exit.
  try { rmSync(directory, { recursive: true, force: true }); } catch {}
});
