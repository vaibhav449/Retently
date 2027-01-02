import { z } from "zod";
import { CONTACT_MESSAGE, noContactInfo } from "./contact";
import { EXAM_LABELS, type ExamKey, examKeySchema } from "./exam-keys";
import { mcqOptionSchema } from "./item";

// Quiz duels (packages/docs/features/quiz-duel/IMPLEMENTATION_PLAN.md). Everything is from the
// reader's side: "you" and "opponent", never a user id or an email.

export const DUEL_QUESTION_COUNT = 10;

export const duelDifficultySchema = z.enum(["easy", "medium", "hard"]);
export const duelPurposeSchema = z.enum(["fun", "exam"]);

/** How long a player has for each question. */
export const DUEL_SECONDS: Readonly<Record<z.infer<typeof duelPurposeSchema>, number>> = {
  fun: 20,
  exam: 60,
};

/** Text that the opponent, or a stranger, will read. */
const publicText = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min, `Use at least ${min} characters.`)
    .max(max, `Use at most ${max} characters.`)
    .refine(noContactInfo, CONTACT_MESSAGE);

export const DUEL_TOPIC_MAX = 80;
export const DUEL_SUBJECT_MAX = 120;

const setupShape = {
  topic: publicText(3, DUEL_TOPIC_MAX),
  difficulty: duelDifficultySchema,
  purpose: duelPurposeSchema,
  /** Set exactly when the purpose is an exam. */
  exam_key: examKeySchema.nullable().default(null),
  /** Typed by the student, exactly when `exam_key` is "other". */
  exam_name: publicText(2, 60).nullable().default(null),
  /** One of the student's own notes or PDFs. */
  source_id: z.uuid().nullable().default(null),
};

interface ExamChoice {
  purpose: "fun" | "exam";
  exam_key: ExamKey | null;
  exam_name: string | null;
}

function checkExam(setup: ExamChoice, ctx: z.RefinementCtx) {
  if ((setup.purpose === "exam") !== (setup.exam_key !== null)) {
    ctx.addIssue({ code: "custom", path: ["exam_key"], message: "Choose the exam." });
  }
  if ((setup.exam_key === "other") !== (setup.exam_name !== null)) {
    ctx.addIssue({ code: "custom", path: ["exam_name"], message: "Type the exam's name." });
  }
}

/** Duels this student has been shown and passed on, so a search does not repeat them. */
const seenSchema = z.array(z.string().min(1).max(16)).max(200).default([]);

/** POST /api/duels. */
export const createDuelRequestSchema = z
  .strictObject({
    ...setupShape,
    /** Put the duel on the waiting list, so that a stranger can take it. */
    listed: z.boolean().default(false),
    /** Codes already passed on. Only used with `listed`, for the last look before waiting. */
    seen: seenSchema,
  })
  .superRefine(checkExam);

/** POST /api/duels/search: who is waiting for a duel like this one? */
export const duelSearchRequestSchema = z
  .strictObject({ ...setupShape, seen: seenSchema })
  .superRefine(checkExam);

/** A duel on the waiting list. Its code is the same one an invitation link carries. */
export const duelListingSchema = z.strictObject({
  code: z.string().min(1),
  /** First name and initial. */
  from: z.string().min(1),
  topic: z.string().min(1),
  difficulty: duelDifficultySchema,
  purpose: duelPurposeSchema,
  /** The exam's name, ready to show. */
  exam: z.string().nullable(),
  seconds_per_question: z.number().int().positive(),
  /** The creator picked a note, so joining with one makes 3 + 3 + 4 questions. */
  with_notes: z.boolean(),
  /** The creator's note is about the same things as the one the reader picked. */
  similar_notes: z.boolean(),
  listed_at: z.iso.datetime(),
});

export const duelSearchResponseSchema = z.strictObject({
  /** Same topic, purpose and exam; best first. */
  matches: z.array(duelListingSchema),
  /** Other duels people are waiting on. */
  open: z.array(duelListingSchema),
});

/** "match": someone suitable started waiting in the meantime, so nothing was created. */
export const createDuelResponseSchema = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("created"), duel_id: z.uuid() }),
  z.strictObject({ state: z.literal("match"), match: duelListingSchema }),
]);

