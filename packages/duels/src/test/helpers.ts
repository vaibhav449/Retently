import { randomUUID } from "node:crypto";
import type { CreateDuelRequest, DuelGenerateJob } from "@repo/contracts";
import { createDb, type Database } from "@repo/db";
import { inject } from "vitest";
import type { ReadMeaning } from "../meaning";
import type { DuelDeps, DuelEvent } from "../record";
import type { TopicCheck } from "../search";
import type { WrittenQuestion } from "../write";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

export const openDb = () => createDb(inject("databaseUrl"));

export interface TestDeps extends DuelDeps {
  checkTopic: TopicCheck;
  /** Unknown unless a test sets it: topics then match by their words. */
  readMeaning: ReadMeaning;
  jobs: DuelGenerateJob[];
  events: { to: string; event: DuelEvent }[];
  /** The changes one user was told about, in order, since the last look. */
  told(userId: string): string[];
  pass(ms: number): void;
  queueDown: boolean;
}

/** Real database, a clock that moves only when told to, and a queue and a socket that remember. */
export function testDeps(db: Database, start = "2027-01-04T06:00:00Z"): TestDeps {
  let now = Date.parse(start);
  const deps: TestDeps = {
    db,
    clock: { now: () => new Date(now) },
    dailyBudgetUsd: 0.5,
    queueDown: false,
    jobs: [],
    events: [],
    enqueue: (job) => {
      if (deps.queueDown) return Promise.reject(new Error("queue down"));
      deps.jobs.push(job);
      return Promise.resolve();
    },
    notify: (to, event) => void deps.events.push({ to, event }),
    checkTopic: () => Promise.resolve(),
    readMeaning: () => Promise.resolve(null),
    told: (userId) => {
      const mine = deps.events.filter(({ to }) => to === userId);
      deps.events = deps.events.filter(({ to }) => to !== userId);
      return mine.map(({ event }) =>
        event.type === "duel.updated"
          ? event.payload.change
          : `message: ${event.payload.message.body}`,
      );
    },
    pass: (ms) => {
      now += ms;
    },
  };
  return deps;
}

export async function newUser(db: Database, name = "Asha Kumar"): Promise<string> {
  const id = `user_${randomUUID()}`;
  await db.user.create({
    data: { id, name, email: `${id}@example.com`, dob: new Date("2000-01-01") },
  });
  return id;
}

export async function newNote(
  db: Database,
  ownerId: string,
  text = "## Round Robin\n\nRound Robin gives every process the CPU for a short time quantum, then moves on to the next process in the ready queue.",
): Promise<string> {
  const document = await db.document.create({
    data: {
      ownerId,
      title: "Operating systems",
      contentMd: text,
      source: { create: { ownerId, kind: "note", title: "Operating systems" } },
    },
    select: { source: { select: { id: true } } },
  });
  return document.source?.id ?? "";
}

export const form = (over: Partial<CreateDuelRequest> = {}) => ({
  topic: "CPU scheduling",
  difficulty: "medium" as const,
  purpose: "exam" as const,
  exam_key: "gate-cs" as const,
  ...over,
});

/** Ten questions whose right answer is always the option called "right". */
export const tenQuestions = (
  slots: (1 | 2 | null)[] = Array.from({ length: 10 }, () => null),
): WrittenQuestion[] =>
  slots.map((fromSlot, index) => {
    const options = ["right", "wrong", "other", "last"].map((text) => ({ id: randomUUID(), text }));
    return {
      fromSlot,
      prompt: `Question ${index + 1}?`,
      options,
      answerOptionId: options[0]?.id ?? "",
      explanation: `SECRET explanation ${index + 1}`,
    };
  });
