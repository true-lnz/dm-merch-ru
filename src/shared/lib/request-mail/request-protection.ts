import Database from "libsql";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";

let database: InstanceType<typeof Database> | undefined;

function db() {
  if (!database) {
    const file = process.env.REQUEST_PROTECTION_DB || path.join(process.cwd(), "var", "request-protection.sqlite");
    mkdirSync(path.dirname(file), { recursive: true });
    database = new Database(file);
    database.pragma("journal_mode = WAL");
    database.pragma("busy_timeout = 5000");
    database.exec(`CREATE TABLE IF NOT EXISTS request_limits (key TEXT NOT NULL, ts INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS request_limits_key_ts ON request_limits(key, ts);
      CREATE TABLE IF NOT EXISTS request_tokens (token TEXT PRIMARY KEY, ip TEXT NOT NULL, ts INTEGER NOT NULL);`);
  }
  return database;
}

// nginx overwrites X-Real-IP. Never trust a client supplied forwarding chain.
export function requestClientIp(request: Request) {
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function issueFormToken(request: Request) {
  const token = randomBytes(32).toString("hex");
  const now = Date.now();
  const store = db();
  store.prepare("DELETE FROM request_tokens WHERE ts < ?").run(now - 2 * 60 * 60 * 1000);
  store.prepare("INSERT INTO request_tokens VALUES (?, ?, ?)").run(token, requestClientIp(request), now);
  return token;
}

type Limit = { key: string; windowMs: number; max: number };

export function protectRequest(request: Request, namespace: string, phone?: string, token?: string, max = 5, windowMs = 600_000) {
  const now = Date.now();
  const ip = requestClientIp(request);
  const limits: Limit[] = [
    { key: `${namespace}:ip:${ip}`, windowMs, max },
    { key: `${namespace}:daily:${ip}`, windowMs: 86_400_000, max: namespace === "form-token" ? 3000 : 30 },
  ];
  if (phone) {
    let digits = phone.replace(/\D/g, "");
    if (digits.length === 10) digits = "7" + digits;
    if (digits.length === 11 && digits[0] === "8") digits = "7" + digits.slice(1);
    limits.push({ key: `${namespace}:phone:${createHash("sha256").update(digits).digest("hex")}`, windowMs: 600_000, max: 1 });
    limits.push({ key: `${namespace}:global`, windowMs: 3_600_000, max: 100 });
  }
  const store = db();
  return store.transaction(() => {
    store.prepare("DELETE FROM request_limits WHERE ts < ?").run(now - 86_400_000);
    if (token !== undefined) {
      const row = store.prepare("SELECT ts FROM request_tokens WHERE token=? AND ip=?").get(token, ip) as { ts: number } | undefined;
      if (!row || now - row.ts < 2000 || now - row.ts > 7_200_000) {
        return { allowed: false, status: 400, retryAfterSeconds: 0 };
      }
    }
    for (const limit of limits) {
      const row = store.prepare("SELECT COUNT(*) AS count, MIN(ts) AS oldest FROM request_limits WHERE key=? AND ts>?").get(limit.key, now - limit.windowMs) as { count: number; oldest: number | null };
      if (row.count >= limit.max) {
        return { allowed: false, status: 429, retryAfterSeconds: Math.max(1, Math.ceil(((row.oldest ?? now) + limit.windowMs - now) / 1000)) };
      }
    }
    if (token !== undefined) store.prepare("DELETE FROM request_tokens WHERE token=?").run(token);
    for (const limit of limits) store.prepare("INSERT INTO request_limits VALUES (?, ?)").run(limit.key, now);
    return { allowed: true, status: 200, retryAfterSeconds: 0 };
  }).immediate();
}

export async function readLeadBody(request: Request): Promise<Record<string, unknown>> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new Error("INVALID_BODY");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("INVALID_BODY");
  let length = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 32_768) { await reader.cancel(); throw new Error("INVALID_BODY"); }
    chunks.push(value);
  }
  const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_BODY");
  return value as Record<string, unknown>;
}
