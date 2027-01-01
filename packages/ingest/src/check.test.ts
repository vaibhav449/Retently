import { describe, expect, it } from "vitest";
import { batches, usableFindings } from "./check";
import type { Draft } from "./ingest";

const passage = (text: string, words = 10): Draft => ({
  heading: null,
  text,
  words,
  contentHash: text,
});
const TCP = passage("TCP is reliable. TCP is a connectionless protocol.");
const UDP = passage("UDP guarantees delivery of every datagram.");

const mistake = (overrides = {}) => ({
  passage: 2,
  quote: "UDP guarantees delivery of every datagram.",
  problem: "UDP does not guarantee delivery.",
  correction: "UDP does not guarantee delivery of every datagram.",
  certainty: "certain" as const,
  ...overrides,
});

describe("usableFindings", () => {
  it("files a mistake under its passage, even when the model miscounts", () => {
    const expected = [[], [expect.objectContaining({ quote: UDP.text })]];
    expect(usableFindings([mistake()], [TCP, UDP])).toEqual(expected);
    expect(usableFindings([mistake({ passage: 1 })], [TCP, UDP])).toEqual(expected);
    expect(usableFindings([mistake({ passage: 99 })], [TCP, UDP])).toEqual(expected);
  });

  it("drops what should not be shown", () => {
    const dropped = [
      mistake({ certainty: "unsure" }),
      mistake({ quote: "UDP is slower than TCP in every case." }),
      mistake({ correction: "UDP guarantees  delivery of every datagram." }),
      mistake({ correction: " " }),
    ];
    expect(usableFindings(dropped, [TCP, UDP])).toEqual([[], []]);
  });

  it("shows a repeated mistake once", () => {
    expect(usableFindings([mistake(), mistake()], [TCP, UDP])[1]).toHaveLength(1);
  });
});

describe("batches", () => {
  it("groups consecutive passages up to the limit, and never drops an oversized one", () => {
    const sizes = [40, 40, 40, 200, 10];
    const groups = batches(
      sizes.map((n, i) => passage(`p${i}`, n)),
      100,
    );
    expect(groups.map((group) => group.map((p) => p.words))).toEqual([[40, 40], [40], [200], [10]]);
    expect(batches([], 100)).toEqual([]);
  });
});
