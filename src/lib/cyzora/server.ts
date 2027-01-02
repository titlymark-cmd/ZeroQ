const DEFAULT_BASE_URL = "https://api.cyzora.co.ke/api/v1";

export type CyzoraJson = Record<string, any>;

export class CyzoraApiError extends Error {
  status: number;
  code: string | undefined;
  payload: CyzoraJson;

  constructor(status: number, payload: CyzoraJson) {
    super(typeof payload.error === "string" ? payload.error : "Cyzora request failed.");
    this.name = "CyzoraApiError";
    this.status = status;
    this.code = typeof payload.code === "string" ? payload.code : undefined;
    this.payload = payload;
  }
}

export function cyzoraBaseUrl() {
  return (process.env.CYZORA_API_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, "");
}

export function cyzoraSecret() {
  const key = process.env.CYZORA_SECRET_KEY;
  if (!key || !/^(sk_test_|sk_live_)/.test(key)) {
    throw new Error("A valid server-side CYZORA_SECRET_KEY is required.");
  }
  return key;
}

export function normaliseKenyanPhone(value: string) {
  const digits = value.replace(/[\s()+-]/g, "");
  if (/^0[17]\d{8}$/.test(digits)) return "254" + digits.slice(1);
  if (/^254[17]\d{8}$/.test(digits)) return digits;
  return null;
}

export function kesToCents(value: number | string) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const cents = Math.round(amount * 100);
  if (!Number.isSafeInteger(cents) || cents % 100 !== 0) return null;
  return cents;
}

export async function cyzoraRequest(path: string, init: RequestInit = {}) {
  const response = await fetch(cyzoraBaseUrl() + path, {
    ...init,
    headers: {
      "X-API-Key": cyzoraSecret(),
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({})) as CyzoraJson;
  if (!response.ok) throw new CyzoraApiError(response.status, payload);
  return { response, payload };
}

export function cyzoraErrorResponse(error: unknown) {
  if (error instanceof CyzoraApiError) {
    return {
      status: error.status,
      body: { error: error.message, code: error.code || "cyzora_error" },
    };
  }
  if (error instanceof TypeError) {
    return { status: 503, body: { error: "Cyzora is temporarily unavailable. Retry with the same idempotency key.", code: "provider_unavailable" } };
  }
  return {
    status: 500,
    body: { error: error instanceof Error ? error.message : "Payment service unavailable.", code: "payment_service_error" },
  };
}

export function zeroqSiteUrl() {
  const value = process.env.NEXT_PUBLIC_SITE_URL;
  if (!value) throw new Error("NEXT_PUBLIC_SITE_URL is required for Cyzora checkout callbacks.");
  const url = new URL(value);
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error("Cyzora callback URLs must use HTTPS.");
  }
  return url.origin;
}
