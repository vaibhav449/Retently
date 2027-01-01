import { getDb } from "./db";

export interface NoteOption {
  /** The `sources` id. */
  id: string;
  title: string;
  kind: "note" | "pdf";
}

/** The student's notes and PDFs, for picking one in a duel. Newest first. */
export async function noteOptions(userId: string): Promise<NoteOption[]> {
  const sources = await getDb().source.findMany({
    where: { ownerId: userId },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: 200,
    select: { id: true, kind: true, title: true, document: { select: { title: true } } },
  });
  return sources.map(({ id, kind, title, document }) => ({
    id,
    kind,
    title: document?.title || title,
  }));
}
