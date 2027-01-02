import { inviteToDiscuss, getDuel } from "@repo/duels";
import { duelBody, duelResponse } from "@/lib/duels";

/** Invites the opponent to talk about one subject. */
export const POST = (request: Request, ctx: RouteContext<"/api/duels/[id]/discussion">) =>
  duelResponse(async (userId, deps) => {
    const { id } = await ctx.params;
    await inviteToDiscuss(deps, userId, id, await duelBody(request));
    return getDuel(deps, userId, id);
  });
