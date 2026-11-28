import { Router, type Request } from "express";
import { z } from "zod";
import { requireAuth } from "../auth/session.js";
import type { AppContext } from "../context.js";
import { normalisePhone } from "../domain/phone.js";
import { HttpError, parseBody, route } from "../lib/http.js";
import { deleteContact, getContact, listContacts, matchPhones, upsertContact } from "../repos/contacts.js";

const MIN = 60 * 1000;
const MAX_BATCH = 100;
const LIMITS = {
  matchPerUser: { limit: 30, windowMs: 10 * MIN },
  lookupPerUser: { limit: 20, windowMs: 10 * MIN },
  lookupPerIp: { limit: 60, windowMs: 10 * MIN },
};

const nameSchema = z
  .string()
  .trim()
  .max(60, "Name is too long")
  .refine((s) => !/[\u0000-\u001f\u007f]/.test(s), "Name has invalid characters");

const matchBody = z.object({ phones: z.array(z.string().max(32)).min(1).max(MAX_BATCH) });
const saveBody = z.object({
  contacts: z
    .array(z.object({ name: nameSchema.optional().default(""), phone: z.string().max(32) }))
    .min(1)
    .max(MAX_BATCH),
});

function limit(ctx: AppContext, key: string, cfg: { limit: number; windowMs: number }) {
  const waitMs = ctx.limiter.hit(key, cfg.limit, cfg.windowMs);
  if (waitMs > 0) {
    throw new HttpError(429, "rate_limited", "Too many lookups. Please wait and try again.", {
      retryAfterSec: Math.ceil(waitMs / 1000),
    });
  }
}

export function contactRoutes(ctx: AppContext): Router {
  const r = Router();
  r.use(requireAuth(ctx));

  /** The signed-in user's own contacts only, with live On Heed status. */
  r.get("/", (req, res) => {
    res.json({ contacts: listContacts(ctx.db, req.user!.id) });
  });

  /**
   * Checks only the numbers the user selected. Returns, per number, whether it
   * belongs to a registered user (display name only). Stores nothing.
   */
  r.post(
    "/match",
    route((req, res) => {
      const me = req.user!;
      limit(ctx, `match:user:${me.id}`, LIMITS.matchPerUser);
      const { phones } = parseBody(matchBody, req.body);
      const normalised = phones.map((input) => ({ input, phone: normalisePhone(input) }));
      const found = matchPhones(ctx.db, normalised.flatMap((n) => (n.phone ? [n.phone] : [])));
      res.json({
        results: normalised.map(({ input, phone }) => ({
          input,
          phone,
          valid: phone !== null,
          self: phone === me.phone,
          onHeed: phone !== null && found.has(phone),
          user: phone && phone !== me.phone ? (found.get(phone) ?? null) : null,
        })),
      });
    }),
  );

  /** Saves entries the user chose into their own address book (upsert by number). */
  r.post(
    "/",
    route((req, res) => {
      const me = req.user!;
      const { contacts } = parseBody(saveBody, req.body);
      const rejected: { phone: string; reason: "invalid_phone" | "own_number" }[] = [];
      const savedIds: string[] = [];
      ctx.db.transaction(() => {
        for (const c of contacts) {
          const phone = normalisePhone(c.phone);
          if (!phone) rejected.push({ phone: c.phone, reason: "invalid_phone" });
          else if (phone === me.phone) rejected.push({ phone: c.phone, reason: "own_number" });
          else savedIds.push(upsertContact(ctx.db, me.id, c.name || phone, phone, ctx.now()));
        }
      })();
      if (savedIds.length === 0) {
        const own = rejected.some((x) => x.reason === "own_number");
        throw new HttpError(400, own ? "own_number" : "invalid_phone", own ? "That is your own number." : "Enter a valid mobile number.", {
          rejected,
        });
      }
      const saved = savedIds.map((id) => getContact(ctx.db, me.id, id)!);
      res.json({ saved, rejected });
    }),
  );

  r.delete("/:id", (req, res, next) => {
    if (!deleteContact(ctx.db, req.user!.id, String(req.params.id))) {
      return next(new HttpError(404, "not_found", "Contact not found."));
    }
    res.json({ ok: true });
  });

  return r;
}

function clientIp(req: Request): string {
  return req.ip ?? "unknown";
}

/** Exact-number lookup only (no partial search), so the user base cannot be browsed. */
export function userRoutes(ctx: AppContext): Router {
  const r = Router();
  r.use(requireAuth(ctx));

  r.get(
    "/lookup",
    route((req, res) => {
      const me = req.user!;
      limit(ctx, `lookup:ip:${clientIp(req)}`, LIMITS.lookupPerIp);
      limit(ctx, `lookup:user:${me.id}`, LIMITS.lookupPerUser);
      const phone = normalisePhone(typeof req.query.phone === "string" ? req.query.phone : "");
      if (!phone) throw new HttpError(400, "invalid_phone", "Enter a full mobile number.");
      if (phone === me.phone) return res.json({ phone, self: true, onHeed: true, user: null });
      const user = matchPhones(ctx.db, [phone]).get(phone) ?? null;
      res.json({ phone, self: false, onHeed: user !== null, user });
    }),
  );

  return r;
}