/** GET /api/duels/join/:code. "player": the reader is already in this duel. */
export const duelInvitationSchema = z.discriminatedUnion("state", [
  z.strictObject({
    state: z.literal("open"),
    from: z.string().min(1),
    topic: z.string().min(1),
    difficulty: duelDifficultySchema,
    purpose: duelPurposeSchema,
    exam: z.string().nullable(),
    seconds_per_question: z.number().int().positive(),
    with_notes: z.boolean(),
    join_by: z.iso.datetime(),
  }),
  z.strictObject({ state: z.literal("player"), duel_id: z.uuid() }),
]);

/** POST /api/duels/join/:code. */
export const joinDuelRequestSchema = z.strictObject({
  source_id: z.uuid().nullable().default(null),
});
export const joinDuelResponseSchema = z.strictObject({ duel_id: z.uuid() });

export const duelStatusSchema = z.enum([
  "waiting",
  "writing",
  "ready",
  "failed",
  "finished",
  "cancelled",
]);
export const duelFailureSchema = z.enum(["unavailable", "topic_refused", "budget"]);

/** How a finished duel ended, for the reader. A walkover: only one player finished in time. */
export const duelOutcomeSchema = z.enum([
  "won",
  "lost",
  "draw",
  "won_walkover",
  "lost_walkover",
  "no_contest",
]);

const answerCount = z.number().int().min(0).max(DUEL_QUESTION_COUNT);

/**
 * A player's progress. While the reader is still playing, the opponent's numbers stop at the
 * question the reader has reached, so they never give the result away.
 */
export const duelPlayerSchema = z.strictObject({
  name: z.string().min(1),
  answered: answerCount,
  score: answerCount,
  total_ms: z.number().int().nonnegative(),
  finished: z.boolean(),
});

/** A question in play. It never carries the right answer. */
export const duelQuestionSchema = z.strictObject({
  id: z.uuid(),
  position: z.number().int().min(1).max(DUEL_QUESTION_COUNT),
  prompt: z.string().min(1),
  options: z.array(mcqOptionSchema).min(2).max(6),
  /** Time left, not a clock time, so a wrong clock on the player's device does no harm. */
  ms_left: z.number().int().nonnegative(),
  ms_limit: z.number().int().positive(),
});

const duelGivenAnswerSchema = z.strictObject({
  /** Null after a timeout. */
  option_id: z.uuid().nullable(),
  correct: z.boolean(),
  latency_ms: z.number().int().nonnegative(),
});

/** One question after the reader has finished, with both answers. */
export const duelResultQuestionSchema = z.strictObject({
  id: z.uuid(),
  position: z.number().int().min(1).max(DUEL_QUESTION_COUNT),
  prompt: z.string().min(1),
  options: z.array(mcqOptionSchema).min(2).max(6),
  answer_option_id: z.uuid(),
  explanation: z.string(),
  /** Whose note it was written from. */
  from: z.enum(["you", "opponent", "general"]),
  yours: duelGivenAnswerSchema.nullable(),
  theirs: duelGivenAnswerSchema.nullable(),
  flagged_by_you: z.boolean(),
  /** Both players marked it as wrong, so it does not count. */
  voided: z.boolean(),
});

export const discussionStatusSchema = z.enum(["invited", "accepted", "declined", "expired"]);

export const duelDiscussionSchema = z.strictObject({
  from_you: z.boolean(),
  subject: z.string().min(1),
  question_id: z.uuid().nullable(),
  status: discussionStatusSchema,
  respond_by: z.iso.datetime(),
  /** Messages in the room that the reader has not seen. */
  unread: z.number().int().nonnegative(),
});

