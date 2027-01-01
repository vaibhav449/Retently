import { z } from "zod";

/** "Ask my notes": a question the student typed. */
export const askRequestSchema = z.object({ question: z.string().trim().min(3).max(500) });

/** Where part of an answer came from: one passage of one note or PDF. */
export const askSourceSchema = z.strictObject({
  /** The page that shows the note or PDF. */
  href: z.string().startsWith("/"),
  title: z.string(),
  heading: z.string().nullable(),
  /** PDFs only. */
  page: z.number().int().positive().nullable(),
  /** Word for word from the passage; checked on the server. */
  quote: z.string().min(1),
});

/** `answer` is null when the notes don't cover the question; otherwise it has a source. */
export const askReplySchema = z
  .strictObject({
    question: z.string().min(1),
    answer: z.string().min(1).nullable(),
    sources: z.array(askSourceSchema),
  })
  .refine((reply) => (reply.answer !== null) === reply.sources.length > 0, {
    message: "an answer has a source, and only then",
    path: ["sources"],
  });

export type AskReply = z.infer<typeof askReplySchema>;
