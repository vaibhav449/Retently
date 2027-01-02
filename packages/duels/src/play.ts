import {
  type DuelAnswerResponse,
  duelAnswerRequestSchema,
  type DuelNextResponse,
} from "@repo/contracts";
import { z } from "zod";
import { DuelError, notFound, parseInput } from "./error";
import {
  answerOf,
  type DuelDeps,
  limitMs,
  openQuestion,
  opponentOf,
  playerOf,
  resettle,
  withLockedDuel,
} from "./record";
import { answerView, canSeeResults, optionsOf, questionView } from "./view";

type PlayDeps = Pick<DuelDeps, "db" | "clock" | "notify">;

/**
 * Starts the clock on the player's next question, or returns the one already running: a second
 * click, or another tab, never skips a question or resets its time.
 */
export function nextQuestion(
  deps: PlayDeps,
  userId: string,
  duelId: string,
): Promise<DuelNextResponse> {
  return withLockedDuel(deps, duelId, async ({ tx, duel, now }) => {
    const you = playerOf(duel, userId);
    if (!you) throw notFound();
    if (you.finishedAt !== null || duel.status === "finished") return { state: "done" };
    if (duel.status === "cancelled") throw new DuelError("over", "This duel was cancelled.");
    if (duel.status !== "ready") {
      throw new DuelError("not_ready", "The questions are still being written.");
    }
    const open = openQuestion(duel, userId);
    if (open) {
      return {
        state: "question",
        question: questionView(duel, open.question, open.answer.presentedAt, now),
      };
    }
    const question = duel.questions.find((entry) => !answerOf(entry, userId));
    if (!question) return { state: "done" };
    await tx.duelAnswer.create({
      data: { questionId: question.id, userId, presentedAt: now },
    });
    return { state: "question", question: questionView(duel, question, now, now) };
  });
}

/**
 * Settles the open question: right or wrong by option id, timed by the server. The reply always
 * comes from the stored answer, so sending it again, or sending another one, changes nothing.
 */
export async function answerQuestion(
  deps: PlayDeps,
  userId: string,
  duelId: string,
  body: unknown,
): Promise<DuelAnswerResponse> {
  const input = parseInput(duelAnswerRequestSchema, body);
  return withLockedDuel(deps, duelId, async ({ tx, duel, now, changes, refresh }) => {
    const you = playerOf(duel, userId);
    if (!you) throw notFound();
    const question = duel.questions.find((entry) => entry.id === input.question_id);
    const answer = question && answerOf(question, userId);
    if (!question || !answer) {
      throw new DuelError("not_ready", "This question hasn't been shown to you yet.");
    }
    if (answer.answeredAt !== null) return answerView(duel, you, question, answer);
    if (duel.status !== "ready") throw new DuelError("over", "This duel is over.");
    if (
      input.option_id !== null &&
      !optionsOf(question).some((option) => option.id === input.option_id)
    ) {
      throw new DuelError("invalid_request", "That isn't one of the answers.");
    }

    const limit = limitMs(duel);
    // A late answer was already settled as a timeout before this ran (record.ts, graceMs).
    const elapsed = Math.max(0, now.getTime() - answer.presentedAt.getTime());
    await tx.duelAnswer.update({
      where: { questionId_userId: { questionId: question.id, userId } },
      data: {
        answeredAt: now,
        optionId: input.option_id,
        correct: input.option_id === question.answerOptionId,
        latencyMs: input.option_id === null ? limit : Math.min(elapsed, limit),
      },
    });
    if (question.position === duel.questions.length) {
      await tx.duelPlayer.update({
        where: { duelId_userId: { duelId: duel.id, userId } },
        data: { finishedAt: now },
      });
    }
    changes.add("progress");
    const after = await refresh();
    const stored = after.questions.find((entry) => entry.id === question.id);
    const storedAnswer = stored && answerOf(stored, userId);
    const me = playerOf(after, userId);
    if (!stored || !storedAnswer || !me) throw notFound();
    return answerView(after, me, stored, storedAnswer);
  });
}

/**
 * "This question is wrong." When both players say so, it stops counting and the result is worked out
 * again. Only after playing, so that nobody flags a question to win time or a hint.
 */
export function flagQuestion(
  deps: PlayDeps,
  userId: string,
  duelId: string,
  questionId: string,
): Promise<void> {
  if (!z.uuid().safeParse(questionId).success) throw notFound("question");
  return withLockedDuel(deps, duelId, async ({ tx, duel, now, changes }) => {
    const you = playerOf(duel, userId);
    if (!you) throw notFound();
    const question = duel.questions.find((entry) => entry.id === questionId);
    if (!question) throw notFound("question");
    const answer = answerOf(question, userId);
    if (!canSeeResults(duel, you) || !answer) {
      throw new DuelError("not_ready", "Finish the duel first, then you can report a question.");
    }
    if (answer.flaggedAt === null) {
      await tx.duelAnswer.update({
        where: { questionId_userId: { questionId, userId } },
        data: { flaggedAt: now },
      });
    }
    const opponent = opponentOf(duel, userId);
    const both = opponent !== undefined && Boolean(answerOf(question, opponent.userId)?.flaggedAt);
    if (both && question.voidedAt === null) {
      await tx.duelQuestion.update({ where: { id: questionId }, data: { voidedAt: now } });
      await resettle(tx, duel.id, now);
      changes.add("finished");
    }
  });
}
