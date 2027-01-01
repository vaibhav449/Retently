import { answerQuestion } from "@repo/duels";
import { duelBody, duelResponse } from "@/lib/duels";

/** An answer, or a timeout. Only the first one counts; a retried request gets the same reply. */
export const POST = (request: Request, ctx: RouteContext<"/api/duels/[id]/answers">) =>
  duelResponse(async (userId, deps) =>
    answerQuestion(deps, userId, (await ctx.params).id, await duelBody(request)),
  );
