import { randomUUID } from "node:crypto";
import { createDb, type Database } from "@repo/db";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { explainMisconception, type MisconceptionInput } from "./explain";
import type { LlmDeps } from "./generate";

let db: Database;
let close: () => Promise<void>;

beforeAll(() => {
  ({ db, close } = createDb(inject("databaseUrl")));
});

afterAll(() => close());

const clock = { now: () => new Date("2026-12-31T10:00:00Z") };

/** A model whose reply is `reply` as JSON, with token counts so the call is priced. */
function replying(reply: { supported: boolean; explanation: string; quote: string }) {
  return new MockLanguageModelV4({
    modelId: "gemini-3.5-flash-lite",
    doGenerate: {
      content: [{ type: "text", text: JSON.stringify(reply) }],
      finishReason: { unified: "stop", raw: "STOP" },
      usage: {
        inputTokens: { total: 200, noCache: 200, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 60, text: 60, reasoning: undefined },
      },
      warnings: [],
    },
  });
}

const deps = (model: MockLanguageModelV4): LlmDeps => ({
  db,
  clock,
  dailyBudgetUsd: 0.5,
  model: () => model,
});

async function input(): Promise<MisconceptionInput> {
  const userId = `user_${randomUUID()}`;
  await db.user.create({
    data: { id: userId, name: "Test", email: `${userId}@example.com`, dob: new Date("2000-01-01") },
  });
  return {
    userId,
    question: "What does GPU stand for?",
    chosenAnswer: "Read-Only Memory",
    correctAnswer: "Graphics Processing Unit",
    passage: "URL stands for Uniform Resource Locator. GPU stands for Graphics Processing Unit.",
  };
}

describe("explainMisconception", () => {
  it("returns a grounded explanation when the quote is in the passage, and logs the call", async () => {
    const request = await input();
    const result = await explainMisconception(
      deps(
        replying({
          supported: true,
          explanation: "ROM is memory; your notes say GPU means Graphics Processing Unit.",
          quote: "GPU stands for Graphics Processing Unit.",
        }),
      ),
      request,
    );
    expect(result).toMatchObject({
      supported: true,
      quote: "GPU stands for Graphics Processing Unit.",
    });
    const usage = await db.llmUsage.findMany({ where: { userId: request.userId } });
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({ feature: "explanation", model: "gemini-3.5-flash-lite" });
  });

  it("marks the explanation unsupported when the quote is not in the passage", async () => {
    const result = await explainMisconception(
      deps(
        replying({
          supported: true,
          explanation: "GPUs were invented in 1999.",
          quote: "GPUs were invented by NVIDIA in 1999.",
        }),
      ),
      await input(),
    );
    expect(result).toMatchObject({ supported: false, quote: null });
  });

  it("keeps an unsupported reply unsupported, with a fallback text if the model wrote none", async () => {
    const result = await explainMisconception(
      deps(replying({ supported: false, explanation: " ", quote: "" })),
      await input(),
    );
    expect(result).toMatchObject({
      supported: false,
      quote: null,
      explanation: "Your notes don’t explain this one.",
    });
  });
});
