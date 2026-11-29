import { Languages } from "lucide-react";
import { useState } from "react";
import { api, type SelfUser } from "../api/client";
import { LANGUAGES, isLang, t, useT, type Lang } from "../i18n";
import { useAuth } from "../state/auth";
import { ErrorNote } from "./ui";

/** Settings: the interface language. Applied at once and saved to the account. */
export function LanguageSettings() {
  const { lang, setLang } = useT();
  const auth = useAuth();
  const [error, setError] = useState<string | null>(null);

  async function choose(next: Lang) {
    if (next === lang) return;
    setError(null);
    const previous = lang;
    try {
      const res = await api<{ user: SelfUser }>("/me", { method: "PATCH", body: { language: next } });
      auth.setSignedIn(res.user, false);
      setLang(next);
    } catch {
      setLang(previous);
      setError(t("settings.languageError"));
    }
  }

  return (
    <section className="mt-3 rounded-2xl border border-line bg-surface p-4">
      <p className="font-semibold">{t("settings.language")}</p>
      <p className="text-sm text-muted">{t("settings.languageDesc")}</p>
      <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("settings.language")}>
        {LANGUAGES.map((l) => (
          <button
            key={l.code}
            type="button"
            role="radio"
            aria-checked={lang === l.code}
            lang={l.bcp47}
            dir={l.dir}
            onClick={() => void choose(l.code)}
            className={`rounded-xl border px-3 py-2 text-start text-sm font-semibold ${lang === l.code ? "border-orange bg-peach text-orange-dark" : "border-line bg-surface"}`}
          >
            {l.native}
            {l.code !== "en" && <span className="block text-xs font-normal text-muted" lang="en" dir="ltr">{l.english}</span>}
          </button>
        ))}
      </div>
      {error && (
        <div className="mt-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
    </section>
  );
}

/** Compact picker for the first screen, before sign-in (remembered on this device). */
export function LanguageSelect() {
  const { lang, setLang } = useT();
  return (
    <label className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-sm">
      <Languages className="h-4 w-4 text-muted" aria-hidden="true" />
      <span className="sr-only">{t("settings.language")}</span>
      <select
        value={lang}
        onChange={(e) => isLang(e.target.value) && setLang(e.target.value)}
        className="bg-transparent font-semibold outline-none"
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>
            {l.native}
          </option>
        ))}
      </select>
    </label>
  );
}
