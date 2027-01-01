import { type DuelGenerateJob, examLabel } from "@repo/contracts";
import type { Database } from "@repo/db";
import { IngestError, loadDrafts } from "@repo/ingest";
import { BudgetExceededError, type LlmDeps } from "@repo/llm";
import { DUEL } from "./config";
import { failWriting } from "./duels";
import { type DuelDeps, withLockedDuel } from "./record";
import { type Passage, TopicRefusedError, writeDuelQuestions, type WrittenQuestion } from "./write";

export type GenerateDeps = LlmDeps &
  Pick<DuelDeps, "notify"> & {
    /** The attempt that switches to the second models. */
    maxAttempts: number;
  };

/** A note's passages; none when it was deleted or has nothing to read. */
async function passagesOf(db: Database, sourceId: string): Promise<Passage[]> {
  try {
    const { drafts } = await loadDrafts(db, sourceId);
    return drafts.map((draft) => ({ heading: draft.heading, text: draft.text }));
  } catch (error) {
    if (error instanceof IngestError) return [];
    throw error;
  }
}

/** Stores the questions, unless the duel was cancelled or another run was first. */
export async function saveQuestions(
  deps: Pick<DuelDeps, "db" | "clock" | "notify">,
  duelId: string,
  questions: readonly WrittenQuestion[],
): Promise<boolean> {
  return withLockedDuel(deps, duelId, async ({ tx, duel, now, changes }) => {
    if (duel.status !== "writing") return false;
    await tx.duelQuestion.createMany({
      data: questions.map((question, index) => ({
        duelId,
        position: index + 1,
        fromSlot: question.fromSlot,
        prompt: question.prompt,
        options: question.options,
        answerOptionId: question.answerOptionId,
        explanation: question.explanation,
      })),
    });
    await tx.duel.update({
      where: { id: duelId },
      data: {
        status: "ready",
        playBy: duel.players.length > 1 ? new Date(now.getTime() + DUEL.playWindowMs) : null,
      },
    });
    changes.add("ready");
    return true;
  });
}

/**
 * The worker's `duel.generate` handler. Safe to run twice: it does nothing for a duel that is not
 * waiting for questions, and only one run can store them. Throws to be tried again.
 */
export async function generateDuel(
  deps: GenerateDeps,
  job: DuelGenerateJob,
  attempt: number,
): Promise<void> {
  const { db } = deps;
  const duel = await db.duel.findUnique({
    where: { id: job.duel_id },
    include: { players: { orderBy: { slot: "asc" } } },
  });
  const creator = duel?.players.find((player) => player.slot === 1);
  if (!duel || !creator || duel.status !== "writing") return;
  const sources = duel.players.map((player) => player.sourceId);
  const [first, second] = sources;
  const notes =
    first && second ? ([await passagesOf(db, first), await passagesOf(db, second)] as const) : null;

  let questions: WrittenQuestion[];
  try {
    questions = await writeDuelQuestions(deps, {
      userId: creator.userId,
      topic: duel.topic,
      difficulty: duel.difficulty,
      purpose: duel.purpose,
      exam: examLabel(duel.examKey, duel.examName),
      seconds: duel.secondsPerQuestion,
      notes,
      fallback: attempt >= deps.maxAttempts,
    });
  } catch (error) {
    if (error instanceof BudgetExceededError) return failWriting(deps, duel.id, "budget");
    if (error instanceof TopicRefusedError) return failWriting(deps, duel.id, "topic_refused");
    throw error;
  }
  await saveQuestions(deps, duel.id, questions);
}

/** Once the last attempt has failed: the players see "Try again". */
export const giveUpDuel = (
  deps: Pick<DuelDeps, "db" | "notify">,
  job: DuelGenerateJob,
): Promise<void> => failWriting(deps, job.duel_id, "unavailable");
