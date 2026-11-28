import type { Response } from "express";

/**
 * Server-Sent Events fan-out keyed by user. Events go only to the users named
 * by the caller (a reminder's sender and recipient), never broadcast.
 */
export class SseHub {
  private clients = new Map<string, Set<Response>>();
  private seq = 0;

  add(userId: string, res: Response): () => void {
    let set = this.clients.get(userId);
    if (!set) this.clients.set(userId, (set = new Set()));
    set.add(res);
    return () => {
      set!.delete(res);
      if (set!.size === 0) this.clients.delete(userId);
    };
  }

  send(userId: string, event: string, data: unknown): void {
    const set = this.clients.get(userId);
    if (!set) return;
    const frame = `id: ${++this.seq}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of set) {
      try {
        res.write(frame);
      } catch {
        set.delete(res);
      }
    }
  }

  isConnected(userId: string): boolean {
    return (this.clients.get(userId)?.size ?? 0) > 0;
  }

  connections(): number {
    let n = 0;
    for (const s of this.clients.values()) n += s.size;
    return n;
  }

  closeAll(): void {
    for (const set of this.clients.values()) for (const res of set) res.end();
    this.clients.clear();
  }
}
