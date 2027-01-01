import { randomUUID } from "node:crypto";
import type { DuelGenerateJob } from "@repo/contracts";
import { createDb, type Database } from "@repo/db";
import { assertTopology, EXCHANGES, publishJob, QUEUES, type UserEvent } from "@repo/messaging";
import { MockLanguageModelV4 } from "ai/test";
import { type Channel, type ChannelModel, type ConfirmChannel, connect } from "amqplib";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from "vitest";
import { startDuelWorker, startIngestWorker, type WorkerDeps } from "./app";

// A duel's questions as in production: a job on RabbitMQ, Postgres and the events. Only the model
// is fake.

let connection: ChannelModel;
let publisher: ConfirmChannel;
let db: Database;
let closeDb: () => Promise<void>;
let opened: Channel[] = [];

beforeAll(async () => {
  connection = await connect(inject("rabbitmqUrl"));
  publisher = await connection.createConfirmChannel();
  await assertTopology(publisher, { retryDelayMs: 200 });
  ({ db, close: closeDb } = createDb(inject("databaseUrl")));
});
afterAll(async () => {
  await connection.close();
  await closeDb();
});
beforeEach(async () => {
  for (const queue of Object.values(QUEUES)) await publisher.purgeQueue(queue);
});
afterEach(async () => {
  for (const channel of opened) await channel.close().catch(() => undefined);
  opened = [];
});

async function eventually(check: () => boolean | Promise<boolean>, ms = 15_000) {
  const until = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > until) throw new Error("timed out waiting");
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

async function newUser(): Promise<string> {
  const id = `user_${randomUUID()}`;
  await db.user.create({
    data: { id, name: "Test", email: `${id}@example.com`, dob: new Date("2000-01-01") },
  });
  return id;
}

async function seedDuel() {
  const userId = await newUser();
  const now = new Date();
  const duel = await db.duel.create({
    data: {
      code: randomUUID().slice(0, 8).toUpperCase(),
      topic: "CPU scheduling",
      difficulty: "medium",
      purpose: "fun",
      secondsPerQuestion: 20,
      status: "writing",
      createdAt: now,
      joinBy: new Date(now.getTime() + 3_600_000),
      writeRequestedAt: now,
      writeRequests: 1,
      players: { create: { userId, slot: 1, joinedAt: now } },
    },
  });
  const job: DuelGenerateJob = { type: "duel.generate", v: 1, duel_id: duel.id };
  return { userId, duelId: duel.id, job };
}

/** Writes good questions and agrees with them; `calls` holds whether each call was a fallback. */
function fakeModel(works: (fallback: boolean) => boolean = () => true) {
  const calls: boolean[] = [];
  const model: WorkerDeps["llm"]["model"] = (_feature, fallback = false) =>
    new MockLanguageModelV4({
      modelId: "gemini-3.6-flash",
      doGenerate: (options) => {
        calls.push(fallback);
        if (!works(fallback)) return Promise.reject(new Error("LLM unavailable"));
        const prompt = JSON.stringify(options.prompt.filter(({ role }) => role === "user"));
        const blocks = prompt.replaceAll("\\n", "\n").split("<question number=").slice(1);
        const reply =
          blocks.length > 0
            ? {
                answers: blocks.map((block, index) => ({
                  number: index + 1,
                  working: "",
                  correct_options: [/^([A-D])\. Right/m.exec(block)?.[1]],
                  on_topic: true,
                  repeats: null,
                })),
              }
            : {
                suitable: true,
                questions: Array.from({ length: 13 }, (_, i) => ({
                  idea: `Idea ${i}`,
                  question: `Question ${i}?`,
                  correct_answer: `Right ${i}`,
                  wrong_answers: [`Wrong ${i}a`, `Wrong ${i}b`, `Wrong ${i}c`],
                  explanation: "Because.",
                })),
              };
        return Promise.resolve({
          content: [{ type: "text", text: JSON.stringify(reply) }],
          finishReason: { unified: "stop", raw: "STOP" },
          usage: {
            inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
            outputTokens: { total: 10, text: 10, reasoning: undefined },
          },
          warnings: [],
        });
      },
    });
  return { calls, model };
}

const llmOf = (model: WorkerDeps["llm"]["model"]): WorkerDeps["llm"] => ({
  model,
  dailyBudgetUsd: 0.5,
  clock: { now: () => new Date() },
});

async function openChannel(): Promise<ConfirmChannel> {
  const channel = await connection.createConfirmChannel();
  opened.push(channel);
  return channel;
}

async function eventsFor(userId: string): Promise<UserEvent[]> {
  const channel = await connection.createChannel();
  opened.push(channel);
  const { queue } = await channel.assertQueue("", { exclusive: true });
  await channel.bindQueue(queue, EXCHANGES.events, `user.${userId}`);
  const events: UserEvent[] = [];
  await channel.consume(queue, (msg) => {
    if (msg === null) return;
    events.push(JSON.parse(msg.content.toString()) as UserEvent);
    channel.ack(msg);
  });
  return events;
}

const parked = async () => (await publisher.checkQueue(QUEUES.parked)).messageCount;

describe("writing a duel's questions in the background", () => {
  it("writes ten and tells the player, also when the job arrives twice", async () => {
    const { userId, duelId, job } = await seedDuel();
    const events = await eventsFor(userId);
    const { calls, model } = fakeModel();
    await startDuelWorker({ channel: await openChannel(), db, llm: llmOf(model) });

    await publishJob(publisher, job);
    await publishJob(publisher, job);
    await eventually(() => events.length > 0);
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(events).toEqual([
      { type: "duel.updated", payload: { duel_id: duelId, change: "ready" } },
    ]);
    expect(calls).toHaveLength(2);
    expect(await db.duelQuestion.count({ where: { duelId } })).toBe(10);
  });

  it("tries the second models last, then parks the job and tells the player", async () => {
    const { userId, duelId, job } = await seedDuel();
    const events = await eventsFor(userId);
    const { calls, model } = fakeModel(() => false);
    await startDuelWorker({ channel: await openChannel(), db, llm: llmOf(model) });

    await publishJob(publisher, job);
    await eventually(() => events.length > 0);

    expect(calls).toEqual([false, false, true]);
    expect(events).toEqual([
      { type: "duel.updated", payload: { duel_id: duelId, change: "failed" } },
    ]);
    expect(await parked()).toBe(1);
    expect(await db.duel.findUnique({ where: { id: duelId } })).toMatchObject({
      status: "failed",
      failure: "unavailable",
    });
  });

  it("is not held up by notes that are being turned into questions", async () => {
    const owner = await newUser();
    const hang = () =>
      new MockLanguageModelV4({
        modelId: "gemini-3.6-flash",
        doGenerate: () => new Promise(() => undefined),
      });
    await startIngestWorker({ channel: await openChannel(), db, llm: llmOf(hang) });
    for (let i = 0; i < 6; i++) {
      const title = `Note ${i}`;
      const document = await db.document.create({
        data: {
          ownerId: owner,
          title,
          contentMd: `Passage ${i} about the cell is long enough to become a question of its own.`,
          source: { create: { ownerId: owner, kind: "note", title } },
        },
        select: { source: { select: { id: true } } },
      });
      await publishJob(publisher, {
        type: "ingest.requested",
        v: 1,
        source_id: document.source?.id ?? "",
        version: 1,
      });
    }

    const { userId, job } = await seedDuel();
    const events = await eventsFor(userId);
    await startDuelWorker({ channel: await openChannel(), db, llm: llmOf(fakeModel().model) });
    await publishJob(publisher, job);
    await eventually(() => events.length === 1, 5_000);
  });
});