/** GET /api/duels/:id: the duel as this player may see it. */
export const duelSchema = z.strictObject({
  id: z.uuid(),
  topic: z.string().min(1),
  difficulty: duelDifficultySchema,
  purpose: duelPurposeSchema,
  exam: z.string().nullable(),
  seconds_per_question: z.number().int().positive(),
  status: duelStatusSchema,
  failure: duelFailureSchema.nullable(),
  /** The reader created it. */
  created_by_you: z.boolean(),
  can_retry: z.boolean(),
  can_cancel: z.boolean(),
  /** For the invitation link. Only the creator sees it, and only while nobody has joined. */
  invite_code: z.string().nullable(),
  /** On the waiting list. */
  listed: z.boolean(),
  join_by: z.iso.datetime(),
  play_by: z.iso.datetime().nullable(),
  /** Where the questions came from; null until they are written. */
  mix: z.strictObject({ yours: answerCount, theirs: answerCount, general: answerCount }).nullable(),
  you: duelPlayerSchema,
  opponent: duelPlayerSchema.nullable(),
  /** The question whose clock is running, after a reload. Reading the duel never starts one. */
  current: duelQuestionSchema.nullable(),
  outcome: duelOutcomeSchema.nullable(),
  /** All ten questions with the answers, once the reader has finished or the duel is over. */
  results: z.array(duelResultQuestionSchema).nullable(),
  /** The latest invitation to discuss, from either player. */
  discussion: duelDiscussionSchema.nullable(),
  can_invite: z.boolean(),
  /** The reader blocked the opponent. */
  blocked_by_you: z.boolean(),
});

/** POST /api/duels/:id/next: starts the next question's clock, or returns the one running. */
export const duelNextResponseSchema = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("question"), question: duelQuestionSchema }),
  z.strictObject({ state: z.literal("done") }),
]);

/** POST /api/duels/:id/answers. `option_id` null: the time ran out. */
export const duelAnswerRequestSchema = z.strictObject({
  question_id: z.uuid(),
  option_id: z.uuid().nullable(),
});

/** The stored answer, so a retried request gets the same reply. */
export const duelAnswerResponseSchema = z.strictObject({
  question_id: z.uuid(),
  option_id: z.uuid().nullable(),
  correct: z.boolean(),
  answer_option_id: z.uuid(),
  explanation: z.string(),
  you: duelPlayerSchema,
  opponent: duelPlayerSchema.nullable(),
});

/** One line in the list of duels. */
export const duelSummarySchema = z.strictObject({
  id: z.uuid(),
  topic: z.string().min(1),
  difficulty: duelDifficultySchema,
  purpose: duelPurposeSchema,
  exam: z.string().nullable(),
  seconds_per_question: z.number().int().positive(),
  status: duelStatusSchema,
  opponent: z.string().nullable(),
  answered: answerCount,
  /** Both scores, once the duel is finished. */
  score: z.strictObject({ you: answerCount, opponent: answerCount }).nullable(),
  outcome: duelOutcomeSchema.nullable(),
  /** When the current wait ends: joining while nobody has, playing after that. */
  deadline: z.iso.datetime().nullable(),
  listed: z.boolean(),
  /** The opponent invited the reader to a discussion and waits for an answer. */
  invited: z.boolean(),
  unread: z.number().int().nonnegative(),
});

/** GET /api/duels. */
export const duelListResponseSchema = z.strictObject({
  your_turn: z.array(duelSummarySchema),
  waiting: z.array(duelSummarySchema),
  finished: z.array(duelSummarySchema),
});

// ─── The discussion room ─────────────────────────────────────────────────────

/** POST /api/duels/:id/discussion. */
export const inviteToDiscussRequestSchema = z.strictObject({
  subject: publicText(3, DUEL_SUBJECT_MAX),
  question_id: z.uuid().nullable().default(null),
});

/** POST /api/duels/:id/discussion/answer. */
export const answerInvitationRequestSchema = z.strictObject({ accept: z.boolean() });

export const CHAT_MESSAGE_MAX = 2_000;

export const chatMessageSchema = z.strictObject({
  id: z.uuid(),
  /** 1, 2, 3, … within the room, in the order the messages were stored. */
  seq: z.number().int().positive(),
  client_msg_id: z.uuid(),
  mine: z.boolean(),
  body: z.string().min(1).max(CHAT_MESSAGE_MAX),
  /** The question attached to it: 1 to 10, or null. */
  question: z.number().int().min(1).max(DUEL_QUESTION_COUNT).nullable(),
  created_at: z.iso.datetime(),
});

/** POST /api/duels/:id/messages. */
export const sendMessageRequestSchema = z.strictObject({
  client_msg_id: z.uuid(),
  body: z.string().trim().min(1).max(CHAT_MESSAGE_MAX),
  question_id: z.uuid().nullable().default(null),
});

