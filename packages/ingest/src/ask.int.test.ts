import { randomUUID } from "node:crypto";
import { createDb, type Database } from "@repo/db";
import { BudgetExceededError, EMBEDDING_DIMENSIONS, EMBEDDING_MODEL_ID } from "@repo/llm";
import { MockEmbeddingModelV4, MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeAll, expect, inject, it, vi } from "vitest";
import { type AskDeps, askNotes, findPassages } from "./ask";

let db: Database;
let close: () => Promise<void>;
beforeAll(() => {
  ({ db, close } = createDb(inject("databaseUrl")));
});
afterAll(() => close());

const UDP = "Datagrams travel without a handshake, so a late packet is dropped.";
const SQL = "An inner join returns only rows that match in both tables.";
const NOTE = `## UDP\n\n${UDP}\n\n## Joins\n\n${SQL}`;
/** Shares no word with the UDP passage: only its meaning can find it. */
const QUESTION = "Why do video calls skip?";

/** Texts about the network point one way, all others another; records every text embedded. */
function embedder(fail = false) {
  const embedded: string[] = [];
  const model = new MockEmbeddingModelV4({
    modelId: EMBEDDING_MODEL_ID,
    maxEmbeddingsPerCall: 100,
    doEmbed: ({ values }) => {
      if (fail) return Promise.reject(new Error("quota"));
      embedded.push(...values);
      const embeddings = values.map((value) => {
        const vector = Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0);
        vector[/Datagrams|video/.test(value) ? 0 : 1] = 1;
        return vector;
      });
      return Promise.resolve({ embeddings, warnings: [] });
    },
  });
  return { model, embedded };
}

/** Answers with `quote`; records the prompts. */
function answerer(quote = UDP, supported = true) {
  const prompts: string[] = [];
  const model = new MockLanguageModelV4({
    modelId: "gemini-3.5-flash-lite",
    doGenerate: ({ prompt }) => {
      const user = prompt.find((message) => message.role === "user");
      prompts.push((user?.content[0] as { text: string }).text);
      const reply = {
        supported,
        answer: "Late packets are dropped.",
        quotes: [{ passage: 1, quote }],
      };
      return Promise.resolve({
        content: [{ type: "text" as const, text: JSON.stringify(reply) }],
        finishReason: { unified: "stop" as const, raw: "STOP" },
        usage: {
          inputTokens: { total: 500, noCache: 500, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 50, text: 50, reasoning: undefined },
        },
        warnings: [],
      });
    },
  });
  return { model, prompts };
}

const deps = (overrides: Partial<AskDeps> = {}): AskDeps => ({
  db,
  clock: { now: () => new Date("2027-01-01T10:00:00Z") },
  dailyBudgetUsd: 0.5,
  model: () => answerer().model,
  embeddingModel: embedder().model,
  ...overrides,
});

async function seed(contentMd = NOTE) {
  const userId = `user_${randomUUID()}`;
  await db.user.create({
    data: { id: userId, name: "Test", email: `${userId}@example.com`, dob: new Date("2000-01-01") },
  });
  const document = await db.document.create({
    data: {
      title: "Revision",
      contentMd,
      ownerId: userId,
      source: { create: { ownerId: userId, kind: "note", title: "Revision" } },
    },
  });
  const edit = (md: string) =>
    db.document.update({
      where: { id: document.id },
      data: { contentMd: md, version: { increment: 1 } },
    });
  return { userId, documentId: document.id, edit };
}

it("finds a passage by meaning and answers with a checked quote and its note", async () => {
  const { userId, documentId } = await seed();
  const { model, prompts } = answerer();
  const answer = await askNotes(deps({ model: () => model }), userId, QUESTION);
  expect(answer).toMatchObject({
    answer: "Late packets are dropped.",
    sources: [{ quote: UDP, passage: { documentId, title: "Revision", heading: "UDP" } }],
  });
  expect(prompts[0]?.indexOf(UDP)).toBeLessThan(prompts[0]?.indexOf(SQL) ?? -1);
  const usage = await db.llmUsage.findMany({ where: { userId }, select: { feature: true } });
  expect(usage.map((row) => row.feature).sort()).toEqual(["embedding", "embedding", "note_answer"]);
});

it("says the notes don't cover it when the model does, or when the quote is invented", async () => {
  const { userId } = await seed();
  for (const { model } of [answerer(UDP, false), answerer("UDP was invented on a Tuesday.")]) {
    expect(await askNotes(deps({ model: () => model }), userId, QUESTION)).toEqual({
      answer: null,
      sources: [],
    });
  }
});

it("never searches another student's notes, and calls no model without notes", async () => {
  await seed();
  const { userId } = await seed("");
  const { model, prompts } = answerer();
  expect(await askNotes(deps({ model: () => model }), userId, QUESTION)).toMatchObject({
    answer: null,
  });
  expect(prompts).toEqual([]);
});

it("embeds each passage once, then only what an edit changed", async () => {
  const { userId, edit } = await seed();
  const { model, embedded } = embedder();
  const passages = () => embedded.filter((text) => text.startsWith("title:"));
  await findPassages(deps({ embeddingModel: model }), userId, QUESTION);
  await findPassages(deps({ embeddingModel: model }), userId, QUESTION);
  expect(passages()).toHaveLength(2);

  await edit(NOTE.replace(SQL, "A cross join returns every combination of rows."));
  const found = await findPassages(deps({ embeddingModel: model }), userId, QUESTION);
  expect(passages()).toHaveLength(3);
  expect(found.map((p) => p.text)).toEqual([
    UDP,
    "A cross join returns every combination of rows.",
  ]);
});

it("goes on by words when embedding fails, and stops when the budget is spent", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const { userId } = await seed();
  // A note whose document is gone must not stop the others from being searched.
  await db.source.create({ data: { ownerId: userId, kind: "note", title: "Empty" } });
  const broken = deps({ embeddingModel: embedder(true).model });
  const found = await findPassages(broken, userId, "What does an inner join return?");
  expect(found.map((p) => p.text)).toEqual([SQL]);
  expect(warn).toHaveBeenCalled();
  // Only stop words: nothing to search for, and no error.
  expect(await findPassages(broken, userId, "what is the?")).toEqual([]);
  await expect(askNotes(deps({ dailyBudgetUsd: 0 }), userId, QUESTION)).rejects.toThrow(
    BudgetExceededError,
  );
});
