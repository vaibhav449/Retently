import { randomInt } from "node:crypto";

/** No 0/O or 1/I/L, which people mix up when they type a code. */
const SYMBOLS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 8;

/** A random invitation code: 31^8, about 850 billion, so guessing one is hopeless. */
export function newCode(random: (max: number) => number = randomInt): string {
  return Array.from({ length: CODE_LENGTH }, () => SYMBOLS[random(SYMBOLS.length)]).join("");
}

/** The code in what a student typed or pasted ("abcd-2345 "), or null when it can't be one. */
export function readCode(typed: string): string | null {
  const code = typed.toUpperCase().replace(/[\s-]/g, "");
  return code.length === CODE_LENGTH && [...code].every((char) => SYMBOLS.includes(char))
    ? code
    : null;
}
