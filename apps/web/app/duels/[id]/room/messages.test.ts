import type { ChatMessage } from "@repo/contracts";
import { chatMessageFixture } from "@repo/contracts/fixtures";
import { describe, expect, it } from "vitest";
import { leavesGap, mergeMessages, type Outgoing, stillOutgoing } from "./messages";

const message = (seq: number, over: Partial<ChatMessage> = {}): ChatMessage => ({
  ...chatMessageFixture,
  seq,
  ...over,
});
const seqs = (messages: ChatMessage[]) => messages.map(({ seq }) => seq);

describe("the room's messages", () => {
  it("keeps each message once and in order, however they arrive", () => {
    const have = [message(3), message(4)];
    expect(seqs(mergeMessages(have, [message(5), message(4), message(1), message(2)]))).toEqual([
      1, 2, 3, 4, 5,
    ]);
  });

  it("notices that messages were missed", () => {
    expect(leavesGap([message(4)], message(5))).toBe(false);
    expect(leavesGap([message(4)], message(6))).toBe(true);
    expect(leavesGap([], message(1))).toBe(false);
    expect(leavesGap([message(4)], message(2))).toBe(false);
  });

  it("stops showing a message as on its way once it is stored, by either reply or event", () => {
    const sent: Outgoing = { client_msg_id: "a", body: "Hi", question: null, failed: null };
    const waiting: Outgoing = { ...sent, client_msg_id: "b" };
    const stored = [message(1, { mine: true, client_msg_id: "a" })];
    expect(stillOutgoing([sent, waiting], stored)).toEqual([waiting]);
    // The other player's id says nothing about ours.
    const theirs = [message(1, { mine: false, client_msg_id: "b" })];
    expect(stillOutgoing([waiting], theirs)).toEqual([waiting]);
  });
});
