import { BellRing, FlaskConical, LogOut, Trash2 } from "lucide-react";
import { PRESETS } from "../lib/ringtone";
import NotificationSettings from "../components/NotificationSettings";
import AppearanceSettings from "../components/AppearanceSettings";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, type SelfUser } from "../api/client";
import Button from "../components/Button";
import { Avatar, BackHeader, DemoBadge, ErrorNote, TextField, formatPhone } from "../components/ui";
import { useAuth } from "../state/auth";

const DELETE_TEXT =
  "This permanently deletes your profile, photo, sessions, contacts, push subscriptions, and every reminder you sent or received, including their audio files. People you sent reminders to will lose them too. This cannot be undone.";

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
      setError(err instanceof Error ? err.message : "Could not save.");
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
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setWorking(null);
    }
  }

  return (
    <main className="flex flex-1 flex-col px-6 pb-8 pt-6">
      <BackHeader title="Settings" to="/home" />

      <section className="mt-6 flex items-center gap-3 rounded-2xl border border-line bg-surface p-4">
        <Avatar name={user.displayName} size={52} />
        <div className="min-w-0">
          <p className="truncate font-semibold">{user.displayName}</p>
          <p className="text-sm text-muted">{formatPhone(user.phone)}</p>
          <div className="mt-1">{user.authMode === "demo" ? <DemoBadge /> : <span className="text-sm text-sage-ink">Verified by SMS</span>}</div>
        </div>
      </section>
      {user.authMode === "demo" && (
        <p className="mt-2 text-sm text-muted">Signed in with a demo code. No SMS was sent to this number.</p>
      )}

      <form className="mt-6" onSubmit={saveName}>
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted">Edit profile</h2>
        <TextField
          id="settings-name"
          label="Name"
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
            {saving ? "Saving…" : "Save name"}
          </Button>
          {saved && <span className="text-sm text-sage-ink">Saved</span>}
        </div>
      </form>

      {error && (
        <div className="mt-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      <h2 className="mt-8 mb-0 text-sm font-bold uppercase tracking-wide text-muted">Appearance</h2>
      <AppearanceSettings />

      <h2 className="mt-8 mb-0 text-sm font-bold uppercase tracking-wide text-muted">Alerts</h2>
      <NotificationSettings />

      <button
        type="button"
        onClick={() => navigate("/settings/ringtone")}
        className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-left"
      >
        <BellRing className="h-5 w-5 text-orange" />
        <span className="flex-1">
          <span className="block font-semibold">Ringtone</span>
          <span className="block text-sm text-muted">
            {PRESETS.find((p) => p.id === (user.ringtone?.preset ?? "chime"))?.label ?? "Chime"} · follows you to every device
          </span>
        </span>
      </button>

      <h2 className="mt-8 text-sm font-bold uppercase tracking-wide text-muted">Testing tools</h2>
      <p className="mt-1 text-xs text-muted">For checking recording and delivery by hand. They use the real server and change nothing on their own.</p>
      <button
        type="button"
        onClick={() => navigate("/lab/audio")}
        className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-dashed border-line bg-surface p-4 text-left"
      >
        <FlaskConical className="h-5 w-5 text-muted" />
        <span>
          <span className="block font-semibold">Audio test page</span>
          <span className="block text-sm text-muted">Record and play back without changing any reminder.</span>
        </span>
      </button>
      <button
        type="button"
        onClick={() => navigate("/lab/delivery")}
        className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-dashed border-line bg-surface p-4 text-left"
      >
        <FlaskConical className="h-5 w-5 text-muted" />
        <span>
          <span className="block font-semibold">Delivery test page</span>
          <span className="block text-sm text-muted">Live events, incoming queue and raw attempt actions.</span>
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
          {working === "logout" ? "Logging out…" : "Log out"}
        </Button>
        <Button
          variant="ghost"
          className="w-full text-danger-ink"
          onClick={() => setConfirming(true)}
          disabled={working !== null}
          icon={<Trash2 className="h-5 w-5" />}
        >
          Delete account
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
              Delete your account?
            </h2>
            <p className="mt-3 text-sm leading-relaxed">{DELETE_TEXT}</p>
            <div className="mt-6 flex flex-col gap-3">
              <Button
                className="w-full bg-danger text-on-danger hover:opacity-90"
                onClick={() => void run("delete")}
                disabled={working !== null}
              >
                {working === "delete" ? "Deleting…" : "Delete permanently"}
              </Button>
              <Button variant="outline" className="w-full" onClick={() => setConfirming(false)} disabled={working !== null}>
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
