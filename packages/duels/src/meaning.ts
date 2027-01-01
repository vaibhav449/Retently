import type { Database } from "@repo/db";
import { loadDrafts } from "@repo/ingest";
import { type EmbedDeps, embedTexts, similarityText } from "@repo/llm";

/** A topic, and the note picked with it, as vectors that lie close when the meanings are close. */
export interface Meaning {
  topic: number[];
  /** Null without a note, or when the note has no text. */
  note: number[] | null;
  /** Vectors of different models can't be compared. */
  model: string;
}

/** Null when the meaning is not known: topics then match by their text only. */
export type ReadMeaning = (
  userId: string,
  topic: string,
  sourceId: string | null,
) => Promise<Meaning | null>;

/** What a note is about: its title and headings, then how it begins. Pure. */
export function gistOf(
  title: string,
  passages: readonly { heading: string | null; text: string }[],
): string | null {
  if (passages.length === 0) return null;
  const headings = new Set(passages.map(({ heading }) => heading).filter(Boolean));
  const opening = passages.map(({ text }) => text).join("\n");
  return `${[title, ...headings].join(". ").slice(0, 1_000)}\n${opening.slice(0, 2_000)}`;
}

async function readGist(db: Database, sourceId: string): Promise<string | null> {
  const source = await db.source.findUnique({
    where: { id: sourceId },
    select: { title: true, document: { select: { title: true } } },
  });
  if (!source) return null;
  const { drafts } = await loadDrafts(db, sourceId);
  return gistOf(source.document?.title ?? source.title, drafts);
}

/**
 * Reads the meaning of a topic and a note with one call to the embedding model, charged to the
 * student. Never fails: a search without it still finds the same words.
 */
export function meaningReader(deps: EmbedDeps): ReadMeaning {
  return async (userId, topic, sourceId) => {
    try {
      const gist = sourceId === null ? null : await readGist(deps.db, sourceId);
      const texts = gist === null ? [topic] : [topic, gist];
      const [topicVector, noteVector] = await embedTexts(deps, userId, texts.map(similarityText));
      if (!topicVector) return null;
      return {
        topic: topicVector,
        note: noteVector ?? null,
        model: deps.embeddingModel.modelId,
      };
    } catch (error) {
      console.warn("duels: matching by words only:", String(error));
      return null;
    }
  };
}
