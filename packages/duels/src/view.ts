import {
  type Duel,
  type DuelAnswerResponse,
  type DuelDiscussion,
  type DuelOutcome,
  type DuelPlayer,
  type DuelQuestion,
  type DuelResultQuestion,
  type DuelSummary,
  duelFailureSchema,
  examLabel,
  type McqOption,
  mcqOptionSchema,
} from "@repo/contracts";
import { DUEL } from "./config";
import { displayName } from "./names";
import {
  type AnswerRecord,
  answerOf,
  type DuelRecord,
  limitMs,
  openQuestion,
  opponentOf,
  type PlayerRecord,
  type QuestionRecord,
  settledAnswers,
  tallyOf,
} from "./record";

// The only place that turns a duel into what one player may see. A right answer leaves this file
// only for a question the reader has answered, or for a duel that is over.

const LEFT = "Someone who left";

export const optionsOf = (question: Pick<QuestionRecord, "options">): McqOption[] =>
  mcqOptionSchema.array().parse(question.options);

const answeredBy = (duel: DuelRecord, userId: string) => settledAnswers(duel, userId).length;

/** Play is over for the reader, so nothing on the result page can help them. */
export const canSeeResults = (duel: DuelRecord, you: PlayerRecord): boolean =>
  duel.questions.length > 0 && (you.finishedAt !== null || duel.status === "finished");

function playerView(duel: DuelRecord, player: PlayerRecord, reach?: number): DuelPlayer {
  const { score, totalMs } = tallyOf(duel, player.userId, reach);
  return {
    name: displayName(player.user.name),
    answered: settledAnswers(duel, player.userId, reach).length,
    score,
    total_ms: totalMs,
    finished: player.finishedAt !== null,
  };
}

/** Both players as `you` may see them: the opponent only up to the question `you` have reached. */
export function playersView(duel: DuelRecord, you: PlayerRecord) {
  const opponent = opponentOf(duel, you.userId);
  const reach = canSeeResults(duel, you) ? undefined : answeredBy(duel, you.userId);
  return {
    you: playerView(duel, you),
    opponent: opponent ? playerView(duel, opponent, reach) : null,
  };
}

export function questionView(
  duel: DuelRecord,
  question: QuestionRecord,
  presentedAt: Date,
  now: Date,
): DuelQuestion {
  const limit = limitMs(duel);
  return {
    id: question.id,
    position: question.position,
    prompt: question.prompt,
    options: optionsOf(question),
    ms_left: Math.max(0, Math.min(limit, limit - (now.getTime() - presentedAt.getTime()))),
    ms_limit: limit,
  };
}

/** The reply to an answer, always read from the stored row. */
export function answerView(
  duel: DuelRecord,
  you: PlayerRecord,
  question: QuestionRecord,
  answer: AnswerRecord,
): DuelAnswerResponse {
  return {
    question_id: question.id,
    option_id: answer.optionId,
    correct: answer.correct === true,
    answer_option_id: question.answerOptionId,
    explanation: question.explanation,
    ...playersView(duel, you),
  };
}

const given = (answer: AnswerRecord | undefined) =>
  answer?.answeredAt
    ? {
        option_id: answer.optionId,
        correct: answer.correct === true,
        latency_ms: answer.latencyMs ?? 0,
      }
    : null;

/** All ten questions with both players' answers, or null while the reader is still playing. */
export function resultsView(duel: DuelRecord, you: PlayerRecord): DuelResultQuestion[] | null {
  if (!canSeeResults(duel, you)) return null;
  const opponent = opponentOf(duel, you.userId);
  return duel.questions.map((question) => {
    const yours = answerOf(question, you.userId);
    return {
      id: question.id,
      position: question.position,
      prompt: question.prompt,
      options: optionsOf(question),
      answer_option_id: question.answerOptionId,
      explanation: question.explanation,
      from:
        question.fromSlot === null
          ? "general"
          : question.fromSlot === you.slot
            ? "you"
            : "opponent",
      yours: given(yours),
      theirs: opponent ? given(answerOf(question, opponent.userId)) : null,
      flagged_by_you: Boolean(yours?.flaggedAt),
      voided: question.voidedAt !== null,
    };
  });
}

export function outcomeFor(duel: DuelRecord, you: PlayerRecord): DuelOutcome | null {
  const won = duel.winnerSlot === you.slot;
  switch (duel.outcome) {
    case null:
      return null;
    case "win":
      return won ? "won" : "lost";
    case "walkover":
      return won ? "won_walkover" : "lost_walkover";
    default:
      return duel.outcome;
  }
}

function discussionView(duel: DuelRecord, you: PlayerRecord): DuelDiscussion | null {
  // The room, if there is one; otherwise the latest invitation.
  const discussion =
    duel.discussions.find((entry) => entry.status === "accepted") ?? duel.discussions[0];
  if (!discussion) return null;
  const room = discussion.conversation;
  const read = room?.members.find((member) => member.userId === you.userId)?.lastReadSeq ?? 0;
  return {
    from_you: discussion.inviterId === you.userId,
    subject: discussion.subject,
    question_id: discussion.questionId,
    status: discussion.status,
    respond_by: discussion.respondBy.toISOString(),
    unread: room ? Math.max(0, room.lastSeq - read) : 0,
  };
}

