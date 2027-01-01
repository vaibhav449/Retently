import { nextQuestion } from "@repo/duels";
import { duelResponse } from "@/lib/duels";

/** Starts the next question's clock, or answers the one that is already running. */
export const POST = (_request: Request, ctx: RouteContext<"/api/duels/[id]/next">) =>
  duelResponse(async (userId, deps) => nextQuestion(deps, userId, (await ctx.params).id));
