import { BellOff, BellRing, X } from "lucide-react";
import { useEffect, useState } from "react";
import { PUSH_OFF_MESSAGE, enablePush, getPushState, pushReason, type PushState } from "../lib/push";

const DISMISS_KEY = "heed.pushBannerDismissed";

/** Shows on Home when push is not on. Turning it on happens only from the tap here. */
export default function NotificationsBanner() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(() => sessionStorage.getItem(DISMISS_KEY) === "1");

  useEffect(() => {
    void getPushState().then(setState);
  }, []);

  if (!state || state === "on" || dismissed) return null;

  if (state === "off") {
    return (
      <div className="mt-4 flex items-start gap-3 rounded-2xl border border-orange/40 bg-surface p-4">
        <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-orange" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Get alerted when a reminder arrives</p>
          <p className="text-sm text-muted">Works best while Heed is open. With Heed closed it depends on your browser and phone.</p>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setState(await enablePush());
              setBusy(false);
            }}
            className="mt-2 rounded-full bg-charcoal px-4 py-1.5 text-sm font-semibold text-ivory disabled:opacity-60"
          >
            {busy ? "Turning on…" : "Turn on notifications"}
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            sessionStorage.setItem(DISMISS_KEY, "1");
            setDismissed(true);
          }}
          className="rounded-full p-1 text-muted hover:bg-peach/40"
          aria-label="Not now"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="mt-4 flex items-start gap-3 rounded-2xl bg-peach/60 p-4" role="status">
      <BellOff className="mt-0.5 h-5 w-5 shrink-0 text-orange-dark" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{PUSH_OFF_MESSAGE}</p>
        {pushReason(state) && <p className="mt-1 text-sm text-muted">{pushReason(state)}</p>}
      </div>
      <button
        type="button"
        onClick={() => {
          sessionStorage.setItem(DISMISS_KEY, "1");
          setDismissed(true);
        }}
        className="rounded-full p-1 text-muted hover:bg-peach/40"
        aria-label="Hide"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
