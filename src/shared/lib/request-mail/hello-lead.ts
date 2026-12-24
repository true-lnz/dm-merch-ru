import type { GeneralRequestPayload } from "./types";

export const HELLO_ORIGIN = "https://hello.dm-merch.ru";
export const leadText = (value: unknown, max = 1000) => typeof value === "string" ? value.trim().slice(0, max) : "";

export function parseHelloLead(body: Record<string, unknown>): GeneralRequestPayload {
  const name = leadText(body.name, 200);
  let phone = leadText(body.phone, 40).replace(/\D/g, "");
  if (phone.length === 10) phone = "7" + phone;
  if (phone.length === 11 && phone[0] === "8") phone = "7" + phone.slice(1);
  const email = leadText(body.email, 254);
  const antispam = body.antispam as Record<string, unknown> | undefined;
  if (!name || !/^7\d{10}$/.test(phone) || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || body.consent !== true || !antispam || typeof antispam !== "object" || Array.isArray(antispam) || leadText(antispam.trap)) throw new Error("INVALID_BODY");
  if (!Array.isArray(body.items) || body.items.length > 50) throw new Error("INVALID_BODY");
  const lines = body.items.map((item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("INVALID_BODY");
    const row = item as Record<string, unknown>;
    return [leadText(row.category, 200), leadText(row.title, 200), leadText(row.variant, 200)].filter(Boolean).join(" / ") + (typeof row.price_from === "number" && Number.isFinite(row.price_from) && row.price_from >= 0 ? `; цена от ${row.price_from} руб.` : "");
  });
  const methods: Record<string, string> = { phone: "Телефон", telegram: "Telegram", whatsapp: "WhatsApp", max: "MAX", email: "Email" };
  const intents: Record<string, string> = { calc: "Расчёт стоимости", manager: "Консультация менеджера" };
  const formattedPhone = `+7 (${phone.slice(1, 4)}) ${phone.slice(4, 7)}-${phone.slice(7, 9)}-${phone.slice(9)}`;
  const details = [["Способ связи", methods[leadText(body.contact_method)] || "Не указан"], ["Цель", intents[leadText(body.intent)] || "Расчёт стоимости"], ["Комментарий", body.comment], ["Промокод", body.promo], ["Ключевое слово", body.keyword], ["Товар по ссылке", body.item_from_link]]
    .filter(([, value]) => leadText(value)).map(([label, value]) => `${label}: ${leadText(value)}`);
  return {
    type: "general", source: "tilda-lead", pagePath: "/hello-lead", pageTitle: "hello.dm-merch.ru",
    name, phone: "+" + phone, email: email || undefined, company: leadText(body.company, 300) || undefined,
    context: lines.join("\n"), message: ["", ...[["Подборка", body.collection], ["Тираж", body.qty]].filter(([, value]) => leadText(value)).map(([label, value]) => `${label}: ${leadText(value)}`), "", `Тел.: ${formattedPhone}`, ...details, "", ...(leadText(body.page) ? [`Страница: ${leadText(body.page)}`] : [])].join("\n"),
    attribution: { utmSource: leadText(body.utm_source, 300) || "instagram", utmMedium: leadText(body.utm_medium, 300) || "social", utmCampaign: leadText(body.utm_campaign, 300), utmContent: leadText(body.utm_content, 300), utmTerm: leadText(body.utm_term, 300), landingPage: leadText(body.page, 2000), referrer: leadText(body.referrer, 2000) },
  };
}
