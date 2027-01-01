import { embedMany } from "ai";
import { assertWithinBudget } from "./budget";
import type { LlmDeps } from "./generate";
import { EMBEDDING_DIMENSIONS, type EmbeddingModel } from "./models";
import { costUsd, priceOf } from "./prices";

export interface EmbedDeps extends Omit<LlmDeps, "model"> {
  /** defaultEmbeddingModel() in production, a mock in tests. */
  embeddingModel: EmbeddingModel;
}

/** The model was trained on these forms: a question and the passage answering it land close. */
export const queryText = (question: string) => `task: question answering | query: ${question}`;
export const passageText = (passage: { heading: string | null; text: string }) =>
  `title: ${passage.heading ?? "none"} | text: ${passage.text}`;

/** For comparing two texts of the same kind, such as the topics of two duels. */
export const similarityText = (text: string) => `task: sentence similarity | query: ${text}`;

/** Past this the search goes on without the vectors: a student is waiting. */
const TIMEOUT_MS = 8_000;

const CHARS_PER_TOKEN = 4;

/**
 * One vector per text, in order, charged to the user under their daily budget like every other
 * call. Never retries: the free tier counts each text as a request (100 a minute), so a retry
 * only makes a limit worse, and every caller can manage without.
 */
export async function embedTexts(
  deps: EmbedDeps,
  userId: string,
  values: string[],
): Promise<number[][]> {
  const now = deps.clock.now();
  const { modelId } = deps.embeddingModel;
  priceOf(modelId, now);
  await assertWithinBudget(deps.db, userId, deps.dailyBudgetUsd, now);
  const { embeddings } = await embedMany({
    model: deps.embeddingModel,
    values,
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(TIMEOUT_MS),
    providerOptions: { google: { outputDimensionality: EMBEDDING_DIMENSIONS } },
  });
  // Google reports no token count for embeddings. About 4 characters make a token in English.
  const inputTokens = Math.ceil(values.join("").length / CHARS_PER_TOKEN);
  await deps.db.llmUsage.create({
    data: {
      userId,
      feature: "embedding",
      model: modelId,
      inputTokens,
      outputTokens: 0,
      costUsd: costUsd(modelId, { inputTokens, outputTokens: 0 }, now).toFixed(6),
      createdAt: now,
    },
  });
  return embeddings;
}
