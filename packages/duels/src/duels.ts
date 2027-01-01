import {
  type CreateDuelRequest,
  type CreateDuelResponse,
  createDuelRequestSchema,
  DUEL_SECONDS,
  type Duel,
  type DuelInvitation,
  type DuelListResponse,
  examLabel,
  joinDuelRequestSchema,
} from "@repo/contracts";
import {
  assertWithinBudget,
  BudgetExceededError,
  DEFAULT_TIME_ZONE,
  startOfLocalDay,
} from "@repo/llm";
import { newCode, readCode } from "./code";
import { DUEL, TRANSACTION_OPTIONS } from "./config";
import { DuelError, notFound, parseInput } from "./error";
import type { Meaning, ReadMeaning } from "./meaning";
import { displayName } from "./names";
import {
  type DuelDeps,
  type DuelRecord,
  duelFor,
  findDuels,
  isBlocked,
  playerOf,
  tell,
  type Tx,
  withLockedDuel,
} from "./record";
import { findMatches, type TopicCheck, topicKey } from "./search";
import { saveMeaning } from "./similarity";
import { canCancel, canRetry, type DuelGroup, duelView, summaryView } from "./view";

const plus = (date: Date, ms: number) => new Date(date.getTime() + ms);

/** The student's own note or PDF, or "not found". */
async function checkSource(
  db: DuelDeps["db"] | Tx,
  userId: string,
  sourceId: string | null,
): Promise<void> {
  if (sourceId === null) return;
  const source = await db.source.findFirst({
    where: { id: sourceId, ownerId: userId },
    select: { id: true },
  });
  if (!source) throw notFound("note");
}

async function checkBudget(deps: DuelDeps, userId: string): Promise<void> {
  try {
    await assertWithinBudget(deps.db, userId, deps.dailyBudgetUsd, deps.clock.now());
  } catch (error) {
    if (!(error instanceof BudgetExceededError)) throw error;
    throw new DuelError("budget", "You have used today's AI allowance. Try again tomorrow.");
  }
}

/** Sends the job. If the queue is down, the duel says so at once and offers "Try again". */
async function requestQuestions(deps: DuelDeps, duelId: string): Promise<boolean> {
  try {
    await deps.enqueue({ type: "duel.generate", v: 1, duel_id: duelId });
    return true;
  } catch (error) {
    console.error(`duels: could not queue the questions of ${duelId}`, error);
    await failWriting(deps, duelId, "unavailable");
    return false;
  }
}

/** Ends a writing attempt. Does nothing when the duel is no longer being written. */
export async function failWriting(
  deps: Pick<DuelDeps, "db" | "notify">,
  duelId: string,
  failure: "unavailable" | "topic_refused" | "budget",
): Promise<void> {
  const { count } = await deps.db.duel.updateMany({
    where: { id: duelId, status: "writing" },
    data: { status: "failed", failure },
  });
  if (count === 0) return;
  const players = await deps.db.duelPlayer.findMany({
    where: { duelId },
    select: { userId: true },
  });
  // A stranger must not be offered a duel that has no questions.
  await deps.db.duelListing.deleteMany({ where: { duelId } });
  tell(
    deps,
    players.map((player) => player.userId),
    duelId,
    "failed",
  );
}

/**
 * A new duel. Without a note its ten general questions are written at once, so the creator can play
 * before anyone joins; with one, writing waits for the opponent, whose note may be used too.
 *
 * With `listed`, it also goes on the waiting list. The list is searched once more under a lock just
 * before, so that of two students looking at the same moment, one is offered the other's duel.
 */
