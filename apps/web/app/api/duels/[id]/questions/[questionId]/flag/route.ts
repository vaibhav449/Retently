import { flagQuestion, getDuel } from "@repo/duels";
import { duelResponse } from "@/lib/duels";

/** "This answer is wrong." When both players say so, the question no longer counts. */
export const POST = (
  _request: Request,
  ctx: RouteContext<"/api/duels/[id]/questions/[questionId]/flag">,
) =>
  duelResponse(async (userId, deps) => {
    const { id, questionId } = await ctx.params;
    await flagQuestion(deps, userId, id, questionId);
    return getDuel(deps, userId, id);
  });
