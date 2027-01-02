import { reportOpponent } from "@repo/duels";
import { duelBody, duelResponse } from "@/lib/duels";

/** Reports the other player, with a copy of the evidence, and blocks them. */
export const POST = (request: Request, ctx: RouteContext<"/api/duels/[id]/report">) =>
  duelResponse(async (userId, deps) =>
    reportOpponent(deps, userId, (await ctx.params).id, await duelBody(request)),
  );
