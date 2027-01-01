import { randomUUID } from "node:crypto";
import { expect as baseExpect, type Browser, type Page, test } from "@playwright/test";
import { createDb } from "@repo/db";

// A duel between two browsers. The CI e2e job has no RabbitMQ, worker or model, so this stands in
// for the worker and writes the ten questions into the database. Writing them is covered by
// packages/duels and apps/worker.

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set (apps/web/.env.local, or the CI job)");
const { db, close } = createDb(databaseUrl);
const made: string[] = [];
// The dev server compiles a page on its first visit, which can take most of a minute.
const STEP_MS = 60_000;
const expect = baseExpect.configure({ timeout: STEP_MS });
test.use({ actionTimeout: STEP_MS, navigationTimeout: STEP_MS });

test.afterAll(async () => {
  await db.duel.deleteMany({ where: { players: { some: { userId: { in: made } } } } });
  await db.user.deleteMany({ where: { id: { in: made } } });
  await close();
});

/** A new student in a browser of their own, signed in unless `signIn` is false. */
async function student(browser: Browser, baseURL: string | undefined, name: string) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  const response = await page.request.post("/api/auth/sign-up/email", {
    headers: baseURL ? { origin: baseURL } : {},
    data: {
      name,
      email: `e2e-${randomUUID()}@example.com`,
      password: randomUUID(),
      dob: "2000-01-01",
    },
  });
  await expect(response).toBeOK();
  made.push(((await response.json()) as { user: { id: string } }).user.id);
  return page;
}

const duelIdOf = (page: Page) => /\/duels\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? "";

/** What the worker does: ten questions, and the duel is ready. */
async function writeQuestions(duelId: string) {
  await db.$transaction(async (tx) => {
    await tx.duelQuestion.createMany({
      data: Array.from({ length: 10 }, (_, index) => {
        const options = ["Right", "Wrong", "Other", "Last"].map((word) => ({
          id: randomUUID(),
          text: `${word} ${index + 1}`,
        }));
        return {
          duelId,
          position: index + 1,
          prompt: `Duel question ${index + 1}?`,
          options,
          answerOptionId: options[0]?.id ?? "",
          explanation: `Because ${index + 1}.`,
        };
      }),
    });
    const players = await tx.duelPlayer.count({ where: { duelId } });
    const playBy = players > 1 ? new Date(Date.now() + 48 * 3_600_000) : null;
    await tx.duel.update({
      where: { id: duelId },
      data: { status: "ready", failure: null, playBy },
    });
  });
}

/** Answers from `from` to 10: the first `right` questions correctly. Ends on the result. */
async function play(page: Page, { from = 1, right }: { from?: number; right: number }) {
  for (let n = from; n <= 10; n++) {
    await expect(page.getByText(`Duel question ${n}?`)).toBeVisible();
    await page.getByRole("button", { name: n <= right ? `Right ${n}` : `Wrong ${n}` }).click();
    await expect(page.getByText(`Because ${n}.`)).toBeVisible();
    await page.getByRole("button", { name: n < 10 ? "Next question" : "See the result" }).click();
  }
}

