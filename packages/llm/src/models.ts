import { google } from "@ai-sdk/google";
import type { LanguageModel } from "ai";

/** What a call is for; stored as `llm_usage.feature`. Later: "chat", "ghost_text", "grading". */
export type LlmFeature = "item_generation" | "explanation" | "note_check";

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
  // Flash-lite: it reads the whole note, so input price and waiting time matter most.
  note_check: "gemini-3.5-flash-lite",
};

/** The production model for a feature. Reads GOOGLE_GENERATIVE_AI_API_KEY when it is called. */
export function defaultModel(feature: LlmFeature): Model {
  return google(MODEL_IDS[feature]);
}
