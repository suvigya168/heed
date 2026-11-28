import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import type { AppContext } from "../context.js";
import { HttpError } from "../lib/http.js";
import { getUser, type User } from "../repos/users.js";

export const SESSION_COOKIE = "heed_session";
const SESSION_TTL_MS = 180 * 24 * 60 * 60 * 1000;
const TOUCH_EVERY_MS = 60 * 60 * 1000;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: User;
      sessionId?: string;
    }
  }
}

function sign(secret: string, token: string): string {
  return crypto.createHmac("sha256", secret).update(token).digest("base64url");
}

function sessionIdFor(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/** Cookie value is `<token>.<hmac>`. Only sha256(token) is stored in the DB. */
export function verifyCookieValue(secret: string, value: string | undefined): string | null {
  if (!value) return null;
  const dot = value.lastIndexOf(".");
  if (dot <= 0) return null;
  const token = value.slice(0, dot);
  const given = Buffer.from(value.slice(dot + 1), "base64url");
  const expected = Buffer.from(sign(secret, token), "base64url");
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  return token;
}

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function cookieOptions(req: Request) {
  return { httpOnly: true, sameSite: "lax" as const, secure: req.secure, path: "/" };
}

export function startSession(ctx: AppContext, req: Request, res: Response, userId: string): void {
  const token = crypto.randomBytes(32).toString("base64url");
  const now = ctx.now();
  ctx.db
    .prepare("INSERT INTO sessions (id, userId, createdAt, lastSeenAt, expiresAt) VALUES (?, ?, ?, ?, ?)")
    .run(sessionIdFor(token), userId, now, now, now + SESSION_TTL_MS);
  res.cookie(SESSION_COOKIE, `${token}.${sign(ctx.secrets.sessionSecret, token)}`, {
    ...cookieOptions(req),
    maxAge: SESSION_TTL_MS,
  });
}

export function endSession(ctx: AppContext, req: Request, res: Response): void {
  const token = verifyCookieValue(ctx.secrets.sessionSecret, readCookie(req, SESSION_COOKIE));
  if (token) ctx.db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionIdFor(token));
  res.clearCookie(SESSION_COOKIE, cookieOptions(req));
}

/** Resolves the signed-in user, or undefined. Expired sessions are deleted. */
export function resolveSession(ctx: AppContext, req: Request): { user: User; sessionId: string } | undefined {
  const token = verifyCookieValue(ctx.secrets.sessionSecret, readCookie(req, SESSION_COOKIE));
  if (!token) return undefined;
  const id = sessionIdFor(token);
  const row = ctx.db.prepare("SELECT userId, lastSeenAt, expiresAt FROM sessions WHERE id = ?").get(id) as
    | { userId: string; lastSeenAt: number; expiresAt: number }
    | undefined;
  if (!row) return undefined;
  const now = ctx.now();
  if (now >= row.expiresAt) {
    ctx.db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
    return undefined;
  }
  const user = getUser(ctx.db, row.userId);
  if (!user) return undefined;
  if (now - row.lastSeenAt > TOUCH_EVERY_MS) {
    ctx.db.prepare("UPDATE sessions SET lastSeenAt = ? WHERE id = ?").run(now, id);
  }
  return { user, sessionId: id };
}

export function requireAuth(ctx: AppContext) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const found = resolveSession(ctx, req);
    if (!found) return next(new HttpError(401, "unauthenticated", "Please sign in."));
    req.user = found.user;
    req.sessionId = found.sessionId;
    next();
  };
}
