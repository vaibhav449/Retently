import { duelErrorSchema } from "@repo/contracts";
import type { z } from "zod";
import { loginPath } from "./next-path";

/** A request that did not work. `message` is ready to show. */
export class RequestFailed extends Error {
  constructor(
    /** The API's error code, or "network". */
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const OFFLINE = "We couldn't reach Retently. Check your connection and try again.";

/**
 * Browser only: calls a duel route and checks its reply. Any failure is a RequestFailed; someone
 * who was signed out goes to the login page and comes back here.
 */
export async function call<T = void>(
  path: string,
  schema: z.ZodType<T> | null,
  { method = "GET", body }: { method?: "GET" | "POST" | "DELETE"; body?: unknown } = {},
): Promise<T> {
  let response: Response;
  let reply: unknown;
  try {
    response = await fetch(path, {
      method,
      cache: "no-store",
      ...(body !== undefined && {
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
    const text = await response.text();
    reply = text ? JSON.parse(text) : undefined;
  } catch (error) {
    console.error(error);
    throw new RequestFailed("network", OFFLINE);
  }
  if (response.status === 401) {
    window.location.assign(loginPath(window.location.pathname + window.location.search));
  }
  if (!response.ok) {
    const refusal = duelErrorSchema.safeParse(reply);
    throw new RequestFailed(
      refusal.data?.error ?? "unknown",
      refusal.data?.message ?? "Something went wrong. Try again in a moment.",
    );
  }
  return schema ? schema.parse(reply) : (undefined as T);
}

/** The message of any error, for showing. */
export const failureText = (error: unknown): string =>
  error instanceof RequestFailed ? error.message : "Something went wrong. Try again in a moment.";
