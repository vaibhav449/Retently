import { joinDuel } from "@repo/duels";
import { duelBody, duelResponse } from "@/lib/duels";

/** Takes the second place. Joining twice answers the same duel. */
export const POST = (request: Request, ctx: RouteContext<"/api/duels/join/[code]">) =>
  duelResponse(async (userId, deps) =>
    joinDuel(deps, userId, (await ctx.params).code, await duelBody(request)),
  );
