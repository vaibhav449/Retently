import type { ChatMessage } from "@repo/contracts";

/** A message that is on its way, or did not get through. */
export interface Outgoing {
  client_msg_id: string;
  body: string;
  /** The attached question: its id to send, its number to show. */
  question: { id: string; position: number } | null;
  failed: string | null;
}

/** Both lists as one, each message once, in the order they were stored. */
export function mergeMessages(
  have: readonly ChatMessage[],
  more: readonly ChatMessage[],
): ChatMessage[] {
  const bySeq = new Map([...have, ...more].map((message) => [message.seq, message]));
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

/** The messages that are still on their way, without those the server has stored. */
export function stillOutgoing(
  outgoing: readonly Outgoing[],
  stored: readonly ChatMessage[],
): Outgoing[] {
  const done = new Set(stored.filter((message) => message.mine).map((m) => m.client_msg_id));
  return outgoing.filter((message) => !done.has(message.client_msg_id));
}

/** True when `message` does not follow the last one the page has: some were missed. */
export function leavesGap(have: readonly ChatMessage[], message: ChatMessage): boolean {
  return message.seq > (have.at(-1)?.seq ?? 0) + 1;
}
