import { Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, type SelfUser } from "../api/client";
import Button from "../components/Button";
import { BackHeader, ErrorNote } from "../components/ui";
import { DEFAULT_RINGTONE, PRESETS, previewRingtone, type RingtoneSettings as Settings } from "../lib/ringtone";
import { useAuth } from "../state/auth";

function Slider(props: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
  onCommit: () => void;
}) {
  return (
    <label htmlFor={props.id} className="block">
      <span className="flex justify-between text-sm font-semibold">
        <span>{props.label}</span>
        <span className="text-muted">{props.display}</span>
      </span>
      <input
        id={props.id}
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
        onPointerUp={props.onCommit}
        onKeyUp={props.onCommit}
        className="mt-1 w-full accent-orange"
      />
    </label>
  );
}

/** Pick a ringtone. Saved on the account, so it follows the user to every device. */
export default function RingtoneSettings() {
  const auth = useAuth();
  const saved = auth.user?.ringtone ?? DEFAULT_RINGTONE;
  const [s, setS] = useState<Settings>(saved);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const latest = useRef(s);
  latest.current = s;

  useEffect(() => setS(saved), [saved]);

  async function preview(next: Settings = latest.current) {
    const ok = await previewRingtone(next);
    setBlocked(!ok);
  }

  function change(patch: Partial<Settings>, playNow = false) {
    const next = { ...latest.current, ...patch };
    setS(next);
    setStatus(null);
    if (playNow) void preview(next);
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ user: SelfUser }>("/me", { method: "PATCH", body: { ringtone: s } });
      auth.setSignedIn(res.user, false);
      setStatus("Saved to your account. It will ring like this on every device you sign in to.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  const dirty = JSON.stringify(s) !== JSON.stringify(saved);

  return (
    <main className="flex flex-1 flex-col px-6 pb-8 pt-6">
      <BackHeader title="Ringtone" to="/settings" />
      <p className="mt-3 text-sm text-muted">Made in your browser, no audio files. Each change plays a short preview.</p>

      <h2 className="mt-6 mb-2 text-sm font-bold uppercase tracking-wide text-muted">Sound</h2>
      <div className="grid grid-cols-3 gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => change({ preset: p.id }, true)}
            aria-pressed={s.preset === p.id}
            className={`rounded-2xl border px-3 py-3 font-semibold ${s.preset === p.id ? "border-orange bg-peach text-orange-dark" : "border-line bg-surface"}`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="mt-6 space-y-5 rounded-3xl border border-line bg-surface p-5">
        <Slider id="rt-pitch" label="Pitch" value={s.pitch} min={-6} max={6} step={1} display={s.pitch === 0 ? "Normal" : `${s.pitch > 0 ? "+" : ""}${s.pitch}`} onChange={(v) => change({ pitch: v })} onCommit={() => void preview()} />
        <Slider id="rt-speed" label="Speed" value={s.speed} min={0.5} max={2} step={0.25} display={`${s.speed}x`} onChange={(v) => change({ speed: v })} onCommit={() => void preview()} />
        <Slider id="rt-pattern" label="Rings before a pause" value={s.pattern} min={1} max={4} step={1} display={String(s.pattern)} onChange={(v) => change({ pattern: v })} onCommit={() => void preview()} />
        <Slider id="rt-volume" label="Volume" value={s.volume} min={0} max={1} step={0.1} display={`${Math.round(s.volume * 100)}%`} onChange={(v) => change({ volume: v })} onCommit={() => void preview()} />
        <Button variant="outline" className="w-full" onClick={() => void preview()} icon={<Play className="h-4 w-4" />}>
          Play preview
        </Button>
        {blocked && <p className="text-sm text-orange-dark">Sound is blocked by the browser. Tap anywhere on the page, then try again.</p>}
      </div>

      <div className="mt-4 space-y-2">
        {error && <ErrorNote>{error}</ErrorNote>}
        {status && (
          <p className="text-sm text-sage-ink" role="status">
            {status}
          </p>
        )}
      </div>

      <div className="flex-1" />
      <div className="mt-8 grid grid-cols-2 gap-3">
        <Button variant="ghost" onClick={() => change(DEFAULT_RINGTONE, true)} disabled={JSON.stringify(s) === JSON.stringify(DEFAULT_RINGTONE)}>
          Reset
        </Button>
        <Button onClick={() => void save()} disabled={busy || !dirty}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </div>
    </main>
  );
}
