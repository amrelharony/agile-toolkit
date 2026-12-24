import { afterEach, describe, expect, it, vi } from "vitest";
import { anthropicAdapter } from "@/lib/llm/adapters/anthropic";
import { geminiAdapter } from "@/lib/llm/adapters/gemini";
import { glmAdapter, openaiAdapter } from "@/lib/llm/adapters/openai-compatible";
import type { LlmAdapter } from "@/lib/llm/types";

/**
 * Each adapter says why the model stopped, so the run panel can tell a whole
 * answer from one cut off by the output limit, a filter or an error. The
 * streams below are the providers' documented shapes, answered locally.
 */

function reply(events: unknown[], done = false) {
  const body =
    events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + (done ? "data: [DONE]\n\n" : "");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { headers: { "content-type": "text/event-stream" } }))
  );
}

async function run(adapter: LlmAdapter) {
  let text = "";
  const result = await adapter.call(
    { prompt: "Hi", signal: new AbortController().signal, onChunk: (t) => (text += t) },
    { apiKey: "placeholder-not-a-key", model: "test-model" },
    64
  );
  return { text, stopped: result.stopped, outputTokens: result.outputTokens };
}

afterEach(() => vi.unstubAllGlobals());

const claudeText = {
  type: "content_block_delta",
  delta: { type: "text_delta", text: "The top risk is" },
};
const claudeEnd = (stop_reason: string) => ({
  type: "message_delta",
  delta: { stop_reason },
  usage: { output_tokens: 64 },
});
const claudeError = (type: string) => ({ type: "error", error: { type, message: "Overloaded" } });

describe("Claude", () => {
  it.each([
    ["end_turn", undefined],
    ["max_tokens", "limit"],
    ["model_context_window_exceeded", "limit"],
    ["refusal", "declined"],
  ])("stop_reason %s", async (reason, stopped) => {
    reply([claudeText, claudeEnd(reason)]);
    expect(await run(anthropicAdapter)).toEqual({
      text: "The top risk is",
      stopped,
      outputTokens: 64,
    });
  });

  it("keeps the text that arrived before an error in the stream", async () => {
    reply([claudeText, claudeError("overloaded_error")]);
    expect(await run(anthropicAdapter)).toMatchObject({
      text: "The top risk is",
      stopped: "interrupted",
    });
  });

  it("raises an overload as a retryable error while nothing has arrived", async () => {
    reply([claudeError("overloaded_error")]);
    await expect(run(anthropicAdapter)).rejects.toMatchObject({ code: "rate_limit" });
    reply([claudeError("api_error")]);
    expect(await run(anthropicAdapter)).toMatchObject({ text: "", stopped: "interrupted" });
  });
});

const chat = (content: string, finish_reason: string | null = null) => ({
  choices: [{ delta: { content }, finish_reason }],
});
const chatUsage = { choices: [], usage: { prompt_tokens: 8, completion_tokens: 64 } };

describe("OpenAI and GLM", () => {
  it.each([
    [openaiAdapter, "stop", undefined],
    [openaiAdapter, "length", "limit"],
    [openaiAdapter, "content_filter", "declined"],
    [glmAdapter, "sensitive", "declined"],
    [glmAdapter, "network_error", "interrupted"],
  ])("finish_reason", async (adapter, reason, stopped) => {
    // The usage event comes after the one that carries the reason.
    reply([chat("The top risk is"), chat("", reason), chatUsage], true);
    expect(await run(adapter)).toEqual({ text: "The top risk is", stopped, outputTokens: 64 });
  });

  it("keeps the text before an error, and raises a rate limit that came first", async () => {
    const error = { error: { type: "server_error", code: "rate_limit_exceeded", message: "Busy" } };
    reply([chat("The top risk is"), error]);
    expect(await run(openaiAdapter)).toMatchObject({
      text: "The top risk is",
      stopped: "interrupted",
    });
    reply([error]);
    await expect(run(openaiAdapter)).rejects.toMatchObject({ code: "rate_limit" });
  });
});

const gemini = (text: string, finishReason?: string) => ({
  candidates: [
    { content: { parts: text ? [{ text }] : [] }, ...(finishReason ? { finishReason } : {}) },
  ],
  usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 64 },
});

describe("Gemini", () => {
  it.each([
    ["STOP", undefined],
    ["MAX_TOKENS", "limit"],
    ["SAFETY", "declined"],
    ["OTHER", "interrupted"],
  ])("finishReason %s", async (reason, stopped) => {
    reply([gemini("The top"), gemini(" risk is", reason)]);
    expect(await run(geminiAdapter)).toEqual({
      text: "The top risk is",
      stopped,
      outputTokens: 64,
    });
  });

  it("says when the prompt itself was blocked", async () => {
    reply([{ promptFeedback: { blockReason: "SAFETY" } }]);
    expect(await run(geminiAdapter)).toMatchObject({ text: "", stopped: "declined" });
  });

  it("keeps the text before an error, and raises an overload that came first", async () => {
    const error = { error: { code: 503, message: "Overloaded" } };
    reply([gemini("The top risk is"), error]);
    expect(await run(geminiAdapter)).toMatchObject({
      text: "The top risk is",
      stopped: "interrupted",
    });
    reply([error]);
    await expect(run(geminiAdapter)).rejects.toMatchObject({ code: "rate_limit" });
  });
});

// A gateway or a proxy between can end a broken stream as if it were whole:
// the bytes stop, and nothing raises an error.
describe("a stream that closes with no word on why", () => {
  it.each<[string, LlmAdapter, unknown]>([
    ["Claude", anthropicAdapter, claudeText],
    ["OpenAI", openaiAdapter, chat("The top risk is")],
    ["GLM", glmAdapter, chat("The top risk is")],
    ["Gemini", geminiAdapter, gemini("The top risk is")],
  ])("%s: the answer broke off", async (_name, adapter, half) => {
    reply([half]);
    expect(await run(adapter)).toMatchObject({ text: "The top risk is", stopped: "interrupted" });
  });

  it("either end marker is enough", async () => {
    reply([claudeText, { type: "message_stop" }]);
    expect((await run(anthropicAdapter)).stopped).toBeUndefined();
    reply([chat("The top risk is")], true);
    expect((await run(openaiAdapter)).stopped).toBeUndefined();
    reply([chat("The top risk is", "stop")]);
    expect((await run(openaiAdapter)).stopped).toBeUndefined();
  });
});
