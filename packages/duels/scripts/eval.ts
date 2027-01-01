import { randomUUID } from "node:crypto";
import { DUEL_SECONDS, type DuelDifficulty, type DuelPurpose } from "@repo/contracts";
import type { Database } from "@repo/db";
import { defaultModel, type LlmDeps } from "@repo/llm";
import { type BuiltQuestion, checkQuestions, shuffle, writeDuelQuestions } from "../src/write";
import { QUALITY_SET } from "./quality-set";

// How good are a duel's questions? Calls the real models and costs money (about $0.01 a topic), so
// it is run by hand when a prompt or a model changes, never in CI:
//   npm run eval:duels            the quality set and every topic
//   npm run eval:duels -- 2       the quality set and the first two topics
// The questions are printed in full, because only a person can tell whether they are good.

const TOPICS: { topic: string; difficulty: DuelDifficulty; purpose: DuelPurpose; exam?: string }[] =
  [
    { topic: "normal forms", difficulty: "hard", purpose: "exam", exam: "GATE Computer Science" },
    { topic: "photosynthesis", difficulty: "easy", purpose: "fun" },
    { topic: "laws of thermodynamics", difficulty: "medium", purpose: "exam", exam: "JEE Main" },
    { topic: "human heart", difficulty: "medium", purpose: "exam", exam: "NEET UG" },
    { topic: "Mughal empire", difficulty: "medium", purpose: "exam", exam: "UPSC Civil Services" },
    { topic: "binary search trees", difficulty: "hard", purpose: "fun" },
  ];

/** Stops the run before the total can pass this, whatever goes wrong. */
const LIMIT_USD = 0.5;

/** Only what the LLM package needs of a database: the spending so far. Nothing is stored. */
function memoryLlm() {
  let spent = 0;
  const db = {
    revisionSettings: { findUnique: () => Promise.resolve(null) },
    llmUsage: {
      aggregate: () => Promise.resolve({ _sum: { costUsd: spent } }),
      create: ({ data }: { data: { costUsd: string } }) => {
        spent += Number(data.costUsd);
        return Promise.resolve();
      },
    },
  } as unknown as Database;
  const llm: LlmDeps = {
    db,
    clock: { now: () => new Date() },
    dailyBudgetUsd: LIMIT_USD,
    model: defaultModel,
  };
  return { llm, spent: () => spent };
}

const { llm, spent } = memoryLlm();
const userId = "eval";

async function qualitySet(): Promise<string> {
  const questions = QUALITY_SET.map((known): BuiltQuestion & { fault: string | null } => {
    const options = shuffle([known.key, ...known.others]).map((text) => ({
      id: randomUUID(),
      text,
    }));
    return {
      fromSlot: null,
      idea: known.question,
      prompt: known.question,
      options,
      answerOptionId: options.find(({ text }) => text === known.key)?.id ?? "",
      explanation: "",
      fault: known.fault,
    };
  });
  const kept = new Set(
    (await checkQuestions(llm, { userId, topic: "normal forms" }, questions)).map(
      ({ prompt }) => prompt,
    ),
  );
  const faulty = questions.filter(({ fault }) => fault !== null);
  const good = questions.filter(({ fault }) => fault === null);
  const missed = faulty.filter(({ prompt }) => kept.has(prompt));
  const refused = good.filter(({ prompt }) => !kept.has(prompt));
  if (missed.length > 0) process.exitCode = 1;
  return [
    `Quality set: dropped ${faulty.length - missed.length} of ${faulty.length} faulty questions, kept ${good.length - refused.length} of ${good.length} good ones.`,
    ...missed.map(({ prompt, fault }) => `  MISSED: ${prompt} (${fault})`),
    ...refused.map(({ prompt }) => `  refused a good one: ${prompt}`),
  ].join("\n");
}

async function oneTopic(entry: (typeof TOPICS)[number]): Promise<string> {
  const { topic, difficulty, purpose, exam = null } = entry;
  const startedAt = Date.now();
  const title = `\n## ${topic} (${difficulty}, ${exam ?? "for fun"})`;
  try {
    const seconds = DUEL_SECONDS[purpose];
    const request = { userId, topic, difficulty, purpose, exam, seconds, notes: null };
    const questions = await writeDuelQuestions(llm, request);
    const took = Math.round((Date.now() - startedAt) / 1000);
    return [
      `${title}: ${questions.length} questions in ${took} s`,
      ...questions.map(({ prompt, options, answerOptionId, explanation }, index) => {
        const lines = options.map(
          ({ id, text }, place) =>
            `   ${id === answerOptionId ? "*" : " "} ${String.fromCharCode(65 + place)}. ${text}`,
        );
        return [`${index + 1}. ${prompt}`, ...lines, `   ${explanation}`].join("\n");
      }),
    ].join("\n");
  } catch (error) {
    process.exitCode = 1;
    return `${title}: FAILED, ${error instanceof Error ? error.message : String(error)}`;
  }
}

const count = process.argv[2] === undefined ? TOPICS.length : Number(process.argv[2]);
const reports = await Promise.all([
  qualitySet().catch((error: unknown) => {
    process.exitCode = 1;
    return `Quality set: FAILED, ${String(error)}`;
  }),
  ...TOPICS.slice(0, count).map(oneTopic),
]);
console.log(reports.join("\n"));
console.log(`\nCost: $${spent().toFixed(3)}`);
