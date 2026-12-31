import { getDb } from "@/lib/db";
import { requestQuestions } from "@/lib/generate-questions";
import { publishIngestJob } from "@/lib/jobs";
import { getPdfForGeneration } from "@/lib/pdf-sources";
import { getSession } from "@/lib/session";

/**
 * "Generate questions" for an uploaded PDF: the same job as a note's (requestQuestions), so the
 * worker, the budget and the /events message are shared. Answers 202 at once.
 */
export async function POST(_request: Request, ctx: RouteContext<"/api/sources/[id]/questions">) {
  const session = await getSession();
  const { id } = await ctx.params;
  const result = await requestQuestions(id, {
    userId: session?.user.id ?? null,
    findNote: (userId, sourceId) => getPdfForGeneration(getDb(), userId, sourceId),
    publish: publishIngestJob,
    now: () => new Date(),
  });
  return Response.json(result.body, { status: result.status });
}
