/**
 * Google reCAPTCHA v3 (invisible, score-based) for the browser.
 *
 * The script is injected on demand, when someone first interacts with an
 * enquiry form, so it stays off the initial page load. The token is verified
 * server-side in app/api/enquiry/route.ts.
 */

const SITE_KEY = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;

/** Must match the action the server expects when verifying the token. */
export const RECAPTCHA_ACTION = "enquiry";

declare global {
  interface Window {
    grecaptcha?: {
      ready(callback: () => void): void;
      execute(siteKey: string, options: { action: string }): Promise<string>;
    };
  }
}

let loading: Promise<void> | null = null;

/** Loads the reCAPTCHA script once; safe to call repeatedly. */
export function loadRecaptcha(): Promise<void> {
  if (!SITE_KEY) return Promise.reject(new Error("The spam check is not configured yet."));
  if (!loading) {
    loading = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(SITE_KEY)}`;
      script.async = true;
      const fail = () => {
        script.remove();
        loading = null; // allow a retry on the next attempt
        reject(new Error("Couldn't load the spam check. Please check your connection and try again."));
      };
      script.onload = () => (window.grecaptcha ? window.grecaptcha.ready(resolve) : fail());
      script.onerror = fail;
      document.head.appendChild(script);
    });
  }
  return loading;
}

/** Returns a fresh token. Tokens expire after two minutes, so call this at submit time. */
export async function getRecaptchaToken(): Promise<string> {
  await loadRecaptcha();
  return window.grecaptcha!.execute(SITE_KEY!, { action: RECAPTCHA_ACTION });
}
