import { Lock, Pause, Play, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { mmss } from "../lib/format";
import { ErrorNote } from "./ui";

export const SPEEDS = [1, 1.25, 1.5, 2] as const;
const SPEED_KEY = "heed.playbackRate";

function loadSpeed(): number {
  const v = Number(localStorage.getItem(SPEED_KEY));
  return (SPEEDS as readonly number[]).includes(v) ? v : 1;
}

type LoadState = "checking" | "ready" | "error";

/**
 * Plays one recording. With `requireFullListen`, seeking and Replay stay locked
 * until the first complete playback; `onFullListen` fires once at that moment.
 * The player only plays audio. It never changes any status on its own.
 */
export default function Player(props: {
  src: string;
  durationMs: number;
  requireFullListen: boolean;
  onFullListen?: () => void;
  /** Start playing as soon as the recording is ready (used right after Accept). */
  autoPlay?: boolean;
  /** Fires on every play/pause, so voice acknowledgement never listens while audio plays. */
  onPlayingChange?: (playing: boolean) => void;
  /** Fires every time playback reaches the end (first listen and replays). */
  onEnded?: () => void;
  /** Extra buttons shown with a playback error (e.g. End session). */
  errorActions?: ReactNode;
}) {
  const { src, durationMs, requireFullListen } = props;
  const onPlayingChange = useRef(props.onPlayingChange);
  onPlayingChange.current = props.onPlayingChange;
  const onEndedRef = useRef(props.onEnded);
  onEndedRef.current = props.onEnded;
  const autoPlayed = useRef(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [load, setLoad] = useState<LoadState>("checking");
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [completed, setCompleted] = useState(!requireFullListen);
  const [speed, setSpeed] = useState(loadSpeed);
  const maxReached = useRef(0);
  const onFullListen = useRef(props.onFullListen);
  onFullListen.current = props.onFullListen;
  const locked = !completed;
  const durationSec = durationMs / 1000;

  // Before playback, check the recording exists (server audio only; blob URLs are local).
  const verify = useCallback(async () => {
    setLoad("checking");
    setError(null);
    if (!src.startsWith("/api/")) {
      setLoad("ready");
      return;
    }
    try {
      const res = await fetch(src, { headers: { Range: "bytes=0-0" }, credentials: "same-origin" });
      if (res.status === 404) throw new Error("This recording is missing. It may have been deleted.");
      if (!res.ok) throw new Error("Could not load the recording.");
      await res.body?.cancel();
      setLoad("ready");
    } catch (e) {
      setError(e instanceof TypeError ? "Cannot reach Heed. Check your connection." : (e as Error).message);
      setLoad("error");
    }
  }, [src]);

  useEffect(() => {
    void verify();
  }, [verify]);

  useEffect(() => {
    if (audio.current) audio.current.playbackRate = speed;
  }, [speed, load]);

  function chooseSpeed(v: number) {
    setSpeed(v);
    localStorage.setItem(SPEED_KEY, String(v));
  }

  async function toggle() {
    const el = audio.current;
    if (!el) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    setError(null);
    try {
      el.playbackRate = speed;
      await el.play();
    } catch (e) {
      const name = (e as DOMException)?.name;
      setError(
        name === "NotSupportedError"
          ? "This recording cannot be played in this browser."
          : name === "NotAllowedError"
            ? "Playback was blocked. Tap play again."
            : "Playback could not start.",
      );
    }
  }

  function replay() {
    const el = audio.current;
    if (!el || locked) return;
    el.currentTime = 0;
    void toggle();
  }

  async function retry() {
    await verify();
    audio.current?.load();
  }

  return (
    <div>
      {load === "ready" && (
        <audio
          ref={audio}
          src={src}
          preload="auto"
          onPlay={() => {
            setPlaying(true);
            onPlayingChange.current?.(true);
          }}
          onPause={() => {
            setPlaying(false);
            onPlayingChange.current?.(false);
          }}
          onCanPlay={() => {
            if (props.autoPlay && !autoPlayed.current) {
              autoPlayed.current = true;
              void toggle();
            }
          }}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            maxReached.current = Math.max(maxReached.current, t);
            setCurrent(t);
          }}
          // Seeking is locked: snap any jump ahead back to the furthest point heard.
          onSeeking={(e) => {
            const el = e.currentTarget;
            if (locked && el.currentTime > maxReached.current + 0.5) el.currentTime = maxReached.current;
          }}
          onEnded={() => {
            setPlaying(false);
            setCurrent(durationSec);
            onPlayingChange.current?.(false);
            if (!completed) {
              setCompleted(true);
              onFullListen.current?.();
            }
            onEndedRef.current?.();
          }}
          onError={() => {
            setPlaying(false);
            setError("This recording could not be played. It may be damaged or in a format this browser does not support.");
          }}
        />
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void toggle()}
          disabled={load !== "ready"}
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-orange text-white disabled:opacity-50"
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? <Pause className="h-6 w-6" fill="currentColor" /> : <Play className="ml-0.5 h-6 w-6" fill="currentColor" />}
        </button>
        <div className="min-w-0 flex-1">
          <input
            type="range"
            min={0}
            max={durationSec}
            step={0.1}
            value={Math.min(current, durationSec)}
            disabled={locked || load !== "ready"}
            onChange={(e) => {
              if (audio.current && !locked) audio.current.currentTime = Number(e.target.value);
            }}
            className="w-full accent-orange disabled:cursor-not-allowed"
            aria-label={locked ? "Progress (seeking locked until you listen to the end)" : "Seek"}
          />
          <div className="flex justify-between font-mono text-xs text-muted">
            <span>{mmss(Math.min(current, durationSec) * 1000)}</span>
            <span>{mmss(durationMs)}</span>
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={replay}
          disabled={locked || load !== "ready"}
          className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold hover:bg-peach/40 disabled:text-muted"
        >
          <RotateCcw className="h-4 w-4" /> Replay
        </button>
        <div className="flex gap-1" role="group" aria-label="Playback speed">
          {SPEEDS.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => chooseSpeed(v)}
              aria-pressed={speed === v}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${speed === v ? "bg-charcoal text-ivory" : "bg-peach/60 text-charcoal"}`}
            >
              {v}x
            </button>
          ))}
        </div>
      </div>

      {requireFullListen && (
        <p className={`mt-3 flex items-center gap-1.5 text-sm ${locked ? "text-muted" : "text-sage-ink"}`} role="status">
          {locked ? (
            <>
              <Lock className="h-4 w-4" /> Listen till the end to acknowledge.
            </>
          ) : (
            "Listened to the end."
          )}
        </p>
      )}

      {load === "checking" && <p className="mt-3 text-sm text-muted">Loading recording…</p>}
      {error && (
        <div className="mt-3 space-y-2">
          <ErrorNote>{error}</ErrorNote>
          <div className="flex gap-2">
            <button type="button" onClick={() => void retry()} className="rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold">
              Try again
            </button>
            {props.errorActions}
          </div>
        </div>
      )}
    </div>
  );
}
