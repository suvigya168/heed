import crypto from "node:crypto";
import type { DB } from "../db/db.js";

export type AuthMode = "demo" | "verified";

export interface User {
  id: string;
  phone: string;
  displayName: string | null;
  photoPath: string | null;
  authMode: AuthMode;
  createdAt: number;
}

export function getUser(db: DB, id: string): User | undefined {
  return db.prepare("SELECT * FROM users WHERE id = ?").get(id) as User | undefined;
}

export function getUserByPhone(db: DB, phone: string): User | undefined {
  return db.prepare("SELECT * FROM users WHERE phone = ?").get(phone) as User | undefined;
}

export function createUser(db: DB, phone: string, authMode: AuthMode, now: number): User {
  const user: User = { id: crypto.randomUUID(), phone, displayName: null, photoPath: null, authMode, createdAt: now };
  db.prepare(
    "INSERT INTO users (id, phone, displayName, photoPath, authMode, createdAt) VALUES (@id, @phone, @displayName, @photoPath, @authMode, @createdAt)",
  ).run(user);
  return user;
}

export function setDisplayName(db: DB, id: string, displayName: string): void {
  db.prepare("UPDATE users SET displayName = ? WHERE id = ?").run(displayName, id);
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
  };
}
