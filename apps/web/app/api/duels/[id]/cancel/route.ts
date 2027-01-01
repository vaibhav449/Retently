import { cancelDuel, getDuel } from "@repo/duels";
import { duelResponse } from "@/lib/duels";

/** Before anyone joins, or when the questions could not be written. */
export const POST = (_request: Request, ctx: RouteContext<"/api/duels/[id]/cancel">) =>
  duelResponse(async (userId, deps) => {
    const { id } = await ctx.params;
    await cancelDuel(deps, userId, id);
    return getDuel(deps, userId, id);
  });
