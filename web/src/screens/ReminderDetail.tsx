import { BellRing, Mic } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ApiError, api, audioUrl, type Attempt, type Reminder } from "../api/client";
import Button from "../components/Button";
import Player from "../components/Player";
import StatusChip from "../components/StatusChip";
import { BackHeader, ErrorNote, Spinner } from "../components/ui";
import { formatWhen, formatWhenPrecise, mmss } from "../lib/format";
import { buildTimeline, canRingAgain, type TimelineEvent } from "../lib/history";
import { useLive } from "../state/live";

type Tab = "timeline" | "attempts" | "details";

const DOT: Partial<Record<TimelineEvent["kind"], string>> = {
  Heeded: "bg-sage",
  Played: "bg-orange",
  Missed: "bg-danger",
  Interrupted: "bg-accent",
  Ignored: "bg-muted",
  Delivered: "bg-info",
};

function time(ms: number | null): string {
  return ms === null ? "—" : formatWhenPrecise(ms);
}

function AttemptRow({ a }: { a: Attempt }) {
  const by = a.initiatedBy === "scheduler" ? "Scheduled ring" : a.initiatedBy === "sender" ? "Ring again" : "Opened from Pending";
  const rows: [string, string][] = [
    ["Rang", time(a.notifiedAt)],
    ["Shown (Delivered)", time(a.shownAt)],
    ["Accepted", time(a.answeredAt)],
    ["Played to the end", time(a.playbackCompletedAt)],
    ["Ended", time(a.closedAt)],
  ];
  return (
    <li className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between">
        <p className="font-semibold">
          Attempt {a.attemptNo} <span className="font-normal text-muted">· {by}</span>
        </p>
        <span className="text-sm font-semibold">{a.outcome ?? (a.closedAt === null ? "In progress" : "—")}</span>
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
        <dt className="text-muted">Push</dt>
        <dd>{a.initiatedBy === "recipient" ? "Not sent (opened by the recipient)" : a.pushStatus}</dd>
      </dl>
      {a.pushDetail && a.initiatedBy !== "recipient" && <p className="mt-2 text-xs text-muted">{a.pushDetail}</p>}
    </li>
  );
}

