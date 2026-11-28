/**
 * Honest permission helpers. Each returns what the browser actually reported;
 * nothing is assumed to be granted.
 */
export type PermState = "unknown" | "granted" | "denied" | "unsupported" | "error";

export async function queryMicrophone(): Promise<PermState> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return "unsupported";
  try {
    const status = await navigator.permissions?.query({ name: "microphone" as PermissionName });
    if (status?.state === "granted") return "granted";
    if (status?.state === "denied") return "denied";
  } catch {
    // Some browsers cannot query the microphone permission; ask on tap instead.
  }
  return "unknown";
}

export async function requestMicrophone(): Promise<PermState> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return "unsupported";
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    return "granted";
  } catch (err) {
    const name = (err as DOMException)?.name;
    if (name === "NotAllowedError" || name === "SecurityError") return "denied";
    return "error";
  }
}

export function queryNotifications(): PermState {
  if (!("Notification" in window)) return "unsupported";
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  return "unknown";
}

export async function requestNotifications(): Promise<PermState> {
  if (!("Notification" in window)) return "unsupported";
  try {
    const result = await Notification.requestPermission();
    return result === "granted" ? "granted" : result === "denied" ? "denied" : "unknown";
  } catch {
    return "error";
  }
}

const SOUND_KEY = "heed.sound";

export function querySound(): PermState {
  if (!("AudioContext" in window)) return "unsupported";
  return localStorage.getItem(SOUND_KEY) === "on" ? "granted" : "unknown";
}

/**
 * Browsers only allow sound after a tap. Playing a short soft chime from this
 * tap unlocks audio for the page and lets the user hear that sound works.
 */
export async function enableSound(): Promise<PermState> {
  if (!("AudioContext" in window)) return "unsupported";
  try {
    const ctx = new AudioContext();
    await ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 660;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
    osc.onended = () => void ctx.close();
    if (ctx.state !== "running") return "error";
    localStorage.setItem(SOUND_KEY, "on");
    return "granted";
  } catch {
    return "error";
  }
}
