/**
 * The model table: every suggested model is one its vendor serves, ids that
 * stopped working aren't offered, a row with a known last day leaves the list
 * by itself, and the app can say what happened to a model.
 */

import { describe, expect, it } from "vitest";
import {
  DEFAULT_MODEL_BY_PROVIDER,
  estimateCostUsd,
  findModel,
  MODELS_BY_PROVIDER,
  offeredModels,
  outputLimitFor,
} from "@/lib/llm/pricing";
import { DEFAULT_OUTPUT_TOKENS, MAX_OUTPUT_TOKENS } from "@/lib/llm/limits";
import { longDate, modelRefusedText, modelStatus } from "@/lib/llm/model-status";
import { answeredInstead, retiredModel, retiredModelIds } from "@/lib/llm/retired-models";
import { PROVIDER_IDS } from "@/lib/llm/registry";
import { todayLocalISO } from "@/lib/utils/formatters";

const DAY = "2026-12-23";
const ids = (p: (typeof PROVIDER_IDS)[number], on: string) => offeredModels(p, on).map((m) => m.id);

describe("the suggested models", () => {
  it("are offered today: a row whose last day has come needs a new default", () => {
    for (const p of PROVIDER_IDS) {
      expect(ids(p, todayLocalISO()), p).toContain(DEFAULT_MODEL_BY_PROVIDER[p]);
    }
  });

  it("are the cheap, fast model of each vendor's current list", () => {
    expect(DEFAULT_MODEL_BY_PROVIDER).toEqual({
      anthropic: "claude-haiku-5-5",
      openai: "gpt-6-luna",
      gemini: "gemini-3.5-flash-lite",
      glm: "glm-5.1",
    });
  });
});

describe("ids that no longer work as named", () => {
  it("are out of the table: 5 Claude, 7 OpenAI and 7 Gemini ones, and no GLM one", () => {
    expect(PROVIDER_IDS.map((p) => retiredModelIds(p).length)).toEqual([5, 7, 7, 0]);
    for (const p of PROVIDER_IDS) {
      for (const id of retiredModelIds(p)) expect(findModel(p, id), id).toBeUndefined();
    }
    expect(MODELS_BY_PROVIDER.glm).toHaveLength(12);
  });

  it("aren't found through names every object has", () => {
    expect(retiredModel("openai", "constructor")).toBeUndefined();
    expect(modelStatus("openai", "toString", DAY)).toBeNull();
  });

  it("say what happened to them", () => {
    expect(modelStatus("openai", "gpt-5-mini", DAY)).toEqual({
      kind: "gone",
      text: "OpenAI shut gpt-5-mini down on 11 December 2026.",
    });
    expect(modelStatus("anthropic", "claude-haiku-4-7", DAY)).toEqual({
      kind: "gone",
      text: "claude-haiku-4-7 isn't on Anthropic's list of models.",
    });
    expect(modelStatus("gemini", "gemini-2.5-flash", DAY)).toEqual({
      kind: "passed-on",
      text: "Since 1 December 2026, Google answers requests for gemini-2.5-flash with gemini-3.5-flash-lite.",
    });
    expect(modelStatus("anthropic", "claude-haiku-5-5", DAY)).toBeNull();
    expect(modelStatus("glm", "a-model-of-my-own", DAY)).toBeNull();
  });

  it("explain a refusal, and guess nothing about a model we don't know", () => {
    expect(modelRefusedText("openai", "gpt-5-mini", DAY)).toBe(
      "OpenAI shut gpt-5-mini down on 11 December 2026."
    );
    expect(modelRefusedText("anthropic", "claude-in-house-9", DAY)).toBe(
      "Claude doesn't offer claude-in-house-9 to this key. It may be retired."
    );
    // Still served on that day, so the reason is unknown.
    expect(modelRefusedText("openai", "gpt-4.1", DAY)).toBe(
      "OpenAI doesn't offer gpt-4.1 to this key. It may be retired."
    );
  });
});

describe("models with a known last day", () => {
  it("leave the list on 14 January 2027 (OpenAI) and 22 January 2027 (Claude Opus 4.5)", () => {
    const old = ["gpt-4.1", "gpt-4.1-mini", "gpt-4o", "gpt-4o-mini"];
    expect(ids("openai", "2027-01-13")).toEqual(expect.arrayContaining(old));
    expect(ids("openai", "2027-01-14").filter((id) => old.includes(id))).toEqual([]);
    expect(ids("openai", "2027-01-14")).toContain("gpt-6-luna");
    expect(ids("anthropic", "2027-01-21")).toContain("claude-opus-4-5");
    expect(ids("anthropic", "2027-01-22")).not.toContain("claude-opus-4-5");
  });

  it("are announced before that day and reported from it", () => {
    expect(modelStatus("openai", "gpt-4o", "2027-01-13")).toEqual({
      kind: "ending",
      text: "OpenAI shuts gpt-4o down on 14 January 2027.",
    });
    expect(modelStatus("openai", "gpt-4o", "2027-01-14")).toEqual({
      kind: "gone",
      text: "OpenAI shut gpt-4o down on 14 January 2027.",
    });
  });
});

