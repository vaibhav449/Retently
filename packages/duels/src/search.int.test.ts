import type { Database } from "@repo/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cancelDuel, createDuel, getDuel, joinDuel } from "./duels";
import { DuelError } from "./error";
import { saveQuestions } from "./generate";
import type { Meaning } from "./meaning";
import { searchDuels } from "./search";
import {
  form,
  HOUR,
  newNote,
  newUser,
  openDb,
  tenQuestions,
  type TestDeps,
  testDeps,
} from "./test/helpers";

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
  // Only these tests put duels on the waiting list; other files share the database.
  await db.duelListing.deleteMany();
  deps = testDeps(db);
  asha = await newUser(db, "Asha Kumar");
  ravi = await newUser(db, "Ravi Verma");
});

/** Starts waiting, having passed on everyone who waits already: otherwise it is a match at once. */
async function list(userId: string, over: Parameters<typeof form>[0] = {}) {
  const waiting = await db.duelListing.findMany({ select: { duel: { select: { code: true } } } });
  const seen = waiting.map(({ duel }) => duel.code);
  const made = await createDuel(deps, userId, form({ listed: true, seen, ...over }));
  deps.pass(1_000);
  return made;
}
const search = (userId: string, over: object = {}) =>
  searchDuels(deps, userId, { ...form(), ...over });

/** A vector at the given cosine from the one for 1. */
const vectorAt = (cosine: number) => [
  cosine,
  Math.sqrt(1 - cosine ** 2),
  ...Array.from({ length: 766 }, () => 0),
];

/** What the embedding model would say about each student's topic and note. */
function meanings(
  byUser: Record<string, { topic: number; note?: number; model?: string } | undefined>,
): void {
  deps.readMeaning = (userId) => {
    const known = byUser[userId];
    const meaning: Meaning | null = known
      ? {
          topic: vectorAt(known.topic),
          note: known.note === undefined ? null : vectorAt(known.note),
          model: known.model ?? "model-1",
        }
      : null;
    return Promise.resolve(meaning);
  };
}

describe("finding someone by meaning", () => {
  it("matches the same topic in other words, and puts the closest others first", async () => {
    const [mina, kabir] = [await newUser(db, "Mina"), await newUser(db, "Kabir")];
    meanings({
      [ravi]: { topic: 1 },
      [asha]: { topic: 0.9 },
      [mina]: { topic: 0.55 },
      [kabir]: { topic: 0.8 },
    });
    await list(mina, { topic: "French Revolution" });
    await list(kabir, { topic: "Deadlocks" });
    await list(asha, { topic: "CPU scheduling" });
    const found = await search(ravi, { topic: "Process scheduling" });
    expect(found.matches.map((entry) => entry.topic)).toEqual(["CPU scheduling"]);
    expect(found.open.map((entry) => entry.topic)).toEqual(["Deadlocks", "French Revolution"]);
  });

  it("puts the closest note first, and says when it is similar without giving the number", async () => {
    const [mina, kabir] = [await newUser(db, "Mina"), await newUser(db, "Kabir")];
    meanings({
      [ravi]: { topic: 1, note: 1 },
      [mina]: { topic: 1 },
      [kabir]: { topic: 1, note: 0.6 },
      [asha]: { topic: 1, note: 0.85 },
    });
    for (const userId of [mina, kabir, asha]) await list(userId);
    const found = await search(ravi);
    expect(found.matches.map((entry) => [entry.from, entry.similar_notes])).toEqual([
      ["Asha K.", true],
      ["Kabir", false],
      ["Mina", false],
    ]);
    expect(JSON.stringify(found)).not.toMatch(/0\.85|vector|similarity|model-1/);
  });

  it("still finds the same words when a meaning is missing or from another model", async () => {
    const mina = await newUser(db, "Mina");
    meanings({ [asha]: { topic: 1, model: "old-model" }, [mina]: undefined, [ravi]: { topic: 1 } });
    await list(asha, { topic: "CPU scheduling" });
    await list(mina, { topic: "Process scheduling" });
    const found = await search(ravi, { topic: "process-scheduling" });
    expect(found.matches.map((entry) => entry.from)).toEqual(["Mina"]);
    expect(found.open.map((entry) => entry.from)).toEqual(["Asha K."]);

    // The other way round: the search itself has no meaning.
    meanings({});
    expect((await search(ravi, { topic: "cpu scheduling" })).matches).toHaveLength(1);
  });
});

