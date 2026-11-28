import crypto from "node:crypto";
import type { DB } from "../db/db.js";

/** The only facts about another user that anyone else may see. */
export interface PublicUser {
  id: string;
  displayName: string | null;
  photoUrl: string | null;
}

export interface ContactView {
  id: string;
  name: string;
  phone: string;
  onHeed: boolean;
  user: PublicUser | null;
}

interface ContactRow {
  id: string;
  name: string;
  phone: string;
  userId: string | null;
  displayName: string | null;
}

function toView(r: ContactRow): ContactView {
  return {
    id: r.id,
    name: r.name,
    phone: r.phone,
    onHeed: r.userId !== null,
    user: r.userId ? { id: r.userId, displayName: r.displayName, photoUrl: null } : null,
  };
}

/** Only the owner's contacts. On Heed status is computed live, so a later sign-up shows on the next sync. */
export function listContacts(db: DB, ownerId: string): ContactView[] {
  const rows = db
    .prepare(
      `SELECT c.id, c.name, c.phone, u.id AS userId, u.displayName
         FROM contacts c LEFT JOIN users u ON u.phone = c.phone
        WHERE c.ownerId = ?
        ORDER BY c.name COLLATE NOCASE, c.phone`,
    )
    .all(ownerId) as ContactRow[];
  return rows.map(toView);
}

export function getContact(db: DB, ownerId: string, id: string): ContactView | undefined {
  const row = db
    .prepare(
      `SELECT c.id, c.name, c.phone, u.id AS userId, u.displayName
         FROM contacts c LEFT JOIN users u ON u.phone = c.phone
        WHERE c.ownerId = ? AND c.id = ?`,
    )
    .get(ownerId, id) as ContactRow | undefined;
  return row && toView(row);
}

/** Inserts or renames the owner's entry for a number. Returns its id. */
export function upsertContact(db: DB, ownerId: string, name: string, phone: string, now: number): string {
  db.prepare(
    `INSERT INTO contacts (id, ownerId, name, phone, createdAt) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (ownerId, phone) DO UPDATE SET name = excluded.name`,
  ).run(crypto.randomUUID(), ownerId, name, phone, now);
  const row = db.prepare("SELECT id FROM contacts WHERE ownerId = ? AND phone = ?").get(ownerId, phone) as { id: string };
  return row.id;
}

export function deleteContact(db: DB, ownerId: string, id: string): boolean {
  return db.prepare("DELETE FROM contacts WHERE ownerId = ? AND id = ?").run(ownerId, id).changes > 0;
}

/** Which of these exact numbers belong to registered users. Reads only; stores nothing. */
export function matchPhones(db: DB, phones: string[]): Map<string, PublicUser> {
  const found = new Map<string, PublicUser>();
  const stmt = db.prepare("SELECT id, displayName FROM users WHERE phone = ?");
  for (const phone of new Set(phones)) {
    const u = stmt.get(phone) as { id: string; displayName: string | null } | undefined;
    if (u) found.set(phone, { id: u.id, displayName: u.displayName, photoUrl: null });
  }
  return found;
}
