import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { createDb } from "@repo/db";
import { askNotes } from "@repo/ingest";
import { defaultEmbeddingModel, defaultModel } from "@repo/llm";
import { QUESTIONS } from "./questions";

// npm run eval:ask: asks the real models every question in questions.ts about the notes in
// ./notes, under a throwaway user in DATABASE_URL that is deleted afterwards. Costs about one cent
// at paid prices and takes about 3 minutes, paced for the free tier's 15 answers a minute.

const PAUSE_MS = 4_500;

const envFile = fileURLToPath(new URL("../../.env", import.meta.url));
if (!process.env.DATABASE_URL && existsSync(envFile)) loadEnvFile(envFile);
if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL (see .env.example)");

/** Optional: only the questions whose text matches, as in `npm run eval:ask -- "sort|pivot"`. */
const only = new RegExp(process.argv[2] ?? "", "i");

const { db, close } = createDb(process.env.DATABASE_URL);
const userId = `ask-eval-${randomUUID()}`;
const notes = new URL("./notes/", import.meta.url);
try {
  await db.user.create({
    data: {
      id: userId,
      name: "Ask eval",
      email: `${userId}@synthetic.invalid`,
      dob: new Date("2000-01-01"),
    },
  });
  for (const file of readdirSync(notes)) {
    const title = file.replace(/\.md$/, "");
    await db.document.create({
      data: {
        ownerId: userId,
        title,
        contentMd: readFileSync(new URL(file, notes), "utf8"),
        source: { create: { ownerId: userId, kind: "note", title } },
      },
    });
  }

  const deps = {
    db,
    clock: { now: () => new Date() },
    dailyBudgetUsd: 1,
    model: defaultModel,
    embeddingModel: defaultEmbeddingModel(),
  };
  const passed = { answered: 0, declined: 0 };
  const total = { answered: 0, declined: 0 };
  const seconds: number[] = [];
  for (const { question, answer } of QUESTIONS.filter((q) => only.test(q.question))) {
    const kind = answer ? "answered" : "declined";
    total[kind]++;
    const started = Date.now();
    try {
      const reply = await askNotes(deps, userId, question);
      const took = (Date.now() - started) / 1000;
      seconds.push(took);
      const ok = answer
        ? reply.sources.some((source) => answer.test(source.passage.text))
        : reply.answer === null;
      if (ok) passed[kind]++;
      console.log(`${ok ? "ok  " : "MISS"} ${took.toFixed(1)}s ${question}\n     ${reply.answer}`);
    } catch (error) {
      console.log(`ERR  ${question}\n     ${String(error)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
  const { _sum } = await db.llmUsage.aggregate({ where: { userId }, _sum: { costUsd: true } });
  seconds.sort((a, b) => a - b);
  console.log(
    `\nAnswered from the right passage: ${passed.answered}/${total.answered}` +
      `\nSaid "not in your notes": ${passed.declined}/${total.declined}` +
      `\nMedian ${seconds[Math.floor(seconds.length / 2)]?.toFixed(1)}s, cost $${Number(_sum.costUsd ?? 0).toFixed(4)}`,
  );
} finally {
  await db.user.deleteMany({ where: { id: userId } });
  await close();
}
