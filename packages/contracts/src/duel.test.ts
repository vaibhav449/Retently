import { describe, expect, it } from "vitest";
import { noContactInfo } from "./contact";
import {
  createDuelRequestSchema,
  duelNextResponseSchema,
  duelQuestionSchema,
  duelSearchRequestSchema,
  examLabel,
  inviteToDiscussRequestSchema,
} from "./duel";
import { EXAM_KEYS, EXAM_LABELS } from "./exam-keys";
import { duelQuestionFixture } from "./fixtures";

const forFun = { topic: "  Photosynthesis ", difficulty: "easy", purpose: "fun" };
const forExam = { ...forFun, purpose: "exam", exam_key: "neet-ug" };
const accepts = (body: unknown) => createDuelRequestSchema.safeParse(body).success;

describe("the duel form", () => {
  it("fills in what was left out, and trims", () => {
    expect(createDuelRequestSchema.parse(forFun)).toEqual({
      topic: "Photosynthesis",
      difficulty: "easy",
      purpose: "fun",
      exam_key: null,
      exam_name: null,
      source_id: null,
      listed: false,
      seen: [],
    });
  });

  it("asks for an exam exactly when it is for an exam", () => {
    expect(accepts(forExam)).toBe(true);
    expect(accepts({ ...forExam, exam_key: null })).toBe(false);
    expect(accepts({ ...forFun, exam_key: "neet-ug" })).toBe(false);
    expect(accepts({ ...forExam, exam_key: "unknown" })).toBe(false);
  });

  it("asks for a typed name exactly when the exam is another one", () => {
    const other = { ...forExam, exam_key: "other" };
    expect(accepts(other)).toBe(false);
    expect(accepts({ ...other, exam_name: "State board, class 12" })).toBe(true);
    expect(accepts({ ...forExam, exam_name: "State board" })).toBe(false);
  });

  it("refuses a field it doesn't know, such as an age, and a topic that is too short or long", () => {
    expect(accepts({ ...forFun, age: 19 })).toBe(false);
    expect(accepts({ ...forFun, topic: "ab" })).toBe(false);
    expect(accepts({ ...forFun, topic: "a".repeat(81) })).toBe(false);
    expect(duelSearchRequestSchema.safeParse({ ...forFun, listed: true }).success).toBe(false);
  });
});

describe("text that a stranger will read", () => {
  it.each([
    "write me: asha@example.com",
    "www.example.com",
    "https://example.com/x",
    "9876543210",
    "+91 98765-43210",
  ])("refuses %j", (text) => {
    expect(noContactInfo(text)).toBe(false);
    expect(accepts({ ...forFun, topic: text })).toBe(false);
    expect(inviteToDiscussRequestSchema.safeParse({ subject: text }).success).toBe(false);
  });

  it.each([
    "World War 2 (1939-1945)",
    "IEEE 754 numbers",
    "TCP/IP",
    "Node.js event loop",
    "Socket.io rooms",
    "Trigonometry: sin 30, cos 60",
    "Article 370",
  ])("lets %j through", (text) => {
    expect(noContactInfo(text)).toBe(true);
  });
});

describe("a question in play", () => {
  it.each(["answer_option_id", "explanation", "correct", "from"])(
    "is refused when it carries %s",
    (key) => {
      const leaked = { ...duelQuestionFixture, [key]: "leak" };
      expect(duelQuestionSchema.safeParse(leaked).success).toBe(false);
      const response = { state: "question", question: leaked };
      expect(duelNextResponseSchema.safeParse(response).success).toBe(false);
    },
  );
});

describe("examLabel", () => {
  it("shows the exam's name, the typed one, or nothing", () => {
    expect(examLabel("gate-cs", null)).toBe("GATE Computer Science");
    expect(examLabel("other", "State board")).toBe("State board");
    expect(examLabel(null, null)).toBeNull();
  });

  it("has a name for every exam", () => {
    expect(EXAM_KEYS.every((key) => EXAM_LABELS[key].length > 0)).toBe(true);
  });
});
