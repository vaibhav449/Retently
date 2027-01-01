import type { Database } from "@repo/db";
import { type CheckDeps, checkSource, dismissFinding } from "@repo/ingest";
import { z } from "zod";

// Someone else's note answers 404, the same as a missing one, so ids cannot be probed.
const notFound = () => Response.json({ error: "not_found" }, { status: 404 });
const signedOut = () => Response.json({ error: "Sign in first" }, { status: 401 });

/** POST /api/sources/:id/check: reads the next unread parts of the user's note or PDF. */
export async function checkNote(
  deps: CheckDeps,
  userId: string | null,
  sourceId: string,
): Promise<Response> {
  if (userId === null) return signedOut();
  if (!z.uuid().safeParse(sourceId).success) return notFound();
  const owned = await deps.db.source.count({ where: { id: sourceId, ownerId: userId } });
  if (owned === 0) return notFound();
  return Response.json(await checkSource(sourceId, deps));
}

/** DELETE /api/findings/:id: the student chose Ignore. */
export async function ignoreFinding(
  db: Database,
  userId: string | null,
  findingId: string,
): Promise<Response> {
  if (userId === null) return signedOut();
  if (!z.uuid().safeParse(findingId).success) return notFound();
  const done = await dismissFinding(db, userId, findingId, new Date());
  return done ? new Response(null, { status: 204 }) : notFound();
}
