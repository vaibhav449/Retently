import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultModel, type LlmFeature, MODEL_IDS } from "./models";
import { priceOf } from "./prices";

const DUELS = ["duel_questions", "duel_check", "duel_topic"] as const;
const FEATURES = Object.keys(MODEL_IDS) as LlmFeature[];

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("defaultModel", () => {
  it("uses OpenAI for duels, and Gemini for a duel's last attempt", () => {
    vi.stubEnv("LLM_API_KEY", "test-key");
    for (const feature of DUELS) {
      expect(defaultModel(feature)).toMatchObject({
        modelId: MODEL_IDS[feature],
        provider: expect.stringContaining("openai") as string,
      });
      expect(defaultModel(feature, true).modelId).toMatch(/^gemini-/);
    }
  });

  it.each(["", "  "])("uses Gemini for duels when the OpenAI key is %j", (key) => {
    vi.stubEnv("LLM_API_KEY", key);
    // A key for the whole machine is not ours to use.
    vi.stubEnv("OPENAI_API_KEY", "machine-key");
    for (const feature of DUELS) expect(defaultModel(feature).modelId).toMatch(/^gemini-/);
  });

  it("keeps everything else on Gemini, with or without an OpenAI key", () => {
    vi.stubEnv("LLM_API_KEY", "test-key");
    for (const feature of FEATURES.filter((name) => !name.startsWith("duel_"))) {
      expect(defaultModel(feature).modelId).toBe(MODEL_IDS[feature]);
      expect(defaultModel(feature).modelId).toMatch(/^gemini-/);
    }
  });

  it("has a price for every model it can choose", () => {
    vi.stubEnv("LLM_API_KEY", "test-key");
    for (const feature of FEATURES) {
      for (const fallback of [false, true]) {
        expect(() =>
          priceOf(defaultModel(feature, fallback).modelId, new Date("2027-01-01T12:00:00Z")),
        ).not.toThrow();
      }
    }
  });
});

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
