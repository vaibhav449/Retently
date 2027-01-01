import { z } from "zod";

/** A possible mistake the AI found in a note or PDF. Advice only: the student decides. */
export const noteFindingSchema = z.strictObject({
  id: z.uuid(),
  /** Word for word from the passage; checked on the server before it is stored. */
  quote: z.string().min(1),
  problem: z.string().min(1),
  /** The quote rewritten correctly. */
  correction: z.string().min(1),
  /** The PDF page; null for a note. */
  page: z.number().int().positive().nullable(),
});

/**
 * POST /api/sources/:id/check reads the next few unread parts of the note and answers with
 * everything known so far. The page calls it again while `status` is "more".
 */
export const noteCheckSchema = z.strictObject({
  findings: z.array(noteFindingSchema),
  /** Passages read so far, out of `total` in the note as saved now. */
  checked: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  /** `budget`: today's AI allowance is used up. `failed`: some parts got no usable reply. */
  status: z.enum(["done", "more", "budget", "failed"]),
});

export type NoteFinding = z.infer<typeof noteFindingSchema>;
export type NoteCheck = z.infer<typeof noteCheckSchema>;
