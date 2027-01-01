import { randomUUID } from "node:crypto";
import type { Duel, DuelQuestion } from "@repo/contracts";
import { duelListResponseSchema, duelSchema } from "@repo/contracts";
import type { Database } from "@repo/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  cancelDuel,
  createDuel,
  getDuel,
  invitation,
  joinDuel,
  listDuels,
  retryWriting,
} from "./duels";
import { DuelError } from "./error";
import { giveUpDuel, saveQuestions } from "./generate";
import { answerQuestion, flagQuestion, nextQuestion } from "./play";
import {
  form,
  HOUR,
  newNote,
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

beforeAll(() => {
  ({ db, close } = openDb());
});
afterAll(() => close());
beforeEach(async () => {
  deps = testDeps(db);
  asha = await newUser(db, "Asha Kumar");
  ravi = await newUser(db, "Ravi Shankar Verma");
});

/** The code of the refusal, or a failure when nothing was refused. */
async function refusal(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (error instanceof DuelError) return error.code;
    throw error;
  }
  throw new Error("nothing was refused");
}

async function create(over: Parameters<typeof form>[0] = {}, by = asha): Promise<Duel> {
  const made = await createDuel(deps, by, form(over));
  if (made.state !== "created") throw new Error("matched instead");
  return getDuel(deps, by, made.duel_id);
}

/** A duel both can play, with ten questions. */
async function readyDuel(): Promise<Duel> {
  const duel = await create();
  await joinDuel(deps, ravi, duel.invite_code ?? "", {});
  await saveQuestions(deps, duel.id, tenQuestions());
  return getDuel(deps, asha, duel.id);
}

async function next(userId: string, duelId: string): Promise<DuelQuestion> {
  const step = await nextQuestion(deps, userId, duelId);
  if (step.state !== "question") throw new Error("no question left");
  return step.question;
}

const optionId = (question: DuelQuestion, text: string) =>
  question.options.find((option) => option.text === text)?.id ?? "";

/** Plays all ten: the first `right` of them correctly, each in `ms`. */
async function play(userId: string, duelId: string, right: number, ms = 5_000) {
  for (let i = 0; i < 10; i++) {
    const question = await next(userId, duelId);
    deps.pass(ms);
    await answerQuestion(deps, userId, duelId, {
      question_id: question.id,
      option_id: optionId(question, i < right ? "right" : "wrong"),
    });
  }
}

describe("creating a duel", () => {
  it("has its questions written at once when no note was picked", async () => {
    const duel = await create();
    expect(duel).toMatchObject({
      status: "writing",
      exam: "GATE Computer Science",
      seconds_per_question: 60,
      created_by_you: true,
      you: { name: "Asha K.", answered: 0, finished: false },
      opponent: null,
      results: null,
    });
    expect(duel.invite_code).toMatch(/^[A-Z2-9]{8}$/);
    expect(deps.jobs).toEqual([{ type: "duel.generate", v: 1, duel_id: duel.id }]);
  });

  it("waits for the opponent when a note was picked", async () => {
    const duel = await create({ source_id: await newNote(db, asha) });
    expect(duel.status).toBe("waiting");
    expect(deps.jobs).toEqual([]);

    await joinDuel(deps, ravi, duel.invite_code ?? "", { source_id: await newNote(db, ravi) });
    expect((await getDuel(deps, asha, duel.id)).status).toBe("writing");
    expect(deps.jobs).toHaveLength(1);
    expect(await db.duelPlayer.count({ where: { duelId: duel.id, sourceId: { not: null } } })).toBe(
      2,
    );
  });

  it.each([
    ["a short topic", { topic: "OS" }],
    ["a phone number in the topic", { topic: "call me 98765 43210" }],
    ["an exam without a name", { exam_key: "other" as const }],
    ["an exam duel without an exam", { exam_key: null }],
    ["an exam on a duel for fun", { purpose: "fun" as const }],
  ])("refuses %s", async (_name, over) => {
    expect(await refusal(createDuel(deps, asha, form(over)))).toBe("invalid_request");
  });

  it("refuses someone else's note", async () => {
    const note = await newNote(db, ravi);
    expect(await refusal(createDuel(deps, asha, form({ source_id: note })))).toBe("not_found");
  });

  it("allows five a day, also when clicked at the same moment", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 7 }, () => createDuel(deps, asha, form())),
    );
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(5);
    expect(await refusal(createDuel(deps, asha, form()))).toBe("daily_limit");
    deps.pass(24 * HOUR);
    await create();
  });

  it("refuses before saving anything when the AI budget is spent", async () => {
    await db.llmUsage.create({
      data: {
        userId: asha,
        feature: "duel_questions",
        model: "m",
        inputTokens: 1,
        outputTokens: 1,
        costUsd: "0.5",
        createdAt: deps.clock.now(),
      },
    });
    expect(await refusal(createDuel(deps, asha, form()))).toBe("budget");
    expect(await db.duelPlayer.count({ where: { userId: asha } })).toBe(0);
  });

  it("keeps the duel and offers another try when the queue is down", async () => {
    deps.queueDown = true;
    const duel = await create();
    expect(duel).toMatchObject({ status: "failed", failure: "unavailable", can_retry: true });
    expect(await refusal(retryWriting(deps, asha, duel.id))).toBe("unavailable");

    deps.queueDown = false;
    await retryWriting(deps, asha, duel.id);
    expect(await getDuel(deps, asha, duel.id)).toMatchObject({ status: "writing", failure: null });
    expect(deps.jobs).toHaveLength(1);
  });
});

