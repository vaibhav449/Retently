import { createDuel, listDuels } from "@repo/duels";
import { duelBody, duelResponse } from "@/lib/duels";

/** The student's duels: their turn, waiting for someone, finished. */
export const GET = () => duelResponse((userId, deps) => listDuels(deps, userId));

/** A new duel. With `listed` it goes on the waiting list, unless someone suitable already waits. */
export const POST = (request: Request) =>
  duelResponse(async (userId, deps) => createDuel(deps, userId, await duelBody(request)), 201);
