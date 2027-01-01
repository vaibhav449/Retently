import type { Database } from "@repo/db";
import { SEARCH } from "./config";
import type { Meaning } from "./meaning";
import type { Tx } from "./record";

/** What a search is compared by. */
export interface Searched {
  /** topicKey() of the topic. */
  topicKey: string;
  /** Null when it could not be read: only equal words match then. */
  meaning: Meaning | null;
}

export interface Similarity {
  sameTopic: boolean;
  /** How close the two topics are, up to 1; null when that is not known. */
  topic: number | null;
  /** How close the two notes are, up to 1; null when that is not known. */
  notes: number | null;
}

/** The topic in a form two students' spellings share: "  CPU-Scheduling!" is "cpu scheduling". */
export function topicKey(topic: string): string {
  const lower = topic.normalize("NFKC").toLowerCase();
  // + and # stay, or C, C++ and C# would be one topic.
  const key = lower.replace(/[^\p{L}\p{M}\p{N}+#]+/gu, " ").trim();
  return key || lower.trim();
}

const vectorText = (vector: readonly number[] | null) => vector && `[${vector.join(",")}]`;

/** Keeps the meaning with a duel on the waiting list, so that later searches can compare. */
export async function saveMeaning(tx: Tx, duelId: string, meaning: Meaning): Promise<void> {
  await tx.$executeRaw`
    UPDATE duel_listings
    SET topic_vector = ${vectorText(meaning.topic)}::vector,
      note_vector = ${vectorText(meaning.note)}::vector,
      embedding_model = ${meaning.model}
    WHERE duel_id = ${duelId}::uuid`;
}

/**
 * Compares a search with duels on the waiting list, in the same order. Two topics are the same
 * when their words are, or when their meanings are close enough ("process scheduling" and "CPU
 * scheduling"). A duel listed without a meaning, or with another model's, is compared by words.
 */
export async function compareAll(
  db: Database | Tx,
  search: Searched,
  listings: readonly { duelId: string; topicKey: string }[],
): Promise<Similarity[]> {
  const { meaning } = search;
  const close = new Map<string, { topic: number | null; notes: number | null }>();
  if (meaning && listings.length > 0) {
    const rows = await db.$queryRaw<
      { duelId: string; topic: number | null; notes: number | null }[]
    >`
      SELECT duel_id AS "duelId",
        1 - (topic_vector <=> ${vectorText(meaning.topic)}::vector) AS topic,
        1 - (note_vector <=> ${vectorText(meaning.note)}::vector) AS notes
      FROM duel_listings
      WHERE duel_id = ANY(${listings.map(({ duelId }) => duelId)}::uuid[])
        AND embedding_model = ${meaning.model}`;
    for (const { duelId, topic, notes } of rows) close.set(duelId, { topic, notes });
  }
  return listings.map((listing) => {
    const { topic, notes } = close.get(listing.duelId) ?? { topic: null, notes: null };
    const sameWords = listing.topicKey === search.topicKey;
    return {
      sameTopic: sameWords || (topic ?? 0) >= SEARCH.sameTopic,
      topic: sameWords ? 1 : topic,
      notes,
    };
  });
}
