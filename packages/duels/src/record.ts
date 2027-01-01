import type {
  ChatMessageEvent,
  DuelChange,
  DuelGenerateJob,
  DuelUpdatedEvent,
} from "@repo/contracts";
import type { Database } from "@repo/db";
import { z } from "zod";
import { DISCUSSION, DUEL, TRANSACTION_OPTIONS } from "./config";
import { notFound } from "./error";
import { resultOf, type ScoredAnswer, tally, type Tally } from "./score";

export interface Clock {
  now(): Date;
}

export type DuelEvent = DuelUpdatedEvent | ChatMessageEvent;

export interface DuelDeps {
  db: Database;
  clock: Clock;
  /** What one student's AI calls may cost per local day, in USD. */
  dailyBudgetUsd: number;
  /** Asks the worker to write a duel's questions. Rejects when the queue did not take the job. */
  enqueue(job: DuelGenerateJob): Promise<void>;
  /** Tells a player's open pages. Must not throw or wait: a lost event does no harm. */
  notify(userId: string, event: DuelEvent): void;
}

export type Tx = Parameters<Parameters<Database["$transaction"]>[0]>[0];

/** Postgres would reject a malformed id; here it simply matches nothing. */
function checkId(duelId: string): void {
  if (!z.uuid().safeParse(duelId).success) throw notFound();
}

const duelInclude = {
  players: {
    orderBy: { slot: "asc" },
    include: { user: { select: { name: true } } },
  },
  questions: { orderBy: { position: "asc" }, include: { answers: true } },
  listing: { select: { listedAt: true } },
  discussions: {
    orderBy: { createdAt: "desc" },
    include: { conversation: { include: { members: true } } },
  },
} as const;

export function findDuel(db: Database | Tx, duelId: string) {
  return db.duel.findUnique({ where: { id: duelId }, include: duelInclude });
}

export function findDuels(db: Database, duelIds: string[]) {
  return db.duel.findMany({ where: { id: { in: duelIds } }, include: duelInclude });
}

/** A duel with everything a page or a rule needs to know about it. */
export type DuelRecord = NonNullable<Awaited<ReturnType<typeof findDuel>>>;
export type PlayerRecord = DuelRecord["players"][number];
export type QuestionRecord = DuelRecord["questions"][number];
export type AnswerRecord = QuestionRecord["answers"][number];

export const playerOf = (duel: DuelRecord, userId: string): PlayerRecord | undefined =>
  duel.players.find((player) => player.userId === userId);

export const opponentOf = (duel: DuelRecord, userId: string): PlayerRecord | undefined =>
  duel.players.find((player) => player.userId !== userId);

export const answerOf = (question: QuestionRecord, userId: string): AnswerRecord | undefined =>
  question.answers.find((answer) => answer.userId === userId);

export const limitMs = (duel: Pick<DuelRecord, "secondsPerQuestion">): number =>
  duel.secondsPerQuestion * 1_000;

/** The player's settled answers up to question `reach`, as scoring sees them. */
export function settledAnswers(
  duel: DuelRecord,
  userId: string,
  reach: number = Number.POSITIVE_INFINITY,
): ScoredAnswer[] {
  return duel.questions.flatMap((question) => {
    const answer = answerOf(question, userId);
    if (question.position > reach || !answer?.answeredAt) return [];
    return [
      {
        correct: answer.correct === true,
        latencyMs: answer.latencyMs ?? 0,
        voided: question.voidedAt !== null,
      },
    ];
  });
}

export const tallyOf = (duel: DuelRecord, userId: string, reach?: number): Tally =>
  tally(settledAnswers(duel, userId, reach));

/** The question the player has open: shown, and not answered yet. */
export function openQuestion(duel: DuelRecord, userId: string) {
  for (const question of duel.questions) {
    const answer = answerOf(question, userId);
    if (answer && answer.answeredAt === null) return { question, answer };
  }
  return null;
}

