import { blockOpponent, unblockOpponent } from "@repo/duels";
import { duelResponse } from "@/lib/duels";

/** Blocks the other player: no messages, invitations or duels between the two, either way. */
export const POST = (_request: Request, ctx: RouteContext<"/api/duels/[id]/block">) =>
  duelResponse(async (userId, deps) => blockOpponent(deps, userId, (await ctx.params).id));

/** Takes the reader's own block away. */
export const DELETE = (_request: Request, ctx: RouteContext<"/api/duels/[id]/block">) =>
  duelResponse(async (userId, deps) => unblockOpponent(deps, userId, (await ctx.params).id));
