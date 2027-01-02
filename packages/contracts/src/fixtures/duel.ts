import type {
  ChatMessage,
  Duel,
  DuelAnswerResponse,
  DuelInvitation,
  DuelListing,
  DuelListResponse,
  DuelNextResponse,
  DuelQuestion,
  DuelResultQuestion,
  DuelRoom,
  DuelSearchResponse,
  DuelSummary,
} from "../duel";
import type { ChatMessageEvent, DuelGenerateJob, DuelUpdatedEvent } from "../jobs";

const DUEL_ID = "5b0c7f6e-3d2a-4c19-8e57-1f6a9b2c4d80";
const OPTION_IDS = [
  "a1f0c3d2-5b6e-4f70-8a91-b2c3d4e5f601",
  "a1f0c3d2-5b6e-4f70-8a91-b2c3d4e5f602",
  "a1f0c3d2-5b6e-4f70-8a91-b2c3d4e5f603",
  "a1f0c3d2-5b6e-4f70-8a91-b2c3d4e5f604",
] as const;
const question = {
  id: "c7d8e9f0-1a2b-4c3d-9e4f-5a6b7c8d9e01",
  position: 1,
  prompt: "Which scheduling policy gives every process the CPU for the same short time in turn?",
  options: [
    { id: OPTION_IDS[0], text: "Round Robin" },
    { id: OPTION_IDS[1], text: "First come, first served" },
    { id: OPTION_IDS[2], text: "Shortest job first" },
    { id: OPTION_IDS[3], text: "Priority scheduling" },
  ],
};

/** A question in play: no answer, no explanation. */
export const duelQuestionFixture: DuelQuestion = { ...question, ms_left: 41_500, ms_limit: 60_000 };

export const duelNextFixture: DuelNextResponse = {
  state: "question",
  question: duelQuestionFixture,
};

export const duelAnswerResponseFixture: DuelAnswerResponse = {
  question_id: question.id,
  option_id: OPTION_IDS[1],
  correct: false,
  answer_option_id: OPTION_IDS[0],
  explanation: "Round Robin gives each process one time quantum, then moves it to the back.",
  you: { name: "Asha K.", answered: 1, score: 0, total_ms: 18_500, finished: false },
  opponent: { name: "Ravi V.", answered: 1, score: 1, total_ms: 9_200, finished: false },
};

const setup = {
  topic: "CPU scheduling",
  difficulty: "medium",
  purpose: "exam",
  exam: "GATE Computer Science",
  seconds_per_question: 60,
} as const;

/** Waiting for a friend, with the code of the invitation link. */
export const duelWaitingFixture: Duel = {
  id: DUEL_ID,
  ...setup,
  status: "waiting",
  failure: null,
  created_by_you: true,
  can_retry: false,
  can_cancel: true,
  invite_code: "K7MWQ2XF",
  listed: false,
  join_by: "2027-01-06T06:00:00.000Z",
  play_by: null,
  mix: null,
  you: { name: "Asha K.", answered: 0, score: 0, total_ms: 0, finished: false },
  opponent: null,
  current: null,
  outcome: null,
  results: null,
  discussion: null,
  can_invite: false,
  blocked_by_you: false,
};

export const duelResultQuestionFixture: DuelResultQuestion = {
  ...question,
  answer_option_id: OPTION_IDS[0],
  explanation: duelAnswerResponseFixture.explanation,
  from: "opponent",
  yours: { option_id: OPTION_IDS[1], correct: false, latency_ms: 18_500 },
  theirs: { option_id: OPTION_IDS[0], correct: true, latency_ms: 9_200 },
  flagged_by_you: false,
  voided: false,
};

/** Lost by one question, with an open invitation to discuss it. */
export const duelFinishedFixture: Duel = {
  ...duelWaitingFixture,
  status: "finished",
  can_cancel: false,
  invite_code: null,
  play_by: "2027-01-06T07:30:00.000Z",
  mix: { yours: 3, theirs: 3, general: 4 },
  you: { name: "Asha K.", answered: 10, score: 7, total_ms: 241_000, finished: true },
  opponent: { name: "Ravi V.", answered: 10, score: 8, total_ms: 198_000, finished: true },
  outcome: "lost",
  results: [duelResultQuestionFixture],
  discussion: {
    from_you: false,
    subject: "Why is Round Robin fair?",
    question_id: question.id,
    status: "invited",
    respond_by: "2027-01-06T08:00:00.000Z",
    unread: 0,
  },
};

export const duelSummaryFixture: DuelSummary = {
  id: DUEL_ID,
  ...setup,
  status: "ready",
  opponent: "Ravi V.",
  answered: 4,
  score: null,
  outcome: null,
  deadline: "2027-01-06T07:30:00.000Z",
  listed: false,
  invited: false,
  unread: 0,
};

export const duelListFixture: DuelListResponse = {
  your_turn: [duelSummaryFixture],
  waiting: [],
  finished: [],
};

export const duelListingFixture: DuelListing = {
  code: "K7MWQ2XF",
  from: "Ravi V.",
  ...setup,
  with_notes: true,
  similar_notes: true,
  listed_at: "2027-01-04T06:00:00.000Z",
};

export const duelSearchFixture: DuelSearchResponse = { matches: [duelListingFixture], open: [] };

export const duelInvitationFixture: DuelInvitation = {
  state: "open",
  from: "Ravi V.",
  ...setup,
  with_notes: false,
  join_by: "2027-01-06T06:00:00.000Z",
};

export const chatMessageFixture: ChatMessage = {
  id: "d1e2f3a4-b5c6-4d7e-8f90-a1b2c3d4e501",
  seq: 1,
  client_msg_id: "d1e2f3a4-b5c6-4d7e-8f90-a1b2c3d4e502",
  mine: false,
  body: "What happens when the time quantum is very long?",
  question: 1,
  created_at: "2027-01-04T09:15:00.000Z",
};

export const duelRoomFixture: DuelRoom = {
  duel_id: DUEL_ID,
  topic: setup.topic,
  subject: "Why is Round Robin fair?",
  question_id: question.id,
  you: "Asha K.",
  opponent: "Ravi V.",
  questions: [duelResultQuestionFixture],
  chat: { messages: [chatMessageFixture], has_older: false, closed: null },
  blocked_by_you: false,
};

export const duelGenerateJobFixture: DuelGenerateJob = {
  type: "duel.generate",
  v: 1,
  duel_id: DUEL_ID,
};

export const duelUpdatedEventFixture: DuelUpdatedEvent = {
  type: "duel.updated",
  payload: { duel_id: DUEL_ID, change: "ready" },
};

export const chatMessageEventFixture: ChatMessageEvent = {
  type: "chat.message",
  payload: { duel_id: DUEL_ID, message: chatMessageFixture },
};