export async function createDuel(
  deps: DuelDeps & { checkTopic: TopicCheck; readMeaning: ReadMeaning },
  userId: string,
  body: unknown,
): Promise<CreateDuelResponse> {
  const input: CreateDuelRequest = parseInput(createDuelRequestSchema, body);
  await checkSource(deps.db, userId, input.source_id);
  await checkBudget(deps, userId);
  const now = deps.clock.now();
  const settings = await deps.db.revisionSettings.findUnique({
    where: { userId },
    select: { timezone: true },
  });
  const today = startOfLocalDay(now, settings?.timezone ?? DEFAULT_TIME_ZONE);
  let meaning: Meaning | null = null;
  if (input.listed) {
    await checkDailyLimit(deps.db, userId, today);
    // Both call a model, so they come before the lock that every other listing waits for.
    [meaning] = await Promise.all([
      deps.readMeaning(userId, input.topic, input.source_id),
      // Strangers will read it.
      deps.checkTopic(userId, input.topic, input.exam_name),
    ]);
  }

  const withNote = input.source_id !== null;
  const made = await deps.db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`duel-create:${userId}`}))`;
    await checkDailyLimit(tx, userId, today);
    if (input.listed) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('duel-listing'))`;
      const { matches } = await findMatches(tx, userId, input, now, meaning);
      const match = matches[0];
      if (match) return { state: "match" as const, match };
    }
    const duel = await tx.duel.create({
      data: {
        code: newCode(),
        topic: input.topic,
        difficulty: input.difficulty,
        purpose: input.purpose,
        examKey: input.exam_key,
        examName: input.exam_name,
        secondsPerQuestion: DUEL_SECONDS[input.purpose],
        status: withNote ? "waiting" : "writing",
        writeRequests: withNote ? 0 : 1,
        writeRequestedAt: withNote ? null : now,
        createdAt: now,
        joinBy: plus(now, DUEL.joinWindowMs),
        players: { create: { userId, slot: 1, sourceId: input.source_id, joinedAt: now } },
        ...(input.listed && {
          listing: { create: { userId, topicKey: topicKey(input.topic), listedAt: now } },
        }),
      },
      select: { id: true },
    });
    if (meaning) await saveMeaning(tx, duel.id, meaning);
    return { state: "created" as const, duel_id: duel.id };
  }, TRANSACTION_OPTIONS);

  if (made.state === "created" && !withNote) await requestQuestions(deps, made.duel_id);
  return made;
}

async function checkDailyLimit(
  db: DuelDeps["db"] | Tx,
  userId: string,
  today: Date,
): Promise<void> {
  const created = await db.duelPlayer.count({
    where: { userId, slot: 1, joinedAt: { gte: today } },
  });
  if (created >= DUEL.createdPerDay) {
    throw new DuelError(
      "daily_limit",
      `You can create ${DUEL.createdPerDay} duels a day. You can still join other people's.`,
    );
  }
}

const closedLink = () =>
  new DuelError("expired", "This invitation is no longer open. Ask for a new one.");

/** The duel behind a code and its creator. A blocked or unknown one does not exist. */
async function byCode(deps: Pick<DuelDeps, "db">, userId: string, typed: string) {
  const code = readCode(typed);
  const duel =
    code === null
      ? null
      : await deps.db.duel.findUnique({
          where: { code },
          include: { players: { include: { user: { select: { name: true } } } } },
        });
  const creator = duel?.players.find((player) => player.slot === 1);
  if (!duel || !creator) throw notFound("invitation");
  if (creator.userId !== userId && (await isBlocked(deps.db, creator.userId, userId))) {
    throw notFound("invitation");
  }
  return { duel, creator };
}

/** Refuses a duel that can't take a second player. */
function checkJoinable(
  duel: Pick<DuelRecord, "status" | "joinBy" | "playBy"> & { players: readonly unknown[] },
  creator: string,
  now: Date,
): void {
  if (duel.players.length > 1 || duel.playBy !== null || duel.status === "finished") {
    throw new DuelError("full", "This duel already has two players.");
  }
  if (duel.status === "cancelled" || now > duel.joinBy) throw closedLink();
  if (duel.status === "failed") {
    throw new DuelError(
      "not_ready",
      `The questions for this duel couldn't be written yet. Ask ${creator} to try again.`,
    );
  }
}

/** What someone with the link sees before joining. */
export async function invitation(
  deps: Pick<DuelDeps, "db" | "clock">,
  userId: string,
  code: string,
): Promise<DuelInvitation> {
  const { duel, creator } = await byCode(deps, userId, code);
  if (duel.players.some((player) => player.userId === userId)) {
    return { state: "player", duel_id: duel.id };
  }
  const from = displayName(creator.user.name);
  checkJoinable(duel, from, deps.clock.now());
  return {
    state: "open",
    from,
    topic: duel.topic,
    difficulty: duel.difficulty,
    purpose: duel.purpose,
    exam: examLabel(duel.examKey, duel.examName),
    seconds_per_question: duel.secondsPerQuestion,
    with_notes: duel.status === "waiting",
    join_by: duel.joinBy.toISOString(),
  };
}

/**
 * Takes the second place, whether the code came from a friend or from the waiting list. Of two
 * people joining at once, one gets it; the database has the last word, with its unique slot.
 */
