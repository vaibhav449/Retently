import type { Database } from "@repo/db";
import { type EmbedDeps, EMBEDDING_MODEL_ID, embedTexts, passageText } from "@repo/llm";
import { SHORT_CHUNKING } from "./chunker";
import { contentHash } from "./hash";
import { type Draft, IngestError, loadDrafts } from "./ingest";

/** Bump when notes are split differently: every source is then split again. */
const SPLIT_VERSION = "split-v1";

/** Whose passages: everything a student owns, or one source. */
export type PassageScope = { ownerId: string } | { sourceId: string };

const sourcesIn = (scope: PassageScope) =>
  "ownerId" in scope ? { ownerId: scope.ownerId } : { id: scope.sourceId };

/**
 * Makes `passages` match the notes as saved now. Only sources edited since last time are split
 * again, and only passages whose words changed are replaced, so the rest keep their embedding.
 */
export async function syncPassages(db: Database, scope: PassageScope): Promise<void> {
  const sources = await db.source.findMany({
    where: sourcesIn(scope),
    select: { id: true, indexedAs: true, document: { select: { version: true } } },
  });
  for (const source of sources) {
    // The version is read before the text: an edit in between only means one more sync.
    const indexedAs = `${SPLIT_VERSION}:${source.document?.version ?? "file"}`;
    if (source.indexedAs === indexedAs) continue;
    let drafts: Draft[];
    try {
      ({ drafts } = await loadDrafts(db, source.id, SHORT_CHUNKING));
    } catch (error) {
      // Deleted meanwhile, or it has no text: the other notes can still be searched.
      if (error instanceof IngestError) continue;
      throw error;
    }
    const rows = drafts.map((draft) => ({
      sourceId: source.id,
      page: draft.pageStart ?? null,
      heading: draft.heading,
      text: draft.text,
      contentHash: contentHash(`${draft.heading ?? ""}\n${draft.text}`),
    }));
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`passages:${source.id}`}))`;
      await tx.passage.deleteMany({
        where: { sourceId: source.id, contentHash: { notIn: rows.map((row) => row.contentHash) } },
      });
      await tx.passage.createMany({ data: rows, skipDuplicates: true });
      await tx.$executeRaw`
        UPDATE passages SET words = to_tsvector('english', coalesce(heading, '') || ' ' || text)
        WHERE source_id = ${source.id}::uuid AND words IS NULL`;
      await tx.source.update({ where: { id: source.id }, data: { indexedAs } });
    });
  }
}

const vectorText = (vector: readonly number[]) => `[${vector.join(",")}]`;

/**
 * Embeds up to `limit` passages that have no embedding yet, newest source first, charged to the
 * owner. Returns how many are still waiting.
 */
export async function embedPassages(
  deps: EmbedDeps,
  ownerId: string,
  scope: PassageScope,
  limit: number,
): Promise<number> {
  const { db } = deps;
  const where = { embeddingModel: null, source: sourcesIn(scope) };
  const waiting = await db.passage.findMany({
    where,
    orderBy: [{ source: { createdAt: "desc" } }, { id: "asc" }],
    take: limit,
    select: { id: true, heading: true, text: true },
  });
  if (waiting.length === 0) return 0;
  const vectors = await embedTexts(deps, ownerId, waiting.map(passageText));
  await db.$executeRaw`
    UPDATE passages p
    SET embedding = v.embedding::vector, embedding_model = ${EMBEDDING_MODEL_ID}
    FROM unnest(${waiting.map((p) => p.id)}::uuid[], ${vectors.map(vectorText)}::text[])
      AS v(id, embedding)
    WHERE p.id = v.id`;
  return db.passage.count({ where });
}

export interface FoundPassage {
  id: string;
  sourceId: string;
  /** Set for a note, null for a PDF. */
  documentId: string | null;
  title: string;
  page: number | null;
  heading: string | null;
  text: string;
}

/**
 * Passages shown per question. Measured on 2027-01-01 with the questions in eval/ask on 170
 * passages: by meaning alone the right passage came first for 21 of 24 questions and in the top 3
 * for all; by words alone for 8 and 14. Merging the two lists as equals gave 16 and 20, so meaning
 * leads and words only add their best few.
 */
const BY_MEANING = 5;
const BY_WORDS = 2;

/**
 * The owner's passages that best fit the question: the nearest by meaning, then the best by words
 * (any word of the question). Words catch exact terms such as "FCFS", and passages not embedded
 * yet. Without `vector`, words fill every place.
 */
export function searchPassages(
  db: Database,
  ownerId: string,
  question: string,
  vector: readonly number[] | null,
): Promise<FoundPassage[]> {
  const total = BY_MEANING + BY_WORDS;
  const near = vector && vectorText(vector);
  return db.$queryRaw<FoundPassage[]>`
    WITH mine AS (
      SELECT p.id, p.words
      FROM passages p
      JOIN sources s ON s.id = p.source_id
      WHERE s.owner_id = ${ownerId}
    ),
    asked AS (
      SELECT nullif(replace(plainto_tsquery('english', ${question})::text, '&', '|'), '')::tsquery
        AS words
    ),
    by_words AS (
      SELECT mine.id,
        row_number() OVER (ORDER BY ts_rank(mine.words, asked.words, 1) DESC, mine.id)::int AS place
      FROM mine, asked
      WHERE mine.words @@ asked.words
      ORDER BY place
      LIMIT ${total}
    ),
    by_meaning AS (
      SELECT p.id, row_number() OVER (ORDER BY p.embedding <=> ${near}::vector, p.id)::int AS place
      FROM passages p
      JOIN sources s ON s.id = p.source_id
      WHERE s.owner_id = ${ownerId} AND p.embedding IS NOT NULL AND ${near}::text IS NOT NULL
      ORDER BY place
      LIMIT ${BY_MEANING}
    )
    SELECT p.id, p.source_id AS "sourceId", s.document_id AS "documentId",
      coalesce(d.title, s.title) AS title, p.page, p.heading, p.text
    FROM by_words w
    FULL JOIN by_meaning m ON m.id = w.id
    JOIN passages p ON p.id = coalesce(w.id, m.id)
    JOIN sources s ON s.id = p.source_id
    LEFT JOIN documents d ON d.id = s.document_id
    ORDER BY m.place NULLS LAST, w.place
    LIMIT ${total}`;
}
