import { randomUUID } from "node:crypto";
import { createDb, type Database } from "@repo/db";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeAll, expect, inject, it, vi } from "vitest";
import { type CheckDeps, checkSource, dismissFinding, readCheck } from "./check";

let db: Database;
let close: () => Promise<void>;
beforeAll(() => {
  ({ db, close } = createDb(inject("databaseUrl")));
});
afterAll(() => close());

const now = new Date("2027-01-01T10:00:00Z");
const WRONG = "UDP guarantees delivery of every datagram.";
const note = (extra = "") =>
  `## TCP\n\nTCP is a reliable, connection-based protocol.\n\n## UDP\n\n${WRONG}${extra}`;

/** Reports the UDP sentence whenever it is in the prompt; records every prompt. */
function model(failOn?: string) {
  const prompts: string[] = [];
  const mock = new MockLanguageModelV4({
    modelId: "gemini-3.5-flash-lite",
    doGenerate: ({ prompt }) => {
      const text = JSON.stringify(prompt);
      prompts.push(text);
      if (failOn && text.includes(failOn)) return Promise.reject(new Error("provider is down"));
      const mistakes = text.includes(WRONG)
        ? [
            {
              passage: 1,
              quote: WRONG,
              problem: "UDP does not guarantee delivery.",
              correction: "UDP does not guarantee delivery.",
              certainty: "certain",
            },
          ]
        : [];
      return Promise.resolve({
        content: [{ type: "text" as const, text: JSON.stringify({ mistakes }) }],
        finishReason: { unified: "stop" as const, raw: "STOP" },
        usage: {
          inputTokens: { total: 1000, noCache: 1000, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 100, text: 100, reasoning: undefined },
        },
        warnings: [],
      });
    },
  });
  return { mock, prompts };
}

const deps = (mock: MockLanguageModelV4, overrides: Partial<CheckDeps> = {}): CheckDeps => ({
  db,
  clock: { now: () => now },
  dailyBudgetUsd: 0.5,
  model: () => mock,
  ...overrides,
});

async function seed(contentMd: string) {
  const userId = `user_${randomUUID()}`;
  await db.user.create({
    data: { id: userId, name: "Test", email: `${userId}@example.com`, dob: new Date("2000-01-01") },
  });
  const source = await db.source.create({
    data: {
      kind: "note",
      title: "Networks",
      owner: { connect: { id: userId } },
      document: { create: { title: "Networks", contentMd, owner: { connect: { id: userId } } } },
    },
  });
  const edit = (md: string) =>
    db.document.update({ where: { id: source.documentId ?? "" }, data: { contentMd: md } });
  return { userId, sourceId: source.id, edit };
}

it("finds a mistake, then never pays for unchanged text again", async () => {
  const { sourceId, edit } = await seed(note());
  const { mock, prompts } = model();
  expect(await readCheck(db, sourceId)).toMatchObject({ checked: 0, total: 2, status: "more" });

  const first = await checkSource(sourceId, deps(mock));
  expect(first).toMatchObject({ checked: 2, total: 2, status: "done" });
  expect(first.findings).toMatchObject([{ quote: WRONG, page: null }]);
  expect(await checkSource(sourceId, deps(mock))).toEqual(first);
  expect(prompts).toHaveLength(1);

  // Editing one passage sends that passage only, and its old finding goes with the old text.
  await edit(note().replace(WRONG, "UDP does not guarantee delivery."));
  expect(await checkSource(sourceId, deps(mock))).toMatchObject({ findings: [], status: "done" });
  expect(prompts).toHaveLength(2);
  expect(prompts[1]).not.toContain("connection-based");
});

it("keeps an ignored sentence ignored when the text around it changes", async () => {
  const { userId, sourceId, edit } = await seed(note());
  const { mock } = model();
  const id = (await checkSource(sourceId, deps(mock))).findings[0]?.id ?? "";
  expect(await dismissFinding(db, "someone-else", id, now)).toBe(false);
  expect(await dismissFinding(db, userId, id, now)).toBe(true);
  expect((await readCheck(db, sourceId)).findings).toEqual([]);
  await edit(note(" It has a small header."));
  expect(await checkSource(sourceId, deps(mock))).toMatchObject({ findings: [], status: "done" });
});

it("reads a long note over several runs", async () => {
  const { sourceId } = await seed(note());
  const { mock } = model();
  const small = deps(mock, { batchWords: 1, maxCalls: 1 });
  expect(await checkSource(sourceId, small)).toMatchObject({ checked: 1, status: "more" });
  expect(await checkSource(sourceId, small)).toMatchObject({ checked: 2, status: "done" });
});

it("keeps the parts that worked when another fails, and stops at the budget", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { sourceId } = await seed(note());
  const { mock } = model("connection-based");
  expect(await checkSource(sourceId, deps(mock, { batchWords: 1 }))).toMatchObject({
    checked: 1,
    status: "failed",
    findings: [{ quote: WRONG }],
  });
  expect(await checkSource(sourceId, deps(mock, { dailyBudgetUsd: 0 }))).toMatchObject({
    checked: 1,
    status: "budget",
  });
});
