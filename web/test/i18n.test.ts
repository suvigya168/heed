import { describe, expect, it } from "vitest";
import { en, type Key } from "../src/i18n/en";
import { as } from "../src/i18n/as";
import { gu } from "../src/i18n/gu";
import { hi } from "../src/i18n/hi";
import { kn } from "../src/i18n/kn";
import { ml } from "../src/i18n/ml";
import { mr } from "../src/i18n/mr";
import { or } from "../src/i18n/or";
import { pa } from "../src/i18n/pa";
import { ta } from "../src/i18n/ta";
import { ur } from "../src/i18n/ur";

/** Unicode block each language must be written in (catches garbled text and copy-paste slips). */
const SCRIPT: Record<string, RegExp> = {
  hi: /[ऀ-ॿ]/, // Devanagari
  pa: /[਀-੿]/, // Gurmukhi
  ur: /[؀-ۿ]/, // Arabic script
  kn: /[ಀ-೿]/, // Kannada
  or: /[଀-୿]/, // Odia
  gu: /[઀-૿]/, // Gujarati
  as: /[ঀ-৿]/, // Bengali-Assamese
  ta: /[஀-௿]/, // Tamil
  ml: /[ഀ-ൿ]/, // Malayalam
  mr: /[ऀ-ॿ]/, // Devanagari (Marathi)
};
const LOCALES: Record<string, Partial<Record<Key, string>>> = { hi, pa, ur, kn, or, gu, as, ta, ml, mr };
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe.each(Object.entries(LOCALES))("%s translations", (code, dict) => {
  const entries = Object.entries(dict) as [Key, string][];

  it("only uses keys that exist in English", () => {
    expect(entries.filter(([k]) => !(k in en)).map(([k]) => k)).toEqual([]);
  });

  it("keeps exactly the same {placeholders} as English", () => {
    const bad = entries.filter(([k, v]) => placeholders(v).join() !== placeholders(en[k]).join()).map(([k]) => k);
    expect(bad).toEqual([]);
  });

  it("has no empty strings, no replacement characters, and is written in the right script", () => {
    const empty = entries.filter(([, v]) => !v.trim()).map(([k]) => k);
    const garbled = entries.filter(([, v]) => /�|Ã|à¤|Â/.test(v)).map(([k]) => k);
    // Text that should be translated must contain the language's script (short codes/units may stay Latin).
    const wrongScript = entries.filter(([k, v]) => !SCRIPT[code].test(v) && /[a-z]{4,}/i.test(en[k].replace(/\{\w+\}/g, ""))).map(([k]) => k);
    expect({ empty, garbled, wrongScript }).toEqual({ empty: [], garbled: [], wrongScript: [] });
  });
});

it("Marathi is not Hindi copied over (both use Devanagari, so the script check alone cannot tell)", () => {
  const shared = (Object.keys(mr) as Key[]).filter((k) => /[ऀ-ॿ]{3,}/.test(mr[k] ?? "") && mr[k] === hi[k]);
  // Some words are genuinely shared (संपर्क, इतिहास, भाषा, तारीख), so allow a small overlap, about 6% today.
  expect(shared.length).toBeLessThan(Object.keys(mr).length * 0.1);
});

it("reports coverage (English is the fallback for anything missing)", () => {
  const total = Object.keys(en).length;
  const coverage = Object.fromEntries(Object.entries(LOCALES).map(([c, d]) => [c, `${Object.keys(d).length}/${total}`]));
  console.log("translation coverage:", coverage);
  expect(total).toBeGreaterThan(300);
});

it("shows a default reminder title in the viewer's language, whatever language it was saved in", async () => {
  const { reminderTitle } = await import("../src/i18n");
  expect(reminderTitle("")).toBe(en["new.defaultTitle"]);
  expect(reminderTitle("Voice reminder")).toBe(en["new.defaultTitle"]); // the server's stored default
  expect(reminderTitle(mr["new.defaultTitle"]!)).toBe(en["new.defaultTitle"]);
  expect(reminderTitle("  Pay the rent ")).toBe("Pay the rent"); // a typed title is kept as written
});

describe("push notification wording", () => {
  it("is built from the dictionaries and knows every language's default title", async () => {
    const { notificationText } = await import("../src/i18n");
    const text = notificationText();
    expect(text).toMatchObject({ voiceReminder: en["in.voiceReminder"], someone: en["common.someone"], tap: en["push.notifTap"], plain: en["push.notifPlain"] });
    for (const dict of [en, ...Object.values(LOCALES)]) expect(text.defaultTitles).toContain(dict["new.defaultTitle"]);
  });

  it("matches the service worker's cache name, URL and English fallback", async () => {
    const { readFileSync } = await import("node:fs");
    const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
    const { NOTIFY_TEXT_CACHE, NOTIFY_TEXT_URL } = await import("../src/i18n");
    expect(sw).toContain(`const TEXT_CACHE = "${NOTIFY_TEXT_CACHE}"`);
    expect(sw).toContain(`const TEXT_URL = "${NOTIFY_TEXT_URL}"`);
    for (const s of [en["in.voiceReminder"], en["common.someone"], en["push.notifTap"], en["push.notifPlain"]]) expect(sw).toContain(JSON.stringify(s));
  });
});
