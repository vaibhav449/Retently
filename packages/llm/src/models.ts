import { createGoogleGenerativeAI, google } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { EmbeddingModel as AnyEmbeddingModel, LanguageModel } from "ai";

/** What a call is for; stored as `llm_usage.feature`. Later: "chat", "ghost_text", "grading". */
export type LlmFeature =
  | "item_generation"
  | "explanation"
  | "note_triage"
  | "note_check"
  | "note_check_backup"
  | "note_answer"
  | "duel_questions"
  | "duel_check"
  | "duel_topic";

/** A model object, never a bare id string, so its `modelId` can be priced and logged. */
export type Model = Exclude<LanguageModel, string>;

/**
 * The model each feature uses. Chosen here, never by callers, so the provider can change in one
 * place (build-plan §10.6). Each must have a price in prices.ts.
 */
export const MODEL_IDS: Record<LlmFeature, string> = {
  // Flash-lite: one MCQ per chunk, called once per chunk in turn, so the wait grows with the note.
  // Measured on 2026-12-31 with MCQ_INSTRUCTIONS on three CS passages: 1–2 s per question against
  // 135–164 s for flash, with comparable questions. buildMcqItem still rejects unfair drafts.
  item_generation: "gemini-3.5-flash-lite",
  // Flash-lite: one passage, a short answer, and the student is waiting (about 2 s against
  // 20–60 s for flash when measured on 2026-12-31). The quote check guards the grounding.
  explanation: "gemini-3.5-flash-lite",
  // Flash-lite: it reads the whole note and returns only passage numbers, so input price rules.
  note_triage: "gemini-3.5-flash-lite",
  // Hydrogen: it judges only the marked passages, so quality rules. Measured on 2027-01-01: about
  // 4 s for a short answer, against 32 s or more for Flash 3.5, 3.6 and 3.8 on the same key.
  // Its free tier allows 5 calls a minute, and it can hang or answer "high demand" for minutes.
  note_check: "gemini-4-hydrogen",
  // Flash-lite, so a busy strong model never leaves the student waiting.
  note_check_backup: "gemini-3.5-flash-lite",
  // Flash-lite: a few passages in, a short answer out, and the student is waiting.
  note_answer: "gemini-3.5-flash-lite",
  // OpenAI: a wrong answer key decides a duel, and the free Gemini tier allows only 20 calls a day
  // to a model that is good enough. Measured on 2027-01-01 (quiz-duel plan §5).
  duel_questions: "gpt-6.1-terra",
  duel_check: "gpt-6.1-terra",
  // Luna: one line of text, and the student is waiting.
  duel_topic: "gpt-6-luna",
};

/**
 * The features above that use OpenAI, with the Gemini model that stands in when OpenAI keeps
 * refusing calls, or when there is no OpenAI key.
 */
const GEMINI_STAND_INS: Partial<Record<LlmFeature, string>> = {
  duel_questions: "gemini-3.6-flash",
  duel_check: "gemini-3.6-flash",
  duel_topic: "gemini-3.5-flash-lite",
};

/** Features on a strong model; they use GOOGLE_STRONG_API_KEY when it is set. */
const STRONG: ReadonlySet<LlmFeature> = new Set<LlmFeature>(["note_check"]);

/**
 * The production model for a feature. Reads the keys when it is called: LLM_API_KEY for OpenAI,
 * GOOGLE_GENERATIVE_AI_API_KEY for Gemini, or GOOGLE_STRONG_API_KEY for a strong Gemini model, so
 * the costlier model can be billed to its own project.
 */
export function defaultModel(feature: LlmFeature, fallback = false): Model {
  const standIn = GEMINI_STAND_INS[feature];
  if (standIn !== undefined) {
    // Passed by hand: the SDK would otherwise use any OPENAI_API_KEY that the machine has.
    const apiKey = process.env.LLM_API_KEY?.trim();
    return fallback || !apiKey ? google(standIn) : createOpenAI({ apiKey })(MODEL_IDS[feature]);
  }
  const apiKey = STRONG.has(feature) ? process.env.GOOGLE_STRONG_API_KEY?.trim() : undefined;
  return (apiKey ? createGoogleGenerativeAI({ apiKey }) : google)(MODEL_IDS[feature]);
}

/** An embedding model object, for the same reason as Model. */
export type EmbeddingModel = Exclude<AnyEmbeddingModel, string>;

/**
 * Turns a text into numbers that lie close together for texts with similar meanings. Vectors of
 * different models or sizes can't be compared, so changing either means a migration of
 * `passages.embedding` and embedding every passage again.
 */
export const EMBEDDING_MODEL_ID = "gemini-embedding-2";
export const EMBEDDING_DIMENSIONS = 768;

export const defaultEmbeddingModel = (): EmbeddingModel => google.embedding(EMBEDDING_MODEL_ID);
