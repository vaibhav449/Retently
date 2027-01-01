import {
  answerInvitationRequestSchema,
  CHAT_MESSAGE_MAX,
  type ChatMessage,
  type ChatMessagesResponse,
  type DuelRoom,
  inviteToDiscussRequestSchema,
  readMessagesRequestSchema,
  type RoomClosed,
  sendMessageRequestSchema,
} from "@repo/contracts";
import { z } from "zod";
import { DISCUSSION, TRANSACTION_OPTIONS } from "./config";
import { DuelError, notFound, parseInput } from "./error";
import { displayName } from "./names";
import {
  type DuelDeps,
  duelFor,
  isBlocked,
  opponentOf,
  playerOf,
  quietFrom,
  type Tx,
  withLockedDuel,
} from "./record";
import { canInvite, resultsView } from "./view";

type Deps = Pick<DuelDeps, "db" | "clock" | "notify">;

/** Invites the opponent to talk about one subject. One invitation per player per duel. */
export async function inviteToDiscuss(
  deps: Deps,
  userId: string,
  duelId: string,
  body: unknown,
): Promise<void> {
  const input = parseInput(inviteToDiscussRequestSchema, body);
  await withLockedDuel(deps, duelId, async ({ tx, duel, now, changes }) => {
    const you = playerOf(duel, userId);
    if (!you) throw notFound();
    const opponent = opponentOf(duel, userId);
    if (!opponent || !canInvite(duel, you) || (await isBlocked(tx, userId, opponent.userId))) {
      throw new DuelError("not_allowed", "You can't send an invitation for this duel.");
    }
    if (
      input.question_id !== null &&
      !duel.questions.some((question) => question.id === input.question_id)
    ) {
      throw new DuelError("invalid_request", "That question isn't part of this duel.");
    }
    await tx.duelDiscussion.create({
      data: {
        duelId,
        inviterId: userId,
        subject: input.subject,
        questionId: input.question_id,
        status: "invited",
        createdAt: now,
        respondBy: new Date(now.getTime() + DISCUSSION.respondWindowMs),
      },
    });
    changes.add("discussion");
  });
}

/** The invited player's answer. Accepting opens the room for both. */
export async function answerInvitation(
  deps: Deps,
  userId: string,
  duelId: string,
  body: unknown,
): Promise<void> {
  const { accept } = parseInput(answerInvitationRequestSchema, body);
  await withLockedDuel(deps, duelId, async ({ tx, duel, now, changes }) => {
    if (!playerOf(duel, userId)) throw notFound();
    const invitation = duel.discussions.find(
      (entry) => entry.status === "invited" && entry.inviterId !== userId,
    );
    if (!invitation) {
      throw new DuelError("not_allowed", "This invitation is no longer open.");
    }
    if (accept && (await isBlocked(tx, userId, invitation.inviterId))) {
      throw new DuelError("not_allowed", "You can't open a room with this player.");
    }
    await tx.duelDiscussion.update({
      where: { id: invitation.id },
      data: {
        status: accept ? "accepted" : "declined",
        respondedAt: now,
        ...(accept && {
          conversation: {
            create: {
              createdAt: now,
              members: { create: [{ userId }, { userId: invitation.inviterId }] },
            },
          },
        }),
      },
    });
    changes.add("discussion");
  });
}

const roomInclude = {
  members: { include: { user: { select: { name: true } } } },
  discussion: { select: { duelId: true } },
} as const;

/** The duel's room, for one of its two members. Anyone else gets "not found". */
async function findRoom(db: DuelDeps["db"] | Tx, userId: string, duelId: string) {
  if (!z.uuid().safeParse(duelId).success) throw notFound("room");
  const room = await db.conversation.findFirst({
    where: { discussion: { duelId, status: "accepted" }, members: { some: { userId } } },
    include: roomInclude,
  });
  if (!room) throw notFound("room");
  return { room, other: room.members.find((member) => member.userId !== userId) ?? null };
}
type FoundRoom = Awaited<ReturnType<typeof findRoom>>;

async function closedReason(
  db: DuelDeps["db"] | Tx,
  userId: string,
  { room, other }: FoundRoom,
  now: Date,
): Promise<RoomClosed | null> {
  if (!other) return "gone";
  if (await isBlocked(db, userId, other.userId)) return "blocked";
  return now > quietFrom(room) ? "quiet" : null;
}

const CLOSED_MESSAGE: Record<RoomClosed, string> = {
  quiet: "This room is read-only: nobody wrote here for 7 days.",
  blocked: "This room is closed.",
  gone: "The other player has left Retently.",
};

interface MessageRow {
  id: string;
  seq: number;
  senderId: string;
  clientMsgId: string;
  body: string;
  createdAt: Date;
  question: { position: number } | null;
}
const messageInclude = { question: { select: { position: true } } } as const;

const messageView = (row: MessageRow, readerId: string): ChatMessage => ({
  id: row.id,
  seq: row.seq,
  client_msg_id: row.clientMsgId,
  mine: row.senderId === readerId,
  body: row.body,
  question: row.question?.position ?? null,
  created_at: row.createdAt.toISOString(),
});

async function checkRate(tx: Tx, userId: string, now: Date): Promise<void> {
  const since = (ms: number) =>
    tx.message.count({
      where: { senderId: userId, createdAt: { gt: new Date(now.getTime() - ms) } },
    });
  if ((await since(60_000)) >= DISCUSSION.messagesPerMinute) {
    throw new DuelError("too_fast", "You're writing very fast. Wait a moment and try again.");
  }
  if ((await since(86_400_000)) >= DISCUSSION.messagesPerDay) {
    throw new DuelError("too_fast", "You've reached today's limit of messages.");
  }
}

