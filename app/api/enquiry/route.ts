/**
 * Receives enquiry form submissions and forwards them to the Google Apps Script
 * web app (google-apps-script/Code.gs), which appends a row to the Google Sheet
 * and emails the team. Proxying through here keeps the script URL and secret
 * out of the browser and avoids Apps Script's CORS limitations.
 *
 * Every submission must carry a reCAPTCHA v3 token (see lib/recaptcha.ts),
 * which is checked with Google before anything is forwarded.
 */

import { INDIAN_MOBILE_ERROR, normalizeIndianMobile } from "@/lib/phone";
import { RECAPTCHA_ACTION } from "@/lib/recaptcha";

const MAX = { name: 80, phone: 20, email: 120, project: 120, message: 1000, source: 120, page: 300 };

/** reCAPTCHA v3 scores run from 0.0 (bot) to 1.0 (human); 0.5 is Google's suggested cut-off. */
const MIN_RECAPTCHA_SCORE = 0.5;

const SUBMIT_FAILED = "We couldn't submit your enquiry. Please try again or call us.";

type Field = keyof typeof MAX;

function clean(value: unknown, field: Field) {
  return typeof value === "string" ? value.trim().slice(0, MAX[field]) : "";
}

interface SiteVerifyResult {
  success: boolean;
  score?: number;
  action?: string;
  hostname?: string;
  "error-codes"?: string[];
}

async function verifyRecaptcha(token: string, secret: string): Promise<boolean> {
  const res = await fetch("https://www.google.com/recaptcha/api/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret, response: token }),
  });
  const result = (await res.json()) as SiteVerifyResult;
  const passed =
    result.success && result.action === RECAPTCHA_ACTION && (result.score ?? 0) >= MIN_RECAPTCHA_SCORE;
  if (!passed) {
    console.warn("reCAPTCHA rejected enquiry:", {
      score: result.score,
      action: result.action,
      hostname: result.hostname,
      errors: result["error-codes"],
    });
  }
  return passed;
}

export async function POST(request: Request) {
  const scriptUrl = process.env.GOOGLE_SCRIPT_URL;
  const recaptchaSecret = process.env.RECAPTCHA_SECRET_KEY;
  if (!scriptUrl || !recaptchaSecret) {
    console.error("GOOGLE_SCRIPT_URL or RECAPTCHA_SECRET_KEY is not set; enquiry not delivered.");
    return Response.json({ ok: false, error: "The enquiry service is not configured yet." }, { status: 500 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Invalid request." }, { status: 400 });
  }

  // Honeypot filled in: pretend success so bots don't retry
  if (typeof body.company === "string" && body.company.length > 0) {
    return Response.json({ ok: true });
  }

  const data = Object.fromEntries((Object.keys(MAX) as Field[]).map((f) => [f, clean(body[f], f)])) as Record<
    Field,
    string
  >;

  if (data.name.length < 2) {
    return Response.json({ ok: false, error: "Please enter your name." }, { status: 400 });
  }
  const phone = normalizeIndianMobile(data.phone);
  if (!phone) {
    return Response.json({ ok: false, error: INDIAN_MOBILE_ERROR }, { status: 400 });
  }
  data.phone = phone;
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    return Response.json({ ok: false, error: "Please enter a valid email address." }, { status: 400 });
  }

  const token = typeof body.recaptchaToken === "string" ? body.recaptchaToken : "";
  try {
    if (!token || !(await verifyRecaptcha(token, recaptchaSecret))) {
      return Response.json(
        { ok: false, error: "We couldn't verify your enquiry. Please try again or call us." },
        { status: 403 },
      );
    }
  } catch (err) {
    console.error("Failed to reach reCAPTCHA:", err);
    return Response.json({ ok: false, error: SUBMIT_FAILED }, { status: 502 });
  }

  try {
    const res = await fetch(scriptUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ ...data, secret: process.env.GOOGLE_SCRIPT_SECRET ?? "" }),
      redirect: "follow",
    });
    const result = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!res.ok || !result?.ok) {
      console.error("Apps Script rejected enquiry:", res.status, result);
      return Response.json({ ok: false, error: SUBMIT_FAILED }, { status: 502 });
    }
    return Response.json({ ok: true });
  } catch (err) {
    console.error("Failed to reach Apps Script:", err);
    return Response.json({ ok: false, error: SUBMIT_FAILED }, { status: 502 });
  }
}
