import { existsSync, readFileSync } from "node:fs";
import { mcqOptionSchema } from "@repo/contracts";
import { type Database, syntheticUsers } from "@repo/db";
import type { Grade } from "@repo/scheduler";
import type { LoggedAnswer, StudentLog } from "./compare";

/** What the truth sidecar knows: each simulated answer's true P(correct), each student's family. */
export interface Truth {
  oracle: Map<string, number>;
  family: Map<string, string>;
  /** The sidecar's run header: which cohort the simulation made. Null for an older sidecar. */
  cohort: Cohort | null;
}

/** The synthetic cohort a report was computed on, from the sidecar's `kind: "run"` header. */
export interface Cohort {
  version: string;
  seed: string;
  students: number;
  days: number;
  firstDate: string;
  endDate: string;
  configHash: string;
}

/** Reads a truth sidecar (eval/out/truth-<seed>.jsonl). Null when the file does not exist. */
export function readTruth(path: string): Truth | null {
  if (!existsSync(path)) return null;
  const truth: Truth = { oracle: new Map(), family: new Map(), cohort: null };
  for (const line of readFileSync(path, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const record = JSON.parse(line) as Record<string, unknown>;
    if (record.kind === "review" && typeof record.review_id === "string") {
      truth.oracle.set(record.review_id, Number(record.p_correct));
    } else if (record.kind === "student" && typeof record.user_id === "string") {
      truth.family.set(record.user_id, String(record.family));
    } else if (record.kind === "run") {
      truth.cohort = {
        version: String(record.version),
        seed: String(record.seed),
        students: Number(record.students),
        days: Number(record.days),
        firstDate: String(record.first_date),
        endDate: String(record.end_date),
        configHash: String(record.config_hash),
      };
    }
  }
  return truth;
}

/**
 * The synthetic students' solo answers, per student, in order. With a truth sidecar, only answers
 * the simulation itself made are kept (so a later live click on the demo account doesn't count),
 * each with its true P(correct), and each student gets their hidden family.
 */
export async function loadSyntheticLogs(db: Database, truth: Truth | null): Promise<StudentLog[]> {
  const reviews = await db.reviewLog.findMany({
    where: { context: "solo", user: syntheticUsers() },
    orderBy: [{ userId: "asc" }, { reviewedAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      userId: true,
      itemId: true,
      reviewedAt: true,
      grade: true,
      correct: true,
      item: { select: { type: true, options: true } },
    },
  });

  const students = new Map<string, StudentLog>();
  for (const review of reviews) {
    const oracle = truth?.oracle.get(review.id);
    if (truth && oracle === undefined) continue;
    const options = mcqOptionSchema.array().safeParse(review.item.options);
    const k = review.item.type === "mcq" && options.success ? options.data.length : 0;
    const answer: LoggedAnswer = {
      id: review.id,
      itemId: review.itemId,
      reviewedAt: review.reviewedAt,
      grade: review.grade as Grade,
      correct: review.correct,
      guess: k > 0 ? 1 / k : 0,
      ...(oracle !== undefined && { oracle }),
    };
    let student = students.get(review.userId);
    if (!student) {
      const family = truth?.family.get(review.userId);
      student = { userId: review.userId, ...(family && { family }), answers: [] };
      students.set(review.userId, student);
    }
    student.answers.push(answer);
  }
  return [...students.values()];
}
