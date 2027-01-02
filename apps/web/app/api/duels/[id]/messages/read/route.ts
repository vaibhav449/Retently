import { markRead } from "@repo/duels";
import { duelBody, duelResponse } from "@/lib/duels";

/** The reader has seen the messages up to this number. */
export const POST = (request: Request, ctx: RouteContext<"/api/duels/[id]/messages/read">) =>
  duelResponse(async (userId, deps) =>
    markRead(deps, userId, (await ctx.params).id, await duelBody(request)),
  );