/** The reader may invite: the duel is over, both are still here, and there is no room or invitation. */
export const canInvite = (duel: DuelRecord, you: PlayerRecord): boolean =>
  duel.status === "finished" &&
  opponentOf(duel, you.userId) !== undefined &&
  !duel.discussions.some(
    (entry) =>
      entry.inviterId === you.userId || entry.status === "invited" || entry.status === "accepted",
  );

export function canRetry(duel: DuelRecord, now: Date): boolean {
  if (duel.writeRequests >= DUEL.maxWriteRequests) return false;
  if (duel.status === "failed") return duel.failure !== "topic_refused";
  const asked = duel.writeRequestedAt ?? duel.createdAt;
  return duel.status === "writing" && now.getTime() - asked.getTime() > DUEL.writingStuckMs;
}

/** Until someone joins; or when the questions never came, so nobody has anything to lose. */
export const canCancel = (duel: DuelRecord, you: PlayerRecord): boolean =>
  you.slot === 1 &&
  ((duel.players.length === 1 &&
    duel.playBy === null &&
    (duel.status === "waiting" || duel.status === "writing" || duel.status === "ready")) ||
    duel.status === "failed");

export function duelView(
  duel: DuelRecord,
  you: PlayerRecord,
  now: Date,
  blocks: { byYou: boolean; any: boolean },
): Duel {
  const open = duel.status === "ready" ? openQuestion(duel, you.userId) : null;
  const from = (slot: number | null) =>
    duel.questions.filter((question) => question.fromSlot === slot).length;
  const alone = duel.players.length === 1 && duel.playBy === null;
  const closed = duel.status === "finished" || duel.status === "cancelled";
  return {
    id: duel.id,
    topic: duel.topic,
    difficulty: duel.difficulty,
    purpose: duel.purpose,
    exam: examLabel(duel.examKey, duel.examName),
    seconds_per_question: duel.secondsPerQuestion,
    status: duel.status,
    failure: duelFailureSchema.nullable().catch("unavailable").parse(duel.failure),
    created_by_you: you.slot === 1,
    can_retry: canRetry(duel, now),
    can_cancel: canCancel(duel, you),
    invite_code: you.slot === 1 && alone && !closed && duel.status !== "failed" ? duel.code : null,
    listed: duel.listing !== null,
    join_by: duel.joinBy.toISOString(),
    play_by: duel.playBy?.toISOString() ?? null,
    mix:
      duel.questions.length === 0
        ? null
        : { yours: from(you.slot), theirs: from(3 - you.slot), general: from(null) },
    ...playersView(duel, you),
    current: open ? questionView(duel, open.question, open.answer.presentedAt, now) : null,
    outcome: outcomeFor(duel, you),
    results: resultsView(duel, you),
    discussion: discussionView(duel, you),
    can_invite: canInvite(duel, you) && !blocks.any,
    blocked_by_you: blocks.byYou,
  };
}

export type DuelGroup = "your_turn" | "waiting" | "finished";

/** One line in the list, and the group it belongs to. Null for a duel nobody needs to see again. */
export function summaryView(
  duel: DuelRecord,
  you: PlayerRecord,
  now: Date,
): { group: DuelGroup; summary: DuelSummary } | null {
  const opponent = opponentOf(duel, you.userId);
  const answered = answeredBy(duel, you.userId);
  if (duel.status === "cancelled" && answered === 0) return null;
  const discussion = discussionView(duel, you);
  const invited = discussion?.status === "invited" && !discussion.from_you;
  const unread = discussion?.unread ?? 0;
  const finished = duel.status === "finished";
  const turn =
    (duel.status === "ready" && you.finishedAt === null) ||
    (duel.status === "failed" && canRetry(duel, now)) ||
    invited;
  const deadline =
    duel.status === "cancelled" || finished
      ? null
      : (duel.playBy ?? (opponent ? null : duel.joinBy));
  const gone = duel.playBy !== null && !opponent;
  return {
    group: turn ? "your_turn" : finished || duel.status === "cancelled" ? "finished" : "waiting",
    summary: {
      id: duel.id,
      topic: duel.topic,
      difficulty: duel.difficulty,
      purpose: duel.purpose,
      exam: examLabel(duel.examKey, duel.examName),
      seconds_per_question: duel.secondsPerQuestion,
      status: duel.status,
      opponent: opponent ? displayName(opponent.user.name) : gone ? LEFT : null,
      answered,
      score: finished
        ? {
            you: tallyOf(duel, you.userId).score,
            opponent: opponent ? tallyOf(duel, opponent.userId).score : 0,
          }
        : null,
      outcome: outcomeFor(duel, you),
      deadline: deadline?.toISOString() ?? null,
      listed: duel.listing !== null,
      invited,
      unread,
    },
  };
}
