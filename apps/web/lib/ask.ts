import { type AskReply, askReplySchema, askRequestSchema } from "@repo/contracts";
import { type AskDeps, askNotes, type NotesAnswer } from "@repo/ingest";
import { BudgetExceededError, NoObjectGeneratedError } from "@repo/llm";

export type AskOutcome = { ok: true; reply: AskReply } | { ok: false; message: string };

export const ASK_MESSAGES = {
  invalid: "Write a question of 3 to 500 characters.",
  budget: "You’ve used today’s AI allowance. You can ask again tomorrow.",
  failed: "Couldn’t answer just now. Try again in a moment.",
} as const;

/** What the page shows: the answer with a link to each note or PDF it came from. */
export function toReply(question: string, { answer, sources }: NotesAnswer): AskReply {
  return askReplySchema.parse({
    question,
    answer,
    sources: sources.map(({ passage, quote }) => ({
      href: passage.documentId
        ? `/notes/${passage.documentId}`
        : `/notes/pdf/${passage.sourceId}${passage.page ? `#page-${passage.page}` : ""}`,
      title: passage.title,
      heading: passage.heading,
      page: passage.page,
      quote,
    })),
  });
}

/** Answers from the student's own notes only. Unexpected errors are left to the caller. */
export async function answerFromNotes(
  deps: AskDeps,
  userId: string,
  input: unknown,
): Promise<AskOutcome> {
  const request = askRequestSchema.safeParse({ question: input });
  if (!request.success) return { ok: false, message: ASK_MESSAGES.invalid };
  const { question } = request.data;
  try {
    return { ok: true, reply: toReply(question, await askNotes(deps, userId, question)) };
  } catch (error) {
    if (error instanceof BudgetExceededError) return { ok: false, message: ASK_MESSAGES.budget };
    if (NoObjectGeneratedError.isInstance(error)) {
      return { ok: false, message: ASK_MESSAGES.failed };
    }
    throw error;
  }
}