test("two students play a duel by link, and discuss it", async ({ browser, baseURL }) => {
  // Two browsers, ten questions each, and a dozen routes that compile on first use: minutes on a
  // slow computer. Every step has its own limit, so a real failure still shows early.
  test.setTimeout(600_000);
  const asha = await student(browser, baseURL, "Asha Kumar");

  await asha.goto("/duels/new");
  await asha.getByLabel("Topic").fill("CPU scheduling");
  await asha.getByText("For an exam").click();
  await asha.getByLabel("Exam", { exact: true }).selectOption("gate-cs");
  await asha.getByRole("button", { name: "Invite a friend" }).click();
  await asha.waitForURL(/\/duels\/[0-9a-f-]{36}$/);
  const duelId = duelIdOf(asha);
  // Without RabbitMQ (CI) the job could not be queued, and the duel says so instead of writing.
  await db.duel.update({ where: { id: duelId }, data: { status: "writing", failure: null } });
  await asha.reload();
  const link = await asha.getByLabel("Invitation link").inputValue();
  expect(link).toMatch(/\/duels\/join\/[A-Z2-9]{8}$/);

  // The friend has no account yet: the link survives signing up.
  const context = await browser.newContext({ baseURL });
  const ravi = await context.newPage();
  await ravi.goto(new URL(link).pathname);
  await ravi.waitForURL(/\/login\?next=/);
  await ravi.getByRole("link", { name: "Create an account" }).click();
  await ravi.getByLabel("Name").fill("Ravi Verma");
  const email = `e2e-${randomUUID()}@example.com`;
  await ravi.getByLabel("Email").fill(email);
  await ravi.getByLabel("Password").fill(randomUUID());
  await ravi.getByLabel("Date of birth").fill("2000-01-01");
  await ravi.getByRole("button", { name: "Create account" }).click();
  await expect(ravi.getByRole("heading", { name: "Asha K. challenges you" })).toBeVisible();
  made.push((await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } })).id);
  await ravi.getByRole("button", { name: "Join the duel" }).click();
  await ravi.waitForURL(`**/duels/${duelId}`);

  await writeQuestions(duelId);

  // Ravi reloads in the middle of a question: the same one, with its clock still running.
  await ravi.reload();
  await ravi.getByRole("button", { name: "Start" }).click();
  await expect(ravi.getByText("Duel question 1?")).toBeVisible();
  await ravi.waitForTimeout(2_000);
  await ravi.reload();
  await expect(ravi.getByText("Duel question 1?")).toBeVisible();
  const seconds = Number((await ravi.getByRole("timer").innerText()).match(/\d+/)?.[0]);
  expect(seconds).toBeLessThan(59);
  await play(ravi, { right: 7 });
  await expect(ravi.getByRole("heading", { name: "You got 7 of 10 right." })).toBeVisible();

  await asha.reload();
  await asha.getByRole("button", { name: "Start" }).click();
  await play(asha, { right: 8 });
  await expect(asha.getByRole("heading", { name: "You won!" })).toBeVisible();
  await expect(asha.getByText("8 to 7.")).toBeVisible();

  // Asha invites; Ravi sees it on Today, accepts, and they write to each other.
  await asha.getByLabel("Subject").fill("Why is question 8 right?");
  await asha.getByLabel("Question (optional)").selectOption({ index: 8 });
  await asha.getByRole("button", { name: "Send the invitation" }).click();
  await expect(asha.getByText("You invited Ravi V. to discuss")).toBeVisible();

  await ravi.goto("/");
  await ravi.getByRole("link", { name: /CPU scheduling/ }).click();
  await expect(ravi.getByRole("heading", { name: "Asha K. won." })).toBeVisible();
  await ravi.getByRole("button", { name: "Accept" }).click();
  await ravi.getByRole("link", { name: /Open the room/ }).click();
  await ravi.getByLabel("Your message").fill("Is it <b>really</b>? https://example.com");
  await ravi.getByRole("button", { name: "Send", exact: true }).click();
  const sent = ravi.getByRole("log").getByText("Is it <b>really</b>? https://example.com");
  await expect(sent).toBeVisible();
  await expect(ravi.getByText("Sending…")).toBeHidden();

  await asha.goto(`/duels/${duelId}/room`);
  const log = asha.getByRole("log");
  await expect(log.getByText("Is it <b>really</b>? https://example.com")).toBeVisible();
  // Nothing in a message becomes a link or markup.
  await expect(log.getByRole("link")).toHaveCount(0);
  await expect(log.locator("b")).toHaveCount(0);

  await asha.getByRole("button", { name: "Block Ravi V." }).click();
  await asha.getByRole("button", { name: "Block Ravi V." }).click();
  await expect(asha.getByText("You blocked Ravi V., so nobody can write here.")).toBeVisible();
  await expect(asha.getByLabel("Your message")).toBeHidden();
  await context.close();
});

test("a student finds someone who waits on the same topic", async ({ browser, baseURL }) => {
  // A topic of its own, so that other duels in the database don't match.
  const topic = `Topic ${randomUUID().slice(0, 8)}`;
  const asha = await student(browser, baseURL, "Asha Kumar");
  const ravi = await student(browser, baseURL, "Ravi Verma");

  // Listing needs the model's topic check, which CI can't call, so Asha's duel is put on the list
  // here. The check and the lock are covered in packages/duels.
  const [ashaId] = made.slice(-2);
  const now = new Date();
  const duel = await db.duel.create({
    data: {
      code: randomUUID()
        .replace(/[^2-9a-f]/g, "")
        .slice(0, 8)
        .padEnd(8, "Z")
        .toUpperCase(),
      topic,
      difficulty: "medium",
      purpose: "fun",
      secondsPerQuestion: 20,
      status: "writing",
      writeRequests: 1,
      writeRequestedAt: now,
      createdAt: now,
      joinBy: new Date(now.getTime() + 48 * 3_600_000),
      players: { create: { userId: ashaId ?? "", slot: 1, joinedAt: now } },
      listing: { create: { userId: ashaId ?? "", topicKey: topic.toLowerCase(), listedAt: now } },
    },
  });

  await ravi.goto("/duels/new");
  await ravi.getByLabel("Topic").fill(`  ${topic.toUpperCase()} `);
  await ravi.getByRole("button", { name: "Find someone" }).click();
  await expect(ravi.getByRole("heading", { name: `Asha K. · ${topic}` })).toBeVisible();

  // "Next" passes, and then there is nobody: the page offers to start anyway.
  await ravi.getByRole("button", { name: "Next", exact: true }).click();
  await expect(ravi.getByText(/Nobody else is waiting on/)).toBeVisible();
  await expect(ravi.getByRole("button", { name: "Play now" })).toBeVisible();

  await ravi.getByRole("button", { name: "Change the duel" }).click();
  await ravi.getByRole("button", { name: "Find someone" }).click();
  await ravi.getByRole("button", { name: "Play against Asha K." }).click();
  await ravi.waitForURL(`**/duels/${duel.id}`);
  await expect(ravi.getByText("Writing your questions.")).toBeVisible();

  await asha.goto("/duels");
  await expect(asha.getByRole("link", { name: new RegExp(topic) })).toContainText("vs Ravi V.");
});
