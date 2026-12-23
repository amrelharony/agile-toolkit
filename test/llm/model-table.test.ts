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
  PRICE_LISTS,
} from "@/lib/llm/pricing";
import { DEFAULT_OUTPUT_TOKENS, MAX_OUTPUT_TOKENS } from "@/lib/llm/limits";
import { longDate, modelRefusedText, modelStatus } from "@/lib/llm/model-status";
import { priceCaveats, pricesAreOld, pricesCheckedText } from "@/lib/llm/price-note";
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
    const glm = "5.3 5.3-flash 5.1 5 4.7 4.6 4.5 4.5-air 4.5-flash 4-plus 4-air 4-flash".split(" ");
    expect(MODELS_BY_PROVIDER.glm.map((m) => m.id)).toEqual(
      expect.arrayContaining(glm.map((v) => `glm-${v}`))
    );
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
          // Per million, in dollars or yuan: the dearest one today is 50 out.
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

  // As printed on https://platform.claude.com/docs/en/about-claude/pricing on 2026-12-23.
  it.each([
    ["claude-fable-5-2", 8, 40],
    ["claude-opus-5-6", 4, 20],
    ["claude-opus-4-7", 5, 25],
    ["claude-opus-4-6", 5, 25],
    ["claude-opus-4-5", 5, 25],
    ["claude-sonnet-5-6", 2, 10],
    ["claude-sonnet-4-6", 3, 15],
    ["claude-haiku-4-5", 1, 5],
  ])("%s costs $%d in and $%d out per million", (id, input, output) => {
    expect(estimateCostUsd("anthropic", id, 1_000_000, 0, { promptTokens: 0 })).toBe(input);
    expect(estimateCostUsd("anthropic", id, 0, 1_000_000, { promptTokens: 0 })).toBe(output);
  });

  // As printed, in yuan, on https://docs.bigmodel.cn/cn/guide/start/pricing on 2026-12-23.
  it.each([
    ["glm-5.4", 1_000, 8, 28],
    ["glm-5.3-flash", 1_000, 0.8, 2.8],
    ["glm-5.1", 32_000, 6, 24],
    ["glm-5.1", 32_001, 8, 28],
    ["glm-4.7", 1_000, 3, 14],
    ["glm-4.5-air", 40_000, 1.2, 8],
    ["glm-4-plus", 1_000, 5, 5],
    ["glm-4-air", 1_000, 0.5, 0.5],
  ])("%s with a prompt of %d tokens costs %d and %d yuan per million", (id, promptTokens, i, o) => {
    const yuan = 6.706;
    const cost = (a: number, b: number) => estimateCostUsd("glm", id, a, b, { promptTokens })!;
    expect(cost(1_000_000, 0) * yuan).toBeCloseTo(i, 6);
    expect(cost(0, 1_000_000) * yuan).toBeCloseTo(o, 6);
  });

  it("tells free from unknown", () => {
    expect(estimateCostUsd("glm", "glm-4.7-flash", 1_000_000, 1_000_000)).toBe(0);
    expect(estimateCostUsd("glm", "glm-4.5-flash", 1_000_000, 1_000_000)).toBe(0);
    expect(estimateCostUsd("glm", "glm-4-flash", 1_000_000, 1_000_000)).toBe(0);
    // Listed, but Zhipu's price page gives them no price.
    for (const id of ["glm-4.6", "glm-4.5"]) {
      expect(estimateCostUsd("glm", id, 1_000_000, 1_000_000), id).toBeNull();
    }
    expect(estimateCostUsd("anthropic", "claude-in-house-9", 1_000, 1_000)).toBeNull();
    expect(estimateCostUsd("openai", "gpt-5-mini", 1_000, 1_000)).toBeNull();
  });
});

describe("how old the prices are", () => {
  it("says the day, and after 90 days that they may have changed", () => {
    expect(pricesCheckedText("2026-12-24")).toBe("checked on 23 December 2026");
    expect(pricesCheckedText("2027-03-23")).toBe("checked on 23 December 2026");
    expect(pricesCheckedText("2027-03-24")).toBe(
      "checked on 23 December 2026, so they may have changed"
    );
    expect(pricesAreOld("openai", "2027-03-23")).toBe(false);
    expect(pricesAreOld("openai", "2027-03-24")).toBe(true);
    // A clock set back isn't old.
    expect(pricesAreOld("openai", "2025-01-01")).toBe(false);
  });

  it("says what a price leaves out", () => {
    expect(priceCaveats("anthropic", "claude-opus-4-7", DAY)).toEqual([]);
    expect(priceCaveats("anthropic", "claude-haiku-5-5", DAY)).toEqual([
      "A request with a prompt over 100,000 tokens costs more.",
    ]);
    expect(priceCaveats("glm", "glm-4-plus", DAY)).toEqual([
      "Converted from yuan, at 6.71 to the dollar.",
    ]);
    expect(priceCaveats("glm", "glm-4.7-flash", DAY)).toEqual([]);
    expect(priceCaveats("gemini", "gemini-3.8-flash", DAY)).toEqual([
      "Google changes this price on 1 January 2027.",
    ]);
    expect(priceCaveats("gemini", "gemini-3.8-flash", "2027-01-01")).toEqual([]);
    expect(priceCaveats("anthropic", "claude-opus-4-7", "2027-06-01")).toEqual([
      "They may have changed since.",
    ]);
  });

  it("points to each vendor's own page", () => {
    for (const p of PROVIDER_IDS) {
      expect(PRICE_LISTS[p].url, p).toMatch(/^https:\/\//);
      expect(PRICE_LISTS[p].checkedOn, p).toMatch(/^20\d\d-\d\d-\d\d$/);
      expect(PRICE_LISTS[p].checkedOn <= todayLocalISO(), p).toBe(true);
    }
  });
});

describe("longDate", () => {
  it("reads the same for everyone", () => {
    expect(longDate("2026-12-01")).toBe("1 December 2026");
    expect(longDate("2027-01-14")).toBe("14 January 2027");
  });
});
