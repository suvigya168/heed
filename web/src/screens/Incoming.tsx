import { Check, CheckCircle2, ChevronLeft, Mic, Phone, Undo2, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, api, audioUrl, type Attempt, type Reminder } from "../api/client";
import Button from "../components/Button";
import Player from "../components/Player";
import { Avatar, ErrorNote } from "../components/ui";
import { UNDO_WINDOW_MS, matchAck } from "../lib/ack";
import { mmss } from "../lib/format";
import { formatRing, ringRemainingMs, serverNowFrom } from "../lib/ring";
import { DEFAULT_RINGTONE, Ringer, vibratePattern, type RingtoneSettings } from "../lib/ringtone";
import { SpeechSession, getRecognitionCtor, type SpeechLang } from "../lib/speech";
import { useAuth } from "../state/auth";
import { flushSync } from "react-dom";
import { useLive } from "../state/live";
import { reminderTitle, t } from "../i18n";

type Result = "heeded" | "ignored" | "missed" | "ended";
interface Session {
  reminder: Reminder;
  attempt: Attempt;
}

/**
 * Runs a state change inside a View Transition so the sender avatar morphs from
 * the ringing screen into the playback header. Falls back to an instant change
 * where unsupported or when reduced motion is on.
 */
function morph(update: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!doc.startViewTransition || reduce) return update();
  doc.startViewTransition(() => flushSync(update));
}

/** Attempts whose "shown" was already sent from this tab (survives re-renders and StrictMode remounts). */
const shownSent = new Set<string>();

function attemptOf(r: Reminder, attemptId: string): Attempt | undefined {
  return r.attempts?.find((a) => a.id === attemptId);
}

const ACK_LANG_KEY = "heed.ackLang";

