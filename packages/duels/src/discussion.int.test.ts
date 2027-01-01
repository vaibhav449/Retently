import { randomUUID } from "node:crypto";
import { type Duel, duelRoomSchema } from "@repo/contracts";
import type { Database } from "@repo/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  answerInvitation,
  getRoom,
  inviteToDiscuss,
  markRead,
  readMessages,
  sendMessage,
} from "./discussion";
import { createDuel, getDuel, joinDuel, listDuels } from "./duels";
import { DuelError } from "./error";
import { saveQuestions } from "./generate";
import { answerQuestion, nextQuestion } from "./play";
import { blockOpponent, reportOpponent, unblockOpponent } from "./safety";
import {
  form,
  HOUR,
  MINUTE,
  newUser,
  openDb,
  tenQuestions,
  type TestDeps,
  testDeps,
} from "./test/helpers";

let db: Database;
let close: () => Promise<void>;
let deps: TestDeps;
let asha: string;
let ravi: string;
let duel: Duel;

beforeAll(() => {
  ({ db, close } = openDb());
});
afterAll(() => close());
beforeEach(async () => {
  deps = testDeps(db);
  asha = await newUser(db, "Asha Kumar");
  ravi = await newUser(db, "Ravi Verma");
  const made = await createDuel(deps, asha, form());
  if (made.state !== "created") throw new Error("not created");
  const id = made.duel_id;
  await joinDuel(deps, ravi, (await getDuel(deps, asha, id)).invite_code ?? "", {});
  await saveQuestions(deps, id, tenQuestions());
  // Both have answered nine; they play the last one.
  const now = deps.clock.now();
  const written = await db.duelQuestion.findMany({ where: { duelId: id, position: { lt: 10 } } });
  const settled = { presentedAt: now, answeredAt: now, correct: false, latencyMs: 1_000 };
  await db.duelAnswer.createMany({
    data: [asha, ravi].flatMap((userId) =>
      written.map((question) => ({ questionId: question.id, userId, ...settled })),
    ),
  });
  for (const user of [asha, ravi]) {
    const step = await nextQuestion(deps, user, id);
    if (step.state !== "question") throw new Error("no question");
    await answerQuestion(deps, user, id, { question_id: step.question.id, option_id: null });
  }
  duel = await getDuel(deps, asha, id);
  deps.events = [];
});

async function refusal(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (error instanceof DuelError) return error.code;
    throw error;
  }
  throw new Error("nothing was refused");
}

const invite = (by = asha, subject = "Why is Round Robin fair?") =>
  inviteToDiscuss(deps, by, duel.id, { subject, question_id: duel.results?.[2]?.id });
const openRoom = async () => {
  await invite();
  await answerInvitation(deps, ravi, duel.id, { accept: true });
  deps.events = [];
};
const say = (by: string, body: string, over: object = {}) =>
  sendMessage(deps, by, duel.id, { client_msg_id: randomUUID(), body, ...over });

