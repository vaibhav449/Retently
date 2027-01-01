import { retryWriting, getDuel } from "@repo/duels";
import { duelResponse } from "@/lib/duels";

/** "Try again": asks the worker for the questions once more. */
export const POST = (_request: Request, ctx: RouteContext<"/api/duels/[id]/retry">) =>
  duelResponse(async (userId, deps) => {
    const { id } = await ctx.params;
    await retryWriting(deps, userId, id);
    return getDuel(deps, userId, id);
  });
