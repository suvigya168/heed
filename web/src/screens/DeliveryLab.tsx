import { FlaskConical } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, audioUrl, type Attempt, type Reminder } from "../api/client";
import Button from "../components/Button";
import Player from "../components/Player";
import { BackHeader, ErrorNote } from "../components/ui";
import { formatWhen } from "../lib/format";

interface Incoming {
  current: { reminder: Reminder; attempt: Attempt } | null;
  queued: number;
  ringTimeoutMs: number;
  serverNow: number;
}

type Conn = "connecting" | "open" | "reconnecting";

const TERMINAL = new Set(["Heeded", "Ignored"]);

/**
 * Plain test page for milestone 5: live SSE events, the server's incoming
 * queue, and the raw attempt actions. The real incoming screen is milestone 8.
 */
export default function DeliveryLab() {
  const [conn, setConn] = useState<Conn>("connecting");
  const [log, setLog] = useState<string[]>([]);
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const [offset, setOffset] = useState(0); // local clock minus server clock
  const [sent, setSent] = useState<Reminder[]>([]);
  const [received, setReceived] = useState<Reminder[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());

  const addLog = useCallback((line: string) => {
    setLog((l) => [`${new Date().toLocaleTimeString()}  ${line}`, ...l].slice(0, 30));
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [inc, s, r] = await Promise.all([
        api<Incoming>("/incoming"),
        api<{ reminders: Reminder[] }>("/reminders?role=sent"),
        api<{ reminders: Reminder[] }>("/reminders?role=received"),
      ]);
      setIncoming(inc);
      setOffset(Date.now() - inc.serverNow);
      setSent(s.reminders);
      setReceived(r.reminders);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load.");
    }
  }, []);

  // Live updates. EventSource reconnects by itself; "hello" carries the current state each time.
  useEffect(() => {
    const es = new EventSource("/api/events");
    es.onopen = () => setConn("open");
    es.onerror = () => setConn("reconnecting");
    es.addEventListener("hello", (e) => {
      const data = JSON.parse((e as MessageEvent).data) as Incoming;
      setIncoming(data);
      setOffset(Date.now() - data.serverNow);
      addLog(`hello (incoming: ${data.current ? data.current.reminder.title : "none"}, queued ${data.queued})`);
      void refresh();
    });
    es.addEventListener("reminder.due", (e) => {
      const d = JSON.parse((e as MessageEvent).data);
      addLog(`reminder.due ${d.reminderId.slice(0, 8)} attempt ${d.attemptId.slice(0, 8)}`);
      void refresh();
    });
    es.addEventListener("reminder.updated", (e) => {
      const d = JSON.parse((e as MessageEvent).data) as { reminder: Reminder };
      addLog(`reminder.updated "${d.reminder.title}" -> ${d.reminder.status} (${d.reminder.attempts?.length ?? 0} attempts)`);
      void refresh();
    });
    return () => es.close();
  }, [addLog, refresh]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  async function call(path: string, label: string) {
    setBusy(true);
    setError(null);
    try {
      await api(path, { method: "POST" });
      addLog(`POST ${label} ok`);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed.");
      addLog(`POST ${label} refused`);
    } finally {
      setBusy(false);
    }
  }

  const cur = incoming?.current;
  const att = cur?.attempt;
  const ringLeft =
    att?.shownAt && !att.answeredAt && att.initiatedBy !== "recipient" && incoming
      ? Math.max(0, att.shownAt + incoming.ringTimeoutMs - (now - offset))
      : null;

  return (
    <main className="flex flex-1 flex-col px-6 pb-10 pt-6">
      <BackHeader title="Delivery test page" to="/settings" />
      <p className="mt-4 flex items-start gap-2 rounded-xl bg-peach/60 px-3 py-2 text-sm">
        <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Plain controls for testing the scheduler, SSE and delivery attempts. These are the real server actions. The proper incoming
          screen comes in milestone 8. Push notifications are not built yet.
        </span>
      </p>
      <p className="mt-3 text-sm">
        Live connection:{" "}
        <strong className={conn === "open" ? "text-sage-ink" : "text-orange-dark"}>
          {conn === "open" ? "connected" : conn === "connecting" ? "connecting…" : "reconnecting…"}
        </strong>
      </p>
      {error && (
        <div className="mt-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      <h2 className="mt-6 mb-2 text-sm font-bold uppercase tracking-wide text-muted">Incoming for me</h2>
      {!cur || !att ? (
        <p className="text-sm text-muted">Nothing incoming. When a reminder for you falls due it appears here.</p>
      ) : (
        <section className="space-y-3 rounded-3xl border-2 border-orange bg-surface p-5">
          <div>
            <p className="font-semibold">{cur.reminder.title}</p>
            <p className="text-xs text-muted">
              From {cur.reminder.sender.displayName} · status <strong>{cur.reminder.status}</strong> · attempt {att.attemptNo} (
              {att.initiatedBy}) · {incoming!.queued} queued behind
            </p>
            {ringLeft !== null && <p className="mt-1 text-sm font-semibold text-orange-dark">Ringing… {Math.ceil(ringLeft / 1000)}s left</p>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" disabled={busy || !!att.shownAt} onClick={() => void call(`/attempts/${att.id}/shown`, "shown")}>
              Mark shown
            </Button>
            <Button variant="outline" disabled={busy || !att.shownAt || !!att.answeredAt} onClick={() => void call(`/attempts/${att.id}/accept`, "accept")}>
              Accept
            </Button>
            <Button variant="outline" disabled={busy || !att.shownAt} onClick={() => void call(`/attempts/${att.id}/dismiss`, "dismiss")}>
              Not now
            </Button>
            <Button variant="outline" disabled={busy || !att.answeredAt} onClick={() => void call(`/attempts/${att.id}/interrupt`, "interrupt")}>
              Leave (interrupt)
            </Button>
          </div>
          {att.answeredAt && (
            <Player
              key={att.id}
              src={audioUrl(cur.reminder.id)}
              durationMs={cur.reminder.durationMs}
              requireFullListen={!att.playbackCompletedAt}
              onFullListen={() => void call(`/attempts/${att.id}/playback-complete`, "playback-complete")}
            />
          )}
          <Button className="w-full" disabled={busy || !att.playbackCompletedAt} onClick={() => void call(`/attempts/${att.id}/heeded`, "heeded")}>
            Heeded
          </Button>
        </section>
      )}

      <h2 className="mt-6 mb-2 text-sm font-bold uppercase tracking-wide text-muted">Received</h2>
      {received.length === 0 ? (
        <p className="text-sm text-muted">Nothing received yet.</p>
      ) : (
        <ul className="space-y-2">
          {received.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{r.title}</p>
                <p className="text-xs text-muted">
                  From {r.sender.displayName} · {formatWhen(r.scheduledAt)} · <strong>{r.status}</strong>
                </p>
              </div>
              {(r.status === "Missed" || r.status === "Interrupted") && (
                <Button variant="outline" className="min-h-10 px-4 text-sm" disabled={busy} onClick={() => void call(`/reminders/${r.id}/listen`, "listen")}>
                  Listen
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-6 mb-2 text-sm font-bold uppercase tracking-wide text-muted">Sent</h2>
      {sent.length === 0 ? (
        <p className="text-sm text-muted">Nothing sent yet. Use the Audio test page to upload one.</p>
      ) : (
        <ul className="space-y-2">
          {sent.map((r) => {
            return (
              <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{r.title}</p>
                  <p className="text-xs text-muted">
                    To {r.recipient.displayName} · {formatWhen(r.scheduledAt)} · <strong>{r.status}</strong>
                  </p>
                </div>
                {!TERMINAL.has(r.status) && r.status !== "Scheduled" && (
                  <Button variant="outline" className="min-h-10 px-4 text-sm" disabled={busy} onClick={() => void call(`/reminders/${r.id}/retry`, "retry")}>
                    Ring again
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="mt-6 mb-2 text-sm font-bold uppercase tracking-wide text-muted">Event log</h2>
      <pre className="max-h-64 overflow-auto rounded-2xl bg-charcoal p-3 text-xs text-ivory">{log.length ? log.join("\n") : "Waiting for events…"}</pre>
    </main>
  );
}
