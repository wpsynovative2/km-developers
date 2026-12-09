/**
 * Indian mobile numbers: 10 digits starting with 6–9, optionally written with
 * a +91 / 91 country code and/or a leading 0. Spaces, hyphens, dots and
 * brackets are ignored, so "98765 43210", "+91-98765-43210" and
 * "09876543210" are all accepted.
 */
const INDIAN_MOBILE = /^(?:\+?91)?0?([6-9]\d{9})$/;

export const INDIAN_MOBILE_ERROR = "Please enter a valid 10-digit Indian mobile number.";

/** Returns the number as "+91 98765 43210", or null if it isn't a valid Indian mobile number. */
export function normalizeIndianMobile(input: string): string | null {
  const match = INDIAN_MOBILE.exec(input.replace(/[\s\-().]/g, ""));
  if (!match) return null;
  const digits = match[1];
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}
