import { getDb } from "@/lib/db";
import { localFileStore, uploadPdf } from "@/lib/pdf-sources";
import { getSession } from "@/lib/session";

/**
 * Upload a PDF (multipart form, field `file`): stores it and its pages' text and answers 201 with
 * the new source. Questions are made afterwards, by POST /api/sources/:id/questions.
 */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Sign in to upload a PDF" }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "no_file", message: "Choose a PDF to upload." }, { status: 400 });
  }
  const result = await uploadPdf({ db: getDb(), files: localFileStore() }, session.user.id, {
    name: file.name,
    size: file.size,
    bytes: async () => new Uint8Array(await file.arrayBuffer()),
  });
  return Response.json(result.body, { status: result.status });
}