export default function Incoming() {
  const navigate = useNavigate();
  const live = useLive();
  const auth = useAuth();
  const ringtone: RingtoneSettings = auth.user?.ringtone ?? DEFAULT_RINGTONE;

  const [session, setSession] = useState<Session | null>(live.incoming?.current ?? null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());

  // Adopt the server's current item when we have none yet; afterwards follow updates to the same attempt.
  useEffect(() => {
    const cur = live.incoming?.current;
    if (!session && cur && !result) setSession(cur);
    else if (session && cur && cur.attempt.id === session.attempt.id) setSession(cur);
  }, [live.incoming, session, result]);

  // Server-side outcomes (e.g. the 45 s timeout) arrive over SSE: reflect them.
  useEffect(() => {
    if (!session || result) return;
    let cancelled = false;
    api<{ reminder: Reminder }>(`/reminders/${session.reminder.id}`)
      .then(({ reminder }) => {
        if (cancelled) return;
        const a = attemptOf(reminder, session.attempt.id);
        if (!a) return;
        if (a.outcome === "Missed") setResult("missed");
        else if (a.outcome === "Heeded") setResult("heeded");
        else if (a.outcome === "Ignored") setResult("ignored");
        else if (a.outcome === "Interrupted") setResult("ended");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // Re-check whenever the server reports any change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live.version]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  /** Calls an attempt action and adopts the server's state from the response. */
  const act = useCallback(
    async (action: string, opts: { keepalive?: boolean } = {}) => {
      if (!session) return null;
      try {
        const res = await (opts.keepalive
          ? fetch(`/api/attempts/${session.attempt.id}/${action}`, { method: "POST", keepalive: true, credentials: "same-origin" }).then(async (r) => {
              const body = await r.json();
              if (!r.ok) throw new ApiError(r.status, body.error, body.message, body);
              return body as { reminder: Reminder };
            })
          : api<{ reminder: Reminder }>(`/attempts/${session.attempt.id}/${action}`, { method: "POST" }));
        const a = attemptOf(res.reminder, session.attempt.id);
        if (a) {
          const next = { reminder: res.reminder, attempt: a };
          if (action === "accept") morph(() => setSession(next));
          else setSession(next);
        }
        return res.reminder;
      } catch (e) {
        setError(e instanceof Error ? e.message : t("common.somethingWrong"));
        return null;
      }
    },
    [session],
  );

  const attempt = session?.attempt;
  const reminder = session?.reminder;
  const answered = !!attempt?.answeredAt;
  const completed = !!attempt?.playbackCompletedAt;
  const open = attempt ? attempt.closedAt === null : false;
  const ringing = !!attempt && !answered && open && !result;
  const remaining = attempt ? ringRemainingMs(attempt.shownAt, live.incoming?.ringTimeoutMs ?? 45_000, serverNowFrom(now, live.offsetMs)) : 0;

  /* ---------------- shown: exactly once per attempt ---------------- */
  useEffect(() => {
    if (!attempt || attempt.shownAt || !open || shownSent.has(attempt.id)) return;
    shownSent.add(attempt.id);
    void act("shown").then((r) => {
      if (!r) shownSent.delete(attempt.id); // allow a retry if it failed
    });
  }, [attempt, open, act]);

  /* ---------------- ringtone, vibration, visual pulse ---------------- */
  const ringer = useRef(new Ringer());
  const [soundBlocked, setSoundBlocked] = useState(false);
  const stopRing = useCallback(() => {
    ringer.current.stop();
    if ("vibrate" in navigator) navigator.vibrate(0);
  }, []);

  useEffect(() => {
    if (!ringing || remaining <= 0) return;
    let vib: number | null = null;
    void ringer.current.start(ringtone).then((ok) => {
      setSoundBlocked(!ok);
      if (!ok && "vibrate" in navigator) {
        const pattern = vibratePattern(ringtone);
        const len = pattern.reduce((x, y) => x + y, 0);
        navigator.vibrate(pattern);
        vib = window.setInterval(() => navigator.vibrate(pattern), len);
      }
    });
    return () => {
      if (vib !== null) window.clearInterval(vib);
      stopRing();
    };
    // Restart only when ringing starts/stops or the settings change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ringing, remaining <= 0, ringtone.preset, ringtone.pitch, ringtone.speed, ringtone.pattern, ringtone.volume]);

  // Time is up on the server's clock: stop ringing and show Missed (the server marks it).
  useEffect(() => {
    if (ringing && attempt?.shownAt && remaining <= 0) {
      stopRing();
      setResult("missed");
    }
  }, [ringing, attempt?.shownAt, remaining, stopRing]);

  /* ---------------- leaving mid-playback = Interrupted ---------------- */
  const liveRef = useRef({ answered, open, result, attemptId: attempt?.id });
  liveRef.current = { answered, open, result, attemptId: attempt?.id };
  useEffect(() => {
    const onHide = () => {
      const s = liveRef.current;
      if (s.attemptId && s.answered && s.open && !s.result) navigator.sendBeacon(`/api/attempts/${s.attemptId}/interrupt`);
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Leaving the screen inside the app (back button etc.). Deferred so a StrictMode remount does not count.
      window.setTimeout(() => {
        const s = liveRef.current;
        if (!mounted.current && s.attemptId && s.answered && s.open && !s.result) {
          void fetch(`/api/attempts/${s.attemptId}/interrupt`, { method: "POST", keepalive: true, credentials: "same-origin" });
        }
      }, 0);
    };
  }, []);

  /* ---------------- voice acknowledgement ---------------- */
  const [ackLang, setAckLang] = useState<SpeechLang>(() => (localStorage.getItem(ACK_LANG_KEY) as SpeechLang) || "en-IN");
  const [ackState, setAckState] = useState<"idle" | "listening" | "heard" | "unavailable">("idle");
  const [ackMessage, setAckMessage] = useState<string | null>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const ackSession = useRef<SpeechSession | null>(null);
  const audioPlayingRef = useRef(false);
  audioPlayingRef.current = audioPlaying;
  const ackTries = useRef(0);
  const undoTimer = useRef<number | null>(null);

  const stopAck = useCallback(() => {
    ackSession.current?.abort();
    ackSession.current = null;
  }, []);

  const markHeeded = useCallback(async () => {
    stopAck();
    setBusy(true);
    const r = await act("heeded");
    setBusy(false);
    if (r?.status === "Heeded") setResult("heeded");
  }, [act, stopAck]);

  const listenForAck = useCallback(() => {
    if (ackSession.current || result) return;
    const ctor = getRecognitionCtor();
    if (!ctor) {
      setAckState("unavailable");
      setAckMessage(t("in.voiceUnavailable"));
      return;
    }
    setAckMessage(null);
    let matched = false;
    const s = new SpeechSession(ctor, ackLang, {
      onTranscript: (text) => {
        const m = matchAck(text);
        if (m && !matched) {
          matched = true;
          setHeard(m);
          setAckState("heard");
          s.abort();
          // A one-second undo window, then it counts.
          undoTimer.current = window.setTimeout(() => {
            undoTimer.current = null;
            void markHeeded();
          }, UNDO_WINDOW_MS);
        }
      },
      onError: (kind, message) => {
        if (kind === "no_speech" || kind === "aborted") return;
        // The speech messages end with a typing hint meant for New Reminder; here the fallback is the Heeded button.
        const base = message.replace(/,? or type instead\.?$/i, ".").replace(/ Or type instead\.$/, "").replace(/\.\.$/, ".");
        setAckMessage(`${base} ${t("in.voiceError")}`);
      },
      onEnd: () => {
        ackSession.current = null;
        if (matched) return;
        // Keep listening a few times while the screen waits for an answer.
        if (ackTries.current < 3 && !audioPlayingRef.current) {
          ackTries.current += 1;
          window.setTimeout(() => listenForAck(), 300);
        } else {
          setAckState("idle");
        }
      },
    });
    ackSession.current = s;
    if (s.start()) setAckState("listening");
  }, [ackLang, markHeeded, result]);

  function undo() {
    if (undoTimer.current !== null) window.clearTimeout(undoTimer.current);
    undoTimer.current = null;
    setHeard(null);
    setAckState("idle");
  }

  useEffect(
    () => () => {
      stopAck();
      if (undoTimer.current !== null) window.clearTimeout(undoTimer.current);
    },
    [stopAck],
  );

  /* ---------------- actions ---------------- */
  async function accept() {
    stopRing(); // stop immediately, before the network
    setBusy(true);
    await act("accept");
    setBusy(false);
  }

  async function notNow() {
    stopRing();
    stopAck();
    setBusy(true);
    const r = await act("dismiss");
    setBusy(false);
    if (r?.status === "Ignored") setResult("ignored");
  }

  async function endSession() {
    stopAck();
    setBusy(true);
    await act("interrupt");
    setBusy(false);
    setResult("ended");
  }

  async function leave() {
    stopAck();
    if (answered && open) await act("interrupt");
    navigate("/pending");
  }

  /* ---------------- render ---------------- */
  const senderName = reminder?.sender.displayName ?? t("common.someone");

  if (result) {
    const views: Record<Result, { title: string; body: string; tone: string }> = {
      heeded: { title: t("in.resultHeeded"), body: t("in.resultHeededBody", { name: senderName }), tone: "text-sage-ink" },
      ignored: { title: t("common.notNow"), body: t("in.resultIgnoredBody", { name: senderName }), tone: "text-muted" },
      missed: { title: t("in.resultMissed"), body: t("in.resultMissedBody", { name: senderName }), tone: "text-orange-dark" },
      ended: { title: t("in.resultEnded"), body: t("in.resultEndedBody"), tone: "text-orange-dark" },
    };
    const v = views[result];
    return (
      <main className="incoming-screen flex flex-1 flex-col items-center px-6 pb-8 pt-20 text-center">
        {result === "heeded" ? (
          <div className="pop-in flex h-24 w-24 items-center justify-center rounded-full bg-success text-white">
            <Check className="tick-draw h-14 w-14" strokeWidth={3} aria-hidden="true" />
          </div>
        ) : (
          <CheckCircle2 className={`h-20 w-20 ${v.tone}`} />
        )}
        <h1 className="rise-in mt-6 text-3xl font-extrabold">{v.title}</h1>
        <p className="rise-in-2 mt-3 text-lg">{v.body}</p>
        {result === "heeded" && <p className="mt-2 max-w-xs text-sm text-muted">{t("in.resultHeededNote")}</p>}
        <div className="flex-1" />
        <Button className="mt-10 w-full" onClick={() => navigate("/home", { replace: true })}>
          {t("common.done")}
        </Button>
        {result !== "heeded" && (
          <Button variant="ghost" className="mt-2 w-full" onClick={() => navigate("/pending", { replace: true })}>
            {t("in.openPending")}
          </Button>
        )}
      </main>
    );
  }

  if (!session || !reminder || !attempt) {
    return (
      <main className="incoming-screen flex flex-1 flex-col items-center justify-center px-6 text-center">
        <Phone className="h-10 w-10 text-muted" />
        <h1 className="mt-4 text-xl font-bold">{t("in.nothing")}</h1>
        <p className="mt-2 text-sm text-muted">{t("in.nothingBody")}</p>
        <Button className="mt-6" onClick={() => navigate("/home")}>
          {t("common.home")}
        </Button>
      </main>
    );
  }

  if (ringing) {
    return (
      <main className="incoming-screen incoming-enter flex flex-1 flex-col items-center px-6 pb-10 pt-14 text-center">
        <div className="ring-pulse rounded-full" style={{ viewTransitionName: "sender-avatar" }}>
          <Avatar name={senderName} size={112} />
        </div>
        <h1 className="mt-6 text-3xl font-extrabold">{senderName}</h1>
        <p className="mt-1 text-muted">{t("in.scheduledVoice")}</p>
        <p className="mt-4 text-lg font-semibold">{reminderTitle(reminder.title)}</p>
        <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-surface px-4 py-1.5 text-sm">
          <Volume2 className="h-4 w-4" /> {t("in.message", { length: mmss(reminder.durationMs) })}
        </p>
        <p className="mt-6 font-mono text-xl font-semibold" aria-live="polite">
          {t("in.ringing")} <span key={formatRing(remaining)} className="tick-in tabular-nums">{formatRing(remaining)}</span>
        </p>
        {soundBlocked && (
          <button
            type="button"
            onClick={() => void ringer.current.start(ringtone).then((ok) => setSoundBlocked(!ok))}
            className="mt-3 rounded-full bg-peach px-4 py-1.5 text-sm font-semibold text-orange-dark"
          >
            {t("in.soundOff")}
          </button>
        )}
        {error && (
          <div className="mt-4 w-full">
            <ErrorNote>{error}</ErrorNote>
          </div>
        )}
        <div className="flex-1" />
        <div className="mt-10 flex w-full items-start justify-around">
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => void notNow()}
              disabled={busy}
              className="flex h-16 w-16 items-center justify-center rounded-full border border-line bg-surface"
              aria-label={t("common.notNow")}
            >
              <X className="h-7 w-7" />
            </button>
            <span className="text-sm font-semibold">{t("common.notNow")}</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => void accept()}
              disabled={busy}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-orange text-white shadow-lg"
              aria-label={t("in.accept")}
            >
              <Phone className="h-7 w-7" fill="currentColor" />
            </button>
            <span className="text-sm font-semibold">{t("in.accept")}</span>
          </div>
        </div>
      </main>
    );
  }

  // Accepted: playback, then acknowledgement.
  return (
    <main className="incoming-screen flex flex-1 flex-col px-6 pb-8 pt-6">
      <header className="flex items-center gap-3">
        <button type="button" onClick={() => void leave()} className="-ms-2 rounded-full p-2 hover:bg-peach/40" aria-label={t("in.leave")}>
          <ChevronLeft className="h-6 w-6 rtl:rotate-180" />
        </button>
        <span className="rounded-full" style={{ viewTransitionName: "sender-avatar" }}>
          <Avatar name={senderName} size={40} />
        </span>
        <div>
          <p className="font-bold leading-tight">{senderName}</p>
          <p className="text-xs text-muted">{t("new.defaultTitle")}</p>
        </div>
      </header>
      <p className="mt-5 rounded-full bg-surface px-4 py-2 text-center font-semibold">{reminderTitle(reminder.title)}</p>

      <div className="mt-6 rounded-3xl border border-line bg-surface p-5">
        <Player
          key={attempt.id}
          src={audioUrl(reminder.id)}
          durationMs={reminder.durationMs}
          requireFullListen={!completed}
          autoPlay
          onPlayingChange={(p) => {
            setAudioPlaying(p);
            if (p) stopAck(); // the mic must never hear the reminder itself
          }}
          onFullListen={() => {
            void act("playback-complete").then(() => {
              ackTries.current = 0;
              listenForAck();
            });
          }}
          onEnded={() => {
            if (completed && ackState !== "heard") {
              ackTries.current = 0;
              listenForAck();
            }
          }}
          errorActions={
            <button type="button" onClick={() => void endSession()} className="rounded-full border border-danger/30 bg-surface px-4 py-2 text-sm font-semibold text-danger-ink">
              {t("in.endSession")}
            </button>
          }
        />
      </div>

      {completed && (
        <div className="mt-5 rounded-2xl bg-peach/60 p-4">
          {ackState === "heard" && heard ? (
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-2 font-semibold text-sage-ink">
                <Check className="h-5 w-5" /> {t("in.heard", { words: heard })}
              </p>
              <button type="button" onClick={undo} className="inline-flex items-center gap-1 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold">
                <Undo2 className="h-4 w-4" /> {t("in.undo")}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  ackTries.current = 0;
                  listenForAck();
                }}
                disabled={ackState === "listening" || audioPlaying}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${ackState === "listening" ? "ring-pulse bg-orange text-white" : "bg-surface text-orange"}`}
                aria-label={t("in.sayHeededLabel")}
              >
                <Mic className="h-5 w-5" />
              </button>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{t("in.sayHeeded")}</p>
                <p className="text-xs text-muted">
                  {ackState === "listening" ? t("in.listening") : audioPlaying ? t("in.paused") : t("in.tapMic")}
                </p>
              </div>
              <div className="flex gap-1">
                {(
                  [
                    ["en-IN", "EN"],
                    ["hi-IN", "हि"],
                  ] as [SpeechLang, string][]
                ).map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setAckLang(code);
                      localStorage.setItem(ACK_LANG_KEY, code);
                      stopAck();
                    }}
                    aria-pressed={ackLang === code}
                    className={`rounded-full px-2 py-1 text-xs font-semibold ${ackLang === code ? "bg-charcoal text-ivory" : "bg-surface"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {ackMessage && <p className="mt-2 text-xs text-muted">{ackMessage}</p>}
        </div>
      )}

      {error && (
        <div className="mt-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      <div className="flex-1" />
      <div className="mt-8 grid grid-cols-2 gap-3">
        <Button variant="outline" onClick={() => void notNow()} disabled={!completed || busy}>
          {t("common.notNow")}
        </Button>
        <Button onClick={() => void markHeeded()} disabled={!completed || busy} icon={<Check className="h-5 w-5" />} className={completed ? "bg-success hover:bg-success" : ""}>
          Heeded
        </Button>
      </div>
      {!completed && <p className="mt-2 text-center text-xs text-muted">{t("err.not_listened")}</p>}
    </main>
  );
}