const over = (duel: DuelRecord) => duel.status === "finished" || duel.status === "cancelled";

const later = (from: Date, ms: number) => new Date(from.getTime() + ms);

/** What time alone has changed: nothing here waits for a scheduled job. Pure. */
export function dueChanges(duel: DuelRecord, now: Date) {
  const limit = limitMs(duel);
  const open = duel.players.flatMap((player) => {
    const found = openQuestion(duel, player.userId);
    return found ? [{ player, ...found }] : [];
  });
  const timeUp = duel.playBy !== null && now > duel.playBy;
  const timedOut =
    duel.status === "ready"
      ? open.filter(({ answer }) => timeUp || now > later(answer.presentedAt, limit + DUEL.graceMs))
      : [];
  const joined = duel.players.length > 1 || duel.playBy !== null;
  const nobodyCame = !over(duel) && !joined && now > duel.joinBy;
  const givenUp =
    joined &&
    (duel.status === "writing" || duel.status === "failed") &&
    now > later(duel.writeRequestedAt ?? duel.createdAt, DUEL.writingGivenUpMs);
  const expired = duel.discussions.filter(
    (discussion) => discussion.status === "invited" && now > discussion.respondBy,
  );
  return {
    timedOut,
    timeUp: timeUp && duel.status === "ready",
    cancel: nobodyCame || givenUp,
    expired,
  };
}

const nothingDue = (due: ReturnType<typeof dueChanges>) =>
  due.timedOut.length === 0 && !due.timeUp && !due.cancel && due.expired.length === 0;

/** Every player's last answer is in, or the time to play is up. */
const readyToSettle = (duel: DuelRecord, timeUp: boolean) =>
  duel.status === "ready" &&
  duel.playBy !== null &&
  (timeUp || duel.players.every((player) => player.finishedAt !== null));

/** Writes the result of a duel whose play is over. Works it out from the answers every time. */
async function settle(tx: Tx, duel: DuelRecord, now: Date): Promise<void> {
  const result = resultOf(
    duel.players.map((player) => ({
      slot: player.slot,
      finished: player.finishedAt !== null,
      tally: tallyOf(duel, player.userId),
    })),
  );
  await tx.duel.update({
    where: { id: duel.id },
    data: {
      status: "finished",
      finishedAt: duel.finishedAt ?? now,
      outcome: result.outcome,
      winnerSlot: result.winnerSlot,
    },
  });
}

/** Reads the duel again after a change; it is locked, so it cannot have disappeared. */
async function reload(tx: Tx, duelId: string): Promise<DuelRecord> {
  const duel = await findDuel(tx, duelId);
  if (!duel) throw notFound();
  return duel;
}

/** The result of a finished duel again, after a question stopped counting. */
export async function resettle(tx: Tx, duelId: string, now: Date): Promise<void> {
  const duel = await reload(tx, duelId);
  // Who finished does not change, so a walkover stays one.
  if (duel.status === "finished" && duel.outcome !== "no_contest") await settle(tx, duel, now);
}

/** Applies everything that time has changed, and settles the duel if its play is over. */
async function applyDue(tx: Tx, duel: DuelRecord, now: Date, changes: Set<DuelChange>) {
  const due = dueChanges(duel, now);
  let current = duel;
  if (!nothingDue(due)) {
    for (const { player, question, answer } of due.timedOut) {
      const at = later(answer.presentedAt, limitMs(duel));
      await tx.duelAnswer.update({
        where: { questionId_userId: { questionId: question.id, userId: player.userId } },
        data: { answeredAt: at, correct: false, optionId: null, latencyMs: limitMs(duel) },
      });
      if (question.position === duel.questions.length) {
        await tx.duelPlayer.update({
          where: { duelId_userId: { duelId: duel.id, userId: player.userId } },
          data: { finishedAt: at },
        });
      }
      changes.add("progress");
    }
    if (due.cancel) {
      await tx.duel.update({
        where: { id: duel.id },
        data: { status: "cancelled", failure: null },
      });
      await tx.duelListing.deleteMany({ where: { duelId: duel.id } });
      changes.add("finished");
    }
    if (due.expired.length > 0) {
      await tx.duelDiscussion.updateMany({
        where: { id: { in: due.expired.map((discussion) => discussion.id) } },
        data: { status: "expired" },
      });
      changes.add("discussion");
    }
    current = await reload(tx, duel.id);
  }
  if (readyToSettle(current, due.timeUp)) {
    await settle(tx, current, now);
    changes.add("finished");
    current = await reload(tx, duel.id);
  }
  return current;
}

