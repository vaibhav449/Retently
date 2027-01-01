"use server";

import { defaultEmbeddingModel } from "@repo/llm";
import { ASK_MESSAGES, type AskOutcome, answerFromNotes } from "@/lib/ask";
import { getDb } from "@/lib/db";
import { getLlmEnv } from "@/lib/env";
import { explainDeps } from "@/lib/explain";
import { requireUser } from "@/lib/session";

/** "Ask my notes", for the signed-in student. */
export async function askMyNotes(question: string): Promise<AskOutcome> {
  const user = await requireUser();
  try {
    const deps = {
      ...explainDeps(getDb(), getLlmEnv().LLM_DAILY_BUDGET_USD),
      embeddingModel: defaultEmbeddingModel(),
    };
    return await answerFromNotes(deps, user.id, question);
  } catch (error) {
    console.error(error);
    return { ok: false, message: ASK_MESSAGES.failed };
  }
}
