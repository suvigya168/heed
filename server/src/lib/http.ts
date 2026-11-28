import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { z } from "zod";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message?: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message ?? code);
  }
}

/** Parses a body with zod or throws a 400 with the first problem. */
export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new HttpError(400, "invalid_input", issue ? `${issue.path.join(".") || "body"}: ${issue.message}` : "Invalid input");
  }
  return result.data;
}

/** Lets route handlers be async and throw HttpError. */
export function route(fn: (req: Request, res: Response, next: NextFunction) => unknown): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
