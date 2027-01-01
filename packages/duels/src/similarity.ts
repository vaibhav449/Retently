/** What a search, or a duel on the waiting list, is compared by. */
export interface Comparable {
  /** topicKey() of the topic. */
  topicKey: string;
  /** The note or PDF that was picked, if any. */
  sourceId: string | null;
}

export interface Similarity {
  sameTopic: boolean;
  /** How close the two notes are, from 0 to 1; null when that is not known. */
  notes: number | null;
}

/** The topic in a form two students' spellings share: "  CPU-Scheduling!" is "cpu scheduling". */
export function topicKey(topic: string): string {
  const lower = topic.normalize("NFKC").toLowerCase();
  // + and # stay, or C, C++ and C# would be one topic.
  const key = lower.replace(/[^\p{L}\p{M}\p{N}+#]+/gu, " ").trim();
  return key || lower.trim();
}

/**
 * THE PLACE FOR EMBEDDINGS (IMPLEMENTATION_PLAN.md §10, decision D-G5).
 *
 * Compares a search with every duel on the waiting list, in the same order. Until the embedding
 * model is agreed, topics match by their text only, and nothing is known about the notes. With
 * embeddings, `sameTopic` becomes "similarity above the calibrated threshold" and `notes` the
 * similarity of the two notes. Ranking, filters, listing and joining need no change.
 */
export function compareAll(
  search: Comparable,
  listings: readonly Comparable[],
): Promise<Similarity[]> {
  return Promise.resolve(
    listings.map((listing) => ({
      sameTopic: listing.topicKey === search.topicKey,
      notes: null,
    })),
  );
}
