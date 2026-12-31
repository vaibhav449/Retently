import { z } from "zod";
import { citationSchema } from "./citation";

/** "Explain from my notes": the student asks why their last wrong answer to an item was wrong. */
export const explanationRequestSchema = z.object({ item_id: z.uuid() });

/**
 * The reply. When `supported` is false the notes don't back an explanation: the screen shows only
 * the correct answer and the source, never `explanation`, and `quote` is null.
 */
export const explanationSchema = z
  .object({
    item_id: z.uuid(),
    supported: z.boolean(),
    explanation: z.string().min(1),
    /** Word for word from the source passage; checked on the server before it is stored. */
    quote: z.string().min(1).nullable(),
    your_answer: z.string().min(1),
    correct_answer: z.string().min(1),
    citation: citationSchema,
    /** True when this was read from the cache, so no model was called. */
    cached: z.boolean(),
  })
  .refine((reply) => reply.supported === (reply.quote !== null), {
    message: "a supported explanation has a quote, and only then",
    path: ["quote"],
  });

export type ExplanationRequest = z.infer<typeof explanationRequestSchema>;
export type ExplanationReply = z.infer<typeof explanationSchema>;
