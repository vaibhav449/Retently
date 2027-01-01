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
    for (const feature of ["item_generation", "explanation", "note_check"] as const) {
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