describe("the invitation", () => {
  it("opens a room for both when it is accepted", async () => {
    await invite();
    expect(deps.told(ravi)).toEqual(["discussion"]);
    expect(await getDuel(deps, ravi, duel.id)).toMatchObject({
      discussion: { from_you: false, subject: "Why is Round Robin fair?", status: "invited" },
      can_invite: false,
    });
    expect((await listDuels(deps, ravi)).your_turn[0]).toMatchObject({ invited: true });
    expect((await listDuels(deps, asha)).finished[0]).toMatchObject({ invited: false });
    expect(await refusal(getRoom(deps, ravi, duel.id))).toBe("not_found");

    await answerInvitation(deps, ravi, duel.id, { accept: true });
    const room = duelRoomSchema.parse(await getRoom(deps, asha, duel.id));
    expect(room).toMatchObject({ you: "Asha K.", opponent: "Ravi V.", chat: { messages: [] } });
    expect(room.questions).toHaveLength(10);
    expect(await refusal(invite(ravi))).toBe("not_allowed");
  });

  it("can only be answered by the one who got it", async () => {
    await invite();
    expect(await refusal(answerInvitation(deps, asha, duel.id, { accept: true }))).toBe(
      "not_allowed",
    );
    const mina = await newUser(db, "Mina");
    expect(await refusal(answerInvitation(deps, mina, duel.id, { accept: true }))).toBe(
      "not_found",
    );
  });

  it("is one per player: declined, only the other one may still invite", async () => {
    await invite();
    await answerInvitation(deps, ravi, duel.id, { accept: false });
    expect(await refusal(invite())).toBe("not_allowed");
    deps.pass(MINUTE);
    await invite(ravi, "Question three again");
    expect((await getDuel(deps, asha, duel.id)).discussion).toMatchObject({ from_you: false });
  });

  it("keeps one of two invitations sent together", async () => {
    const both = await Promise.allSettled([invite(asha), invite(ravi)]);
    expect(both.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  });

  it("runs out after 48 hours", async () => {
    await invite();
    deps.pass(48 * HOUR + 1);
    expect((await getDuel(deps, ravi, duel.id)).discussion?.status).toBe("expired");
    expect(await refusal(answerInvitation(deps, ravi, duel.id, { accept: true }))).toBe(
      "not_allowed",
    );
  });

  it.each(["hi", "mail me at asha@example.com", "www.example.com", "98765 43210"])(
    "refuses the subject %j",
    async (subject) => {
      expect(await refusal(invite(asha, subject))).toBe("invalid_request");
    },
  );
});

describe("the room", () => {
  it("tells both players about a message, each from their own side", async () => {
    await openRoom();
    await say(asha, "Is it the time quantum?", { question_id: duel.results?.[2]?.id });
    const [toRavi] = deps.events.filter(({ to }) => to === ravi);
    expect(toRavi?.event).toMatchObject({
      type: "chat.message",
      payload: { message: { seq: 1, mine: false, question: 3 } },
    });
    expect(deps.events.filter(({ to }) => to === asha)).toHaveLength(1);
    expect((await listDuels(deps, ravi)).finished[0]).toMatchObject({ unread: 1 });
    await markRead(deps, ravi, duel.id, { seq: 1 });
    expect((await listDuels(deps, ravi)).finished[0]).toMatchObject({ unread: 0 });
  });

  it("numbers messages sent at the same moment without a gap or a repeat", async () => {
    await openRoom();
    await Promise.all(
      Array.from({ length: 12 }, (_, i) => say(i % 2 ? asha : ravi, `Message ${i}`)),
    );
    const { messages } = await readMessages(deps, asha, duel.id, {});
    expect(messages.map((message) => message.seq)).toEqual(
      Array.from({ length: 12 }, (_, i) => i + 1),
    );
  });

  it("stores a message once when sending it is tried again", async () => {
    await openRoom();
    const again = { client_msg_id: randomUUID() };
    const sent = await Promise.all([say(asha, "Hello", again), say(asha, "Hello", again)]);
    expect(sent[0]).toEqual(sent[1]);
    expect((await readMessages(deps, ravi, duel.id, {})).messages).toHaveLength(1);
    expect(deps.told(ravi)).toEqual(["message: Hello"]);
  });

  it("reads back in pages, and forward after a lost connection", async () => {
    await openRoom();
    for (let i = 1; i <= 60; i++) {
      deps.pass(MINUTE / 10);
      await say(i % 2 ? asha : ravi, `Message ${i}`);
    }
    const seqs = async (query: object) => {
      const page = await readMessages(deps, asha, duel.id, query);
      return [page.messages.at(0)?.seq, page.messages.at(-1)?.seq, page.has_older];
    };
    expect(await seqs({})).toEqual([11, 60, true]);
    expect(await seqs({ before: "11" })).toEqual([1, 10, false]);
    expect(await seqs({ after: "58" })).toEqual([59, 60, true]);
    expect(await seqs({ after: "0" })).toEqual([1, 50, false]);
  });

  it("slows down someone who writes too fast", async () => {
    await openRoom();
    for (let i = 0; i < 20; i++) await say(asha, `Message ${i}`);
    expect(await refusal(say(asha, "One more"))).toBe("too_fast");
    await say(ravi, "I can still write");
    deps.pass(MINUTE + 1);
    await say(asha, "Now I can too");
  });

  it("is read-only after a quiet week, and a retry of a stored message still works", async () => {
    await openRoom();
    const first = { client_msg_id: randomUUID() };
    await say(asha, "Hello", first);
    deps.pass(7 * 24 * HOUR + 1);
    expect(await refusal(say(ravi, "Anyone here?"))).toBe("closed");
    expect(await readMessages(deps, ravi, duel.id, {})).toMatchObject({
      closed: "quiet",
      messages: [{ body: "Hello" }],
    });
    expect((await say(asha, "Hello", first)).seq).toBe(1);
  });

  it("does not exist for anyone else", async () => {
    await openRoom();
    const mina = await newUser(db, "Mina");
    expect(await refusal(getRoom(deps, mina, duel.id))).toBe("not_found");
    expect(await refusal(say(mina, "Hi"))).toBe("not_found");
    expect(await refusal(readMessages(deps, mina, duel.id, {}))).toBe("not_found");
    expect(await refusal(markRead(deps, mina, duel.id, { seq: 1 }))).toBe("not_found");
    expect(await refusal(reportOpponent(deps, mina, duel.id, { reason: "spam" }))).toBe(
      "not_found",
    );
    expect(await refusal(blockOpponent(deps, mina, duel.id))).toBe("not_found");
  });
});

describe("block and report", () => {
  it("closes the room both ways, and only the one who blocked can undo it", async () => {
    await openRoom();
    await blockOpponent(deps, ravi, duel.id);
    expect(await refusal(say(asha, "Hello?"))).toBe("closed");
    expect(await refusal(say(ravi, "Bye"))).toBe("closed");
    expect((await getDuel(deps, asha, duel.id)).blocked_by_you).toBe(false);
    await unblockOpponent(deps, asha, duel.id);
    expect(await refusal(say(asha, "Hello?"))).toBe("closed");
    await unblockOpponent(deps, ravi, duel.id);
    await say(asha, "Thanks");
  });

  it("takes back an invitation that was still open", async () => {
    await invite();
    await blockOpponent(deps, ravi, duel.id);
    expect((await getDuel(deps, ravi, duel.id)).discussion?.status).toBe("expired");
    expect(await refusal(invite(ravi))).toBe("not_allowed");
  });

  it("keeps a copy of the reported message and the five before it, and blocks", async () => {
    await openRoom();
    for (let i = 1; i <= 8; i++) await say(i % 2 ? asha : ravi, `Message ${i}`);
    await reportOpponent(deps, asha, duel.id, {
      reason: "harassment",
      details: "Rude",
      message_seq: 8,
    });
    const report = await db.peerReport.findFirstOrThrow({ where: { reporterId: asha } });
    expect(report).toMatchObject({ reportedId: ravi, status: "open", details: "Rude" });
    const snapshot = report.snapshot as { messages: { seq: number; from: string; body: string }[] };
    expect(snapshot.messages.map((message) => message.seq)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(snapshot.messages.at(-1)).toMatchObject({ from: "reported", body: "Message 8" });
    expect((await getDuel(deps, asha, duel.id)).blocked_by_you).toBe(true);
  });

  it("refuses a report about your own message or one that isn't there", async () => {
    await openRoom();
    await say(asha, "Mine");
    for (const message_seq of [1, 9]) {
      expect(
        await refusal(reportOpponent(deps, asha, duel.id, { reason: "spam", message_seq })),
      ).toBe("invalid_request");
    }
    expect(await db.peerReport.count({ where: { reporterId: asha } })).toBe(0);
  });
});
