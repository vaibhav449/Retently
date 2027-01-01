import type { Database } from "@repo/db";

/** Only what the LLM package needs of a database: the spending so far. Nothing is stored. */
export function memoryDb() {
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
  return { db, spent: () => spent };
}