/** What a rule works with while it holds the duel. */
export interface Locked {
  tx: Tx;
  duel: DuelRecord;
  now: Date;
  /** What to tell both players once this is committed. */
  changes: Set<DuelChange>;
  /** Settles the duel if `change` finished its play, and returns it as it is now. */
  refresh: () => Promise<DuelRecord>;
}

/**
 * Runs `work` on the duel under its row lock, with every deadline already applied, and tells both
 * players afterwards. Everything that changes a duel goes through here, so two clicks at once, or
 * both players finishing together, happen one after the other.
 */
export async function withLockedDuel<T>(
  deps: Pick<DuelDeps, "db" | "clock" | "notify">,
  duelId: string,
  work: (locked: Locked) => Promise<T>,
): Promise<T> {
  checkId(duelId);
  const changes = new Set<DuelChange>();
  let players: string[] = [];
  const result = await deps.db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM duels WHERE id = ${duelId}::uuid FOR UPDATE`;
    const found = await findDuel(tx, duelId);
    if (!found) throw notFound();
    const now = deps.clock.now();
    const duel = await applyDue(tx, found, now, changes);
    const refresh = async () => applyDue(tx, await reload(tx, duelId), now, changes);
    const value = await work({ tx, duel, now, changes, refresh });
    const after = await tx.duelPlayer.findMany({ where: { duelId }, select: { userId: true } });
    players = after.map((player) => player.userId);
    return value;
  }, TRANSACTION_OPTIONS);
  for (const change of changes) tell(deps, players, duelId, change);
  return result;
}

export function tell(
  deps: Pick<DuelDeps, "notify">,
  userIds: readonly string[],
  duelId: string,
  change: DuelChange,
): void {
  for (const userId of userIds) {
    deps.notify(userId, { type: "duel.updated", payload: { duel_id: duelId, change } });
  }
}

/** The duel for one of its players, deadlines applied. Anyone else gets "not found". */
export async function duelFor(
  deps: Pick<DuelDeps, "db" | "clock" | "notify">,
  userId: string,
  duelId: string,
  /** The duel, when the caller has just read it. */
  known?: DuelRecord,
): Promise<DuelRecord> {
  checkId(duelId);
  const duel = known ?? (await findDuel(deps.db, duelId));
  if (!duel || !playerOf(duel, userId)) throw notFound();
  const due = dueChanges(duel, deps.clock.now());
  if (nothingDue(due) && !readyToSettle(duel, false)) return duel;
  return withLockedDuel(deps, duelId, ({ duel: current }) => Promise.resolve(current));
}

/** Blocked either way: neither of them may meet the other. */
export async function isBlocked(db: Database | Tx, a: string, b: string): Promise<boolean> {
  const block = await db.peerBlock.findFirst({
    where: {
      OR: [
        { blockerId: a, blockedId: b },
        { blockerId: b, blockedId: a },
      ],
    },
    select: { blockerId: true },
  });
  return block !== null;
}

/** When a room with no newer message becomes read-only. */
export const quietFrom = (room: { createdAt: Date; lastMessageAt: Date | null }): Date =>
  later(room.lastMessageAt ?? room.createdAt, DISCUSSION.quietMs);
