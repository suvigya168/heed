import { Monitor, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { api, type SelfUser } from "../api/client";
import { applyTheme, type ThemeChoice } from "../lib/theme";
import { useAuth } from "../state/auth";
import { ErrorNote } from "./ui";
import { t, type Key } from "../i18n";

const OPTIONS: { id: ThemeChoice; label: Key; icon: typeof Sun }[] = [
  { id: "system", label: "settings.system", icon: Monitor },
  { id: "light", label: "settings.light", icon: Sun },
  { id: "dark", label: "settings.dark", icon: Moon },
];

/** Settings: System / Light / Dark. Applied at once, saved to the account (follows you to every device). */
export default function AppearanceSettings() {
  const auth = useAuth();
  const current: ThemeChoice = auth.user?.theme ?? "system";
  const [error, setError] = useState<string | null>(null);

  async function choose(theme: ThemeChoice) {
    if (theme === current) return;
    const previous = current;
    setError(null);
    applyTheme(theme); // immediate, even before the server answers
    try {
      const res = await api<{ user: SelfUser }>("/me", { method: "PATCH", body: { theme } });
      auth.setSignedIn(res.user, false);
    } catch (e) {
      applyTheme(previous);
      setError(e instanceof Error ? e.message : t("settings.appearanceError"));
    }
  }

  return (
    <section className="mt-3 rounded-2xl border border-line bg-surface p-4">
      <p className="font-semibold">{t("settings.appearance")}</p>
      <p className="text-sm text-muted">{t("settings.appearanceDesc")}</p>
      <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label={t("settings.appearance")}>
        {OPTIONS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={current === id}
            onClick={() => void choose(id)}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-sm font-semibold ${
              current === id ? "border-orange bg-peach text-orange-dark" : "border-line bg-surface"
            }`}
          >
            <Icon className="h-4 w-4" /> {t(label)}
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
