import { noContactInfo } from "@repo/contracts";

const ANONYMOUS = "A student";
const MAX = 24;

/**
 * How one student appears to another: "Asha K." for "Asha Kumar". A name typed at signup can hold
 * anything, so one that carries a phone number or a link is not shown.
 */
export function displayName(fullName: string): string {
  if (!noContactInfo(fullName)) return ANONYMOUS;
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  if (first === undefined || !/\p{L}/u.test(first)) return ANONYMOUS;
  const last = words.length > 1 ? [...(words.at(-1) ?? "")][0] : undefined;
  const shown = [...first].slice(0, MAX).join("");
  return last && /\p{L}/u.test(last) ? `${shown} ${last.toUpperCase()}.` : shown;
}
