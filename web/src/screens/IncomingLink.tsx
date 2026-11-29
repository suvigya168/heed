import { Clock } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ApiError, api, type Reminder } from "../api/client";
import Button from "../components/Button";
import StatusChip from "../components/StatusChip";
import { ErrorNote, Spinner } from "../components/ui";
import { formatWhen } from "../lib/format";
import { useLive } from "../state/live";
import Incoming from "./Incoming";
import { reminderTitle, t, type Key } from "../i18n";

type View = { kind: "loading" } | { kind: "live" } | { kind: "ended"; reminder: Reminder | null; why: string } | { kind: "error"; message: string };

/**
 * Where a push notification lands: /incoming/:reminderId/:attemptId.
 * Opens the incoming screen for exactly that attempt if it is still live;
 * otherwise explains that this reminder has already ended.
 */
export default function IncomingLink() {
  const { reminderId = "", attemptId = "" } = useParams();
  const navigate = useNavigate();
  const live = useLive();
  const [view, setView] = useState<View>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { reminder } = await api<{ reminder: Reminder }>(`/reminders/${encodeURIComponent(reminderId)}`);
        if (cancelled) return;
        const attempts = reminder.attempts ?? [];
        const attempt = attempts.find((a) => a.id === attemptId);
        const latest = attempts[attempts.length - 1];
        if (reminder.role !== "received") {
          setView({ kind: "ended", reminder: null, why: t("link.yours") });
        } else if (!attempt) {
          setView({ kind: "ended", reminder, why: t("link.outdated") });
        } else if (attempt.closedAt !== null || reminder.status === "Heeded" || reminder.status === "Ignored") {
          setView({ kind: "ended", reminder, why: t("link.endedStatus", { status: t(`status.${reminder.status}` as Key) }) });
        } else if (latest && latest.id !== attempt.id) {
          setView({ kind: "ended", reminder, why: t("link.replaced") });
        } else {
          await live.refresh();
          if (!cancelled) setView({ kind: "live" });
        }
      } catch (e) {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 404) setView({ kind: "ended", reminder: null, why: t("link.gone") });
        else setView({ kind: "error", message: e instanceof Error ? e.message : t("link.error") });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminderId, attemptId]);

  if (view.kind === "loading") return <Spinner label={t("link.opening")} />;
  // Live: the incoming screen shows this attempt (or, if another session is already open, that one first: one at a time).
  if (view.kind === "live") return <Incoming />;
  if (view.kind === "error") {
    return (
      <main className="flex flex-1 flex-col justify-center gap-4 px-6">
        <ErrorNote>{view.message}</ErrorNote>
        <Button onClick={() => navigate("/home")}>{t("common.home")}</Button>
      </main>
    );
  }
  const r = view.reminder;
  return (
    <main className="flex flex-1 flex-col items-center px-6 pb-8 pt-20 text-center">
      <Clock className="h-16 w-16 text-muted" />
      <h1 className="mt-5 text-2xl font-extrabold">{t("link.ended")}</h1>
      <p className="mt-3 text-muted">{view.why}</p>
      {r && (
        <div className="mt-6 w-full rounded-2xl border border-line bg-surface p-4 text-start">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate font-semibold">{reminderTitle(r.title)}</p>
            <StatusChip status={r.status} />
          </div>
          <p className="mt-1 text-xs text-muted">
            {t("link.from", { name: r.sender.displayName ?? t("common.someone"), when: formatWhen(r.scheduledAt) })}
          </p>
        </div>
      )}
      <div className="flex-1" />
      <Button className="mt-10 w-full" onClick={() => navigate("/pending", { replace: true })}>
        {t("in.openPending")}
      </Button>
      <Button variant="ghost" className="mt-2 w-full" onClick={() => navigate("/home", { replace: true })}>
        {t("common.home")}
      </Button>
    </main>
  );
}
