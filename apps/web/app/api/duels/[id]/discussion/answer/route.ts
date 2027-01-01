import { answerInvitation, getDuel } from "@repo/duels";
import { duelBody, duelResponse } from "@/lib/duels";

/** Accepts an invitation, which opens the room, or declines it. */
export const POST = (request: Request, ctx: RouteContext<"/api/duels/[id]/discussion/answer">) =>
  duelResponse(async (userId, deps) => {
    const { id } = await ctx.params;
    await answerInvitation(deps, userId, id, await duelBody(request));
    return getDuel(deps, userId, id);
  });
