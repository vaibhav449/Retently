import type { Database } from "@repo/db";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDuel, getDuel, joinDuel } from "./duels";
import { generateDuel, type GenerateDeps } from "./generate";
import { form, newNote, newUser, openDb, type TestDeps, testDeps } from "./test/helpers";
import { topicCheck } from "./topic";
import { NotEnoughQuestionsError } from "./write";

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
  ravi = await newUser(db, "Ravi Verma");
});

interface Fake {
  /** Ideas the checker calls off the topic. */
  offTopic?: (idea: number) => boolean;
  suitable?: boolean;
  topicOk?: boolean;
  fails?: boolean;
}
interface Call {
  feature: string;
  fallback: boolean;
  prompt: string;
}

/** Models that write numbered questions and judge them by reading the options, like the real ones. */
function models(fake: Fake = {}): GenerateDeps & { calls: Call[] } {
  const calls: Call[] = [];
  let written = 0;
  const reply = (feature: string, prompt: string): unknown => {
    if (feature === "duel_topic") return { ok: fake.topicOk ?? true };
    if (feature === "duel_check") {
      const blocks = prompt.split("<question number=").slice(1);
      return {
        answers: blocks.map((block, index) => ({
          number: index + 1,
          working: "",
          correct_options: [/^([A-D])\. Right/m.exec(block)?.[1]],
          on_topic: !fake.offTopic?.(Number(/Question (\d+)\?/.exec(block)?.[1])),
          repeats: null,
        })),
      };
    }
    return {
      suitable: fake.suitable ?? true,
      questions: Array.from({ length: 13 }, () => {
        written++;
        return {
          idea: `Idea ${written}`,
          question: `Question ${written}?`,
          correct_answer: `Right ${written}`,
          wrong_answers: [`Wrong ${written}a`, `Wrong ${written}b`, `Wrong ${written}c`],
          explanation: "Because.",
        };
      }),
    };
  };
  return {
    ...deps,
    maxAttempts: 3,
    calls,
    model: (feature, fallback = false) =>
      new MockLanguageModelV4({
        modelId: "gemini-3.6-flash",
        doGenerate: (options) => {
          const prompt = JSON.stringify(options.prompt.filter(({ role }) => role === "user"));
          const text = prompt.replaceAll("\\n", "\n");
          calls.push({ feature, fallback, prompt: text });
          if (fake.fails) return Promise.reject(new Error("LLM unavailable"));
          return Promise.resolve({
            content: [{ type: "text", text: JSON.stringify(reply(feature, text)) }],
            finishReason: { unified: "stop", raw: "STOP" },
            usage: {
              inputTokens: {
                total: 1_000,
                noCache: 1_000,
                cacheRead: undefined,
                cacheWrite: undefined,
              },
              outputTokens: { total: 500, text: 500, reasoning: undefined },
            },
            warnings: [],
          });
        },
      }),
  };
}

async function newDuel(notes?: [string, string]) {
  const made = await createDuel(deps, asha, form({ source_id: notes?.[0] ?? null }));
  if (made.state !== "created") throw new Error("not created");
  const code = (await getDuel(deps, asha, made.duel_id)).invite_code ?? "";
  if (notes) await joinDuel(deps, ravi, code, { source_id: notes[1] });
  const [job] = deps.jobs;
  if (!job) throw new Error("no job");
  return { id: made.duel_id, job };
}

