"use client";

import { YANDEX_METRIKA_ENABLED, YANDEX_METRIKA_ID } from "./constants";

const LEAD_SUCCESS_GOAL = "lead_success";
const LEAD_SUCCESS_STORAGE_KEY = "dm_merch_lead_success_at";
const LEAD_SUCCESS_TTL_MS = 4 * 60 * 60 * 1000;
const LEAD_SUCCESS_TTL_SECONDS = LEAD_SUCCESS_TTL_MS / 1000;
const SUCCESS_PAGE_PATH = "/request-success";

function readCookie(name: string): string | undefined {
  const prefix = `${name}=`;
  const match = document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(prefix));

  return match?.slice(prefix.length);
}

function readLastTriggeredAt(): number | undefined {
  const timestamps: number[] = [];

  try {
    const stored = window.localStorage.getItem(LEAD_SUCCESS_STORAGE_KEY);
    if (stored) {
      timestamps.push(Number(stored));
    }
  } catch {
    // Storage can be unavailable (private mode, blocked cookies) — fall back to the cookie.
  }

  try {
    const cookieValue = readCookie(LEAD_SUCCESS_STORAGE_KEY);
    if (cookieValue) {
      timestamps.push(Number(cookieValue));
    }
  } catch {
    // Ignore cookie read errors.
  }

  const validTimestamps = timestamps.filter((timestamp) => Number.isFinite(timestamp) && timestamp > 0);

  return validTimestamps.length > 0 ? Math.max(...validTimestamps) : undefined;
}

function rememberTrigger(timestamp: number) {
  try {
    window.localStorage.setItem(LEAD_SUCCESS_STORAGE_KEY, String(timestamp));
  } catch {
    // Storage can be unavailable — the cookie below still provides deduplication.
  }

  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${LEAD_SUCCESS_STORAGE_KEY}=${timestamp}; path=/; max-age=${LEAD_SUCCESS_TTL_SECONDS}; SameSite=Lax${secure}`;
  } catch {
    // Ignore cookie write errors.
  }
}

/**
 * Sends the Yandex.Metrika `lead_success` goal after a successful form submission.
 *
 * - Fires at most once per client within 4 hours (localStorage with a cookie fallback).
 * - Never triggers on the /request-success page.
 * - Never throws, so Metrika errors or blocking cannot affect form submission.
 *
 * @returns `true` when the goal call was dispatched.
 */
export function trackLeadSuccessGoal(): boolean {
  if (!YANDEX_METRIKA_ENABLED || typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }

  try {
    if (window.location.pathname === SUCCESS_PAGE_PATH || window.location.pathname.startsWith(`${SUCCESS_PAGE_PATH}/`)) {
      return false;
    }

    const lastTriggeredAt = readLastTriggeredAt();
    const now = Date.now();

    if (lastTriggeredAt !== undefined && now - lastTriggeredAt < LEAD_SUCCESS_TTL_MS) {
      return false;
    }

    if (typeof window.ym !== "function") {
      return false;
    }

    // Mark before dispatching so concurrent submissions cannot fire the goal twice.
    rememberTrigger(now);
    window.ym(YANDEX_METRIKA_ID, "reachGoal", LEAD_SUCCESS_GOAL);

    return true;
  } catch {
    return false;
  }
}
