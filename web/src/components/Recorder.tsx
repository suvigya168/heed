import { Mic, RotateCcw, Square, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import Button from "./Button";
import Player from "./Player";
import { ErrorNote } from "./ui";
import { MAX_RECORDING_MS, useRecorder, type Recording } from "../lib/recorder";
import { mmss } from "../lib/format";

function Bars({ active }: { active: boolean }) {
  const heights = [10, 18, 28, 16, 34, 22, 40, 26, 14, 30, 20, 36, 12, 24, 18];
  return (
    <div className="flex h-12 items-center justify-center gap-1" aria-hidden="true">
      {heights.map((h, i) => (
        <span
          key={i}
          className={`w-1.5 rounded-full ${active ? "rec-bar bg-orange" : "bg-peach"}`}
          style={{ height: h, animationDelay: `${(i % 5) * 90}ms` }}
        />
      ))}
    </div>
  );
}

/**
 * Record step: live timer, 1 s minimum, 2 min maximum (auto-stop), preview,
 * re-record and discard. `onChange` receives the finished recording, or null
 * when it is discarded or being re-recorded.
 */
export default function Recorder({ onChange }: { onChange?: (r: Recording | null) => void }) {
  const rec = useRecorder();
  const { state, recording, error } = rec;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    onChangeRef.current?.(recording);
  }, [recording]);

  return (
    <div className="rounded-3xl border border-line bg-surface p-5">
      {state === "recorded" && recording ? (
        <div>
          <p className="mb-3 text-sm font-semibold">Preview your message</p>
          <Player src={recording.url} durationMs={recording.durationMs} requireFullListen={false} />
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Button variant="outline" onClick={() => void rec.start()} icon={<RotateCcw className="h-5 w-5" />}>
              Re-record
            </Button>
            <Button variant="ghost" className="text-danger-ink" onClick={rec.discard} icon={<Trash2 className="h-5 w-5" />}>
              Discard
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center">
          <Bars active={state === "recording"} />
          <p className="mt-3 font-mono text-2xl font-semibold" aria-live="polite">
            {mmss(rec.elapsedMs)} <span className="text-muted">/ {mmss(MAX_RECORDING_MS)}</span>
          </p>
          <button
            type="button"
            onClick={() => (state === "recording" ? rec.stop() : void rec.start())}
            disabled={state === "requesting"}
            className={`mt-4 flex h-20 w-20 items-center justify-center rounded-full text-white shadow-lg ${
              state === "recording" ? "bg-accent" : "bg-orange"
            } disabled:opacity-60`}
            aria-label={state === "recording" ? "Stop recording" : "Start recording"}
          >
            {state === "recording" ? <Square className="h-8 w-8" fill="currentColor" /> : <Mic className="h-9 w-9" />}
          </button>
          <p className="mt-3 text-center text-sm text-muted">
            {state === "requesting"
              ? "Waiting for microphone permission…"
              : state === "recording"
                ? "Recording… tap to stop."
                : "Tap to record your message (1 second to 2 minutes)."}
          </p>
        </div>
      )}
      {error && (
        <div className="mt-4">
          <ErrorNote>{error.message}</ErrorNote>
        </div>
      )}
    </div>
  );
}
