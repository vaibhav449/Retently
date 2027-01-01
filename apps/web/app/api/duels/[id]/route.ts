import { getDuel } from "@repo/duels";
import { duelResponse } from "@/lib/duels";

/** The duel as this player may see it: no answer of a question they have not answered. */
export const GET = (_request: Request, ctx: RouteContext<"/api/duels/[id]">) =>
  duelResponse(async (userId, deps) => getDuel(deps, userId, (await ctx.params).id));
