import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, type Attempt, type Reminder } from "../api/client";
import { useAuth } from "./auth";
import { syncPush } from "../lib/push";

export interface Incoming {
  current: { reminder: Reminder; attempt: Attempt } | null;
  queued: number;
  ringTimeoutMs: number;
  serverNow: number;
}

const FOR_ME = new Set(["Missed", "Interrupted", "Delivered", "Played"]);

interface Live {
  incoming: Incoming | null;
  /** Local clock minus server clock. */
  offsetMs: number;
  /** Increments on every reminder event, so screens can refetch. */
  version: number;
  connected: boolean;
  /** True when signed in and the live connection should be open. */
  active: boolean;
  /** "For me" items in Pending (badge). */
  pendingCount: number;
  refresh(): Promise<void>;
}

const Ctx = createContext<Live | null>(null);

/** Reconcile runs once per page load: a session that was playing before a refresh becomes Interrupted. */
let reconciledThisLoad = false;

/**
 * One SSE connection per tab for the signed-in user. The backend is the
 * source of truth: on every (re)connect "hello" carries the current state,
 * and every event triggers a refetch.
 */
export function LiveProvider({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  const active = state.status === "signedIn" && !state.needsProfile;
  const userId = state.status === "signedIn" ? state.user.id : null;
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const [offsetMs, setOffset] = useState(0);
  const [version, setVersion] = useState(0);
  const [connected, setConnected] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const busy = useRef(false);

  const take = useCallback((inc: Incoming) => {
    setIncoming(inc);
    setOffset(Date.now() - inc.serverNow);
  }, []);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const [inc, recv] = await Promise.all([
        api<Incoming>("/incoming"),
        api<{ reminders: Reminder[] }>("/reminders?role=received"),
      ]);
      take(inc);
      setPendingCount(recv.reminders.filter((r) => FOR_ME.has(r.status)).length);
    } catch {
      /* offline: keep the last state; SSE reconnect will refresh */
    } finally {
      busy.current = false;
    }
  }, [take]);

  useEffect(() => {
    if (!active) {
      setIncoming(null);
      setConnected(false);
      return;
    }
    let es: EventSource | null = null;
    let cancelled = false;
    void syncPush();
    (async () => {
      if (!reconciledThisLoad) {
        reconciledThisLoad = true;
        try {
          take(await api<Incoming>("/incoming?reconcile=1"));
        } catch {
          /* will retry via refresh */
        }
      }
      if (cancelled) return;
      es = new EventSource("/api/events");
      es.onopen = () => setConnected(true);
      es.onerror = () => setConnected(false);
      es.addEventListener("hello", (e) => {
        take(JSON.parse((e as MessageEvent).data) as Incoming);
        setVersion((v) => v + 1);
        void refresh();
      });
      const onChange = () => {
        setVersion((v) => v + 1);
        void refresh();
      };
      es.addEventListener("reminder.due", onChange);
      es.addEventListener("reminder.updated", onChange);
    })();
    return () => {
      cancelled = true;
      es?.close();
    };
  }, [active, userId, take, refresh]);

  const value = useMemo<Live>(
    () => ({ incoming, offsetMs, version, connected, active, pendingCount, refresh }),
    [incoming, offsetMs, version, connected, active, pendingCount, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLive(): Live {
  const v = useContext(Ctx);
  if (!v) throw new Error("useLive outside LiveProvider");
  return v;
}

/** True when the current incoming item is ringing (shown or not yet shown, not answered). */
export function isRinging(inc: Incoming | null): boolean {
  const c = inc?.current;
  if (!c) return false;
  return c.attempt.closedAt === null && c.attempt.answeredAt === null && c.reminder.status !== "Heeded" && c.reminder.status !== "Ignored";
}
