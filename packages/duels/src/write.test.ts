import { describe, expect, it } from "vitest";
import {
  buildQuestion,
  type BuiltQuestion,
  keepChecked,
  passagesFor,
  writerInstructions,
} from "./write";

const draft = (over: Partial<Parameters<typeof buildQuestion>[0]> = {}) => ({
  idea: "convoy effect",
  question: "What is the convoy effect?",
  correct_answer: "Short jobs wait behind a long one",
  wrong_answers: ["Jobs run in pairs", "The CPU overheats", "Long jobs are skipped"],
  explanation: "One long job at the front holds up every short job behind it.",
  ...over,
});

describe("buildQuestion", () => {
  it("shuffles four options and remembers the right one by id", () => {
    const places = new Set<number>();
    for (let i = 0; i < 100; i++) {
      const question = buildQuestion(draft(), 1);
      const place = question?.options.findIndex((option) => option.id === question.answerOptionId);
      expect(question?.options).toHaveLength(4);
      expect(question?.options[place ?? -1]?.text).toBe("Short jobs wait behind a long one");
      places.add(place ?? -1);
    }
    expect([...places].sort()).toEqual([0, 1, 2, 3]);
  });

  it.each([
    [
      "a wrong answer equal to the right one",
      { wrong_answers: ["short jobs wait behind a long one", "b", "c"] },
    ],
    ["fewer than three different wrong answers", { wrong_answers: ["b", "B", "c"] }],
    ["an empty question", { question: "  " }],
    ["an empty answer", { correct_answer: "" }],
    ["an explanation that corrects itself", { explanation: "It is 2NF. Wait, A is a key here." }],
    ["another one", { explanation: "Actually, Y is not a superkey." }],
  ])("refuses %s", (_name, over) => {
    expect(buildQuestion(draft(over), null)).toBeNull();
  });

  it("keeps ordinary uses of the same words", () => {
    for (const explanation of [
      "The waiting time is what actually grows, so processes wait longer on average.",
      "Processes wait until the CPU is free.",
      "With one CPU, wait time grows with the queue.",
    ]) {
      expect(buildQuestion(draft({ explanation }), null)).not.toBeNull();
    }
  });
});

const built = (n: number): BuiltQuestion[] =>
  Array.from({ length: n }, () => buildQuestion(draft(), null)).filter((q) => q !== null);
const letter = (question: BuiltQuestion) =>
  "ABCD"[question.options.findIndex((option) => option.id === question.answerOptionId)] as "A";
const other = (key: string) => (key === "A" ? "B" : "A");

describe("keepChecked", () => {
  const check = (number: number, question: BuiltQuestion, over = {}) => ({
    number,
    working: "",
    correct_options: [letter(question)],
    on_topic: true,
    repeats: null,
    ...over,
  });

  it("keeps a question only when the checker found exactly our answer", () => {
    const questions = built(6);
    const [a, b, c, d, e] = questions as [
      BuiltQuestion,
      BuiltQuestion,
      BuiltQuestion,
      BuiltQuestion,
      BuiltQuestion,
      BuiltQuestion,
    ];
    const kept = keepChecked(questions, [
      check(1, a),
      check(2, b, { correct_options: [other(letter(b))] }),
      check(3, c, { correct_options: [letter(c), other(letter(c))] }),
      check(4, d, { correct_options: [] }),
      check(5, e, { on_topic: false }),
      // Nothing about the sixth: not checked, so not used.
    ]);
    expect(kept).toEqual([a]);
  });

  it("drops a repeat of an earlier question, but not of one that was dropped itself", () => {
    const questions = built(4);
    const [a, b, c, d] = questions as [BuiltQuestion, BuiltQuestion, BuiltQuestion, BuiltQuestion];
    const kept = keepChecked(questions, [
      check(1, a),
      check(2, b, { repeats: 1 }),
      check(3, c, { repeats: 2 }),
      check(4, d, { repeats: 4 }),
    ]);
    expect(kept).toEqual([a, c, d]);
  });
});

describe("passagesFor", () => {
  const passage = (heading: string, size: number) => ({ heading, text: "word ".repeat(size) });
  const note = [passage("Deadlock", 50), passage("Paging", 50), passage("CPU scheduling", 50)];

  it("gives all of a short note", () => {
    expect(passagesFor(note, "CPU scheduling")).toEqual(note);
  });

  it("takes the passages about the topic first from a long one, in reading order", () => {
    expect(passagesFor(note, "cpu-scheduling", 110)).toEqual([note[0], note[2]]);
    expect(passagesFor(note, "scheduling", 60)).toEqual([note[2]]);
  });

  it("gives a single passage even when it is longer than the limit", () => {
    expect(passagesFor([passage("One", 500)], "x", 100)).toHaveLength(1);
  });
});

describe("writerInstructions", () => {
  it("names the level, the time and the exam, and adds the rules for notes only with notes", () => {
    const general = writerInstructions(
      { difficulty: "hard", exam: "GATE Computer Science", seconds: 60 },
      13,
      false,
    );
    expect(general).toContain("First choose 13 different ideas");
    expect(general).toContain("Level hard: apply the idea");
    expect(general).toContain("as in GATE Computer Science");
    expect(general).toContain("in 60 seconds");
    expect(general).not.toContain("passages that are about");
    const fun = writerInstructions({ difficulty: "easy", exam: null, seconds: 20 }, 5, true);
    expect(fun).not.toContain("Style:");
    expect(fun).toContain("Use only passages that are about the topic itself");
  });
});