/** Reminder Detail (SPEC 13.11): Timeline, Attempts, Details. Viewing or playing never changes status. */
export default function ReminderDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const live = useLive();
  const [tab, setTab] = useState<Tab>("timeline");
  const [r, setR] = useState<Reminder | null>(null);
  const [error, setError] = useState<{ notFound: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api<{ reminder: Reminder }>(`/reminders/${encodeURIComponent(id)}`);
      setR(res.reminder);
      setError(null);
    } catch (e) {
      setError({
        notFound: e instanceof ApiError && e.status === 404,
        message: e instanceof Error ? e.message : "Could not load this reminder.",
      });
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load, live.version]);

  async function ringAgain() {
    if (!r) return;
    setBusy(true);
    setActionError(null);
    try {
      await api(`/reminders/${r.id}/retry`, { method: "POST" });
      setNotice(`Ringing ${r.recipient.displayName ?? "them"} again.`);
      await load();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not ring again.");
    } finally {
      setBusy(false);
    }
  }

  if (error && !r) {
    return (
      <main className="flex flex-1 flex-col px-6 pt-6">
        <BackHeader title="Reminder Detail" />
        <div className="mt-10 text-center">
          <h1 className="text-xl font-bold">{error.notFound ? "Reminder not found" : "Could not load this reminder"}</h1>
          <p className="mt-2 text-sm text-muted">
            {error.notFound ? "It may have been deleted, or it isn't a reminder you sent or received." : error.message}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            {!error.notFound && (
              <Button variant="outline" onClick={() => void load()}>
                Try again
              </Button>
            )}
            <Button onClick={() => navigate("/history")}>Open History</Button>
          </div>
        </div>
      </main>
    );
  }
  if (!r) return <Spinner label="Loading reminder" />;

  const timeline = buildTimeline(r);
  const who = r.role === "sent" ? `${r.sender.displayName ?? "You"} → ${r.recipient.displayName ?? "contact"}` : `${r.sender.displayName ?? "Someone"} → you`;

  return (
    <main className="flex flex-1 flex-col px-6 pb-8 pt-6">
      <BackHeader title="Reminder Detail" />
      <section className="mt-4 rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-start gap-3">
          <Mic className="mt-0.5 h-5 w-5 text-orange" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{r.title}</p>
            <p className="text-sm text-muted">{who}</p>
          </div>
          <StatusChip status={r.status} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" className="min-h-10 px-4 text-sm" onClick={() => setPlaying((v) => !v)}>
            {playing ? "Hide player" : `Play (${mmss(r.durationMs)})`}
          </Button>
          {canRingAgain(r) && (
            <Button variant="outline" className="min-h-10 px-4 text-sm" disabled={busy} onClick={() => void ringAgain()} icon={<BellRing className="h-4 w-4" />}>
              Ring again
            </Button>
          )}
        </div>
        {playing && (
          <div className="mt-3">
            <Player src={audioUrl(r.id)} durationMs={r.durationMs} requireFullListen={false} autoPlay />
            <p className="mt-2 text-xs text-muted">Playing from history does not change the status.</p>
          </div>
        )}
        {notice && (
          <p className="mt-3 text-sm font-semibold text-sage-ink" role="status">
            {notice}
          </p>
        )}
        {actionError && (
          <div className="mt-3">
            <ErrorNote>{actionError}</ErrorNote>
          </div>
        )}
      </section>

      <div className="mt-5 grid grid-cols-3 gap-1 rounded-full bg-surface p-1" role="tablist">
        {(["timeline", "attempts", "details"] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-full py-2 text-sm font-semibold capitalize ${tab === t ? "bg-accent text-on-accent" : ""}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "timeline" && (
        <ol className="mt-5 space-y-0">
          {timeline.map((e, i) => (
            <li key={`${e.kind}-${i}`} className="relative flex gap-3 pb-5">
              {i < timeline.length - 1 && <span className="absolute left-[7px] top-4 h-full w-0.5 bg-line" aria-hidden="true" />}
              <span className={`relative mt-1 h-4 w-4 shrink-0 rounded-full ${DOT[e.kind] ?? "bg-charcoal/40"}`} aria-hidden="true" />
              <div>
                <p className="font-semibold">{e.label}</p>
                <p className="text-sm text-muted">
                  {formatWhenPrecise(e.at)}
                  {e.kind === "Scheduled" ? ` · for ${formatWhen(r.scheduledAt)}` : ""}
                  {e.note ? ` · ${e.note}` : ""}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}

      {tab === "attempts" && (
        <>
          <p className="mt-4 text-sm text-muted">Total attempts: {r.attempts?.length ?? 0}</p>
          <ul className="mt-2 space-y-2">{(r.attempts ?? []).map((a) => <AttemptRow key={a.id} a={a} />)}</ul>
        </>
      )}

      {tab === "details" && (
        <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-2xl border border-line bg-surface p-4 text-sm">
          <dt className="text-muted">From</dt>
          <dd>{r.sender.displayName}</dd>
          <dt className="text-muted">To</dt>
          <dd>{r.recipient.displayName}</dd>
          <dt className="text-muted">Title</dt>
          <dd>{r.title}</dd>
          <dt className="text-muted">Scheduled for</dt>
          <dd>{formatWhen(r.scheduledAt)}</dd>
          <dt className="text-muted">Message length</dt>
          <dd>{mmss(r.durationMs)}</dd>
          <dt className="text-muted">Created</dt>
          <dd>{formatWhen(r.createdAt)}</dd>
          <dt className="text-muted">Status</dt>
          <dd>
            <StatusChip status={r.status} />
          </dd>
          {r.heededAt && (
            <>
              <dt className="text-muted">Heeded</dt>
              <dd>{formatWhen(r.heededAt)}</dd>
            </>
          )}
        </dl>
      )}
    </main>
  );
}
