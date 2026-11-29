import { Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api/client";
import { pushOffMessage, disablePush, enablePush, getPushState, pushReason, type PushState } from "../lib/push";
import { t, type Key } from "../i18n";

const LABEL: Record<PushState, Key> = {
  on: "push.on",
  off: "push.off",
  denied: "push.denied",
  unsupported: "push.unsupported",
  insecure: "push.insecure",
  server_off: "push.server_off",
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
          <p className="font-semibold">{t("perm.notif")}</p>
          <p className="text-sm text-muted" data-testid="push-status">
            {state ? t(LABEL[state]) : t("otp.checking")}
            {state === "on" && devices !== null ? ` · ${t("push.devices", { n: devices })}` : ""}
          </p>
        </div>
        {state === "off" && (
          <button type="button" disabled={busy} onClick={() => void run(enablePush)} className="rounded-full bg-charcoal px-4 py-1.5 text-sm font-semibold text-ivory disabled:opacity-60">
            {busy ? "…" : t("push.turnOn")}
          </button>
        )}
        {state === "on" && (
          <button type="button" disabled={busy} onClick={() => void run(disablePush)} className="rounded-full border border-line px-4 py-1.5 text-sm font-semibold disabled:opacity-60">
            {busy ? "…" : t("push.turnOff")}
          </button>
        )}
      </div>
      {state && state !== "on" && state !== "off" && (
        <p className="mt-2 text-sm">
          {pushOffMessage()} <span className="text-muted">{pushReason(state)}</span>
        </p>
      )}
      <p className="mt-2 text-xs text-muted">
        {t("push.bestEffort")}
      </p>
    </section>
  );
}
