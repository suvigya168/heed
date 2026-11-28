import type { RingtoneSettings } from "../lib/ringtone";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly body: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export interface SelfUser {
  id: string;
  phone: string;
  displayName: string | null;
  photoUrl: string | null;
  authMode: "demo" | "verified";
  createdAt: number;
  ringtone: RingtoneSettings;
  theme: "system" | "light" | "dark";
}

export type SmsMode = "demo" | "not_configured" | "live";

export interface PublicUser {
  id: string;
  displayName: string | null;
  photoUrl: string | null;
}

export interface Contact {
  id: string;
  name: string;
  phone: string;
  onHeed: boolean;
  user: PublicUser | null;
}

export interface MatchResult {
  input: string;
  phone: string | null;
  valid: boolean;
  self: boolean;
  onHeed: boolean;
  user: PublicUser | null;
}

export interface LookupResult {
  phone: string;
  self: boolean;
  onHeed: boolean;
  user: PublicUser | null;
}

export interface OtpIssued {
  phone: string;
  expiresAt: number;
  resendAt: number;
  serverNow: number;
  delivery: "demo" | "sms";
  demoCode?: string;
  message: string;
}

export type ReminderStatus = "Scheduled" | "Delivered" | "Played" | "Heeded" | "Missed" | "Interrupted" | "Ignored";

export interface Attempt {
  id: string;
  attemptNo: number;
  initiatedBy: "scheduler" | "sender" | "recipient";
  notifiedAt: number | null;
  pushStatus: "sent" | "unsupported" | "failed" | "none";
  pushDetail?: string | null;
  shownAt: number | null;
  answeredAt: number | null;
  outcome: string | null;
  playbackCompletedAt: number | null;
  closedAt: number | null;
  createdAt: number;
}

export interface Reminder {
  id: string;
  role: "sent" | "received";
  title: string;
  status: ReminderStatus;
  scheduledAt: number;
  createdAt: number;
  heededAt: number | null;
  durationMs: number;
  mimeType: string;
  sender: PublicUser;
  recipient: PublicUser;
  attempts?: Attempt[];
}

export function audioUrl(reminderId: string): string {
  return `/api/reminders/${encodeURIComponent(reminderId)}/audio`;
}

/** JSON fetch against the Heed API. Throws ApiError with the server's code and message. */
export async function api<T>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: opts.method ?? (opts.form ? "POST" : "GET"),
      credentials: "same-origin",
      headers: opts.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    });
  } catch {
    throw new ApiError(0, "network", "Cannot reach Heed. Check your connection and try again.");
  }
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    // Non-JSON (e.g. a proxy error page).
  }
  if (!res.ok) {
    const code = typeof data.error === "string" ? data.error : "http_error";
    const message = typeof data.message === "string" ? data.message : `Request failed (${res.status}).`;
    throw new ApiError(res.status, code, message, data);
  }
  return data as T;
}