/**
 * Stores a message, then tells both players. The room's row is locked while the message gets its
 * number, so numbers follow the order of storing and "everything after n" never misses one. A
 * retried send finds the first copy by the id the client made.
 */
export async function sendMessage(
  deps: Deps,
  userId: string,
  duelId: string,
  body: unknown,
): Promise<ChatMessage> {
  const input = parseInput(sendMessageRequestSchema, body);
  if (input.body.length > CHAT_MESSAGE_MAX) throw new DuelError("invalid_request", "Too long.");
  const sent = await deps.db.$transaction(async (tx) => {
    const { room: unlocked } = await findRoom(tx, userId, duelId);
    await tx.$queryRaw`SELECT 1 FROM conversations WHERE id = ${unlocked.id}::uuid FOR UPDATE`;
    const found = await findRoom(tx, userId, duelId);
    const { room } = found;
    const now = deps.clock.now();

    const before = await tx.message.findUnique({
      where: { senderId_clientMsgId: { senderId: userId, clientMsgId: input.client_msg_id } },
      include: messageInclude,
    });
    if (before) {
      if (before.conversationId !== room.id) {
        throw new DuelError("invalid_request", "This message id was used before.");
      }
      return { row: before, members: [] };
    }
    const closed = await closedReason(tx, userId, found, now);
    if (closed) throw new DuelError("closed", CLOSED_MESSAGE[closed]);
    await checkRate(tx, userId, now);
    if (
      input.question_id !== null &&
      (await tx.duelQuestion.count({ where: { id: input.question_id, duelId } })) === 0
    ) {
      throw new DuelError("invalid_request", "That question isn't part of this duel.");
    }

    const seq = room.lastSeq + 1;
    const row = await tx.message.create({
      data: {
        conversationId: room.id,
        seq,
        senderId: userId,
        clientMsgId: input.client_msg_id,
        body: input.body,
        questionId: input.question_id,
        createdAt: now,
      },
      include: messageInclude,
    });
    await tx.conversation.update({
      where: { id: room.id },
      data: { lastSeq: seq, lastMessageAt: now },
    });
    await tx.conversationMember.update({
      where: { conversationId_userId: { conversationId: room.id, userId } },
      data: { lastReadSeq: seq },
    });
    return { row, members: room.members.map((member) => member.userId) };
  }, TRANSACTION_OPTIONS);

  for (const member of sent.members) {
    deps.notify(member, {
      type: "chat.message",
      payload: { duel_id: duelId, message: messageView(sent.row, member) },
    });
  }
  return messageView(sent.row, userId);
}

const pageSchema = z
  .object({
    after: z.coerce.number().int().nonnegative().optional(),
    before: z.coerce.number().int().positive().optional(),
  })
  .refine(
    (page) => page.after === undefined || page.before === undefined,
    "Ask for one direction.",
  );

/**
 * A page of messages, oldest first: the newest ones, the ones before `before` (scrolling up), or
 * the ones after `after` (catching up after the connection dropped; ask again until none come).
 */
export async function readMessages(
  deps: Pick<DuelDeps, "db" | "clock">,
  userId: string,
  duelId: string,
  query: unknown,
): Promise<ChatMessagesResponse> {
  const page = parseInput(pageSchema, query);
  const found = await findRoom(deps.db, userId, duelId);
  const forward = page.after !== undefined;
  const rows = await deps.db.message.findMany({
    where: {
      conversationId: found.room.id,
      seq: { gt: page.after ?? 0, ...(page.before !== undefined && { lt: page.before }) },
    },
    orderBy: { seq: forward ? "asc" : "desc" },
    take: DISCUSSION.pageSize,
    include: messageInclude,
  });
  if (!forward) rows.reverse();
  return {
    messages: rows.map((row) => messageView(row, userId)),
    has_older: (rows[0]?.seq ?? 1) > 1,
    closed: await closedReason(deps.db, userId, found, deps.clock.now()),
  };
}

/** Remembers how far the reader has got. Never goes back. */
export async function markRead(
  deps: Pick<DuelDeps, "db">,
  userId: string,
  duelId: string,
  body: unknown,
): Promise<void> {
  const { seq } = parseInput(readMessagesRequestSchema, body);
  const { room } = await findRoom(deps.db, userId, duelId);
  await deps.db.conversationMember.updateMany({
    where: { conversationId: room.id, userId, lastReadSeq: { lt: Math.min(seq, room.lastSeq) } },
    data: { lastReadSeq: Math.min(seq, room.lastSeq) },
  });
}

/** Everything the room page shows: the subject, the ten questions and the latest messages. */
export async function getRoom(deps: Deps, userId: string, duelId: string): Promise<DuelRoom> {
  const duel = await duelFor(deps, userId, duelId);
  const you = playerOf(duel, userId);
  const discussion = duel.discussions.find((entry) => entry.status === "accepted");
  if (!you || !discussion) throw notFound("room");
  const other = opponentOf(duel, userId);
  const [chat, byYou] = await Promise.all([
    readMessages(deps, userId, duelId, {}),
    other
      ? deps.db.peerBlock.count({ where: { blockerId: userId, blockedId: other.userId } })
      : Promise.resolve(0),
  ]);
  return {
    duel_id: duel.id,
    topic: duel.topic,
    subject: discussion.subject,
    question_id: discussion.questionId,
    you: displayName(you.user.name),
    opponent: other ? displayName(other.user.name) : "Someone who left",
    questions: resultsView(duel, you) ?? [],
    chat,
    blocked_by_you: byYou > 0,
  };
}
