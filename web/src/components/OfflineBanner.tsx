import { WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { useLive } from "../state/live";

/**
 * Says plainly when Heed cannot reach the server: the device is offline, or
 * the live connection has been down for a few seconds. Nothing is queued
 * offline; reminders are delivered by the server once you're back.
 */
export default function OfflineBanner() {
  const live = useLive();
  const [online, setOnline] = useState(() => navigator.onLine);
  const [lostFor, setLostFor] = useState(0);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  // Only complain about the live connection after it has been down a little while (normal reconnects are quick).
  useEffect(() => {
    if (live.connected) {
      setLostFor(0);
      return;
    }
    const started = Date.now();
    const t = setInterval(() => setLostFor(Date.now() - started), 1000);
    return () => clearInterval(t);
  }, [live.connected]);

  const serverDown = online && live.active && !live.connected && lostFor >= 5000;
  if (online && !serverDown) return null;
  return (
    <div className="sticky top-0 z-30 flex items-center gap-2 bg-charcoal px-4 py-2 text-sm text-ivory" role="status" aria-live="polite">
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>
        {online
          ? "Can't reach Heed right now. Reconnecting… Reminders will appear when the connection is back."
          : "You're offline. Heed needs a connection to send or receive reminders."}
      </span>
    </div>
  );
}