describe("writing the questions", () => {
  it("writes ten general questions and charges the creator", async () => {
    const { id, job } = await newDuel();
    await generateDuel(models(), job, 1);
    const duel = await getDuel(deps, asha, id);
    expect(duel).toMatchObject({ status: "ready", mix: { general: 10, yours: 0, theirs: 0 } });
    expect(deps.told(asha)).toEqual(["ready"]);
    const usage = await db.llmUsage.findMany({ where: { userId: asha } });
    expect(usage.map((row) => row.feature).sort()).toEqual(["duel_check", "duel_questions"]);
  });

  it("splits them 3 + 3 + 4 when both players picked a note", async () => {
    const { id, job } = await newDuel([await newNote(db, asha), await newNote(db, ravi)]);
    const llm = models();
    await generateDuel(llm, job, 1);
    expect((await getDuel(deps, ravi, id)).mix).toEqual({ yours: 3, theirs: 3, general: 4 });
    const withNotes = llm.calls.filter(({ prompt }) => prompt.includes("<passage"));
    expect(withNotes).toHaveLength(2);
  });

  it("writes general ones instead when a note has nothing to read", async () => {
    const { id, job } = await newDuel([await newNote(db, asha, "  "), await newNote(db, ravi)]);
    await generateDuel(models(), job, 1);
    expect((await getDuel(deps, asha, id)).mix).toEqual({ yours: 0, theirs: 0, general: 10 });
  });

  it("keeps ten when a job arrives twice, without paying again", async () => {
    const { id, job } = await newDuel();
    await generateDuel(models(), job, 1);
    const second = models();
    await generateDuel(second, job, 1);
    expect(second.calls).toEqual([]);
    expect(await db.duelQuestion.count({ where: { duelId: id } })).toBe(10);
  });

  it("asks once more for what the check dropped", async () => {
    const { id, job } = await newDuel();
    const llm = models({ offTopic: (idea) => idea > 6 && idea <= 13 });
    await generateDuel(llm, job, 1);
    expect(llm.calls).toHaveLength(4);
    expect(llm.calls[2]?.prompt).toContain("- Idea 1");
    expect(await db.duelQuestion.count({ where: { duelId: id } })).toBe(10);
  });

  it("stores nothing when too few are good, so that the job is tried again", async () => {
    const { id, job } = await newDuel();
    await expect(generateDuel(models({ offTopic: () => true }), job, 1)).rejects.toThrow(
      NotEnoughQuestionsError,
    );
    expect(await getDuel(deps, asha, id)).toMatchObject({ status: "writing" });
    expect(await db.duelQuestion.count({ where: { duelId: id } })).toBe(0);
  });

  it("uses the second models on the last attempt only", async () => {
    const { job } = await newDuel();
    const failing = models({ fails: true });
    await expect(generateDuel(failing, job, 2)).rejects.toThrow();
    expect(failing.calls.every((call) => !call.fallback)).toBe(true);
    const last = models();
    await generateDuel(last, job, 3);
    expect(last.calls.every((call) => call.fallback)).toBe(true);
  }, 20_000);

  it("fails at once, without another attempt, for a refused topic or a spent budget", async () => {
    const refused = await newDuel();
    await generateDuel(models({ suitable: false }), refused.job, 1);
    expect(await getDuel(deps, asha, refused.id)).toMatchObject({
      status: "failed",
      failure: "topic_refused",
      can_retry: false,
    });

    deps = testDeps(db);
    asha = await newUser(db, "Asha Kumar");
    const broke = await newDuel();
    await generateDuel({ ...models(), dailyBudgetUsd: 0 }, broke.job, 1);
    expect(await getDuel(deps, asha, broke.id)).toMatchObject({ failure: "budget" });
  });
});

describe("the topic check", () => {
  it("lets a topic through, refuses a bad one, and fails closed", async () => {
    await topicCheck(models())(asha, "CPU scheduling", null);
    const check = (fake: Fake) => topicCheck(models(fake))(asha, "something", "My exam");
    await expect(check({ topicOk: false })).rejects.toMatchObject({ code: "topic_refused" });
    await expect(check({ fails: true })).rejects.toMatchObject({ code: "unavailable" });
    await expect(
      topicCheck({ ...models(), dailyBudgetUsd: 0 })(asha, "something", null),
    ).rejects.toMatchObject({ code: "budget" });
  }, 20_000);
});