describe("joining", () => {
  it("shows a friend what they join, and never an email or an id", async () => {
    const duel = await create();
    const shown = await invitation(deps, ravi, ` ${duel.invite_code?.toLowerCase()} `);
    expect(shown).toMatchObject({
      state: "open",
      from: "Asha K.",
      topic: "CPU scheduling",
      with_notes: false,
    });
    expect(JSON.stringify(shown)).not.toMatch(/example\.com|user_/);
    expect(await invitation(deps, asha, duel.invite_code ?? "")).toEqual({
      state: "player",
      duel_id: duel.id,
    });
  });

  it("gives the second place to one of two people joining at once", async () => {
    const duel = await create();
    const mina = await newUser(db, "Mina");
    const results = await Promise.allSettled(
      [ravi, mina].map((user) => joinDuel(deps, user, duel.invite_code ?? "", {})),
    );
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    const refused = results.find((result) => result.status === "rejected");
    expect(refused?.reason).toMatchObject({ code: "full" });
    expect(await db.duelPlayer.count({ where: { duelId: duel.id } })).toBe(2);
  });

  it("joins once when the same person clicks twice", async () => {
    const duel = await create({ source_id: await newNote(db, asha) });
    const code = duel.invite_code ?? "";
    const both = await Promise.allSettled([
      joinDuel(deps, ravi, code, {}),
      joinDuel(deps, ravi, code, {}),
    ]);
    expect(both.some((result) => result.status === "fulfilled")).toBe(true);
    expect(await joinDuel(deps, ravi, code, {})).toEqual({ duel_id: duel.id });
    expect(deps.jobs).toHaveLength(1);
  });

  it("closes after 48 hours, and a wrong code is not found", async () => {
    const duel = await create();
    deps.pass(48 * HOUR + 1);
    expect(await refusal(joinDuel(deps, ravi, duel.invite_code ?? "", {}))).toBe("expired");
    expect(await refusal(invitation(deps, ravi, "AAAABBBB"))).toBe("not_found");
    expect(await refusal(invitation(deps, ravi, "'; drop"))).toBe("not_found");
    expect((await getDuel(deps, asha, duel.id)).status).toBe("cancelled");
  });

  it("keeps an early player's own results when nobody came", async () => {
    const duel = await create();
    await saveQuestions(deps, duel.id, tenQuestions());
    await play(asha, duel.id, 7);
    expect((await getDuel(deps, asha, duel.id)).status).toBe("ready");
    deps.pass(48 * HOUR);
    const after = await getDuel(deps, asha, duel.id);
    expect(after).toMatchObject({ status: "cancelled", outcome: null, you: { score: 7 } });
    expect(after.results).toHaveLength(10);
  });

  it("does not exist for someone who is blocked", async () => {
    const duel = await create();
    await db.peerBlock.create({
      data: { blockerId: asha, blockedId: ravi, createdAt: deps.clock.now() },
    });
    expect(await refusal(invitation(deps, ravi, duel.invite_code ?? ""))).toBe("not_found");
    expect(await refusal(joinDuel(deps, ravi, duel.invite_code ?? "", {}))).toBe("not_found");
  });
});

