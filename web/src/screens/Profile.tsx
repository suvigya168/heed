import { ArrowRight } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, type SelfUser } from "../api/client";
import Button from "../components/Button";
import { Avatar, DemoBadge, ErrorNote, TextField, formatPhone } from "../components/ui";
import { useAuth } from "../state/auth";
import { t } from "../i18n";

export default function Profile() {
  const auth = useAuth();
  const navigate = useNavigate();
  const user = auth.user!;
  const [name, setName] = useState(user.displayName ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = name.trim();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!trimmed) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ user: SelfUser }>("/me", { method: "PATCH", body: { displayName: trimmed } });
      auth.setSignedIn(res.user, false);
      navigate("/home", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("profile.couldNotSave"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex flex-1 flex-col px-6 pb-8 pt-10">
      <h1 className="text-2xl font-bold">{t("profile.title")}</h1>
      <p className="mt-2 text-muted">{t("profile.intro")}</p>

      <div className="mt-6 flex items-center gap-3 rounded-2xl border border-line bg-surface p-4">
        <Avatar name={trimmed || null} size={52} />
        <div className="min-w-0">
          <p className="truncate font-semibold">{trimmed || t("profile.yourName")}</p>
          <p className="text-sm text-muted">{formatPhone(user.phone)}</p>
          {user.authMode === "demo" && (
            <div className="mt-1">
              <DemoBadge />
            </div>
          )}
        </div>
      </div>

      <form className="mt-6 flex flex-1 flex-col" onSubmit={submit}>
        <TextField id="name" label={t("common.name")} value={name} onChange={setName} maxLength={50} autoComplete="name" autoFocus />
        {error && (
          <div className="mt-3">
            <ErrorNote>{error}</ErrorNote>
          </div>
        )}
        <div className="flex-1" />
        <Button
          type="submit"
          className="mt-8 w-full"
          disabled={busy || !trimmed}
          icon={<ArrowRight className="order-last h-5 w-5 rtl:rotate-180" />}
        >
          {busy ? t("common.saving") : t("common.continue")}
        </Button>
      </form>
    </main>
  );
}