/** Why a room is read-only: nobody wrote for a week, a block, or the other player is gone. */
export const roomClosedSchema = z.enum(["quiet", "blocked", "gone"]);

/** GET /api/duels/:id/messages?after=<seq> or ?before=<seq>, oldest first. */
export const chatMessagesResponseSchema = z.strictObject({
  messages: z.array(chatMessageSchema),
  /** There are older messages than the first one here. */
  has_older: z.boolean(),
  closed: roomClosedSchema.nullable(),
});

/** POST /api/duels/:id/messages/read. */
export const readMessagesRequestSchema = z.strictObject({ seq: z.number().int().positive() });

/** What the room page needs. */
export const duelRoomSchema = z.strictObject({
  duel_id: z.uuid(),
  topic: z.string().min(1),
  subject: z.string().min(1),
  question_id: z.uuid().nullable(),
  you: z.string().min(1),
  opponent: z.string().min(1),
  questions: z.array(duelResultQuestionSchema),
  chat: chatMessagesResponseSchema,
  blocked_by_you: z.boolean(),
});

export const reportReasonSchema = z.enum([
  "spam",
  "harassment",
  "sexual_content",
  "hate",
  "fake_profile",
  "appears_underage",
  "other",
]);

/** POST /api/duels/:id/report. `message_seq`: the message it is about. */
export const reportRequestSchema = z.strictObject({
  reason: reportReasonSchema,
  details: z.string().trim().max(1_000).default(""),
  message_seq: z.number().int().positive().nullable().default(null),
});

/** Every refusal of a duel route. `message` is safe to show. */
export const duelErrorSchema = z.strictObject({
  error: z.string().min(1),
  message: z.string().min(1),
});

/** "GATE Computer Science", the typed name, or null for a duel for fun. Pure. */
export function examLabel(examKey: string | null, examName: string | null): string | null {
  if (examKey === null) return null;
  const key = examKeySchema.safeParse(examKey);
  if (examName !== null) return examName;
  return key.success ? EXAM_LABELS[key.data] : examKey;
}

export type DuelDifficulty = z.infer<typeof duelDifficultySchema>;
export type DuelPurpose = z.infer<typeof duelPurposeSchema>;
export type CreateDuelRequest = z.infer<typeof createDuelRequestSchema>;
export type CreateDuelResponse = z.infer<typeof createDuelResponseSchema>;
export type DuelSearchRequest = z.infer<typeof duelSearchRequestSchema>;
export type DuelSearchResponse = z.infer<typeof duelSearchResponseSchema>;
export type DuelListing = z.infer<typeof duelListingSchema>;
export type DuelInvitation = z.infer<typeof duelInvitationSchema>;
export type DuelStatus = z.infer<typeof duelStatusSchema>;
export type DuelFailure = z.infer<typeof duelFailureSchema>;
export type DuelOutcome = z.infer<typeof duelOutcomeSchema>;
export type DuelPlayer = z.infer<typeof duelPlayerSchema>;
export type DuelQuestion = z.infer<typeof duelQuestionSchema>;
export type DuelResultQuestion = z.infer<typeof duelResultQuestionSchema>;
export type DuelDiscussion = z.infer<typeof duelDiscussionSchema>;
export type Duel = z.infer<typeof duelSchema>;
export type DuelNextResponse = z.infer<typeof duelNextResponseSchema>;
export type DuelAnswerRequest = z.infer<typeof duelAnswerRequestSchema>;
export type DuelAnswerResponse = z.infer<typeof duelAnswerResponseSchema>;
export type DuelSummary = z.infer<typeof duelSummarySchema>;
export type DuelListResponse = z.infer<typeof duelListResponseSchema>;
export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type ChatMessagesResponse = z.infer<typeof chatMessagesResponseSchema>;
export type SendMessageRequest = z.infer<typeof sendMessageRequestSchema>;
export type RoomClosed = z.infer<typeof roomClosedSchema>;
export type DuelRoom = z.infer<typeof duelRoomSchema>;
export type ReportReason = z.infer<typeof reportReasonSchema>;