describe("playing", () => {
  it("never shows the right answer of a question that is not answered yet", async () => {
    const duel = await readyDuel();
    const secrets = (await db.duelQuestion.findMany({ where: { duelId: duel.id } })).map(
      (question) => question.answerOptionId,
    );
    const first = await nextQuestion(deps, asha, duel.id);
    const during = [first, await getDuel(deps, asha, duel.id), await listDuels(deps, asha)];
    for (const reply of during) {
      const text = JSON.stringify(reply);
      expect(text).not.toContain("SECRET");
      expect(text).not.toContain("answer_option_id");
    }
    if (first.state !== "question") throw new Error("no question");
    const reply = await answerQuestion(deps, asha, duel.id, {
      question_id: first.question.id,
      option_id: optionId(first.question, "right"),
    });
    expect(secrets.filter((id) => JSON.stringify(reply).includes(id))).toHaveLength(1);
    expect(reply).toMatchObject({ correct: true, explanation: "SECRET explanation 1" });
  });

  it("keeps the clock running through a reload, and never starts one by looking", async () => {
    const duel = await readyDuel();
    expect((await getDuel(deps, asha, duel.id)).current).toBeNull();
    const question = await next(asha, duel.id);
    expect(question.ms_left).toBe(60_000);

    deps.pass(25_000);
    expect((await getDuel(deps, asha, duel.id)).current).toMatchObject({
      id: question.id,
      ms_left: 35_000,
    });
    // A second click gives the same question, not the next one.
    expect(await next(asha, duel.id)).toMatchObject({ id: question.id, ms_left: 35_000 });
  });

  it("takes an answer up to two seconds late, and not one later", async () => {
    const duel = await readyDuel();
    const first = await next(asha, duel.id);
    deps.pass(61_900);
    expect(
      await answerQuestion(deps, asha, duel.id, {
        question_id: first.id,
        option_id: optionId(first, "right"),
      }),
    ).toMatchObject({ correct: true, you: { score: 1, total_ms: 60_000 } });

    const second = await next(asha, duel.id);
    deps.pass(62_100);
    expect(
      await answerQuestion(deps, asha, duel.id, {
        question_id: second.id,
        option_id: optionId(second, "right"),
      }),
    ).toMatchObject({ correct: false, option_id: null, you: { score: 1, total_ms: 120_000 } });
  });

  it("answers a repeated request from the stored answer, and ignores a second choice", async () => {
    const duel = await readyDuel();
    const question = await next(asha, duel.id);
    deps.pass(3_000);
    const send = (text: string) =>
      answerQuestion(deps, asha, duel.id, {
        question_id: question.id,
        option_id: optionId(question, text),
      });
    const first = await send("wrong");
    deps.pass(1_000);
    expect(await send("wrong")).toEqual(first);
    expect(await send("right")).toEqual(first);
    expect(first).toMatchObject({ correct: false, you: { score: 0, total_ms: 3_000 } });
  });

  it("refuses an answer to a question that was not shown, or that isn't an option", async () => {
    const duel = await readyDuel();
    const question = await next(asha, duel.id);
    const fifth = await db.duelQuestion.findFirstOrThrow({
      where: { duelId: duel.id, position: 5 },
    });
    expect(
      await refusal(
        answerQuestion(deps, asha, duel.id, { question_id: fifth.id, option_id: null }),
      ),
    ).toBe("not_ready");
    expect(
      await refusal(
        answerQuestion(deps, asha, duel.id, { question_id: question.id, option_id: randomUUID() }),
      ),
    ).toBe("invalid_request");
  });

  it("shows the opponent only up to the question the reader has reached", async () => {
    const duel = await readyDuel();
    await play(ravi, duel.id, 10);
    expect((await getDuel(deps, asha, duel.id)).opponent).toMatchObject({ answered: 0, score: 0 });
    const question = await next(asha, duel.id);
    const reply = await answerQuestion(deps, asha, duel.id, {
      question_id: question.id,
      option_id: optionId(question, "wrong"),
    });
    expect(reply.opponent).toMatchObject({ name: "Ravi V.", answered: 1, score: 1 });
  });

  it("is closed to everyone who isn't a player", async () => {
    const duel = await readyDuel();
    const mina = await newUser(db, "Mina");
    for (const work of [
      () => getDuel(deps, mina, duel.id),
      () => nextQuestion(deps, mina, duel.id),
      () => cancelDuel(deps, mina, duel.id),
      () => retryWriting(deps, mina, duel.id),
      () => answerQuestion(deps, mina, duel.id, { question_id: randomUUID(), option_id: null }),
      () => flagQuestion(deps, mina, duel.id, randomUUID()),
      () => getDuel(deps, asha, "not-an-id"),
      () => getDuel(deps, asha, randomUUID()),
    ]) {
      expect(await refusal(work())).toBe("not_found");
    }
  });
});

