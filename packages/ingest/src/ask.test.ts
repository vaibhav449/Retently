import { describe, expect, it } from "vitest";
import { verifiedSources } from "./ask";
import type { FoundPassage } from "./passages";

const passage = (id: string, text: string): FoundPassage => ({
  id,
  sourceId: "s",
  documentId: "d",
  title: "Networks",
  page: null,
  heading: null,
  text,
});
const TCP = passage("tcp", "TCP resends lost data. TCP keeps bytes in order.");
const UDP = passage("udp", "UDP never resends a lost packet.");

describe("verifiedSources", () => {
  it("keeps a real quote, even when the model miscounts the passage", () => {
    const expected = [{ passage: UDP, quote: UDP.text }];
    for (const number of [2, 1, 99]) {
      expect(verifiedSources([{ passage: number, quote: UDP.text }], [TCP, UDP])).toEqual(expected);
    }
  });

  it("drops an invented quote, and shows each passage once", () => {
    const quotes = [
      { passage: 1, quote: "TCP was invented on a Tuesday." },
      { passage: 1, quote: "TCP resends lost data." },
      { passage: 1, quote: "TCP keeps bytes in order." },
    ];
    expect(verifiedSources(quotes, [TCP, UDP])).toEqual([
      { passage: TCP, quote: "TCP resends lost data." },
    ]);
  });
});