export async function joinDuel(
  deps: DuelDeps,
  userId: string,
  code: string,
  body: unknown,
): Promise<{ duel_id: string }> {
  const input = parseInput(joinDuelRequestSchema, body);
  const { duel: found, creator } = await byCode(deps, userId, code);
  if (found.players.some((player) => player.userId === userId)) return { duel_id: found.id };
  await checkSource(deps.db, userId, input.source_id);

  const write = await withLockedDuel(deps, found.id, async ({ tx, duel, now, changes }) => {
    checkJoinable(duel, displayName(creator.user.name), now);
    const waiting = duel.status === "waiting";
    await tx.duelPlayer.create({
      data: {
        duelId: duel.id,
        userId,
        slot: 2,
        // Questions that are already written came from no note, so a note would change nothing.
        sourceId: waiting ? input.source_id : null,
        joinedAt: now,
      },
    });
    await tx.duel.update({
      where: { id: duel.id },
      data: waiting
        ? { status: "writing", writeRequests: { increment: 1 }, writeRequestedAt: now }
        : duel.status === "ready"
          ? { playBy: plus(now, DUEL.playWindowMs) }
          : {},
    });
    await tx.duelListing.deleteMany({ where: { duelId: duel.id } });
    changes.add("joined");
    return waiting;
  });
  if (write) await requestQuestions(deps, found.id);
  return { duel_id: found.id };
}

export async function getDuel(deps: DuelDeps, userId: string, duelId: string): Promise<Duel> {
  const duel = await duelFor(deps, userId, duelId);
  const you = playerOf(duel, userId);
  if (!you) throw notFound();
  const others = duel.players.filter((player) => player.userId !== userId);
  const other = others[0]?.userId;
  const byYou =
    other !== undefined &&
    (await deps.db.peerBlock.count({ where: { blockerId: userId, blockedId: other } })) > 0;
  const any = byYou || (other !== undefined && (await isBlocked(deps.db, userId, other)));
  return duelView(duel, you, deps.clock.now(), { byYou, any });
}

/** At most this many duels in the list; older ones are only history. */
const LIST_LIMIT = 50;

/** The student's duels, newest first, in the three groups the page shows. */
export async function listDuels(deps: DuelDeps, userId: string): Promise<DuelListResponse> {
  const rows = await deps.db.duelPlayer.findMany({
    where: { userId },
    orderBy: [{ joinedAt: "desc" }, { duelId: "asc" }],
    take: LIST_LIMIT,
    select: { duelId: true },
  });
  const ids = rows.map((row) => row.duelId);
  const found = new Map((await findDuels(deps.db, ids)).map((duel) => [duel.id, duel]));
  const groups: Record<DuelGroup, DuelListResponse["your_turn"]> = {
    your_turn: [],
    waiting: [],
    finished: [],
  };
  const now = deps.clock.now();
  for (const id of ids) {
    if (!found.has(id)) continue;
    // Applies deadlines that have passed; a duel without any is not read again.
    const duel = await duelFor(deps, userId, id, found.get(id));
    const you = playerOf(duel, userId);
    const line = you ? summaryView(duel, you, now) : null;
    if (line) groups[line.group].push(line.summary);
  }
  return groups;
}

export async function cancelDuel(deps: DuelDeps, userId: string, duelId: string): Promise<void> {
  await withLockedDuel(deps, duelId, async ({ tx, duel, changes }) => {
    const you = playerOf(duel, userId);
    if (!you) throw notFound();
    if (duel.status === "cancelled") return;
    if (!canCancel(duel, you)) {
      throw new DuelError("not_allowed", "This duel has started, so it can't be cancelled.");
    }
    await tx.duel.update({ where: { id: duel.id }, data: { status: "cancelled", failure: null } });
    await tx.duelListing.deleteMany({ where: { duelId: duel.id } });
    changes.add("finished");
  });
}

/** "Try again": asks for the questions once more, for either player. */
export async function retryWriting(deps: DuelDeps, userId: string, duelId: string): Promise<void> {
  const before = await duelFor(deps, userId, duelId);
  const creator = before.players.find((player) => player.slot === 1);
  // The creator pays; spending one of the few retries on an empty budget would help nobody.
  if (creator) await checkBudget(deps, creator.userId);
  await withLockedDuel(deps, duelId, async ({ tx, duel, now, changes }) => {
    if (!playerOf(duel, userId)) throw notFound();
    if (!canRetry(duel, now)) {
      throw new DuelError("not_allowed", "The questions can't be written again for this duel.");
    }
    await tx.duel.update({
      where: { id: duel.id },
      data: {
        status: "writing",
        failure: null,
        writeRequests: { increment: 1 },
        writeRequestedAt: now,
      },
    });
    changes.add("progress");
  });
  if (!(await requestQuestions(deps, duelId))) {
    throw new DuelError(
      "unavailable",
      "We couldn't start writing questions. Try again in a moment.",
    );
  }
}
