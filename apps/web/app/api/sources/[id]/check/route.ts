import { getDb } from "@/lib/db";
import { getLlmEnv } from "@/lib/env";
import { explainDeps } from "@/lib/explain";
import { checkNote } from "@/lib/note-check";
import { getSession } from "@/lib/session";

/** "Check my notes": see noteCheckSchema. The page calls it until nothing is left to read. */
export async function POST(_request: Request, ctx: RouteContext<"/api/sources/[id]/check">) {
  const session = await getSession();
  const { id } = await ctx.params;
  const deps = explainDeps(getDb(), getLlmEnv().LLM_DAILY_BUDGET_USD);
  return checkNote(deps, session?.user.id ?? null, id);
}
