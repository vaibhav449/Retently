/** Markdown marks the editor shows as formatting, not as characters. */
const MARKS = /[*_`\\]/;

/**
 * The text as compared: lower case, straight quotes, single spaces, no Markdown marks. `at[i]` is
 * where character `i` sits in the original, so a match can be mapped back.
 */
function comparable(text: string): { chars: string; at: number[] } {
  let chars = "";
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let char = text[i] as string;
    if (MARKS.test(char)) continue;
    if (/\s/.test(char)) {
      if (chars.endsWith(" ")) continue;
      char = " ";
    } else if (/[“”]/.test(char)) char = '"';
    else if (/[‘’]/.test(char)) char = "'";
    const lower = char.toLowerCase();
    chars += lower.length === 1 ? lower : char;
    at.push(i);
  }
  return { chars, at };
}

/** Without a leading list, quote or heading marker, and without emphasis marks. */
export function plainText(markdown: string): string {
  return markdown
    .trim()
    .replace(/^(?:[-+*>]|#{1,6}|\d+\.)\s+/, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/(^|\W)[*_](\S[^*_]*)[*_](?=\W|$)/g, "$1$2")
    .replace(/\\([^\w\s])/g, "$1");
}

/**
 * Where a quote taken from the note's Markdown sits in one block of the editor's text, as
 * offsets; null when it isn't there. Includes the sentence's full stop.
 */
export function locateQuote(text: string, quote: string): { from: number; to: number } | null {
  const needle = comparable(plainText(quote)).chars.trim().replace(/\.+$/, "");
  if (!needle) return null;
  const { chars, at } = comparable(text);
  const start = chars.indexOf(needle);
  if (start === -1) return null;
  const end = start + needle.length;
  const from = at[start] as number;
  const to = (at[end - 1] as number) + 1;
  return { from, to: text[to] === "." ? to + 1 : to };
}
