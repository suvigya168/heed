/**
 * In-memory fixed-window rate limiter. Single instance only (fine for the
 * hackathon's one container); counters reset when the server restarts.
 */
export class RateLimiter {
  private windows = new Map<string, { start: number; count: number }>();

  constructor(private now: () => number = Date.now) {}

  /** Records a hit. Returns 0 if allowed, otherwise ms until the window resets. */
  hit(key: string, limit: number, windowMs: number): number {
    const t = this.now();
    const w = this.windows.get(key);
    if (!w || t - w.start >= windowMs) {
      this.windows.set(key, { start: t, count: 1 });
      this.sweep(t, windowMs);
      return 0;
    }
    if (w.count >= limit) return w.start + windowMs - t;
    w.count += 1;
    return 0;
  }

  private sweep(t: number, windowMs: number) {
    if (this.windows.size < 5000) return;
    for (const [k, w] of this.windows) if (t - w.start >= windowMs) this.windows.delete(k);
  }
}
