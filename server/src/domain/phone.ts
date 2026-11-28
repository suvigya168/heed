import { parsePhoneNumberFromString } from "libphonenumber-js";

/**
 * Normalises user input to E.164 (e.g. +919876543210).
 * Numbers without a country code are treated as Indian (+91), and Indian
 * numbers must be mobiles.
 * Returns null for anything that is not a valid phone number.
 */
export function normalisePhone(input: unknown): string | null {
  if (typeof input !== "string") return null;
  let raw = input.trim().replace(/[\s\-().]/g, "");
  if (!raw || raw.length > 20) return null;
  if (raw.startsWith("00")) raw = `+${raw.slice(2)}`;
  if (!/^\+?\d+$/.test(raw)) return null;
  const parsed = parsePhoneNumberFromString(raw, "IN");
  if (!parsed || !parsed.isValid()) return null;
  // Indian sign-up numbers must be mobiles (10 digits starting 6-9); landlines cannot receive an OTP.
  if (parsed.countryCallingCode === "91" && !/^[6-9]\d{9}$/.test(parsed.nationalNumber)) return null;
  return parsed.number;
}

/** For logs: keeps the country code and last 4 digits only. */
export function maskPhone(e164: string): string {
  if (e164.length <= 7) return e164;
  return `${e164.slice(0, 3)}${"*".repeat(e164.length - 7)}${e164.slice(-4)}`;
}
