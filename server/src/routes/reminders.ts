import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { z } from "zod";
import { requireAuth } from "../auth/session.js";
import type { AppContext } from "../context.js";
import { MAX_AUDIO_BYTES, MAX_DURATION_MS, MIN_DURATION_MS, contentMatchesMime, extensionFor, normaliseMime, validDuration } from "../domain/audio.js";
import { HttpError, parseBody, route } from "../lib/http.js";
import { getReminderFor, listRemindersFor, toReminderView, type ReminderStatus } from "../repos/reminders.js";
import { safeJoin } from "../services/accounts.js";
import { broadcastReminder, startNewAttempt } from "../services/delivery.js";

/** Server-side floor so a slow upload can't schedule into the past. The UI enforces 10 s. */
export const MIN_LEAD_MS = 5_000;
const MAX_AHEAD_MS = 366 * 24 * 60 * 60 * 1000;
const STATUSES = ["Scheduled", "Delivered", "Played", "Heeded", "Missed", "Interrupted", "Ignored"] as const;

const createFields = z.object({
  recipientId: z.string().uuid(),
  title: z.string().trim().max(80, "Title is too long").optional().default(""),
  scheduledAt: z.union([z.string(), z.number()]),
  mimeType: z.string(),
  durationMs: z.coerce.number(),
  clientRequestId: z.string().uuid("clientRequestId must be a UUID"),
});

function parseTime(v: string | number): number | null {
  const n = typeof v === "number" ? v : /^\d+$/.test(v) ? Number(v) : Date.parse(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function readHead(file: string, bytes = 16): Buffer {
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.alloc(bytes);
    const n = fs.readSync(fd, buf, 0, bytes, 0);
    return buf.subarray(0, n);
  } finally {
    fs.closeSync(fd);
  }
}

/** Parses a single-range "Range" header. Multi-range requests get the whole file. */
export function parseRange(header: string | undefined, size: number): { start: number; end: number } | "unsatisfiable" | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return null;
  const [, a, b] = m;
  if (a === "" && b === "") return null;
  let start: number;
  let end: number;
  if (a === "") {
    const suffix = Number(b);
    if (suffix === 0) return "unsatisfiable";
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(a);
    end = b === "" ? size - 1 : Math.min(Number(b), size - 1);
  }
  if (start >= size || start > end) return "unsatisfiable";
  return { start, end };
}

