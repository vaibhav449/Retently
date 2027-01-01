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

interface Failures {
  triage?: string;
  check?: boolean;
}

/**
 * Triage marks every passage holding the UDP sentence or "suspicious"; the check confirms only the
 * UDP sentence. Records the prompts of each pass.
 */
function model(failures: Failures = {}) {
  const triage: string[] = [];
  const check: string[] = [];
  const mock = new MockLanguageModelV4({
    modelId: "gemini-3.5-flash-lite",
    doGenerate: ({ prompt }) => {
      const user = prompt.find((message) => message.role === "user");
      const text = (user?.content[0] as { text: string }).text;
      const isCheck = text.includes("<context");
      (isCheck ? check : triage).push(text);
      if (isCheck ? failures.check : failures.triage && text.includes(failures.triage)) {
        return Promise.reject(new Error("provider is down"));
      }
      const passages = text
        .split("</passage>")
        .flatMap((part, i) => (part.includes(WRONG) || part.includes("suspicious") ? [i + 1] : []));
      const mistakes = [
        {
          passage: 1,
          quote: WRONG,
          problem: "UDP does not guarantee delivery.",
          correction: "UDP does not guarantee delivery.",
          certainty: "certain",
        },
      ];
      return Promise.resolve({
        content: [
          { type: "text" as const, text: JSON.stringify(isCheck ? { mistakes } : { passages }) },
        ],
        finishReason: { unified: "stop" as const, raw: "STOP" },
        usage: {
          inputTokens: { total: 1000, noCache: 1000, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 100, text: 100, reasoning: undefined },
        },
        warnings: [],
      });
    },
  });
  return { mock, triage, check };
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

it("sends only suspicious passages to the strong model, with their context", async () => {
  const { sourceId } = await seed(note());
  const { mock, triage, check } = model();
  const asked: string[] = [];
  const result = await checkSource(
    sourceId,
    deps(mock, {
      model: (feature) => {
        asked.push(feature);
        return mock;
      },
    }),
  );
  expect(result).toMatchObject({ checked: 2, total: 2, status: "done" });
  expect(result.findings).toMatchObject([{ quote: WRONG, page: null }]);
  expect(asked).toEqual(["note_triage", "note_check"]);
  expect(triage).toHaveLength(1);
  // The TCP passage was not marked, so the strong model sees it only as context.
  expect(check[0]).toContain("Before: TCP is a reliable, connection-based protocol.");
  expect(check[0]?.match(/<passage /g)).toHaveLength(1);
});

it("drops what the strong model clears, and doesn't ask it when nothing is marked", async () => {
  const marked = await seed("## TCP\n\nThis suspicious sentence about TCP is true.");
  const first = model();
  expect(await checkSource(marked.sourceId, deps(first.mock))).toMatchObject({
    findings: [],
    status: "done",
  });
  expect(first.check).toHaveLength(1);

  const clean = await seed("## TCP\n\nTCP is a reliable protocol.");
  const second = model();
  expect(await checkSource(clean.sourceId, deps(second.mock))).toMatchObject({ status: "done" });
  expect(second.check).toHaveLength(0);
});

it("never pays for unchanged text again, and reads only an edited passage", async () => {
  const { sourceId, edit } = await seed(note());
  const { mock, triage, check } = model();
  expect(await readCheck(db, sourceId)).toMatchObject({ checked: 0, total: 2, status: "more" });
  const first = await checkSource(sourceId, deps(mock));
  expect(await checkSource(sourceId, deps(mock))).toEqual(first);
  expect([triage.length, check.length]).toEqual([1, 1]);

  await edit(note().replace(WRONG, "UDP does not guarantee delivery."));
  expect(await checkSource(sourceId, deps(mock))).toMatchObject({ findings: [], status: "done" });
  expect([triage.length, check.length]).toEqual([2, 1]);
  expect(triage[1]).not.toContain("connection-based");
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
  const { mock } = model({ triage: "connection-based" });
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

it("uses the backup when the strong model fails, and records which model answered", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const { sourceId } = await seed(note());
  const asked: string[] = [];
  const result = await checkSource(
    sourceId,
    deps(model().mock, {
      model: (feature) => {
        asked.push(feature);
        return model({ check: feature === "note_check" }).mock;
      },
    }),
  );
  expect(result).toMatchObject({ checked: 2, status: "done", findings: [{ quote: WRONG }] });
  expect(asked).toEqual(["note_triage", "note_check", "note_check_backup"]);
  expect(warn).toHaveBeenCalledOnce();
  const saved = await db.passageCheck.findMany({ where: { sourceId }, select: { model: true } });
  expect(saved.map((check) => check.model)).toEqual([
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash-lite",
  ]);
});

it("leaves marked passages unread when both models fail, so they are tried again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const { sourceId } = await seed(note());
  expect(await checkSource(sourceId, deps(model({ check: true }).mock))).toMatchObject({
    checked: 1,
    total: 2,
    status: "failed",
    findings: [],
  });
  expect(await checkSource(sourceId, deps(model().mock))).toMatchObject({
    checked: 2,
    status: "done",
    findings: [{ quote: WRONG }],
  });
});
