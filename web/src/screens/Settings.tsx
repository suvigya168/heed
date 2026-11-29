import { BellRing, FlaskConical, LogOut, Trash2 } from "lucide-react";
import { PRESETS } from "../lib/ringtone";
import NotificationSettings from "../components/NotificationSettings";
import AppearanceSettings from "../components/AppearanceSettings";
import { LanguageSettings } from "../components/LanguagePicker";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, type SelfUser } from "../api/client";
import Button from "../components/Button";
import { Avatar, BackHeader, DemoBadge, ErrorNote, TextField, formatPhone } from "../components/ui";
import { useAuth } from "../state/auth";
import { t } from "../i18n";


export default function Settings() {
  const auth = useAuth();
  const navigate = useNavigate();
  const user = auth.user!;
  const [name, setName] = useState(user.displayName ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState<"logout" | "delete" | null>(null);
  const trimmed = name.trim();

  async function saveName(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const res = await api<{ user: SelfUser }>("/me", { method: "PATCH", body: { displayName: trimmed } });
      auth.setSignedIn(res.user, false);
      setName(res.user.displayName ?? "");
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.couldNotSave"));
    } finally {
      setSaving(false);
    }
  }

  async function run(kind: "logout" | "delete") {
    setWorking(kind);
    setError(null);
    try {
      if (kind === "logout") await auth.logout();
      else await auth.deleteAccount();
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.somethingWrong"));
      setWorking(null);
    }
  }

  return (
    <main className="flex flex-1 flex-col px-6 pb-8 pt-6">
      <BackHeader title={t("home.settings")} to="/home" />

      <section className="mt-6 flex items-center gap-3 rounded-2xl border border-line bg-surface p-4">
        <Avatar name={user.displayName} size={52} />
        <div className="min-w-0">
          <p className="truncate font-semibold">{user.displayName}</p>
          <p className="text-sm text-muted">{formatPhone(user.phone)}</p>
          <div className="mt-1">{user.authMode === "demo" ? <DemoBadge /> : <span className="text-sm text-sage-ink">{t("settings.verifiedSms")}</span>}</div>
        </div>
      </section>
      {user.authMode === "demo" && (
        <p className="mt-2 text-sm text-muted">{t("settings.demoNote")}</p>
      )}

      <form className="mt-6" onSubmit={saveName}>
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted">{t("settings.editProfile")}</h2>
        <TextField
          id="settings-name"
          label={t("common.name")}
          value={name}
          onChange={(v) => {
            setName(v);
            setSaved(false);
          }}
          maxLength={50}
          autoComplete="name"
        />
        <div className="mt-3 flex items-center gap-3">
          <Button type="submit" variant="outline" disabled={saving || !trimmed || trimmed === user.displayName}>
            {saving ? t("common.saving") : t("settings.saveName")}
          </Button>
          {saved && <span className="text-sm text-sage-ink">{t("common.saved")}</span>}
        </div>
      </form>

      {error && (
        <div className="mt-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      <h2 className="mt-8 mb-0 text-sm font-bold uppercase tracking-wide text-muted">{t("settings.appearance")}</h2>
      <AppearanceSettings />

      <LanguageSettings />

      <h2 className="mt-8 mb-0 text-sm font-bold uppercase tracking-wide text-muted">{t("settings.alerts")}</h2>
      <NotificationSettings />

      <button
        type="button"
        onClick={() => navigate("/settings/ringtone")}
        className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-start"
      >
        <BellRing className="h-5 w-5 text-orange" />
        <span className="flex-1">
          <span className="block font-semibold">{t("settings.ringtone")}</span>
          <span className="block text-sm text-muted">
            {t("settings.ringtoneDesc", { preset: t(`ring.${PRESETS.find((p) => p.id === (user.ringtone?.preset ?? "chime"))?.id ?? "chime"}`) })}
          </span>
        </span>
      </button>

      <h2 className="mt-8 text-sm font-bold uppercase tracking-wide text-muted">{t("settings.testing")}</h2>
      <p className="mt-1 text-xs text-muted">{t("settings.testingDesc")}</p>
      <button
        type="button"
        onClick={() => navigate("/lab/audio")}
        className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-dashed border-line bg-surface p-4 text-start"
      >
        <FlaskConical className="h-5 w-5 text-muted" />
        <span>
          <span className="block font-semibold">{t("settings.audioLab")}</span>
          <span className="block text-sm text-muted">{t("settings.audioLabDesc")}</span>
        </span>
      </button>
      <button
        type="button"
        onClick={() => navigate("/lab/delivery")}
        className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-dashed border-line bg-surface p-4 text-start"
      >
        <FlaskConical className="h-5 w-5 text-muted" />
        <span>
          <span className="block font-semibold">{t("settings.deliveryLab")}</span>
          <span className="block text-sm text-muted">{t("settings.deliveryLabDesc")}</span>
        </span>
      </button>

      <div className="flex-1" />

      <section className="mt-10 space-y-3">
        <Button
          variant="outline"
          className="w-full"
          onClick={() => void run("logout")}
          disabled={working !== null}
          icon={<LogOut className="h-5 w-5" />}
        >
          {working === "logout" ? t("settings.loggingOut") : t("settings.logout")}
        </Button>
        <Button
          variant="ghost"
          className="w-full text-danger-ink"
          onClick={() => setConfirming(true)}
          disabled={working !== null}
          icon={<Trash2 className="h-5 w-5" />}
        >
          {t("settings.delete")}
        </Button>
      </section>

      {confirming && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="del-title"
        >
          <div className="w-full max-w-md rounded-3xl bg-ivory p-6 shadow-xl">
            <h2 id="del-title" className="text-xl font-bold">
              {t("settings.deleteTitle")}
            </h2>
            <p className="mt-3 text-sm leading-relaxed">{t("settings.deleteBody")}</p>
            <div className="mt-6 flex flex-col gap-3">
              <Button
                className="w-full bg-danger text-on-danger hover:opacity-90"
                onClick={() => void run("delete")}
                disabled={working !== null}
              >
                {working === "delete" ? t("settings.deleting") : t("settings.deleteConfirm")}
              </Button>
              <Button variant="outline" className="w-full" onClick={() => setConfirming(false)} disabled={working !== null}>
                {t("common.cancel")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