describe("the result", () => {
  it("is settled once when the second player finishes, and both are told", async () => {
    const duel = await readyDuel();
    await play(asha, duel.id, 8);
    expect((await getDuel(deps, asha, duel.id)).status).toBe("ready");
    deps.told(asha);
    await play(ravi, duel.id, 7);
    expect(deps.told(asha).at(-1)).toBe("finished");

    const hers = duelSchema.parse(await getDuel(deps, asha, duel.id));
    const his = duelSchema.parse(await getDuel(deps, ravi, duel.id));
    expect(hers).toMatchObject({ status: "finished", outcome: "won", can_invite: true });
    expect(his).toMatchObject({ outcome: "lost", you: { score: 7 }, opponent: { score: 8 } });
    expect(hers.results?.[7]).toMatchObject({
      yours: { correct: true },
      theirs: { correct: false },
      explanation: "SECRET explanation 8",
    });
  });

  it("settles once when both send their last answer together", async () => {
    const duel = await readyDuel();
    const last = async (userId: string) => {
      for (let i = 0; i < 9; i++) {
        const question = await next(userId, duel.id);
        await answerQuestion(deps, userId, duel.id, { question_id: question.id, option_id: null });
      }
      return next(userId, duel.id);
    };
    const [a, b] = [await last(asha), await last(ravi)];
    await Promise.all([
      answerQuestion(deps, asha, duel.id, { question_id: a.id, option_id: optionId(a, "right") }),
      answerQuestion(deps, ravi, duel.id, { question_id: b.id, option_id: optionId(b, "wrong") }),
    ]);
    expect(await getDuel(deps, ravi, duel.id)).toMatchObject({
      status: "finished",
      outcome: "lost",
      you: { finished: true },
      opponent: { finished: true },
    });
    expect(deps.told(asha).filter((change) => change === "finished")).toHaveLength(1);
  });

  it("goes to the only one who finished in 48 hours", async () => {
    const duel = await readyDuel();
    await play(ravi, duel.id, 1);
    await next(asha, duel.id);
    deps.pass(48 * HOUR);
    expect(await getDuel(deps, asha, duel.id)).toMatchObject({
      status: "finished",
      outcome: "lost_walkover",
      current: null,
      you: { finished: false, answered: 1 },
    });
    expect(await nextQuestion(deps, asha, duel.id)).toEqual({ state: "done" });
    const lists = duelListResponseSchema.parse(await listDuels(deps, ravi));
    expect(lists.finished[0]).toMatchObject({ outcome: "won_walkover", score: { you: 1 } });
  });

  it("is nobody's when neither finished", async () => {
    const duel = await readyDuel();
    deps.pass(48 * HOUR + 1);
    expect(await getDuel(deps, asha, duel.id)).toMatchObject({ outcome: "no_contest" });
  });

  it("drops a question both players mark as wrong, and works the result out again", async () => {
    const duel = await readyDuel();
    await play(asha, duel.id, 8, 9_000);
    await play(ravi, duel.id, 7, 1_000);
    const eighth = (await getDuel(deps, asha, duel.id)).results?.[7]?.id ?? "";

    await flagQuestion(deps, asha, duel.id, eighth);
    expect(await getDuel(deps, asha, duel.id)).toMatchObject({ outcome: "won", you: { score: 8 } });
    await flagQuestion(deps, ravi, duel.id, eighth);
    await flagQuestion(deps, ravi, duel.id, eighth);

    // 7 to 7 now, and Ravi was faster.
    const after = await getDuel(deps, asha, duel.id);
    expect(after).toMatchObject({ outcome: "lost", you: { score: 7 }, opponent: { score: 7 } });
    expect(after.results?.[7]).toMatchObject({ voided: true, flagged_by_you: true });
  });

  it("refuses a flag from someone who is still playing", async () => {
    const duel = await readyDuel();
    const question = await next(asha, duel.id);
    await answerQuestion(deps, asha, duel.id, { question_id: question.id, option_id: null });
    expect(await refusal(flagQuestion(deps, asha, duel.id, question.id))).toBe("not_ready");
  });
});

