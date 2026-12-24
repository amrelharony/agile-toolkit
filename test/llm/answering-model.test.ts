/**
 * Which model answered: read from the reply of each vendor, told apart from a
 * dated snapshot of the model asked for, and priced as itself.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { anthropicAdapter } from "@/lib/llm/adapters/anthropic";
import { geminiAdapter } from "@/lib/llm/adapters/gemini";
import { glmAdapter, openaiAdapter } from "@/lib/llm/adapters/openai-compatible";
import { answeringModel, undatedModel } from "@/lib/llm/model-name";
import { modelRefusedText, modelStatus } from "@/lib/llm/model-status";
import { estimateCostUsd, outputLimitFor } from "@/lib/llm/pricing";
import type { LlmAdapter } from "@/lib/llm/types";

afterEach(() => vi.unstubAllGlobals());

describe("answeringModel", () => {
  it("is the one asked for when the reply names it, or names none", () => {
    expect(answeringModel("gpt-6-luna", "gpt-6-luna")).toEqual({ model: "gpt-6-luna" });
    expect(answeringModel("glm-5.1", "GLM-5.1")).toEqual({ model: "glm-5.1" });
    expect(answeringModel("gpt-6-luna", undefined)).toEqual({ model: "gpt-6-luna" });
    expect(answeringModel("gpt-6-luna", "  ")).toEqual({ model: "gpt-6-luna" });
  });

  it.each([
    ["claude-haiku-4-5", "claude-haiku-4-5-20251001"],
    ["gpt-4.1", "gpt-4.1-2025-04-14"],
    ["gpt-4-turbo", "gpt-4-turbo-0125"],
    ["glm-4-flash", "glm-4-flash-250414"],
    ["gemini-3.5-flash-lite", "gemini-3.5-flash-lite-001"],
    ["gemini-3-flash", "gemini-3-flash-preview"],
    ["gemini-2.5-flash-lite", "gemini-2.5-flash-lite-preview-09-2025"],
  ])("knows a snapshot of %s", (asked, named) => {
    expect(answeringModel(asked, named)).toEqual({ model: asked, modelVersion: named });
  });

  it.each([
    ["gemini-2.5-flash", "gemini-3.5-flash-lite"],
    ["gemini-2.5-flash", "gemini-2.5-flash-lite"],
    ["gpt-4.1", "gpt-4.1-mini-2025-04-14"],
    ["claude-opus-4-5", "claude-opus-4-6"],
    ["gpt-6-luna", "gpt-6.1-luna"],
  ])("tells %s from %s", (asked, named) => {
    expect(answeringModel(asked, named)).toEqual({ model: named, requestedModel: asked });
  });

  it("drops the path Google may put before a name", () => {
    expect(answeringModel("gemini-3.8-flash", "models/gemini-3.8-flash")).toEqual({
      model: "gemini-3.8-flash",
    });
  });
});

describe("undatedModel", () => {
  it("takes off a date, and leaves version numbers alone", () => {
    expect(undatedModel("gpt-4o-2024-08-06")).toBe("gpt-4o");
    expect(undatedModel("claude-haiku-4-5-20251001")).toBe("claude-haiku-4-5");
    expect(undatedModel("claude-3-7-sonnet-latest")).toBe("claude-3-7-sonnet");
    for (const id of ["claude-haiku-4-5", "gpt-10", "glm-4.5-air", "gemini-3-flash-preview"]) {
      expect(undatedModel(id)).toBe(id);
    }
  });

  it("lets a snapshot typed by hand share its model's price, limit and end", () => {
    expect(estimateCostUsd("anthropic", "claude-haiku-4-5-20251001", 1_000_000, 0)).toBe(1);
    expect(outputLimitFor("openai", "gpt-4o-2024-08-06", 64_000)).toBe(16_384);
    // Zhipu's own pages name these two only with their snapshot.
    expect(estimateCostUsd("glm", "glm-4-flash-250414", 1_000_000, 1_000_000)).toBe(0);
    expect(estimateCostUsd("glm", "glm-4-air-250414", 6_706_000, 0)).toBeCloseTo(0.5, 9);
    expect(outputLimitFor("glm", "glm-4-flash-250414", 64_000)).toBe(16_000);
    expect(modelStatus("openai", "gpt-5-mini-2025-08-07", "2026-12-23")?.text).toBe(
      "OpenAI shut gpt-5-mini-2025-08-07 down on 11 December 2026."
    );
    // A preview is another id, and this one is live.
    expect(modelStatus("gemini", "gemini-3-flash-preview", "2026-12-23")).toBeNull();
  });

  // The vendors' own pages end these snapshots on the day of their model.
  it.each([
    ["openai", "gpt-4o-2024-08-06", "2027-01-14", "OpenAI", "14 January 2027"],
    ["openai", "gpt-4.1-mini-2025-04-14", "2027-01-14", "OpenAI", "14 January 2027"],
    ["anthropic", "claude-opus-4-5-20251101", "2027-01-22", "Anthropic", "22 January 2027"],
  ] as const)("gives %s's %s the last day of its model", (provider, id, day, company, long) => {
    expect(modelStatus(provider, id, "2026-12-23")).toEqual({
      kind: "ending",
      text: `${company} shuts ${id} down on ${long}.`,
    });
    expect(modelStatus(provider, id, day)).toEqual({
      kind: "gone",
      text: `${company} shut ${id} down on ${long}.`,
    });
    expect(modelRefusedText(provider, id, day)).toBe(`${company} shut ${id} down on ${long}.`);
  });

  it("knows a snapshot that ended before its model", () => {
    const id = "gpt-4o-2024-05-13";
    const text = "OpenAI shut gpt-4o-2024-05-13 down on 23 October 2026.";
    expect(modelStatus("openai", id, "2026-12-23")).toEqual({ kind: "gone", text });
    expect(modelRefusedText("openai", id, "2026-12-23")).toBe(text);
    // The price of the gpt-4o that's left isn't its own.
    expect(estimateCostUsd("openai", id, 1_000_000, 0)).toBeNull();
    expect(estimateCostUsd("openai", "gpt-4o-2024-11-20", 1_000_000, 0)).toBe(2.5);
  });

  it("knows a retired model by its alias and by its snapshot", () => {
    for (const id of ["claude-3-7-sonnet-latest", "claude-3-7-sonnet-20250219"]) {
      expect(modelStatus("anthropic", id, "2026-12-23")?.text).toBe(
        `Anthropic shut ${id} down on 19 February 2026.`
      );
    }
  });
});

describe("the adapters", () => {
  const sse = (events: unknown[]) =>
    events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + "data: [DONE]\n\n";
  const chat = (model?: string) =>
    sse([{ model, choices: [{ delta: { content: "Hi" }, finish_reason: "stop" }] }]);
  const named = async (adapter: LlmAdapter, body: string) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(body, { status: 200 }))
    );
    const result = await adapter.call(
      { prompt: "hi", signal: new AbortController().signal, onChunk: () => {} },
      { apiKey: "not-a-key", model: "asked-for" },
      100
    );
    return result.model;
  };

  it("return the name in the reply", async () => {
    const claude = sse([{ type: "message_start", message: { model: "claude-x", usage: {} } }]);
    const gemini = sse([{ modelVersion: "gemini-x", candidates: [{ finishReason: "STOP" }] }]);
    expect(await named(anthropicAdapter, claude)).toBe("claude-x");
    expect(await named(geminiAdapter, gemini)).toBe("gemini-x");
    expect(await named(openaiAdapter, chat("gpt-x"))).toBe("gpt-x");
    expect(await named(glmAdapter, chat("glm-x"))).toBe("glm-x");
  });

  it("and nothing when the reply has none", async () => {
    expect(await named(openaiAdapter, chat())).toBeUndefined();
    expect(
      await named(geminiAdapter, sse([{ candidates: [{ finishReason: "STOP" }] }]))
    ).toBeUndefined();
  });
});
