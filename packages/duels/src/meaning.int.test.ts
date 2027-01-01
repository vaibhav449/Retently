import type { Database } from "@repo/db";
import { EMBEDDING_MODEL_ID } from "@repo/llm";
import { MockEmbeddingModelV4 } from "ai/test";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { gistOf, meaningReader } from "./meaning";
import { newNote, newUser, openDb } from "./test/helpers";

let db: Database;
let close: () => Promise<void>;
beforeAll(() => {
  ({ db, close } = openDb());
});
afterAll(() => close());

/** Remembers what it was asked; the nth text gets the vector [n, n, …]. */
function fakeModel(fails = false) {
  const asked: string[] = [];
  const model = new MockEmbeddingModelV4({
    modelId: EMBEDDING_MODEL_ID,
    maxEmbeddingsPerCall: 100,
    doEmbed: ({ values }) => {
      asked.push(...values);
      if (fails) return Promise.reject(new Error("high demand"));
      return Promise.resolve({
        embeddings: values.map((_value, index) => Array.from({ length: 768 }, () => index + 1)),
        warnings: [],
      });
    },
  });
  return { model, asked };
}
const reader = (model: MockEmbeddingModelV4, dailyBudgetUsd = 0.5) =>
  meaningReader({
    db,
    clock: { now: () => new Date("2027-01-04T06:00:00Z") },
    dailyBudgetUsd,
    embeddingModel: model,
  });

describe("meaningReader", () => {
  it("reads the topic and the note in one call, and logs what it cost", async () => {
    const userId = await newUser(db);
    const { model, asked } = fakeModel();
    const note = await newNote(db, userId);

    const meaning = await reader(model)(userId, "CPU scheduling", note);

    expect(meaning).toMatchObject({ model: EMBEDDING_MODEL_ID });
    expect([meaning?.topic[0], meaning?.note?.[0]]).toEqual([1, 2]);
    expect(asked).toHaveLength(2);
    expect(asked[0]).toBe("task: sentence similarity | query: CPU scheduling");
    expect(asked[1]).toMatch(/query: Operating systems\. Round Robin\nRound Robin gives every/);
    expect(await db.llmUsage.findMany({ where: { userId } })).toMatchObject([
      { feature: "embedding", model: EMBEDDING_MODEL_ID },
    ]);
  });

  it("reads the topic alone without a note, or with an empty one", async () => {
    const userId = await newUser(db);
    for (const sourceId of [null, await newNote(db, userId, "")]) {
      const { model, asked } = fakeModel();
      expect((await reader(model)(userId, "Paging", sourceId))?.note).toBeNull();
      expect(asked).toHaveLength(1);
    }
  });

  it("knows nothing when the model fails or the budget is spent, and never throws", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const userId = await newUser(db);
    expect(await reader(fakeModel(true).model)(userId, "Paging", null)).toBeNull();
    const { model, asked } = fakeModel();
    expect(await reader(model, 0)(userId, "Paging", null)).toBeNull();
    expect(asked).toEqual([]);
    expect(warned).toHaveBeenCalledTimes(2);
    warned.mockRestore();
  });
});

describe("gistOf", () => {
  it("is the title, each heading once and the opening, and has an end", () => {
    const long = { heading: "Queues", text: "word ".repeat(2_000) };
    const gist = gistOf("OS", [{ heading: null, text: "First." }, long, long]) ?? "";
    expect(gist).toMatch(/^OS\. Queues\nFirst\.\nword/);
    expect(gist.length).toBeLessThan(3_100);
    expect(gistOf("Untitled", [])).toBeNull();
  });
});