describe("cancelling, failing and leaving", () => {
  it("can be cancelled until someone joins", async () => {
    const first = await create();
    await cancelDuel(deps, asha, first.id);
    expect((await getDuel(deps, asha, first.id)).status).toBe("cancelled");
    expect(await refusal(joinDuel(deps, ravi, first.invite_code ?? "", {}))).toBe("expired");
    expect((await listDuels(deps, asha)).finished).toEqual([]);

    const second = await readyDuel();
    expect(await refusal(cancelDuel(deps, asha, second.id))).toBe("not_allowed");
    expect(await refusal(cancelDuel(deps, ravi, second.id))).toBe("not_allowed");
  });

  it("offers three more tries, or one when the worker has been silent for three minutes", async () => {
    const duel = await create();
    expect((await getDuel(deps, asha, duel.id)).can_retry).toBe(false);
    deps.pass(3 * 60_000 + 1);
    expect((await getDuel(deps, asha, duel.id)).can_retry).toBe(true);
    for (let i = 0; i < 3; i++) {
      await retryWriting(deps, asha, duel.id);
      await giveUpDuel(deps, { type: "duel.generate", v: 1, duel_id: duel.id });
    }
    expect(await getDuel(deps, asha, duel.id)).toMatchObject({
      status: "failed",
      failure: "unavailable",
      can_retry: false,
      can_cancel: true,
    });
    expect(await refusal(retryWriting(deps, asha, duel.id))).toBe("not_allowed");
  });

  it("stores one set of questions when two runs finish", async () => {
    const duel = await create();
    const saved = await Promise.all([
      saveQuestions(deps, duel.id, tenQuestions()),
      saveQuestions(deps, duel.id, tenQuestions()),
    ]);
    expect(saved.sort()).toEqual([false, true]);
    expect(await db.duelQuestion.count({ where: { duelId: duel.id } })).toBe(10);
  });

  it("lets the remaining player finish when the other deletes their account", async () => {
    const duel = await readyDuel();
    await play(asha, duel.id, 3);
    await db.user.delete({ where: { id: ravi } });
    expect(await getDuel(deps, asha, duel.id)).toMatchObject({
      status: "finished",
      outcome: "won_walkover",
      opponent: null,
      can_invite: false,
    });
    expect((await listDuels(deps, asha)).finished[0]?.opponent).toBe("Someone who left");
  });

  it("puts each duel in the right list", async () => {
    const waiting = await create({ source_id: await newNote(db, asha) });
    const ready = await readyDuel();
    const lists = await listDuels(deps, asha);
    expect(lists.your_turn.map((line) => line.id)).toEqual([ready.id]);
    expect(lists.waiting.map((line) => line.id)).toEqual([waiting.id]);
    await play(asha, ready.id, 5);
    const after = await listDuels(deps, asha);
    expect(after.your_turn).toEqual([]);
    expect(after.waiting.map((line) => line.id).sort()).toEqual([waiting.id, ready.id].sort());
    expect((await listDuels(deps, ravi)).your_turn.map((line) => line.id)).toEqual([ready.id]);
  });
});
