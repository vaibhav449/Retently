import type { Confidence } from "@repo/contracts";
import { type Database, itemsReadableBy } from "@repo/db";
import { createDefaultRegistry } from "@repo/revision";
import { cardStateSchema } from "@repo/scheduler";

const confidenceLevels = [
  { confidence: "no_idea", label: "No idea", nominal: 25 },
  { confidence: "think_so", label: "Think so", nominal: 60 },
  { confidence: "sure", label: "Sure", nominal: 90 },
] as const satisfies readonly { confidence: Confidence; label: string; nominal: number }[];

export async function loadProgress(db: Database, userId: string, now: Date) {
  const item = { ...itemsReadableBy(userId), retiredAt: null };
  const since = new Date(now.getTime() - 90 * 86_400_000);
  const [items, outcomes, misconceptions, misconceptionCount] = await Promise.all([
    db.item.findMany({
      where: item,
      select: {
        sourceChunk: {
          select: {
            source: {
              select: { id: true, title: true, document: { select: { id: true, title: true } } },
            },
          },
        },
        cardStates: {
          where: { userId },
          select: { schedulerVersion: true, state: true },
        },
      },
    }),
    db.reviewLog.groupBy({
      by: ["confidence", "correct"],
      where: { userId, item, context: "solo", reviewedAt: { gte: since, lte: now } },
      _count: { _all: true },
    }),
    db.cardState.findMany({
      where: { userId, item, misconceptionUntil: { not: null } },
      orderBy: [{ updatedAt: "desc" }, { itemId: "asc" }],
      take: 8,
      select: {
        itemId: true,
        misconceptionUntil: true,
        item: {
          select: {
            prompt: true,
            answer: true,
            sourceChunk: {
              select: {
                source: {
                  select: { title: true, document: { select: { id: true, title: true } } },
                },
              },
            },
          },
        },
      },
    }),
    db.cardState.count({ where: { userId, item, misconceptionUntil: { not: null } } }),
  ]);

  const calibration = confidenceLevels.map(({ confidence, label, nominal }) => {
    const right =
      outcomes.find((outcome) => outcome.confidence === confidence && outcome.correct)?._count
        ._all ?? 0;
    const wrong =
      outcomes.find((outcome) => outcome.confidence === confidence && !outcome.correct)?._count
        ._all ?? 0;
    const total = right + wrong;
    return {
      label,
      nominal,
      right,
      total,
      accuracy: total ? Math.round((100 * right) / total) : null,
    };
  });

  const topics = new Map<
    string,
    { label: string; noteId: string | null; total: number; seen: number; recall: number }
  >();
  const registry = createDefaultRegistry();
  for (const current of items) {
    const { source } = current.sourceChunk;
    const topic = topics.get(source.id) ?? {
      label: source.document?.title ?? source.title,
      noteId: source.document?.id ?? null,
      total: 0,
      seen: 0,
      recall: 0,
    };
    topic.total += 1;
    const card = current.cardStates[0];
    if (card) {
      topic.recall += registry
        .get(card.schedulerVersion)
        .retrievability(cardStateSchema.parse(card.state), now);
      topic.seen += 1;
    }
    topics.set(source.id, topic);
  }

  return {
    calibration,
    totalReviews: calibration.reduce((total, bucket) => total + bucket.total, 0),
    correctReviews: calibration.reduce((total, bucket) => total + bucket.right, 0),
    topics: [...topics]
      .map(([id, topic]) => ({
        id,
        label: topic.label,
        noteId: topic.noteId,
        total: topic.total,
        seen: topic.seen,
        mastery: topic.seen ? Math.round((100 * topic.recall) / topic.seen) : null,
      }))
      .sort((a, b) => (a.mastery ?? 101) - (b.mastery ?? 101) || a.label.localeCompare(b.label)),
    misconceptions,
    misconceptionCount,
  };
}
