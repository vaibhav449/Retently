import {
  type DuelDifficulty,
  type DuelListing,
  type DuelPurpose,
  type DuelSearchRequest,
  type DuelSearchResponse,
  duelSearchRequestSchema,
  examLabel,
} from "@repo/contracts";
import type { Database } from "@repo/db";
import { SEARCH } from "./config";
import { notFound, parseInput } from "./error";
import type { Meaning, ReadMeaning } from "./meaning";
import { displayName } from "./names";
import type { Clock, Tx } from "./record";
import { compareAll, type Similarity, topicKey } from "./similarity";

export { topicKey } from "./similarity";

/** Throws a DuelError when a topic may not be shown to strangers. */
export type TopicCheck = (userId: string, topic: string, examName: string | null) => Promise<void>;

export interface SearchFields {
  difficulty: DuelDifficulty;
  purpose: DuelPurpose;
  examKey: string | null;
  examName: string | null;
}

export interface Candidate extends SearchFields {
  listedAt: Date;
  /** The two played each other in the last week. */
  playedLately: boolean;
  similarity: Similarity;
}

const sameExam = (a: SearchFields, b: SearchFields) =>
  a.purpose === b.purpose &&
  a.examKey === b.examKey &&
  topicKey(a.examName ?? "") === topicKey(b.examName ?? "");

/**
 * Splits the waiting list into matches and the rest. A match has the same topic, purpose and exam.
 * Among matches the closest note comes first, then the same difficulty, then the longest wait;
 * among the rest the closest topic, then the longest wait. In both, people this student played in
 * the last week come after everyone else. Pure.
 */
export function rank<T extends Candidate>(
  search: SearchFields,
  candidates: readonly T[],
): { matches: T[]; open: T[] } {
  const matches: T[] = [];
  const open: T[] = [];
  for (const candidate of candidates) {
    const fits = candidate.similarity.sameTopic && sameExam(search, candidate);
    (fits ? matches : open).push(candidate);
  }
  const byWait = (a: T, b: T) => a.listedAt.getTime() - b.listedAt.getTime();
  const newFacesFirst = (a: T, b: T) => Number(a.playedLately) - Number(b.playedLately);
  const level = (candidate: T) => Number(candidate.difficulty === search.difficulty);
  matches.sort(
    (a, b) =>
      newFacesFirst(a, b) ||
      (b.similarity.notes ?? -1) - (a.similarity.notes ?? -1) ||
      level(b) - level(a) ||
      byWait(a, b),
  );
  open.sort(
    (a, b) =>
      newFacesFirst(a, b) ||
      (b.similarity.topic ?? -1) - (a.similarity.topic ?? -1) ||
      byWait(a, b),
  );
  return { matches, open };
}

/** People this student is never shown: themselves, and anyone blocked either way. */
async function hidden(db: Database | Tx, userId: string): Promise<string[]> {
  const blocks = await db.peerBlock.findMany({
    where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
  });
  return [userId, ...blocks.flatMap((block) => [block.blockerId, block.blockedId])];
}

/** People this student played in the last week. */
async function opponentsLately(db: Database | Tx, userId: string, now: Date): Promise<Set<string>> {
  const since = new Date(now.getTime() - SEARCH.rematchMs);
  const players = await db.duelPlayer.findMany({
    where: {
      userId: { not: userId },
      duel: {
        players: { some: { userId } },
        AND: { players: { some: { slot: 2, joinedAt: { gt: since } } } },
      },
    },
    select: { userId: true },
  });
  return new Set(players.map((player) => player.userId));
}

/** The waiting list as this student may see it, best match first. */
export async function findMatches(
  db: Database | Tx,
  userId: string,
  input: Pick<
    DuelSearchRequest,
    "topic" | "difficulty" | "purpose" | "exam_key" | "exam_name" | "source_id" | "seen"
  >,
  now: Date,
  meaning: Meaning | null,
): Promise<DuelSearchResponse> {
  const [notShown, lately] = await Promise.all([
    hidden(db, userId),
    opponentsLately(db, userId, now),
  ]);
  const listings = await db.duelListing.findMany({
    where: {
      userId: { notIn: notShown },
      duel: {
        joinBy: { gt: now },
        status: { in: ["waiting", "writing", "ready"] },
        code: { notIn: input.seen },
      },
    },
    orderBy: { listedAt: "asc" },
    take: SEARCH.maxListings,
    include: {
      user: { select: { name: true } },
      duel: { include: { players: { select: { slot: true } } } },
    },
  });
  const waiting = listings.filter((listing) => listing.duel.players.length === 1);
  const similarities = await compareAll(db, { topicKey: topicKey(input.topic), meaning }, waiting);
  const candidates = waiting.map((listing, index) => ({
    listing,
    difficulty: listing.duel.difficulty,
    purpose: listing.duel.purpose,
    examKey: listing.duel.examKey,
    examName: listing.duel.examName,
    listedAt: listing.listedAt,
    playedLately: lately.has(listing.userId),
    similarity: similarities[index] ?? { sameTopic: false, topic: null, notes: null },
  }));
  const { matches, open } = rank(
    {
      difficulty: input.difficulty,
      purpose: input.purpose,
      examKey: input.exam_key,
      examName: input.exam_name,
    },
    candidates,
  );
  const card = ({ listing, similarity }: (typeof candidates)[number]): DuelListing => ({
    code: listing.duel.code,
    from: displayName(listing.user.name),
    topic: listing.duel.topic,
    difficulty: listing.duel.difficulty,
    purpose: listing.duel.purpose,
    exam: examLabel(listing.duel.examKey, listing.duel.examName),
    seconds_per_question: listing.duel.secondsPerQuestion,
    with_notes: listing.duel.status === "waiting",
    similar_notes: (similarity.notes ?? 0) >= SEARCH.similarNotes,
    listed_at: listing.listedAt.toISOString(),
  });
  return {
    matches: matches.slice(0, SEARCH.maxMatches).map(card),
    open: open.slice(0, SEARCH.maxOpen).map(card),
  };
}

/** "Find someone": looks only; nothing is created until the student joins or decides to wait. */
export async function searchDuels(
  deps: { db: Database; clock: Clock; readMeaning: ReadMeaning },
  userId: string,
  body: unknown,
): Promise<DuelSearchResponse> {
  const input = parseInput(duelSearchRequestSchema, body);
  if (input.source_id !== null) {
    const own = await deps.db.source.count({ where: { id: input.source_id, ownerId: userId } });
    if (own === 0) throw notFound("note");
  }
  const meaning = await deps.readMeaning(userId, input.topic, input.source_id);
  return findMatches(deps.db, userId, input, deps.clock.now(), meaning);
}
