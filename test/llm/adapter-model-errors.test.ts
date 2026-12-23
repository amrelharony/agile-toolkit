/**
 * What the adapters send and what they make of a refusal: the token-limit
 * field each OpenAI model takes, the limit a model accepts, and an error of
 * its own when the vendor doesn't serve the model.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anthropicAdapter } from "@/lib/llm/adapters/anthropic";
import { geminiAdapter } from "@/lib/llm/adapters/gemini";
import { glmAdapter, openaiAdapter } from "@/lib/llm/adapters/openai-compatible";
import type { LlmAdapter } from "@/lib/llm/types";

let sent: Record<string, unknown> = {};
let reply: () => Response = () => new Response("{}", { status: 200 });

beforeEach(() => {
  sent = {};
  reply = () => new Response("{}", { status: 200 });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body)) as Record<string, unknown>;
      return reply();
    })
  );
});
afterEach(() => vi.unstubAllGlobals());

const tryKey = (a: LlmAdapter, model: string) => a.testKey({ apiKey: "not-a-key", model });
const run = (a: LlmAdapter, model: string, limit = 16_000) =>
  a.call(
    { prompt: "hi", signal: new AbortController().signal, onChunk: () => {} },
    { apiKey: "not-a-key", model },
    limit
  );
const fails = (status: number, body: unknown) => {
  reply = () => new Response(JSON.stringify(body), { status });
};

describe("the token-limit field", () => {
  it.each(["gpt-6-luna", "gpt-6.1-terra", "gpt-6.3-astra", "gpt-5.6-luna", "o3", "gpt-10"])(
    "is max_completion_tokens for %s",
    async (model) => {
      await run(openaiAdapter, model);
      expect(sent).toMatchObject({ max_completion_tokens: 16_000 });
      expect(sent).not.toHaveProperty("max_tokens");
    }
  );

  it.each(["gpt-4.1", "gpt-4o-mini", "gpt-3.5-turbo", "ft:gpt-4o:team::x"])(
    "is still max_tokens for %s",
    async (model) => {
      await run(openaiAdapter, model);
      expect(sent).toMatchObject({ max_tokens: 16_000 });
      expect(sent).not.toHaveProperty("max_completion_tokens");
    }
  );

  it("never asks for more than the model takes", async () => {
    await run(openaiAdapter, "gpt-4o", 64_000);
    expect(sent.max_tokens).toBe(16_384);
    await run(glmAdapter, "glm-4-plus");
    expect(sent.max_tokens).toBe(4_000);
    await run(anthropicAdapter, "claude-haiku-5-5", 64_000);
    expect(sent.max_tokens).toBe(64_000);
    await run(geminiAdapter, "gemini-3.5-flash-lite");
    expect(sent.generationConfig).toEqual({ maxOutputTokens: 16_000 });
  });
});

describe("a model the vendor doesn't serve", () => {
  const cases: [string, LlmAdapter, string, number, unknown][] = [
    [
      "Claude, 404",
      anthropicAdapter,
      "claude-haiku-4-7",
      404,
      { type: "error", error: { type: "not_found_error", message: "model: claude-haiku-4-7" } },
    ],
    [
      "OpenAI, 404",
      openaiAdapter,
      "gpt-5-mini",
      404,
      { error: { message: "does not exist", code: "model_not_found" } },
    ],
    [
      "OpenAI, 403 for a project without the model",
      openaiAdapter,
      "gpt-6.3-astra",
      403,
      { error: { message: "no access to model", code: "model_not_found" } },
    ],
    [
      "Gemini, 404",
      geminiAdapter,
      "gemini-2.0-flash",
      404,
      { error: { code: 404, status: "NOT_FOUND" } },
    ],
    ["GLM, 400 with code 1211", glmAdapter, "glm-9", 400, { error: { code: "1211" } }],
  ];

  it.each(cases)("%s: an error about the model", async (_name, adapter, model, status, body) => {
    fails(status, body);
    await expect(run(adapter, model)).rejects.toMatchObject({ code: "model", model });
    await expect(tryKey(adapter, model)).rejects.toMatchObject({ code: "model", model });
  });

  it.each([
    ["Claude", anthropicAdapter],
    ["OpenAI", openaiAdapter],
    ["Gemini", geminiAdapter],
    ["GLM", glmAdapter],
  ])("a 401 from %s is still about the key", async (_name, adapter) => {
    fails(401, { error: { code: "invalid_api_key" } });
    await expect(tryKey(adapter, "some-model")).rejects.toMatchObject({ code: "auth" });
  });

  it("a plain 403 is about the key, and another 400 stays an HTTP error", async () => {
    fails(403, { error: { code: "forbidden" } });
    await expect(run(openaiAdapter, "gpt-4.1")).rejects.toMatchObject({ code: "auth" });
    fails(400, { error: { code: "1210" } });
    await expect(run(glmAdapter, "glm-5.1")).rejects.toMatchObject({
      code: "network",
      status: 400,
    });
    reply = () => new Response("<html>bad gateway</html>", { status: 502 });
    await expect(run(openaiAdapter, "gpt-4.1")).rejects.toMatchObject({ status: 502 });
  });
});

describe("a refused output limit", () => {
  const cases: [string, LlmAdapter, string][] = [
    [
      "Claude",
      anthropicAdapter,
      "max_tokens: 64000 > 8192, which is the maximum allowed number of output tokens",
    ],
    [
      "OpenAI",
      openaiAdapter,
      "max_tokens is too large: 64000. This model supports at most 16384 completion tokens.",
    ],
    [
      "Gemini",
      geminiAdapter,
      "The request has a maxOutputTokens value of 64000 but the supported range is from 1 to 8193.",
    ],
    ["GLM", glmAdapter, "max_tokens 参数非法"],
  ];
  it.each(cases)("from %s has an error of its own", async (_name, adapter, message) => {
    fails(400, { error: { message } });
    await expect(run(adapter, "my-model", 64_000)).rejects.toMatchObject({
      code: "limit",
      limit: 64_000,
    });
  });

  it("isn't seen in a field the model doesn't know, or in another 400", async () => {
    fails(400, {
      error: {
        message:
          "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.",
      },
    });
    await expect(run(openaiAdapter, "my-model")).rejects.toMatchObject({ code: "network" });
    fails(400, { error: { type: "invalid_request_error", message: "Your credit is too low." } });
    await expect(run(anthropicAdapter, "my-model")).rejects.toMatchObject({ code: "network" });
  });
});

describe("a run that runs out of room before its first word", () => {
  it("counts as cut off, not as a failure", async () => {
    fails(400, {
      error: { message: "Could not finish: max_tokens or model output limit was reached." },
    });
    await expect(run(openaiAdapter, "gpt-6-luna", 64)).resolves.toEqual({
      inputTokens: -1,
      outputTokens: -1,
      ending: "cut_off",
    });
  });
});

describe("the 1-token key test", () => {
  it("passes when a reasoning model runs out of room before its first word", async () => {
    fails(400, {
      error: {
        message:
          "Could not finish the message because max_tokens or model output limit was reached. Please try again with higher max_tokens.",
      },
    });
    await expect(tryKey(openaiAdapter, "gpt-6-luna")).resolves.toBeUndefined();
    expect(sent.max_completion_tokens).toBe(1);
  });

  it("fails on any other 400", async () => {
    fails(400, { error: { message: "Unsupported parameter" } });
    await expect(tryKey(openaiAdapter, "gpt-6-luna")).rejects.toMatchObject({ status: 400 });
  });
});