describe("every row", () => {
  it("has an id of its own, a sane price and well-formed dates", () => {
    for (const p of PROVIDER_IDS) {
      const rows = MODELS_BY_PROVIDER[p];
      expect(new Set(rows.map((m) => m.id)).size, p).toBe(rows.length);
      for (const m of rows) {
        const prices = [m.price, m.longPrompt?.price, m.nextPrice?.price].filter(Boolean);
        for (const price of prices) {
          for (const n of price!) expect(Number.isFinite(n) && n >= 0, m.id).toBe(true);
          // Dollars per million: the dearest text model today is $50 out.
          expect(Math.max(...price!), m.id).toBeLessThanOrEqual(100);
        }
        for (const d of [m.endsOn, m.nextPrice?.from]) {
          if (d) expect(d, m.id).toMatch(/^20\d\d-\d\d-\d\d$/);
        }
      }
    }
  });

  it("takes the default output limit, or says how much less it takes", () => {
    expect(outputLimitFor("openai", "gpt-4o", DEFAULT_OUTPUT_TOKENS)).toBe(16_000);
    expect(outputLimitFor("openai", "gpt-4o", MAX_OUTPUT_TOKENS)).toBe(16_384);
    expect(outputLimitFor("glm", "glm-4-plus", DEFAULT_OUTPUT_TOKENS)).toBe(4_000);
    // Its two siblings write up to 16K, so the default reaches them whole.
    expect(outputLimitFor("glm", "glm-4-flash", DEFAULT_OUTPUT_TOKENS)).toBe(16_000);
    expect(outputLimitFor("glm", "glm-4-air", MAX_OUTPUT_TOKENS)).toBe(16_000);
    expect(outputLimitFor("anthropic", "claude-haiku-5-5", MAX_OUTPUT_TOKENS)).toBe(64_000);
    expect(outputLimitFor("anthropic", "claude-in-house-9", 500)).toBe(500);
  });
});

describe("what a run costs", () => {
  it("follows the length of the prompt where the vendor's price does", () => {
    // Haiku 5.5: $0.10 and $0.50, and $0.50 and $2.50 for a prompt over 100,000 tokens.
    expect(estimateCostUsd("anthropic", "claude-haiku-5-5", 100_000, 1_000)).toBeCloseTo(0.0105, 9);
    expect(estimateCostUsd("anthropic", "claude-haiku-5-5", 100_001, 1_000)).toBeCloseTo(
      0.0525005,
      9
    );
    // The most the answer can cost, for a long prompt.
    expect(
      estimateCostUsd("anthropic", "claude-haiku-5-5", 0, 1_000, { promptTokens: 200_000 })
    ).toBeCloseTo(0.0025, 9);
    // A month's total isn't one prompt.
    expect(
      estimateCostUsd("anthropic", "claude-haiku-5-5", 10_000_000, 2_000_000, { promptTokens: 0 })
    ).toBeCloseTo(2, 9);
  });

  it("changes on the day the vendor announced (Gemini 3.8 Flash doubles on 1 January 2027)", () => {
    const cost = (on: string) =>
      estimateCostUsd("gemini", "gemini-3.8-flash", 1_000_000, 1_000_000, { promptTokens: 0, on });
    expect(cost("2026-12-31")).toBeCloseTo(4.5, 9);
    expect(cost("2027-01-01")).toBeCloseTo(9, 9);
  });

  it("is the answering model's when the vendor passes the request on", () => {
    expect(answeredInstead("gemini", "gemini-2.5-flash", DAY)).toBe("gemini-3.5-flash-lite");
    expect(answeredInstead("gemini", "gemini-2.5-flash", "2026-11-30")).toBeUndefined();
    expect(answeredInstead("openai", "gpt-5-mini", DAY)).toBeUndefined();
    expect(estimateCostUsd("gemini", "gemini-2.5-flash", 1_000_000, 1_000_000, { on: DAY })).toBe(
      estimateCostUsd("gemini", "gemini-3.5-flash-lite", 1_000_000, 1_000_000, { on: DAY })
    );
  });

  it("is nothing for no tokens", () => {
    expect(estimateCostUsd("openai", "gpt-6-luna", 0, 0)).toBe(0);
  });
});

describe("longDate", () => {
  it("reads the same for everyone", () => {
    expect(longDate("2026-12-01")).toBe("1 December 2026");
    expect(longDate("2027-01-14")).toBe("14 January 2027");
  });
});
