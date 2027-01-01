import { parseArgs } from "node:util";
import { createDb } from "@repo/db";
import { embedPassages, syncPassages } from "@repo/ingest";
import { BudgetExceededError, defaultEmbeddingModel } from "@repo/llm";
import { loadEnv } from "./env";

// Prepares one student's existing notes for "Ask my notes" in one go. Optional: each question
// prepares a few passages too. Waits between batches, because the free tier allows 100 a minute.

const BATCH = 90;
const PAUSE_MS = 61_000;
const MAX_FAILURES = 3;

const { values } = parseArgs({ options: { owner: { type: "string" } } });
if (!values.owner) {
  console.error("Usage: npm run notes:index -- --owner <email>");
  process.exit(1);
}

const env = loadEnv();
const { db, close } = createDb(env.DATABASE_URL);
try {
  const user = await db.user.findUnique({ where: { email: values.owner }, select: { id: true } });
  if (!user) throw new Error(`No user ${values.owner}`);
  const scope = { ownerId: user.id };
  const deps = {
    db,
    clock: { now: () => new Date() },
    dailyBudgetUsd: env.LLM_DAILY_BUDGET_USD,
    embeddingModel: defaultEmbeddingModel(),
  };
  await syncPassages(db, scope);
  for (let failures = 0; ;) {
    try {
      const waiting = await embedPassages(deps, user.id, scope, BATCH);
      console.log(`${waiting} passages waiting`);
      if (waiting === 0) break;
      failures = 0;
    } catch (error) {
      if (error instanceof BudgetExceededError || ++failures === MAX_FAILURES) throw error;
      console.warn("Trying again in a minute:", String(error));
    }
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await close();
}
