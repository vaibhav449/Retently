import { describe, expect, it } from "vitest";
import { locateQuote, plainText } from "./find-quote";

const at = (text: string, quote: string) => {
  const found = locateQuote(text, quote);
  return found && text.slice(found.from, found.to);
};

describe("locateQuote", () => {
  const text = "TCP is reliable. UDP guarantees  delivery. DNS maps names.";

  it("finds the sentence with its full stop, whatever the spacing and case", () => {
    expect(at(text, "UDP guarantees delivery.")).toBe("UDP guarantees  delivery.");
    expect(at(text, "udp guarantees delivery")).toBe("UDP guarantees  delivery.");
  });

  it("matches Markdown against the formatted text the editor shows", () => {
    expect(at(text, "- **UDP** guarantees `delivery`.")).toBe("UDP guarantees  delivery.");
    expect(at("It’s O(n) here.", "It's O(n) here.")).toBe("It’s O(n) here.");
  });

  it("is null when the sentence has been edited away", () => {
    expect(at(text, "UDP guarantees order.")).toBeNull();
    expect(at(text, "  ")).toBeNull();
  });
});

describe("plainText", () => {
  it("drops markers and emphasis but keeps ordinary symbols", () => {
    expect(plainText("- **UDP** does *not* guarantee `delivery`.")).toBe(
      "UDP does not guarantee delivery.",
    );
    expect(plainText("The area is 2 * pi * r, in snake_case_name.")).toBe(
      "The area is 2 * pi * r, in snake_case_name.",
    );
  });
});
