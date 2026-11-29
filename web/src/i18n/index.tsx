import { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { en, type Key } from "./en";
import { as } from "./as";
import { gu } from "./gu";
import { hi } from "./hi";
import { kn } from "./kn";
import { ml } from "./ml";
import { mr } from "./mr";
import { or } from "./or";
import { pa } from "./pa";
import { ta } from "./ta";
import { ur } from "./ur";

export type Lang = "en" | "hi" | "pa" | "ur" | "kn" | "or" | "gu" | "as" | "ta" | "ml" | "mr";

/** The interface languages, in the order shown in the picker. English is the fallback for any missing text. */
export const LANGUAGES: { code: Lang; native: string; english: string; bcp47: string; dir: "ltr" | "rtl" }[] = [
  { code: "en", native: "English", english: "English", bcp47: "en-IN", dir: "ltr" },
  { code: "hi", native: "हिन्दी", english: "Hindi", bcp47: "hi-IN", dir: "ltr" },
  { code: "pa", native: "ਪੰਜਾਬੀ", english: "Punjabi", bcp47: "pa-IN", dir: "ltr" },
  { code: "ur", native: "اردو", english: "Urdu", bcp47: "ur-IN", dir: "rtl" },
  { code: "kn", native: "ಕನ್ನಡ", english: "Kannada", bcp47: "kn-IN", dir: "ltr" },
  { code: "or", native: "ଓଡ଼ିଆ", english: "Odia", bcp47: "or-IN", dir: "ltr" },
  { code: "gu", native: "ગુજરાતી", english: "Gujarati", bcp47: "gu-IN", dir: "ltr" },
  { code: "as", native: "অসমীয়া", english: "Assamese", bcp47: "as-IN", dir: "ltr" },
  { code: "ta", native: "தமிழ்", english: "Tamil", bcp47: "ta-IN", dir: "ltr" },
  { code: "ml", native: "മലയാളം", english: "Malayalam", bcp47: "ml-IN", dir: "ltr" },
  { code: "mr", native: "मराठी", english: "Marathi", bcp47: "mr-IN", dir: "ltr" },
];

const DICTS: Record<Lang, Partial<Record<Key, string>>> = { en, hi, pa, ur, kn, or, gu, as, ta, ml, mr };
const KEY = "heed.lang";

let current: Lang = "en";

/**
 * A reminder saved without a typed title stores a default (the server's is "Voice reminder").
 * Show any default, whichever language it was saved in, in the viewer's own language.
 */
export function reminderTitle(title: string): string {
  const s = title.trim();
  if (!s || Object.values(DICTS).some((d) => d["new.defaultTitle"] === s)) return t("new.defaultTitle");
  return s;
}

export function isLang(v: unknown): v is Lang {
  return typeof v === "string" && v in DICTS;
}

export function currentLang(): Lang {
  return current;
}

export function langInfo(code: Lang = current) {
  return LANGUAGES.find((l) => l.code === code)!;
}

/** Translate a key into the current language; English if missing. `{name}` placeholders are filled from vars. */
export function t(key: Key, vars?: Record<string, string | number>): string {
  const s = DICTS[current][key] ?? en[key] ?? key;
  return vars ? s.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`)) : s;
}

/** Translate for a specific language (used by tests). */
export function tFor(lang: Lang, key: Key): string | undefined {
  return DICTS[lang][key];
}

function applyToDocument(lang: Lang) {
  const info = langInfo(lang);
  document.documentElement.lang = info.bcp47;
  document.documentElement.dir = info.dir;
}

/* Push notifications are shown by the service worker (public/sw.js), which cannot import these
   dictionaries. The page hands it the wording for the current language through the Cache API;
   sw.js reads it from the same cache name and URL, and falls back to English if it is missing. */
export const NOTIFY_TEXT_CACHE = "heed-text-v1";
export const NOTIFY_TEXT_URL = "/__heed/notification-text.json";

/** Wording for a push notification in the current language. */
export function notificationText() {
  return {
    lang: langInfo().bcp47,
    voiceReminder: t("in.voiceReminder"),
    someone: t("common.someone"),
    tap: t("push.notifTap"),
    plain: t("push.notifPlain"),
    // Default titles in every language, so a reminder without a typed title gets the plain wording.
    defaultTitles: [...new Set(Object.values(DICTS).map((d) => d["new.defaultTitle"]).filter((s): s is string => !!s))],
  };
}

/** Stores the notification wording for the service worker. Harmless where the Cache API is missing (no push there either). */
export async function syncNotificationText(): Promise<void> {
  if (typeof caches === "undefined") return;
  try {
    const cache = await caches.open(NOTIFY_TEXT_CACHE);
    await cache.put(NOTIFY_TEXT_URL, new Response(JSON.stringify(notificationText()), { headers: { "content-type": "application/json" } }));
  } catch {
    /* the worker falls back to English */
  }
}

export function storedLang(): Lang | null {
  try {
    const v = localStorage.getItem(KEY);
    return isLang(v) ? v : null;
  } catch {
    return null;
  }
}

/** Sets the language before React renders (from this device's last choice). */
export function initLanguage(): void {
  current = storedLang() ?? "en";
  applyToDocument(current);
  void syncNotificationText();
}

interface I18n {
  lang: Lang;
  setLang(lang: Lang): void;
  t: typeof t;
}
const Ctx = createContext<I18n | null>(null);

/** Holds the language; changing it re-renders every component that uses useT(). */
export function I18nProvider({ accountLang, children }: { accountLang: Lang | null | undefined; children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(current);

  const setLang = useCallback((next: Lang) => {
    current = next;
    applyToDocument(next);
    void syncNotificationText();
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* still applied for this page */
    }
    setLangState(next);
  }, []);

  // The account's choice wins once signed in (follows the user across devices).
  useEffect(() => {
    if (accountLang && accountLang !== current) setLang(accountLang);
  }, [accountLang, setLang]);

  const value = useMemo<I18n>(() => ({ lang, setLang, t }), [lang, setLang]);
  // Keyed on the language: switching re-renders the whole tree, so plain t() calls everywhere pick it up.
  return (
    <Ctx.Provider value={value}>
      <Fragment key={lang}>{children}</Fragment>
    </Ctx.Provider>
  );
}

export function useT(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error("useT outside I18nProvider");
  return v;
}

export type { Key };
