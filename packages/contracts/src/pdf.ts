import { z } from "zod";

/** POST /api/sources/pdf (multipart, field `file`): the PDF is stored and its text extracted. */
export const uploadPdfResponseSchema = z.strictObject({
  source_id: z.uuid(),
  title: z.string().min(1),
  /** Pages in the PDF, including any without text. */
  pages: z.number().int().positive(),
});

/** Why an upload was refused. `no_text`: a scanned or handwritten PDF, which is not read yet. */
export const uploadPdfErrorSchema = z.strictObject({
  error: z.enum(["no_file", "too_large", "not_a_pdf", "unreadable", "too_many_pages", "no_text"]),
  message: z.string(),
});

export type UploadPdfResponse = z.infer<typeof uploadPdfResponseSchema>;
export type UploadPdfError = z.infer<typeof uploadPdfErrorSchema>;
