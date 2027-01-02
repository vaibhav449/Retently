import { searchDuels } from "@repo/duels";
import { duelBody, duelResponse } from "@/lib/duels";

/** Who is waiting for a duel like this one? Creates nothing. */
export const POST = (request: Request) =>
  duelResponse(async (userId, deps) => searchDuels(deps, userId, await duelBody(request)));