export function reminderRoutes(ctx: AppContext): Router {
  const r = Router();
  r.use(requireAuth(ctx));

  const upload = multer({
    dest: ctx.dirs.tmp,
    limits: { fileSize: MAX_AUDIO_BYTES, files: 1, fields: 10, fieldSize: 2048 },
  });

  /** Runs multer and turns its errors into clear 4xx responses. */
  function receiveAudio(req: Request, res: Response, next: NextFunction) {
    upload.single("audio")(req, res, (err: unknown) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") return next(new HttpError(413, "audio_too_large", "The recording is too large."));
        return next(new HttpError(400, "invalid_upload", `Upload rejected: ${err.message}`));
      }
      next(err);
    });
  }

  /**
   * Creates the reminder and its attempt 1 in one transaction. The audio is
   * moved, byte for byte, to DATA_DIR/audio/<reminderId>.<ext>. A repeated
   * clientRequestId returns 409 with the existing reminder instead of a copy.
   */
  r.post(
    "/",
    receiveAudio,
    route((req, res) => {
      const me = req.user!;
      const tmp = req.file?.path;
      try {
        if (!req.file || !tmp) throw new HttpError(400, "audio_missing", "No recording was attached.");
        const f = parseBody(createFields, req.body);

        const mimeType = normaliseMime(f.mimeType);
        if (!mimeType) throw new HttpError(400, "unsupported_audio", "This audio format is not supported.");
        if (req.file.size === 0 || !contentMatchesMime(readHead(tmp), mimeType)) {
          throw new HttpError(400, "invalid_audio", "The recording is empty or not the audio type it claims to be.");
        }
        if (!validDuration(f.durationMs)) {
          throw new HttpError(
            400,
            "invalid_duration",
            `Recordings must be between ${MIN_DURATION_MS / 1000} second and ${MAX_DURATION_MS / 60000} minutes.`,
          );
        }

        const now = ctx.now();
        const scheduledAt = parseTime(f.scheduledAt);
        if (scheduledAt === null) throw new HttpError(400, "invalid_time", "Invalid scheduled time.");
        if (scheduledAt < now + MIN_LEAD_MS) throw new HttpError(400, "time_passed", "That time has already passed. Pick a later time.");
        if (scheduledAt > now + MAX_AHEAD_MS) throw new HttpError(400, "time_too_far", "Pick a time within the next year.");

        if (f.recipientId === me.id) throw new HttpError(400, "invalid_recipient", "You cannot send a reminder to yourself.");
        // The recipient must be a registered user saved in the sender's own contacts.
        const recipient = ctx.db
          .prepare("SELECT u.id FROM users u JOIN contacts c ON c.phone = u.phone AND c.ownerId = ? WHERE u.id = ?")
          .get(me.id, f.recipientId) as { id: string } | undefined;
        if (!recipient) throw new HttpError(400, "invalid_recipient", "Pick someone from your contacts who is on Heed.");

        const existing = ctx.db
          .prepare("SELECT id FROM reminders WHERE senderId = ? AND clientRequestId = ?")
          .get(me.id, f.clientRequestId) as { id: string } | undefined;
        if (existing) throw new HttpError(409, "duplicate", "This reminder was already created.", { reminderId: existing.id });

        const id = crypto.randomUUID();
        const fileName = `${id}.${extensionFor(mimeType)}`;
        const finalPath = path.join(ctx.dirs.audio, fileName);
        fs.renameSync(tmp, finalPath);
        try {
          ctx.db.transaction(() => {
            ctx.db
              .prepare(
                `INSERT INTO reminders (id, senderId, recipientId, title, audioPath, mimeType, durationMs, scheduledAt, status, createdAt, heededAt, clientRequestId)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Scheduled', ?, NULL, ?)`,
              )
              .run(id, me.id, recipient.id, f.title || "Voice reminder", fileName, mimeType, f.durationMs, scheduledAt, now, f.clientRequestId);
            ctx.db
              .prepare(
                "INSERT INTO delivery_attempts (id, reminderId, attemptNo, initiatedBy, createdAt) VALUES (?, ?, 1, 'scheduler', ?)",
              )
              .run(crypto.randomUUID(), id, now);
          })();
        } catch (err) {
          fs.rmSync(finalPath, { force: true });
          if (String((err as Error).message).includes("UNIQUE")) {
            throw new HttpError(409, "duplicate", "This reminder was already created.");
          }
          throw err;
        }
        const row = getReminderFor(ctx.db, me.id, id, ctx.now())!;
        broadcastReminder(ctx, id); // the sender's other open devices; the recipient only once it is due
        res.status(201).json({ reminder: toReminderView(ctx.db, me.id, row, true), serverNow: ctx.now() });
      } finally {
        if (tmp && fs.existsSync(tmp)) fs.rmSync(tmp, { force: true });
      }
    }),
  );

  r.get(
    "/",
    route((req, res) => {
      const role = req.query.role === "sent" || req.query.role === "received" ? req.query.role : undefined;
      const status = STATUSES.includes(req.query.status as ReminderStatus) ? (req.query.status as ReminderStatus) : undefined;
      const withUserId = typeof req.query.with === "string" && /^[0-9a-f-]{36}$/i.test(req.query.with) ? req.query.with : undefined;
      const rows = listRemindersFor(ctx.db, req.user!.id, ctx.now(), { role, status, withUserId });
      res.json({ reminders: rows.map((row) => toReminderView(ctx.db, req.user!.id, row, true)), serverNow: ctx.now() });
    }),
  );

  r.get(
    "/:id",
    route((req, res) => {
      const row = getReminderFor(ctx.db, req.user!.id, String(req.params.id), ctx.now());
      if (!row) throw new HttpError(404, "not_found", "Reminder not found.");
      res.json({ reminder: toReminderView(ctx.db, req.user!.id, row, true), serverNow: ctx.now() });
    }),
  );

  /** Ring again: sender only (anyone else gets 404). New attempt on the same reminder and audio. */
  r.post(
    "/:id/retry",
    route((req, res) => {
      const me = req.user!;
      const row = getReminderFor(ctx.db, me.id, String(req.params.id), ctx.now());
      if (!row || row.senderId !== me.id) throw new HttpError(404, "not_found", "Reminder not found.");
      const attemptId = startNewAttempt(ctx, row.id, "sender");
      const fresh = getReminderFor(ctx.db, me.id, row.id, ctx.now())!;
      res.status(201).json({ attemptId, reminder: toReminderView(ctx.db, me.id, fresh, true), serverNow: ctx.now() });
    }),
  );

  /** Listen from Pending: recipient only, for Missed or Interrupted. Starts a recipient-initiated attempt (no ring, no timeout). */
  r.post(
    "/:id/listen",
    route((req, res) => {
      const me = req.user!;
      const row = getReminderFor(ctx.db, me.id, String(req.params.id), ctx.now());
      if (!row || row.recipientId !== me.id) throw new HttpError(404, "not_found", "Reminder not found.");
      const attemptId = startNewAttempt(ctx, row.id, "recipient");
      const fresh = getReminderFor(ctx.db, me.id, row.id, ctx.now())!;
      res.status(201).json({ attemptId, reminder: toReminderView(ctx.db, me.id, fresh, true), serverNow: ctx.now() });
    }),
  );

  /**
   * Streams the original recording to its sender or recipient only. Anyone else
   * gets the same 404 as a reminder that does not exist. Supports HTTP Range.
   * Reading audio never changes any status.
   */
  r.get(
    "/:id/audio",
    route((req, res) => {
      const row = getReminderFor(ctx.db, req.user!.id, String(req.params.id), ctx.now());
      if (!row) throw new HttpError(404, "not_found", "Reminder not found.");
      const file = safeJoin(ctx.dirs.audio, row.audioPath);
      let size: number;
      try {
        if (!file) throw new Error("bad path");
        size = fs.statSync(file).size;
      } catch {
        throw new HttpError(404, "audio_missing", "The recording for this reminder is missing.");
      }

      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Type", row.mimeType);
      res.setHeader("Cache-Control", "private, no-cache");
      res.setHeader("X-Content-Type-Options", "nosniff");

      const range = parseRange(req.headers.range, size);
      if (range === "unsatisfiable") {
        res.setHeader("Content-Range", `bytes */${size}`);
        res.status(416).end();
        return;
      }
      const { start, end } = range ?? { start: 0, end: size - 1 };
      if (range) {
        res.status(206);
        res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
      }
      res.setHeader("Content-Length", String(end - start + 1));
      if (req.method === "HEAD") return res.end();
      const stream = fs.createReadStream(file!, { start, end });
      stream.on("error", () => res.destroy());
      stream.pipe(res);
    }),
  );

  return r;
}
