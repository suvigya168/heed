import { Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api/client";
import { PUSH_OFF_MESSAGE, disablePush, enablePush, getPushState, pushReason, type PushState } from "../lib/push";

const LABEL: Record<PushState, string> = {
  on: "On",
  off: "Off",
  denied: "Blocked",
  unsupported: "Not supported",
  insecure: "Not available on this address",
  server_off: "Not available on this server",
};

/** Settings: the real push status for this browser, with on/off where possible. */
export default function NotificationSettings() {
  const [state, setState] = useState<PushState | null>(null);
  const [devices, setDevices] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setState(await getPushState());
    api<{ devices: number }>("/push/status")
      .then((r) => setDevices(r.devices))
      .catch(() => setDevices(null));
  }
  useEffect(() => {
    void refresh();
  }, []);

  async function run(fn: () => Promise<PushState>) {
    setBusy(true);
    setState(await fn());
    setBusy(false);
    void refresh();
  }

  return (
    <section className="mt-6 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center gap-3">
        <Bell className="h-5 w-5 text-orange" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Notifications</p>
          <p className="text-sm text-muted" data-testid="push-status">
            {state ? LABEL[state] : "Checking…"}
            {state === "on" && devices !== null ? ` · ${devices} device${devices === 1 ? "" : "s"} on this account` : ""}
          </p>
        </div>
        {state === "off" && (
          <button type="button" disabled={busy} onClick={() => void run(enablePush)} className="rounded-full bg-charcoal px-4 py-1.5 text-sm font-semibold text-ivory disabled:opacity-60">
            {busy ? "…" : "Turn on"}
          </button>
        )}
        {state === "on" && (
          <button type="button" disabled={busy} onClick={() => void run(disablePush)} className="rounded-full border border-line px-4 py-1.5 text-sm font-semibold disabled:opacity-60">
            {busy ? "…" : "Turn off"}
          </button>
        )}
      </div>
      {state && state !== "on" && state !== "off" && (
        <p className="mt-2 text-sm">
          {PUSH_OFF_MESSAGE} <span className="text-muted">{pushReason(state)}</span>
        </p>
      )}
      <p className="mt-2 text-xs text-muted">
        Push is best effort. Reminders arrive reliably while Heed is open; with Heed closed, it depends on your browser and phone settings.
      </p>
    </section>
  );
}
