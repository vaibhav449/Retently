import { duelGenerateJobSchema, ingestRequestedJobSchema } from "@repo/contracts";
import type { Database } from "@repo/db";
import { embedPassages, ingestSource, syncPassages } from "@repo/ingest";
import type { EmbeddingModel, LlmDeps } from "@repo/llm";
import { type Consumer, publishEvent, publishJob, QUEUES, startConsumer } from "@repo/messaging";
import type { ConfirmChannel } from "amqplib";
import { duelHandlers } from "./consumers/duels";
import { ingestHandlers } from "./consumers/ingest";

/** An ingest job is mostly LLM calls: a few at a time is plenty, and fair across workers. */
export const INGEST_PREFETCH = 4;

/** Gemini's free tier embeds 100 texts a minute; the rest is left for questions being asked. */
const EMBEDDED_PER_RUN = 45;

/** Attempts before a failing ingest job is parked and its owner told. */
export const INGEST_MAX_ATTEMPTS = 3;

/** One duel's questions are two to six LLM calls, and two students are waiting for them. */
export const DUEL_PREFETCH = 4;

/** Attempts before a duel is marked as failed; the last one uses the second models. */
export const DUEL_MAX_ATTEMPTS = 3;

export interface WorkerDeps {
  /** A confirm channel, so a follow-up, a retry copy or a parked job is sent only once confirmed. */
  channel: ConfirmChannel;
  db: Database;
  /** The model (defaultModel in production, a mock in tests), the daily budget and the clock. */
  llm: Omit<LlmDeps, "db">;
  /** Prepares the source for "Ask my notes" during each run. Left out: nothing is prepared. */
  embeddingModel?: EmbeddingModel;
  /** Tests shrink these; production uses MAX_RUNS_PER_CLICK and MAX_CHUNKS_PER_RUN. */
  maxRuns?: number;
  maxChunksPerRun?: number;
}

/**
 * Starts consuming `ingest` with the production wiring: the real ingestSource(), follow-ups and
 * events on the same channel. The topology must already be asserted.
 */
export function startIngestWorker(deps: WorkerDeps): Promise<Consumer> {
  const { channel, db, embeddingModel } = deps;
  const ownerOf = async (sourceId: string) => {
    const source = await db.source.findUnique({
      where: { id: sourceId },
      select: { ownerId: true },
    });
    return source?.ownerId ?? null;
  };

  /** Only a head start: asking a question does the same for whatever is missing. */
  const prepareSearch = async (sourceId: string) => {
    if (!embeddingModel) return;
    try {
      const ownerId = await ownerOf(sourceId);
      if (ownerId === null) return;
      await syncPassages(db, { sourceId });
      await embedPassages(
        { db, ...deps.llm, embeddingModel },
        ownerId,
        { sourceId },
        EMBEDDED_PER_RUN,
      );
    } catch (error) {
      console.warn(`ingest: source ${sourceId} isn't ready to search yet:`, String(error));
    }
  };

  const ingest = ingestHandlers({
    ownerOf,
    ingestSource: async (sourceId) => {
      const [result] = await Promise.all([
        ingestSource(sourceId, { db, ...deps.llm, maxChunksPerRun: deps.maxChunksPerRun }),
        prepareSearch(sourceId),
      ]);
      return result;
    },
    itemsCreatedSince: (sourceId, since) =>
      db.item.count({
        where: { retiredAt: null, createdAt: { gte: since }, sourceChunk: { sourceId } },
      }),
    publishJob: (job) => publishJob(channel, job),
    publishEvent: (userId, event) => publishEvent(channel, userId, event),
    maxRuns: deps.maxRuns,
  });
  return startConsumer(channel, {
    queue: QUEUES.ingest,
    schema: ingestRequestedJobSchema,
    prefetch: INGEST_PREFETCH,
    maxAttempts: INGEST_MAX_ATTEMPTS,
    handle: ingest.handle,
    onGaveUp: ingest.onGaveUp,
  });
}

/**
 * Starts consuming `duels`. It needs a channel of its own: prefetch counts per channel, so on the
 * ingest channel a long note would hold up a duel.
 */
export function startDuelWorker(
  deps: Pick<WorkerDeps, "channel" | "db" | "llm">,
): Promise<Consumer> {
  const { channel, db } = deps;
  const duels = duelHandlers({
    db,
    ...deps.llm,
    maxAttempts: DUEL_MAX_ATTEMPTS,
    // A lost event does no harm: the page also asks again on its own.
    notify: (userId, event) =>
      void publishEvent(channel, userId, event).catch((error: unknown) =>
        console.error("duels: could not tell a player", error),
      ),
  });
  return startConsumer(channel, {
    queue: QUEUES.duels,
    schema: duelGenerateJobSchema,
    prefetch: DUEL_PREFETCH,
    maxAttempts: DUEL_MAX_ATTEMPTS,
    handle: duels.handle,
    onGaveUp: duels.onGaveUp,
  });
}
