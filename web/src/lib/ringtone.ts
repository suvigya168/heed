import { getAudioContext, unlockAudio } from "./audio";

/**
 * Ringtones synthesised with Web Audio: no audio files, nothing copyrighted.
 * A "ring" is one preset motif; a cycle is `pattern` rings, then a pause.
 */
export type Preset = "chime" | "bell" | "pulse";

export interface RingtoneSettings {
  preset: Preset;
  /** Semitones, -6..6 */
  pitch: number;
  /** 0.5..2 (higher = faster) */
  speed: number;
  /** Rings before the pause, 1..4 */
  pattern: number;
  /** 0..1 */
  volume: number;
}

export const DEFAULT_RINGTONE: RingtoneSettings = { preset: "chime", pitch: 0, speed: 1, pattern: 2, volume: 0.8 };

export const PRESETS: { id: Preset; label: string }[] = [
  { id: "chime", label: "Chime" },
  { id: "bell", label: "Bell" },
  { id: "pulse", label: "Pulse" },
];

function tone(c: AudioContext, out: AudioNode, opts: { freq: number; start: number; dur: number; type?: OscillatorType; gain: number; attack?: number }) {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.value = opts.freq;
  const a = opts.attack ?? 0.01;
  g.gain.setValueAtTime(0.0001, opts.start);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.gain), opts.start + a);
  g.gain.exponentialRampToValueAtTime(0.0001, opts.start + opts.dur);
  osc.connect(g).connect(out);
  osc.start(opts.start);
  osc.stop(opts.start + opts.dur + 0.05);
}

/** Schedules one ring at time t; returns its length in seconds. */
function ring(c: AudioContext, out: AudioNode, s: RingtoneSettings, t: number): number {
  const k = Math.pow(2, s.pitch / 12);
  const sp = 1 / s.speed;
  switch (s.preset) {
    case "chime": {
      // Two soft notes, like a doorbell: E5 then C5.
      tone(c, out, { freq: 659.25 * k, start: t, dur: 0.6 * sp, gain: 0.5 });
      tone(c, out, { freq: 523.25 * k, start: t + 0.28 * sp, dur: 0.9 * sp, gain: 0.5 });
      return 0.75 * sp;
    }
    case "bell": {
      // A struck bell: fundamental plus inharmonic partials with a long decay.
      const f = 440 * k;
      for (const [ratio, g] of [
        [1, 0.45],
        [2.0, 0.2],
        [2.76, 0.15],
        [5.4, 0.06],
      ] as const) {
        tone(c, out, { freq: f * ratio, start: t, dur: 1.4 * sp, gain: g, attack: 0.005 });
      }
      return 0.9 * sp;
    }
    case "pulse": {
      // Three quick, bright beeps.
      for (let i = 0; i < 3; i++) {
        tone(c, out, { freq: 880 * k, start: t + i * 0.16 * sp, dur: 0.11 * sp, type: "triangle", gain: 0.45, attack: 0.005 });
      }
      return 0.5 * sp;
    }
  }
}

/** Schedules one cycle (pattern rings + pause) and returns its length in seconds. */
function cycle(c: AudioContext, out: AudioNode, s: RingtoneSettings, t: number): number {
  let at = t;
  for (let i = 0; i < s.pattern; i++) at += ring(c, out, s, at) + 0.15 / s.speed;
  return at - t + 1.2 / s.speed;
}

/**
 * Plays the ringtone in a loop until stop(). start() resolves false when the
 * browser blocks sound (no tap yet), so callers can fall back to vibration.
 */
export class Ringer {
  private master: GainNode | null = null;
  private timer: number | null = null;
  private stopped = true;

  async start(s: RingtoneSettings): Promise<boolean> {
    this.stop();
    const c = getAudioContext();
    if (!c || !(await unlockAudio())) return false;
    this.stopped = false;
    const master = c.createGain();
    master.gain.value = s.volume;
    master.connect(c.destination);
    this.master = master;
    let next = c.currentTime + 0.05;
    const schedule = () => {
      if (this.stopped) return;
      // Keep about 2 seconds scheduled ahead.
      while (next < c.currentTime + 2) next += cycle(c, master, s, next);
      this.timer = window.setTimeout(schedule, 500);
    };
    schedule();
    return true;
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    if (this.master) {
      const c = getAudioContext();
      try {
        // Fade out quickly instead of clicking.
        if (c) this.master.gain.setTargetAtTime(0, c.currentTime, 0.02);
        const m = this.master;
        window.setTimeout(() => m.disconnect(), 150);
      } catch {
        /* already gone */
      }
    }
    this.master = null;
  }
}

/** Plays one cycle as a preview. Resolves false if sound is blocked. */
export async function previewRingtone(s: RingtoneSettings): Promise<boolean> {
  const c = getAudioContext();
  if (!c || !(await unlockAudio())) return false;
  const master = c.createGain();
  master.gain.value = s.volume;
  master.connect(c.destination);
  const len = cycle(c, master, s, c.currentTime + 0.03);
  window.setTimeout(() => master.disconnect(), (len + 1.5) * 1000);
  return true;
}

/** Vibration pattern matching the ring pattern (Android; ignored elsewhere). */
export function vibratePattern(s: RingtoneSettings): number[] {
  const on = Math.round(400 / s.speed);
  const gap = Math.round(200 / s.speed);
  const out: number[] = [];
  for (let i = 0; i < s.pattern; i++) out.push(on, gap);
  out[out.length - 1] = Math.round(1200 / s.speed);
  return out;
}
