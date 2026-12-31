import {
  type ExplanationReply,
  explanationSchema,
  mcqOptionSchema,
  reviewResponseSchema,
} from "@repo/contracts";
import { type Database, itemsReadableBy } from "@repo/db";
import {
  BudgetExceededError,
  defaultModel,
  EXPLANATION_PROMPT_VERSION,
  explainMisconception,
  type LlmDeps,
  MODEL_IDS,
  NoObjectGeneratedError,
} from "@repo/llm";
import { citationFor } from "@repo/revision";

export type ExplainOutcome =
  | { ok: true; explanation: ExplanationReply }
  | { ok: false; reason: "not_found" | "no_wrong_answer" | "budget" | "failed"; message: string };

const MESSAGES = {
  not_found: "That question isn’t available any more.",
  no_wrong_answer: "There’s no wrong answer to explain for this question yet.",
  budget: "You’ve used today’s AI allowance. Explanations are back tomorrow.",
  failed: "Couldn’t write an explanation just now. Try again in a moment.",
} as const;

const fail = (reason: keyof typeof MESSAGES): ExplainOutcome => ({
  ok: false,
  reason,
  message: MESSAGES[reason],
});

/**
 * Explains the student's most recent wrong answer to an MCQ from the passage the question was
 * written from. Read from the cache when this wrong option was explained before under the current
 * prompt version; otherwise one model call, charged to the student's daily budget, then stored.
 */
export async function explainLastWrongAnswer(
  deps: LlmDeps,
  userId: string,
  itemId: string,
): Promise<ExplainOutcome> {
  const { db } = deps;
  const item = await db.item.findFirst({
    where: { id: itemId, ...itemsReadableBy(userId) },
    select: {
      type: true,
      prompt: true,
      answer: true,
      options: true,
      sourceChunk: {
        select: {
          id: true,
          blockIds: true,
          pageStart: true,
          text: true,
          source: { select: { id: true, kind: true, title: true } },
        },
      },
    },
  });
  if (!item || item.type !== "mcq") return fail("not_found");

  const lastWrong = await db.reviewLog.findFirst({
    where: { userId, itemId, correct: false },
    orderBy: { reviewedAt: "desc" },
    select: { response: true },
  });
  const response = reviewResponseSchema.safeParse(lastWrong?.response);
  if (!response.success || response.data.kind !== "mcq") return fail("no_wrong_answer");
  const chosenOptionId = response.data.option_id;
  const chosen = mcqOptionSchema
    .array()
    .parse(item.options)
    .find((option) => option.id === chosenOptionId);
  if (!chosen) return fail("no_wrong_answer");

  const reply = (
    stored: { supported: boolean; explanation: string; quote: string | null },
    cached: boolean,
  ) => ({
    ok: true as const,
    explanation: explanationSchema.parse({
      item_id: itemId,
      supported: stored.supported,
      explanation: stored.explanation,
      quote: stored.quote,
      your_answer: chosen.text,
      correct_answer: item.answer,
      citation: citationFor(item.sourceChunk),
      cached,
    }),
  });

  const key = { userId, itemId, chosenOptionId, promptVersion: EXPLANATION_PROMPT_VERSION };
  const cached = await db.explanation.findUnique({
    where: { userId_itemId_chosenOptionId_promptVersion: key },
  });
  if (cached) return reply(cached, true);

  try {
    const fresh = await explainMisconception(deps, {
      userId,
      question: item.prompt,
      chosenAnswer: chosen.text,
      correctAnswer: item.answer,
      passage: item.sourceChunk.text,
    });
    const stored = {
      supported: fresh.supported,
      explanation: fresh.explanation,
      quote: fresh.quote,
    };
    // Two clicks at once both reach here; the second keeps the first one's text.
    await db.explanation.upsert({
      where: { userId_itemId_chosenOptionId_promptVersion: key },
      create: { ...key, ...stored, model: MODEL_IDS.explanation },
      update: {},
    });
    return reply(stored, false);
  } catch (error) {
    if (error instanceof BudgetExceededError) return fail("budget");
    if (NoObjectGeneratedError.isInstance(error)) return fail("failed");
    throw error;
  }
}

/** The production dependencies: the real model and clock, the configured budget. */
export function explainDeps(db: Database, dailyBudgetUsd: number): LlmDeps {
  return { db, clock: { now: () => new Date() }, dailyBudgetUsd, model: defaultModel };
}
