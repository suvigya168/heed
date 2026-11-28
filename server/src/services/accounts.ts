import fs from "node:fs";
import path from "node:path";
import type { AppContext } from "../context.js";

/** Resolves a stored relative path inside a base dir; refuses anything that escapes it. */
export function safeJoin(base: string, rel: string): string | null {
  const full = path.resolve(base, rel);
  const root = path.resolve(base) + path.sep;
  return full.startsWith(root) ? full : null;
}

/**
 * Deletes a user and everything tied to them (SPEC section 4.8): profile, photo,
 * sessions, contacts, push subscriptions, and every reminder where they are the
 * sender or the recipient, including the audio files. Database rows go in one
 * transaction; files are removed after it commits.
 */
export function deleteAccount(ctx: AppContext, userId: string): { reminders: number; files: number } {
  const { db } = ctx;
  const plan = db.transaction(() => {
    const user = db.prepare("SELECT photoPath FROM users WHERE id = ?").get(userId) as
      | { photoPath: string | null }
      | undefined;
    if (!user) return null;
    const audio = db
      .prepare("SELECT audioPath FROM reminders WHERE senderId = ? OR recipientId = ?")
      .all(userId, userId) as { audioPath: string }[];
    db.prepare(
      "DELETE FROM delivery_attempts WHERE reminderId IN (SELECT id FROM reminders WHERE senderId = ? OR recipientId = ?)",
    ).run(userId, userId);
    const reminders = db.prepare("DELETE FROM reminders WHERE senderId = ? OR recipientId = ?").run(userId, userId).changes;
    db.prepare("DELETE FROM sessions WHERE userId = ?").run(userId);
    db.prepare("DELETE FROM contacts WHERE ownerId = ?").run(userId);
    db.prepare("DELETE FROM push_subscriptions WHERE userId = ?").run(userId);
    db.prepare("DELETE FROM users WHERE id = ?").run(userId);
    return { audio: audio.map((a) => a.audioPath), photo: user.photoPath, reminders };
  })();
  if (!plan) return { reminders: 0, files: 0 };

  let files = 0;
  const targets = [
    ...plan.audio.map((p) => safeJoin(ctx.dirs.audio, p)),
    plan.photo ? safeJoin(ctx.dirs.photos, plan.photo) : null,
  ];
  for (const file of targets) {
    if (!file) continue;
    try {
      fs.rmSync(file, { force: true });
      files += 1;
    } catch (err) {
      console.error(`[heed] could not remove ${file}:`, err);
    }
  }
  return { reminders: plan.reminders, files };
}
