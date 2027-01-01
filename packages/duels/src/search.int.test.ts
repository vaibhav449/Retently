import type { Database } from "@repo/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cancelDuel, createDuel, getDuel, joinDuel } from "./duels";
import { DuelError } from "./error";
import { saveQuestions } from "./generate";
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

  it("leaves out your own duels, ones you passed on, blocked people and last week's opponents", async () => {
    const own = await list(ravi);
    expect(own.state).toBe("created");
    const passed = await newUser(db, "Passed");
    await list(passed, { topic: "Paging" });
    const blocked = await newUser(db, "Blocked");
    await list(blocked, { topic: "Paging" });
    await db.peerBlock.create({
      data: { blockerId: blocked, blockedId: ravi, createdAt: deps.clock.now() },
    });
    const friend = await createDuel(deps, asha, form());
    if (friend.state !== "created") throw new Error("not created");
    const code = (await getDuel(deps, asha, friend.duel_id)).invite_code ?? "";
    await joinDuel(deps, ravi, code, {});
    await list(asha, { topic: "Paging" });

    const paging = { topic: "Paging" };
    const seen = (await search(ravi, paging)).matches;
    expect(seen.map((entry) => entry.from)).toEqual(["Passed"]);
    expect((await search(ravi, { ...paging, seen: [seen[0]?.code] })).matches).toEqual([]);

    // After a week the two may meet again. The listing itself ended after 48 hours.
    deps.pass(7 * 24 * HOUR + 1);
    await list(asha, paging);
    expect((await search(ravi, paging)).matches.map((entry) => entry.from)).toEqual(["Asha K."]);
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

  it("lists nothing when the topic check refuses it", async () => {
    deps.checkTopic = () => Promise.reject(new DuelError("topic_refused", "No."));
    await expect(list(asha)).rejects.toMatchObject({ code: "topic_refused" });
    expect(await db.duelPlayer.count({ where: { userId: asha } })).toBe(0);
    // A friend's invitation is private, so it isn't checked.
    expect((await createDuel(deps, asha, form())).state).toBe("created");
  });
});
