import { describe, expect, it } from "vitest";
import { explanationPrompt, verifiedQuote } from "./explain";

const passage = `Merge sort splits the array in half, sorts each half and merges them.
Its running time is O(n log n) in every case, because there are log n levels of splitting and each level does O(n) work.`;

describe("verifiedQuote", () => {
  it("accepts a sentence copied from the passage", () => {
    const quote = "Its running time is O(n log n) in every case";
    expect(verifiedQuote(quote, passage)).toBe(quote);
  });

  it("ignores case, curly quotes, line breaks and a trailing full stop", () => {
    expect(
      verifiedQuote(
        "merge sort splits the array in half, sorts each half and merges them.",
        passage,
      ),
    ).not.toBeNull();
    expect(
      verifiedQuote(`the "divide" step is cheap`, "In merge sort the “divide” step is cheap."),
    ).not.toBeNull();
    expect(verifiedQuote("and merges them. Its   running time", passage)).not.toBeNull();
  });

  it("rejects a quote that is not in the passage", () => {
    expect(verifiedQuote("Merge sort runs in O(n²) time in the worst case", passage)).toBeNull();
  });

  it("rejects quotes too short to be evidence", () => {
    expect(verifiedQuote("O(n)", passage)).toBeNull();
    expect(verifiedQuote("   ", passage)).toBeNull();
  });
});

describe("explanationPrompt", () => {
  it("keeps the passage and the answers apart, inside tags", () => {
    const prompt = explanationPrompt({
      userId: "u",
      question: "What is merge sort's running time?",
      chosenAnswer: "O(n²)",
      correctAnswer: "O(n log n)",
      passage,
    });
    expect(prompt).toContain(`<passage>\n${passage}\n</passage>`);
    expect(prompt).toContain("<chosen_answer>O(n²)</chosen_answer>");
    expect(prompt).toContain("<correct_answer>O(n log n)</correct_answer>");
  });
});
