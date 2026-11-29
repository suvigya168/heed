import { BellRing, Check, Mic, Play } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, api, audioUrl, type Reminder } from "../api/client";
import Button from "../components/Button";
import Player from "../components/Player";
import StatusChip from "../components/StatusChip";
import { BackHeader, ErrorNote } from "../components/ui";
import { formatWhen } from "../lib/format";
import { SkeletonList } from "../components/Skeleton";
import { useLive } from "../state/live";
import { reminderTitle, t } from "../i18n";

type Tab = "me" | "sent";

const FOR_ME = new Set(["Missed", "Interrupted", "Delivered", "Played"]);
const RETRYABLE = new Set(["Missed", "Interrupted", "Delivered", "Played"]);
const FINAL_OR_FUTURE = new Set(["Heeded", "Ignored", "Scheduled"]);

function lastAttempt(r: Reminder) {
  return r.attempts?.[r.attempts.length - 1];
}

/** Pending, split by role (SPEC 13.12). Future Scheduled reminders never appear here. */
export default function Pending() {
  const navigate = useNavigate();
  const live = useLive();
  const [tab, setTab] = useState<Tab>("me");
  const [forMe, setForMe] = useState<Reminder[] | null>(null);
  const [sent, setSent] = useState<Reminder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [r, s] = await Promise.all([
        api<{ reminders: Reminder[] }>("/reminders?role=received"),
        api<{ reminders: Reminder[] }>("/reminders?role=sent"),
      ]);
      setForMe(r.reminders.filter((x) => FOR_ME.has(x.status)));
      setSent(s.reminders.filter((x) => !FINAL_OR_FUTURE.has(x.status)));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("pending.loadError"));
    }
  }, []);

  // Live: reload on every reminder event.
  useEffect(() => {
    void load();
  }, [load, live.version]);

  async function run(id: string, fn: () => Promise<void>) {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiError && e.code === "busy" ? t("err.busy") : e instanceof Error ? e.message : t("common.somethingWrong"));
    } finally {
      setBusyId(null);
      void load();
    }
  }

  const listen = (r: Reminder) =>
    run(r.id, async () => {
      await api(`/reminders/${r.id}/listen`, { method: "POST" });
      await live.refresh();
      navigate("/incoming");
    });

  const heeded = (r: Reminder) =>
    run(r.id, async () => {
      const a = lastAttempt(r);
      if (!a) return;
      await api(`/attempts/${a.id}/heeded`, { method: "POST" });
      setNotice(t("pending.heededNotice", { name: r.sender.displayName ?? t("common.someone") }));
    });

  const ringAgain = (r: Reminder) =>
    run(r.id, async () => {
      await api(`/reminders/${r.id}/retry`, { method: "POST" });
      setNotice(t("pending.ringingAgain", { name: r.recipient.displayName ?? t("common.someone") }));
    });

  const list = tab === "me" ? forMe : sent;

  return (
    <main className="flex flex-1 flex-col px-6 pt-6">
      <BackHeader title={t("nav.pending")} to="/home" />
      <div className="mt-4 grid grid-cols-2 gap-2 rounded-full bg-surface p-1" role="tablist">
        {(
          [
            ["me", t("pending.forMe", { n: forMe?.length ?? 0 })],
            ["sent", t("pending.sentByMe", { n: sent?.length ?? 0 })],
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-full py-2 text-sm font-semibold ${tab === t ? "bg-accent text-on-accent" : "text-charcoal"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm text-muted">{tab === "me" ? t("pending.forMeHint") : t("pending.sentHint")}</p>

      <div className="mt-3 space-y-2">
        {error && <ErrorNote>{error}</ErrorNote>}
        {notice && (
          <p className="rounded-xl bg-surface px-3 py-2 text-sm font-semibold text-sage-ink" role="status">
            {notice}
          </p>
        )}
      </div>

      <section className="mt-3 flex flex-1 flex-col">
        {!list ? (
          error ? (
            <Button variant="outline" onClick={() => void load()}>
              {t("common.tryAgain")}
            </Button>
          ) : (
            <SkeletonList label={t("pending.loading")} />
          )
        ) : list.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <Check className="h-10 w-10 text-sage-ink" />
            <h2 className="mt-3 text-lg font-bold">{t("pending.allClear")}</h2>
            <p className="mt-1 max-w-xs text-sm text-muted">{tab === "me" ? t("pending.nothingForMe") : t("pending.nothingSent")}</p>
          </div>
        ) : (
          <ul className="list-stagger space-y-3">
            {list.map((r) => {
              const a = lastAttempt(r);
              const open = a ? a.closedAt === null : false;
              return (
                <li key={r.id} className="card-lift rounded-2xl border border-line bg-surface p-4">
                  <div className="flex items-start gap-3">
                    <Mic className="mt-0.5 h-5 w-5 shrink-0 text-orange" />
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={() => navigate(`/reminders/${r.id}`)} className="block max-w-full truncate text-start font-semibold hover:underline">
                        {reminderTitle(r.title)}
                      </button>
                      <p className="truncate text-xs text-muted">
                        {tab === "me" ? t("pending.from", { name: r.sender.displayName ?? "" }) : t("pending.to", { name: r.recipient.displayName ?? "" })} · {formatWhen(r.scheduledAt)}
                        {r.attempts && r.attempts.length > 1 ? ` · ${t("pending.attempts", { n: r.attempts.length })}` : ""}
                      </p>
                    </div>
                    <StatusChip status={r.status} />
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {tab === "me" && (r.status === "Missed" || r.status === "Interrupted") && (
                      <Button variant="outline" className="min-h-10 px-4 text-sm" disabled={busyId !== null} onClick={() => void listen(r)} icon={<Play className="h-4 w-4" />}>
                        {t("common.listen")}
                      </Button>
                    )}
                    {tab === "me" && r.status === "Played" && (
                      <>
                        <Button className="min-h-10 bg-success px-4 text-sm hover:bg-success" disabled={busyId !== null} onClick={() => void heeded(r)} icon={<Check className="h-4 w-4" />}>
                          Heeded
                        </Button>
                        <Button variant="outline" className="min-h-10 px-4 text-sm" onClick={() => setPlaying(playing === r.id ? null : r.id)} icon={<Play className="h-4 w-4" />}>
                          {playing === r.id ? t("common.hide") : t("common.listen")}
                        </Button>
                      </>
                    )}
                    {tab === "me" && r.status === "Delivered" && (
                      <Button variant="outline" className="min-h-10 px-4 text-sm" onClick={() => navigate("/incoming")}>
                        {t("common.open")}
                      </Button>
                    )}
                    {tab === "sent" &&
                      (RETRYABLE.has(r.status) && !open ? (
                        <Button variant="outline" className="min-h-10 px-4 text-sm" disabled={busyId !== null} onClick={() => void ringAgain(r)} icon={<BellRing className="h-4 w-4" />}>
                          {t("pending.ringAgain")}
                        </Button>
                      ) : (
                        <span className="text-xs text-muted">{a?.answeredAt ? t("pending.listeningNow") : a?.shownAt ? t("pending.ringingNow") : t("pending.waiting")}</span>
                      ))}
                  </div>

                  {playing === r.id && (
                    <div className="mt-3">
                      {/* History playback: plays the recording, changes no status. */}
                      <Player src={audioUrl(r.id)} durationMs={r.durationMs} requireFullListen={false} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
