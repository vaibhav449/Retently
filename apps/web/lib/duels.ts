import {
  DUEL_ERROR_STATUS,
  type DuelDeps,
  DuelError,
  meaningReader,
  type ReadMeaning,
  type TopicCheck,
  topicCheck,
} from "@repo/duels";
import { defaultEmbeddingModel, defaultModel } from "@repo/llm";
import { getDb } from "./db";
import { getLlmBudget } from "./env";
import { PUBLISH_DEADLINE_MS, withDeadline } from "./generate-questions";
import { publishDuelJob, tellUser } from "./jobs";
import { getSession } from "./session";

export type WebDuelDeps = DuelDeps & { checkTopic: TopicCheck; readMeaning: ReadMeaning };

/** What the duel routes and pages give @repo/duels: the real clock, queue, socket and model. */
export function duelDeps(): WebDuelDeps {
  const db = getDb();
  const clock = { now: () => new Date() };
  const dailyBudgetUsd = getLlmBudget();
  return {
    db,
    clock,
    dailyBudgetUsd,
    enqueue: (job) => withDeadline(publishDuelJob(job), PUBLISH_DEADLINE_MS),
    // Nothing waits for it, so an answer never fails because RabbitMQ is down.
    notify: (userId, event) =>
      void Promise.resolve()
        .then(() => tellUser(userId, event))
        .catch((error: unknown) => console.error("duels: could not tell a player", error)),
    checkTopic: topicCheck({ db, clock, dailyBudgetUsd, model: defaultModel }),
    readMeaning: meaningReader({
      db,
      clock,
      dailyBudgetUsd,
      embeddingModel: defaultEmbeddingModel(),
    }),
  };
}

const NO_STORE = { "cache-control": "no-store" };

/** A refusal as the API's status and body (duelErrorSchema); null for any other error. Pure. */
export function duelErrorBody(error: unknown) {
  if (!(error instanceof DuelError)) return null;
  return {
    status: DUEL_ERROR_STATUS[error.code],
    body: { error: error.code, message: error.message },
  };
}

/**
 * Runs a duel route's work for the signed-in student: its result as JSON (204 when there is none),
 * a DuelError as its status, anything else thrown.
 */
export async function duelResponse(
  work: (userId: string, deps: WebDuelDeps) => Promise<unknown>,
  status = 200,
): Promise<Response> {
  const session = await getSession();
  if (!session) {
    const body = { error: "unauthenticated", message: "Sign in to play duels." };
    return Response.json(body, { status: 401, headers: NO_STORE });
  }
  try {
    const body = await work(session.user.id, duelDeps());
    return body === undefined
      ? new Response(null, { status: 204, headers: NO_STORE })
      : Response.json(body, { status, headers: NO_STORE });
  } catch (error) {
    const refused = duelErrorBody(error);
    if (refused === null) throw error;
    return Response.json(refused.body, { status: refused.status, headers: NO_STORE });
  }
}

/** A request's JSON body, or a DuelError. */
export async function duelBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new DuelError("invalid_request", "The body is not JSON.");
  }
}
