import { reportRequestSchema } from "@repo/contracts";
import { DISCUSSION } from "./config";
import { DuelError, notFound, parseInput } from "./error";
import { type DuelDeps, duelFor, opponentOf, playerOf, tell, type Tx } from "./record";

type Deps = Pick<DuelDeps, "db" | "clock" | "notify">;

/** The other player. Nobody can be blocked or reported by id: only someone you met in a duel. */
async function opponentIn(deps: Deps, userId: string, duelId: string) {
  const duel = await duelFor(deps, userId, duelId);
  const opponent = opponentOf(duel, userId);
  if (!playerOf(duel, userId) || !opponent) throw notFound("player");
  return { duel, opponent };
}

/** Both directions at once: no new duels, no matches, no invitations and no messages. */
async function block(tx: Tx, blockerId: string, blockedId: string, now: Date): Promise<void> {
  await tx.peerBlock.upsert({
    where: { blockerId_blockedId: { blockerId, blockedId } },
    create: { blockerId, blockedId, createdAt: now },
    update: {},
  });
  await tx.duelDiscussion.updateMany({
    where: {
      status: "invited",
      AND: [
        { duel: { players: { some: { userId: blockerId } } } },
        { duel: { players: { some: { userId: blockedId } } } },
      ],
    },
    data: { status: "expired" },
  });
}

export async function blockOpponent(deps: Deps, userId: string, duelId: string): Promise<void> {
  const { opponent } = await opponentIn(deps, userId, duelId);
  await deps.db.$transaction((tx) => block(tx, userId, opponent.userId, deps.clock.now()));
  tell(deps, [userId, opponent.userId], duelId, "discussion");
}

/** Takes the reader's own block away. One the opponent made stays. */
export async function unblockOpponent(deps: Deps, userId: string, duelId: string): Promise<void> {
  const { opponent } = await opponentIn(deps, userId, duelId);
  await deps.db.peerBlock.deleteMany({
    where: { blockerId: userId, blockedId: opponent.userId },
  });
  tell(deps, [userId, opponent.userId], duelId, "discussion");
}

/**
 * Reports the opponent, with a copy of the evidence: the message and the few before it, or the
 * duel's topic and their name as typed. Also blocks them for the reporter.
 */
export async function reportOpponent(
  deps: Deps,
  userId: string,
  duelId: string,
  body: unknown,
): Promise<void> {
  const input = parseInput(reportRequestSchema, body);
  const { duel, opponent } = await opponentIn(deps, userId, duelId);
  const now = deps.clock.now();

  const messages =
    input.message_seq === null
      ? []
      : await deps.db.message.findMany({
          where: {
            conversation: { discussion: { duelId } },
            seq: { lte: input.message_seq, gte: input.message_seq - DISCUSSION.reportContext },
          },
          orderBy: { seq: "asc" },
          select: { seq: true, senderId: true, body: true, createdAt: true },
        });
  const reported = messages.at(-1);
  if (
    input.message_seq !== null &&
    (reported?.seq !== input.message_seq || reported.senderId !== opponent.userId)
  ) {
    throw new DuelError("invalid_request", "That message isn't from the other player.");
  }

  await deps.db.$transaction(async (tx) => {
    const today = await tx.peerReport.count({
      where: { reporterId: userId, createdAt: { gt: new Date(now.getTime() - 86_400_000) } },
    });
    if (today >= DISCUSSION.reportsPerDay) {
      throw new DuelError("too_fast", "You've sent many reports today. We're looking at them.");
    }
    await tx.peerReport.create({
      data: {
        reporterId: userId,
        reportedId: opponent.userId,
        reason: input.reason,
        details: input.details || null,
        snapshot: {
          duel_id: duel.id,
          topic: duel.topic,
          exam_name: duel.examName,
          name: opponent.user.name,
          subject: duel.discussions.find((entry) => entry.status === "accepted")?.subject ?? null,
          messages: messages.map((message) => ({
            seq: message.seq,
            from: message.senderId === opponent.userId ? "reported" : "reporter",
            body: message.body,
            at: message.createdAt.toISOString(),
          })),
        },
        createdAt: now,
      },
    });
    await block(tx, userId, opponent.userId, now);
  });
  // Never the details: logs are read by more people than reports are.
  console.log(
    `duels: a report (${input.reason}) is waiting: npm run reports --workspace @repo/duels`,
  );
  tell(deps, [userId, opponent.userId], duelId, "discussion");
}
