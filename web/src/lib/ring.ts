/**
 * Ring countdown. The server decides: shownAt and the timeout come from it,
 * and `offsetMs` (local clock minus server clock) turns the local time into
 * the server's. Nothing here relies on the local clock being right.
 */
export function serverNowFrom(localNow: number, offsetMs: number): number {
  return localNow - offsetMs;
}

/** Milliseconds left before the server marks Missed. A not-yet-shown ring has the full time. */
export function ringRemainingMs(shownAt: number | null, ringTimeoutMs: number, serverNow: number): number {
  if (shownAt === null) return ringTimeoutMs;
  return Math.max(0, shownAt + ringTimeoutMs - serverNow);
}

/** 44_200 -> "00:45" (rounds up so it never shows 00:00 while still ringing). */
export function formatRing(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
