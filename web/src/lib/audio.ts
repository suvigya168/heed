/**
 * One shared AudioContext for app sounds. Browsers only allow sound after the
 * user has tapped the page, so the first tap anywhere unlocks it; until then
 * the incoming screen falls back to vibration and a visual pulse.
 */
let ctx: AudioContext | null = null;

export function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined" || !("AudioContext" in window)) return null;
  if (!ctx) {
    try {
      ctx = new AudioContext();
    } catch {
      return null;
    }
  }
  return ctx;
}

/** Tries to start audio. Resolves true only if sound can actually play now. */
export async function unlockAudio(): Promise<boolean> {
  const c = getAudioContext();
  if (!c) return false;
  if (c.state === "running") return true;
  try {
    await Promise.race([c.resume(), new Promise((r) => setTimeout(r, 300))]);
  } catch {
    /* blocked */
  }
  // Re-read after the await (state may have changed).
  return (c.state as AudioContextState) === "running";
}

export function audioRunning(): boolean {
  return ctx?.state === "running";
}

/** Unlock on the first user gesture, once. */
export function installAudioUnlock(): void {
  if (typeof window === "undefined") return;
  const handler = () => {
    void unlockAudio().then((ok) => {
      if (ok) {
        window.removeEventListener("pointerdown", handler, true);
        window.removeEventListener("keydown", handler, true);
      }
    });
  };
  window.addEventListener("pointerdown", handler, true);
  window.addEventListener("keydown", handler, true);
}
