import { PhoneIncoming } from "lucide-react";
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { isRinging, useLive } from "../state/live";
import { t } from "../i18n";

/** Screens where an incoming reminder shows a banner instead of taking over (so a recording in progress is not lost). */
const NO_TAKEOVER = [/^\/new/, /^\/lab\//, /^\/incoming/];

/**
 * When a reminder rings for this account, open the incoming screen, like a
 * call. One at a time: the server's queue decides which.
 */
export default function IncomingGate() {
  const live = useLive();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const ringing = isRinging(live.incoming);
  const quiet = NO_TAKEOVER.some((re) => re.test(pathname));

  useEffect(() => {
    if (ringing && !quiet) navigate("/incoming");
  }, [ringing, quiet, navigate]);

  if (!ringing || pathname.startsWith("/incoming")) return null;
  const from = live.incoming?.current?.reminder.sender.displayName ?? t("common.someone");
  return (
    <button
      type="button"
      onClick={() => navigate("/incoming")}
      className="banner-pulse sticky top-0 z-40 flex w-full items-center gap-3 bg-accent px-4 py-3 text-start text-on-accent"
    >
      <PhoneIncoming className="h-5 w-5" />
      <span className="flex-1 font-semibold">Incoming reminder from {from}</span>
      <span className="rounded-full bg-surface/20 px-3 py-1 text-sm font-bold">{t("common.open")}</span>
    </button>
  );
}
