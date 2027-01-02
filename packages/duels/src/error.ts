import type { z } from "zod";

/** Every way a duel request is refused, with its HTTP status. */
export const DUEL_ERROR_STATUS = {
  invalid_request: 400,
  /** Also what anyone who is not a player gets, so an id or a code cannot be probed. */
  not_found: 404,
  full: 409,
  not_ready: 409,
  over: 409,
  not_allowed: 409,
  closed: 409,
  expired: 410,
  topic_refused: 422,
  daily_limit: 429,
  budget: 429,
  too_fast: 429,
  unavailable: 503,
} as const;

export type DuelErrorCode = keyof typeof DUEL_ERROR_STATUS;

/** A refusal. Its message is written for the student. */
export class DuelError extends Error {
  constructor(
    readonly code: DuelErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "DuelError";
  }
}

export const notFound = (what = "duel") =>
  new DuelError("not_found", `This ${what} doesn't exist, or it isn't yours.`);

/** The value, or a DuelError with the first problem found. */
export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new DuelError(
    "invalid_request",
    result.error.issues[0]?.message ?? "Something in the form is not right.",
  );
}
