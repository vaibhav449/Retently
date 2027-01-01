import type { DuelGenerateJob } from "@repo/contracts";
import { generateDuel, type GenerateDeps, giveUpDuel } from "@repo/duels";
import { keyedQueue } from "./ingest";

/**
 * The `duel.generate` handlers for startConsumer(). Jobs for one duel run one at a time in this
 * worker, so a second click on "Try again" finds the questions written and pays for nothing.
 */
export function duelHandlers(deps: GenerateDeps) {
  const oneAtATime = keyedQueue();
  return {
    handle: (job: DuelGenerateJob, attempt: number): Promise<void> =>
      oneAtATime(job.duel_id, async () => {
        const startedAt = Date.now();
        await generateDuel(deps, job, attempt);
        const seconds = Math.round((Date.now() - startedAt) / 1000);
        console.log(`duels: duel ${job.duel_id} handled in ${seconds} s (attempt ${attempt})`);
      }),
    onGaveUp: (job: DuelGenerateJob): Promise<void> => giveUpDuel(deps, job),
  };
}
