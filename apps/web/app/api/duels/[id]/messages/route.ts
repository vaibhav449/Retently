import { readMessages, sendMessage } from "@repo/duels";
import { duelBody, duelResponse } from "@/lib/duels";

/** A page of the room's messages: the newest, or those before or after a number. */
export const GET = (request: Request, ctx: RouteContext<"/api/duels/[id]/messages">) =>
  duelResponse(async (userId, deps) => {
    const query = Object.fromEntries(new URL(request.url).searchParams);
    return readMessages(deps, userId, (await ctx.params).id, query);
  });

/** Sends a message. Trying again with the same client_msg_id stores it once. */
export const POST = (request: Request, ctx: RouteContext<"/api/duels/[id]/messages">) =>
  duelResponse(
    async (userId, deps) =>
      sendMessage(deps, userId, (await ctx.params).id, await duelBody(request)),
    201,
  );
