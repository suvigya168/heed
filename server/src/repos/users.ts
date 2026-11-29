import crypto from "node:crypto";
import { z } from "zod";
import type { DB } from "../db/db.js";

export type AuthMode = "demo" | "verified";

export interface User {
  id: string;
  phone: string;
  displayName: string | null;
  photoPath: string | null;
  authMode: AuthMode;
  createdAt: number;
  ringtone: string | null;
  theme: string | null;
  language: string | null;
}

/** Ringtone settings. The sound itself is synthesised in the browser; only these numbers are stored. */
export const ringtoneSchema = z.object({
  preset: z.enum(["chime", "bell", "pulse"]),
  pitch: z.number().int().min(-6).max(6),
  speed: z.number().min(0.5).max(2),
  pattern: z.number().int().min(1).max(4),
  volume: z.number().min(0).max(1),
});
export type Ringtone = z.infer<typeof ringtoneSchema>;
export const DEFAULT_RINGTONE: Ringtone = { preset: "chime", pitch: 0, speed: 1, pattern: 2, volume: 0.8 };

export function getUser(db: DB, id: string): User | undefined {
  return db.prepare("SELECT * FROM users WHERE id = ?").get(id) as User | undefined;
}

export function getUserByPhone(db: DB, phone: string): User | undefined {
  return db.prepare("SELECT * FROM users WHERE phone = ?").get(phone) as User | undefined;
}

export function createUser(db: DB, phone: string, authMode: AuthMode, now: number): User {
  const user: User = { id: crypto.randomUUID(), phone, displayName: null, photoPath: null, authMode, createdAt: now, ringtone: null, theme: null, language: null };
  db.prepare(
    "INSERT INTO users (id, phone, displayName, photoPath, authMode, createdAt) VALUES (@id, @phone, @displayName, @photoPath, @authMode, @createdAt)",
  ).run(user);
  return user;
}

export function setDisplayName(db: DB, id: string, displayName: string): void {
  db.prepare("UPDATE users SET displayName = ? WHERE id = ?").run(displayName, id);
}

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export function setTheme(db: DB, id: string, theme: Theme): void {
  db.prepare("UPDATE users SET theme = ? WHERE id = ?").run(theme, id);
}

/** Interface languages offered (English is the fallback for any missing text). */
export const LANGUAGES = ["en", "hi", "pa", "ur", "kn", "or", "gu", "as", "ta", "ml", "mr"] as const;
export type Language = (typeof LANGUAGES)[number];

export function setLanguage(db: DB, id: string, language: Language): void {
  db.prepare("UPDATE users SET language = ? WHERE id = ?").run(language, id);
}

export function setRingtone(db: DB, id: string, ringtone: Ringtone): void {
  db.prepare("UPDATE users SET ringtone = ? WHERE id = ?").run(JSON.stringify(ringtone), id);
}

function parseRingtone(raw: string | null): Ringtone {
  if (!raw) return DEFAULT_RINGTONE;
  try {
    const r = ringtoneSchema.safeParse(JSON.parse(raw));
    return r.success ? r.data : DEFAULT_RINGTONE;
  } catch {
    return DEFAULT_RINGTONE;
  }
}

/** What the signed-in user sees about themselves. */
export function toSelfView(user: User) {
  return {
    id: user.id,
    phone: user.phone,
    displayName: user.displayName,
    photoUrl: null as string | null,
    authMode: user.authMode,
    createdAt: user.createdAt,
    ringtone: parseRingtone(user.ringtone),
    theme: (THEMES as readonly string[]).includes(user.theme ?? "") ? (user.theme as Theme) : "system",
    language: (LANGUAGES as readonly string[]).includes(user.language ?? "") ? (user.language as Language) : null,
  };
}
