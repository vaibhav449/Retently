import { getDb } from "@/lib/db";
import { ignoreFinding } from "@/lib/note-check";
import { getSession } from "@/lib/session";

/** "Ignore" on a possible mistake: it is not shown again. */
export async function DELETE(_request: Request, ctx: RouteContext<"/api/findings/[id]">) {
  const session = await getSession();
  const { id } = await ctx.params;
  return ignoreFinding(getDb(), session?.user.id ?? null, id);
}
