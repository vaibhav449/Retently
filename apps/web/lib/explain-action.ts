"use server";

import { explanationRequestSchema } from "@repo/contracts";
import { getDb } from "@/lib/db";
import { getLlmEnv } from "@/lib/env";
import { type ExplainOutcome, explainDeps, explainLastWrongAnswer } from "@/lib/explain";
import { requireUser } from "@/lib/session";

/** "Explain from my notes", for the signed-in student's last wrong answer to one question. */
export async function explainFromNotes(itemId: string): Promise<ExplainOutcome> {
  const user = await requireUser();
  const request = explanationRequestSchema.safeParse({ item_id: itemId });
  if (!request.success) {
    return { ok: false, reason: "not_found", message: "That question isn’t available any more." };
  }
  try {
    const { LLM_DAILY_BUDGET_USD } = getLlmEnv();
    return await explainLastWrongAnswer(
      explainDeps(getDb(), LLM_DAILY_BUDGET_USD),
      user.id,
      request.data.item_id,
    );
  } catch (error) {
    console.error(error);
    return {
      ok: false,
      reason: "failed",
      message: "Couldn’t write an explanation just now. Try again in a moment.",
    };
  }
}