describe("finding someone", () => {
  it("matches the same topic however it is typed, and lists other duels as open", async () => {
    await list(asha, { topic: "cpu-scheduling " });
    await list(await newUser(db, "Mina"), { topic: "Paging" });
    const found = await search(ravi);
    expect(found.matches.map((entry) => entry.topic)).toEqual(["cpu-scheduling"]);
    expect(found.open.map((entry) => entry.topic)).toEqual(["Paging"]);
    expect(found.matches[0]).toMatchObject({ from: "Asha K.", with_notes: false });
    expect(JSON.stringify(found)).not.toMatch(/example\.com|user_/);
  });

  it("needs the same exam, and prefers the same level, then the longest wait", async () => {
    await list(asha, { difficulty: "hard" });
    await list(await newUser(db, "Mina"));
    await list(await newUser(db, "Kabir"));
    await list(await newUser(db, "Other"), { exam_key: "other", exam_name: "My board exam" });
    await list(await newUser(db, "Fun"), { purpose: "fun", exam_key: null });
    const found = await search(ravi);
    expect(found.matches.map((entry) => entry.from)).toEqual(["Mina", "Kabir", "Asha K."]);
    expect(found.open.map((entry) => entry.from).sort()).toEqual(["Fun", "Other"]);
  });

  it("leaves out your own duels, ones you passed on, and blocked people", async () => {
    const own = await list(ravi);
    expect(own.state).toBe("created");
    const passed = await newUser(db, "Passed");
    await list(passed, { topic: "Paging" });
    const blocked = await newUser(db, "Blocked");
    await list(blocked, { topic: "Paging" });
    await db.peerBlock.create({
      data: { blockerId: blocked, blockedId: ravi, createdAt: deps.clock.now() },
    });

    const paging = { topic: "Paging" };
    const seen = (await search(ravi, paging)).matches;
    expect(seen.map((entry) => entry.from)).toEqual(["Passed"]);
    expect((await search(ravi, { ...paging, seen: [seen[0]?.code] })).matches).toEqual([]);
  });

  it("puts last week's opponents after everyone else, in both lists", async () => {
    const friend = await createDuel(deps, asha, form());
    if (friend.state !== "created") throw new Error("not created");
    const code = (await getDuel(deps, asha, friend.duel_id)).invite_code ?? "";
    await joinDuel(deps, ravi, code, {});
    const mina = await newUser(db, "Mina");
    const names = (entries: { from: string }[]) => entries.map((entry) => entry.from);

    // Asha has waited longer, and plays at Ravi's level. Mina doesn't.
    await list(asha, { topic: "Paging" });
    await list(mina, { topic: "Paging", difficulty: "hard" });
    expect(names((await search(ravi, { topic: "Paging" })).matches)).toEqual(["Mina", "Asha K."]);
    expect(names((await search(ravi, { topic: "Deadlocks" })).open)).toEqual(["Mina", "Asha K."]);

    // After a week Asha is like anyone else. The listings themselves ended after 48 hours.
    deps.pass(7 * 24 * HOUR + 1);
    await list(asha, { topic: "Paging" });
    await list(mina, { topic: "Paging", difficulty: "hard" });
    expect(names((await search(ravi, { topic: "Paging" })).matches)).toEqual(["Asha K.", "Mina"]);
    expect(names((await search(ravi, { topic: "Deadlocks" })).open)).toEqual(["Asha K.", "Mina"]);
  });

  it("takes a duel off the list when it is joined, cancelled, failed or too old", async () => {
    const joined = await list(asha);
    const found = (await search(ravi)).matches[0];
    expect(found).toBeDefined();
    await joinDuel(deps, ravi, found?.code ?? "", {});
    const mina = await newUser(db, "Mina");
    expect((await search(mina)).matches).toEqual([]);
    if (joined.state !== "created") throw new Error("not created");
    expect((await getDuel(deps, asha, joined.duel_id)).listed).toBe(false);

    const kabir = await newUser(db, "Kabir");
    const second = await list(kabir);
    if (second.state !== "created") throw new Error("not created");
    await cancelDuel(deps, kabir, second.duel_id);
    expect((await search(mina)).matches).toEqual([]);

    deps.queueDown = true;
    await list(kabir);
    deps.queueDown = false;
    expect((await search(mina)).matches).toEqual([]);

    await list(kabir);
    expect((await search(mina)).matches).toHaveLength(1);
    deps.pass(48 * HOUR);
    expect((await search(mina)).matches).toEqual([]);
  });

  it("says whether joining with a note gives both players their own questions", async () => {
    await list(asha, { source_id: await newNote(db, asha) });
    const [found] = (await search(ravi)).matches;
    expect(found?.with_notes).toBe(true);
    const { duel_id } = await joinDuel(deps, ravi, found?.code ?? "", {
      source_id: await newNote(db, ravi),
    });
    await saveQuestions(deps, duel_id, tenQuestions([1, 1, 1, 2, 2, 2, null, null, null, null]));
    expect((await getDuel(deps, ravi, duel_id)).mix).toEqual({ yours: 3, theirs: 3, general: 4 });
  });

  it("pairs two students who start waiting at the same moment", async () => {
    const both = await Promise.all([
      createDuel(deps, asha, form({ listed: true })),
      createDuel(deps, ravi, form({ listed: true })),
    ]);
    expect(both.map((made) => made.state).sort()).toEqual(["created", "match"]);
    expect(await db.duelListing.count()).toBe(1);
  });

  it("pairs them too when they typed the topic in different words", async () => {
    meanings({ [asha]: { topic: 1 }, [ravi]: { topic: 0.9 } });
    const both = await Promise.all([
      createDuel(deps, asha, form({ listed: true, topic: "CPU scheduling" })),
      createDuel(deps, ravi, form({ listed: true, topic: "Process scheduling" })),
    ]);
    expect(both.map((made) => made.state).sort()).toEqual(["created", "match"]);
  });

  it("lists nothing when the topic check refuses it", async () => {
    deps.checkTopic = () => Promise.reject(new DuelError("topic_refused", "No."));
    await expect(list(asha)).rejects.toMatchObject({ code: "topic_refused" });
    expect(await db.duelPlayer.count({ where: { userId: asha } })).toBe(0);
    // A friend's invitation is private, so it isn't checked.
    expect((await createDuel(deps, asha, form())).state).toBe("created");
  });
});
