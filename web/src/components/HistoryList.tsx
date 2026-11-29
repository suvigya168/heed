import { Mic } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, type Reminder } from "../api/client";
import { filterHistory, type HistoryTab } from "../lib/history";
import { useLive } from "../state/live";
import Button from "./Button";
import ReminderCard from "./ReminderCard";
import { SkeletonList } from "./Skeleton";
import { ErrorNote } from "./ui";
import { t } from "../i18n";

/** All / Sent / Received list, newest first, live-updated. `withUserId` limits it to one contact. */
export default function HistoryList({ withUserId, emptyAction }: { withUserId?: string; emptyAction?: () => void }) {
  const live = useLive();
  const [tab, setTab] = useState<HistoryTab>("all");
  const [items, setItems] = useState<Reminder[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const q = withUserId ? `?with=${encodeURIComponent(withUserId)}` : "";
      const res = await api<{ reminders: Reminder[] }>(`/reminders${q}`);
      setItems(res.reminders);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("history.loadError"));
    }
  }, [withUserId]);

  useEffect(() => {
    void load();
  }, [load, live.version]);

  const shown = items ? filterHistory(items, tab) : null;

  return (
    <section className="flex flex-1 flex-col">
      <div className="mt-4 flex gap-2" role="tablist" aria-label={t("history.filter")}>
        {(["all", "sent", "received"] as HistoryTab[]).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold ${tab === id ? "bg-accent text-on-accent" : "bg-surface text-charcoal"}`}
          >
            {t(`history.${id}`)}
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-1 flex-col">
        {error && !items ? (
          <div className="space-y-3">
            <ErrorNote>{error}</ErrorNote>
            <Button variant="outline" onClick={() => void load()}>
              {t("common.tryAgain")}
            </Button>
          </div>
        ) : !shown ? (
          <SkeletonList label={t("history.loading")} />
        ) : shown.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-peach">
              <Mic className="h-9 w-9 text-orange" />
            </div>
            <h2 className="mt-5 text-xl font-bold">{tab === "all" ? t("history.empty") : tab === "sent" ? t("history.emptySent") : t("history.emptyReceived")}</h2>
            <p className="mt-2 max-w-xs text-sm text-muted">{t("history.emptyBody")}</p>
            {emptyAction && (
              <Button className="mt-6" onClick={emptyAction} icon={<Mic className="h-5 w-5" />}>
                {t("home.newReminder")}
              </Button>
            )}
          </div>
        ) : (
          <>
            {error && (
              <div className="mb-3">
                <ErrorNote>{error} Showing the last loaded list.</ErrorNote>
              </div>
            )}
            <ul className="list-stagger space-y-2">
              {shown.map((r) => (
                <ReminderCard key={r.id} r={r} />
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
