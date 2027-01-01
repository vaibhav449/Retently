import type { FoundPassage } from "@repo/ingest";
import { describe, expect, it } from "vitest";
import { ASK_MESSAGES, answerFromNotes, toReply } from "./ask";

const passage: FoundPassage = {
  id: "p",
  sourceId: "pdf-1",
  documentId: null,
  title: "Lecture 3",
  page: 4,
  heading: "FCFS",
  text: "FCFS runs jobs in order.",
};

describe("toReply", () => {
  it("links a PDF answer to its page and a note answer to its note", () => {
    const reply = toReply("What is FCFS?", {
      answer: "It runs jobs in order.",
      sources: [
        { passage, quote: passage.text },
        { passage: { ...passage, documentId: "note-1", page: null }, quote: passage.text },
      ],
    });
    expect(reply.sources.map((source) => source.href)).toEqual([
      "/notes/pdf/pdf-1#page-4",
      "/notes/note-1",
    ]);
  });
});

it("refuses an empty or very long question before anything runs", async () => {
  for (const question of ["  ", "x".repeat(501), null]) {
    expect(await answerFromNotes({} as never, "user", question)).toEqual({
      ok: false,
      message: ASK_MESSAGES.invalid,
    });
  }
});
