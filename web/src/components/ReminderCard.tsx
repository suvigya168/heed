import { ArrowDownLeft, ArrowUpRight, Pause, Play } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { audioUrl, type Reminder } from "../api/client";
import { formatWhen, mmss } from "../lib/format";
import Player from "./Player";
import StatusChip from "./StatusChip";
import { reminderTitle, t } from "../i18n";

/**
 * One reminder in a History list. Tapping opens Reminder Detail. Play is
 * history playback: it plays the recording and never changes any status.
 */
export default function ReminderCard({ r }: { r: Reminder }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const attempts = r.attempts?.length ?? 0;
  const from = r.sender.displayName ?? t("common.someone");
  const to = r.recipient.displayName ?? t("common.someone");
  return (
    <li className="card-lift rounded-2xl border border-line bg-surface">
      <div className="flex items-start gap-3 p-3">
        <button
          type="button"
          onClick={() => navigate(`/reminders/${r.id}`)}
          className="flex min-w-0 flex-1 items-start gap-3 text-start"
          aria-label={t("history.openDetails", { title: reminderTitle(r.title) })}
        >
          <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${r.role === "sent" ? "bg-peach" : "bg-sage/30"}`}>
            {r.role === "sent" ? <ArrowUpRight className="h-5 w-5 text-orange-dark" /> : <ArrowDownLeft className="h-5 w-5 text-sage-ink" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{reminderTitle(r.title)}</span>
            <span className="block truncate text-xs text-muted">
              {from} → {to}
            </span>
            <span className="block truncate text-xs text-muted">
              {formatWhen(r.scheduledAt)} · {mmss(r.durationMs)}
              {attempts > 1 ? ` · ${t("pending.attempts", { n: attempts })}` : ""}
            </span>
            {r.heededAt && <span className="block text-xs font-semibold text-sage-ink">{t("history.heededAt", { when: formatWhen(r.heededAt) })}</span>}
          </span>
        </button>
        <div className="flex flex-col items-end gap-2">
          <StatusChip status={r.status} />
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1 text-xs font-semibold"
            aria-expanded={open}
            aria-label={open ? t("history.hideTitle", { title: reminderTitle(r.title) }) : t("history.playTitle", { title: reminderTitle(r.title) })}
          >
            {open ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {open ? t("common.hide") : t("common.play")}
          </button>
        </div>
      </div>
      {open && (
        <div className="border-t border-line p-3">
          <Player src={audioUrl(r.id)} durationMs={r.durationMs} requireFullListen={false} autoPlay />
        </div>
      )}
    </li>
  );
}
