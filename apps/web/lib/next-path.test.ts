import { describe, expect, it } from "vitest";
import { authPath, loginPath, safeNextPath } from "./next-path";

describe("safeNextPath", () => {
  it("keeps a page of this app, with its query", () => {
    expect(safeNextPath("/duels/join/K7MWQ2XF")).toBe("/duels/join/K7MWQ2XF");
    expect(safeNextPath("/exams?past=1")).toBe("/exams?past=1");
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/\t/evil.example",
    "\\\\evil.example",
    "javascript:alert(1)",
    "duels",
    "",
    "http://",
    null,
    undefined,
    ["/a", "/b"],
  ])("sends %j to the start page", (next) => {
    expect(safeNextPath(next)).toBe("/");
  });
});

describe("loginPath", () => {
  it("carries the page to return to, and nothing for the start page", () => {
    expect(loginPath("/duels/join/K7MWQ2XF")).toBe("/login?next=%2Fduels%2Fjoin%2FK7MWQ2XF");
    expect(loginPath("/")).toBe("/login");
    expect(loginPath("//evil.example")).toBe("/login");
    expect(authPath("/signup", "/notes")).toBe("/signup?next=%2Fnotes");
  });
});
