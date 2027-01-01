import { afterEach, expect, it, vi } from "vitest";
import { defaultModel, type LlmFeature } from "./models";

afterEach(() => vi.unstubAllEnvs());

/** The key a feature's model sends, read from its request headers. */
async function keyOf(feature: LlmFeature): Promise<string | null> {
  let key: string | null = null;
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    key = new Headers(init.headers).get("x-goog-api-key");
    return Promise.reject(new Error("no network in tests"));
  });
  const model = defaultModel(feature);
  await Promise.resolve(
    model.doGenerate({
      prompt: [{ role: "user", content: [{ type: "text", text: "hi" }] }],
    } as never),
  ).catch(() => undefined);
  vi.unstubAllGlobals();
  return key;
}

it("uses the second key for the strong model only, and the main key without one", async () => {
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "main");
  vi.stubEnv("GOOGLE_STRONG_API_KEY", "strong");
  expect(await keyOf("note_triage")).toBe("main");
  expect(await keyOf("note_check")).toBe("strong");
  vi.stubEnv("GOOGLE_STRONG_API_KEY", " ");
  expect(await keyOf("note_check")).toBe("main");
});
