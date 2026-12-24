import { NextResponse } from "next/server";
import { sendBitrixLead } from "@/shared/lib/request-mail/send-bitrix-lead";
import type { GeneralRequestPayload } from "@/shared/lib/request-mail/types";
import { HELLO_ORIGIN, parseHelloLead } from "@/shared/lib/request-mail/hello-lead";
import { issueFormToken, protectRequest, readLeadBody } from "@/shared/lib/request-mail/request-protection";

export const dynamic = "force-dynamic";

const DEFAULT_ALLOWED_ORIGIN = "https://lead.dm-merch.ru";
const ALLOWED_ORIGINS = new Set(
  [DEFAULT_ALLOWED_ORIGIN, HELLO_ORIGIN, process.env.TILDA_LEAD_ORIGIN?.trim() || ""].join(",")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
    .map((origin) => {
      try {
        return new URL(origin).origin;
      } catch {
        return origin.replace(/\/$/, "");
      }
    }),
);

function headers(origin: string | null) {
  const allowedOrigin = origin && ALLOWED_ORIGINS.has(origin) ? origin : "null";

  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

function text(value: unknown, max = 1000) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function OPTIONS(request: Request) {
  return new NextResponse(null, { status: 204, headers: headers(request.headers.get("origin")) });
}

export async function GET(request: Request) {
  const origin = request.headers.get("origin");
  const responseHeaders = { ...headers(origin), "Cache-Control": "no-store" };
  if (origin && !ALLOWED_ORIGINS.has(origin)) return NextResponse.json({ ok: false }, { status: 403, headers: responseHeaders });
  const limit = protectRequest(request, "form-token", undefined, undefined, 30, 60_000);
  if (!limit.allowed) return NextResponse.json({ ok: false }, { status: 429, headers: { ...responseHeaders, "Retry-After": String(limit.retryAfterSeconds) } });
  return NextResponse.json({ token: issueFormToken(request) }, { headers: responseHeaders });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const responseHeaders = headers(origin);
  if (!origin || !ALLOWED_ORIGINS.has(origin)) return NextResponse.json({ ok: false, error: "Недопустимый источник запроса." }, { status: 403, headers: responseHeaders });
  try {
    const attempt = protectRequest(request, "external-attempts", undefined, undefined, 20);
    if (!attempt.allowed) return NextResponse.json({ ok: false, error: "Слишком много заявок." }, { status: 429, headers: { ...responseHeaders, "Retry-After": String(attempt.retryAfterSeconds) } });
    const body = await readLeadBody(request);
    const isHello = origin === HELLO_ORIGIN;
    const name = text(body.name, 200);
    const phone = text(body.phone, 80);
    if (!name || !/^(?:\+?[78])?\d{10}$/.test(phone.replace(/[\s()-]/g, ""))) return NextResponse.json({ ok: false, error: "Необходимо указать имя и корректный телефон." }, { status: 400, headers: responseHeaders });
    const products = Array.isArray(body.products) ? body.products.map((item) => text(item, 200)).filter(Boolean).slice(0, 50) : [];
    const requestedPosition = text(body.requested_position, 1000);
    const quantity = text(body.quantity_from, 100);
    const payload: GeneralRequestPayload = isHello ? parseHelloLead(body) : {
      type: "general", source: "tilda-lead", pagePath: "/tilda-lead", name, phone,
      company: text(body.company, 300) || undefined,
      message: requestedPosition,
      quantity: quantity ? Number(quantity.replace(/\s/g, "")) || undefined : undefined,
      context: products.map((product, index) => `${index + 1}. ${product}`).join("\n"),
    };
    const limit = protectRequest(request, "external-lead", payload.phone.replace(/^8/, "7"), isHello ? text(body.form_token, 100) : undefined, 3);
    if (!limit.allowed) return NextResponse.json({ ok: false, error: limit.status === 400 ? "Обновите страницу и повторите отправку." : "Слишком много заявок. Повторите позже." }, { status: limit.status, headers: { ...responseHeaders, "Retry-After": String(limit.retryAfterSeconds) } });
    const result = await sendBitrixLead(payload);
    if (result.skipped) throw new Error("BITRIX24_LEAD_ADD_URL is not configured");
    console.info("[tilda-lead] CRM delivery confirmed", { leadId: result.leadId, source: isHello ? "hello" : "tilda" });
    return NextResponse.json(isHello ? { ok: true } : { ok: true, leadId: result.leadId }, { headers: responseHeaders });
  } catch (error) {
    if (error instanceof SyntaxError || (error instanceof Error && error.message === "INVALID_BODY")) return NextResponse.json({ ok: false, error: "Проверьте поля и согласие на обработку данных." }, { status: 400, headers: responseHeaders });
    console.error("[tilda-lead] delivery failed", { type: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json({ ok: false, error: "Не удалось отправить заявку." }, { status: 500, headers: responseHeaders });
  }
}
