/**
 * The run panel when an answer isn't whole: it says so under the text, tells
 * the screen reader something other than "Response ready", and tells the tool.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import AiRunPanel from "@/components/shared/ai-run-panel";
import { useLlmStore } from "@/lib/stores/llm-store";
import { useLlmUiStore } from "@/lib/stores/llm-ui-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ProviderId } from "@/lib/llm/types";

const HALF = "The refund window is 30 days, except";
const sse = (...events: unknown[]) =>
  events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + "data: [DONE]\n\n";
const claude = (text: string, stop: string) =>
  sse(
    { type: "message_start", message: { usage: { input_tokens: 1_000 } } },
    { type: "content_block_delta", delta: { type: "text_delta", text } },
    { type: "message_delta", delta: { stop_reason: stop }, usage: { output_tokens: 1_024 } }
  );
const openai = (text: string, reason: string) =>
  sse(
    { choices: [{ delta: { content: text } }] },
    { choices: [{ delta: {}, finish_reason: reason }] },
    { choices: [], usage: { prompt_tokens: 1_000, completion_tokens: 1_024 } }
  );
const gemini = (text: string, reason: string) =>
  sse({
    candidates: [{ content: { parts: text ? [{ text }] : [] }, finishReason: reason }],
    usageMetadata: { promptTokenCount: 1_000, thoughtsTokenCount: 1_024 },
  });

const run = async (provider: ProviderId, model: string, body: string, limit = 1_024) => {
  useLlmStore.setState({
    activeProvider: provider,
    providers: { [provider]: { apiKey: "not-a-key", model } },
    maxOutputTokens: limit,
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { status: 200 }))
  );
  const onResult = vi.fn();
  render(<AiRunPanel prompt="What is the refund window?" toolName="Check" onResult={onResult} />);
  fireEvent.click(screen.getByRole("button", { name: "Run" }));
  await waitFor(() => expect(onResult).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Stop" })).toBeNull());
  return onResult.mock.calls[0][0] as { text: string; ending?: string; note?: string };
};
const status = () => screen.getByRole("status").textContent;

beforeEach(() => {
  useWorkspaceStore.setState({ tokenSpend: [] });
  useLlmUiStore.setState({ settingsOpen: false });
});
afterEach(() => {
  cleanup();
  useLlmStore.setState(useLlmStore.getInitialState(), true);
  vi.unstubAllGlobals();
});

describe("AiRunPanel: an answer cut off at the limit", () => {
  it.each([
    ["anthropic", "claude-sonnet-4-6", claude(HALF, "max_tokens")],
    ["openai", "gpt-4.1", openai(HALF, "length")],
    ["glm", "glm-5.1", openai(HALF, "length")],
    ["gemini", "gemini-3.5-flash-lite", gemini(HALF, "MAX_TOKENS")],
  ] as const)("%s: says so, with the limit", async (provider, model, body) => {
    const result = await run(provider, model, body);
    expect(screen.getByText(HALF)).toBeInTheDocument();
    expect(
      screen.getByText(
        "Cut off at your limit of 1,024 tokens. Raise it in AI settings and run again."
      )
    ).toBeInTheDocument();
    expect(status()).toBe("Response cut off at your limit of 1,024 tokens.");
    expect(result).toMatchObject({
      text: HALF,
      ending: "cut_off",
      note: "Cut off at your limit of 1,024 tokens.",
    });
  });

  it("opens AI settings from the note", async () => {
    await run("anthropic", "claude-sonnet-4-6", claude(HALF, "max_tokens"));
    fireEvent.click(screen.getByRole("button", { name: "Open AI settings" }));
    expect(useLlmUiStore.getState().settingsOpen).toBe(true);
  });

  it("explains a run that spent it all on thinking, and logs what that cost", async () => {
    const result = await run("gemini", "gemini-3.5-flash-lite", gemini("", "MAX_TOKENS"));
    expect(
      screen.getByText(
        "The model used all 1,024 tokens for thinking and wrote no answer. Raise the limit in AI settings and run again."
      )
    ).toBeInTheDocument();
    expect(status()).toBe(
      "No response. The model used all 1,024 tokens for thinking and wrote no answer."
    );
    expect(result.text).toBe("");
    // 1,000 in at $0.30 and 1,024 out at $2.50 per million.
    const [spend] = useWorkspaceStore.getState().tokenSpend ?? [];
    expect(spend.outputTokens).toBe(1_024);
    expect(spend.costUsd).toBeCloseTo(0.00286, 9);
  });

  it("says when it's the model that takes no more", async () => {
    await run("glm", "glm-4-plus", openai(HALF, "length"), 16_000);
    expect(
      screen.getByText(/^Cut off at 4,000 tokens, the most this model writes\./)
    ).toBeInTheDocument();
  });
});

describe("AiRunPanel: other endings", () => {
  it("names a refusal", async () => {
    const result = await run("anthropic", "claude-haiku-5-5", claude("", "refusal"));
    expect(screen.getByText("Claude declined to answer this prompt.")).toBeInTheDocument();
    expect(status()).toBe("No response. Claude declined to answer this prompt.");
    expect(result).toMatchObject({ ending: "refused" });
    expect(screen.queryByRole("button", { name: "Open AI settings" })).toBeNull();
  });

  it("adds nothing to a finished answer", async () => {
    const result = await run("openai", "gpt-4.1", openai("30 days.", "stop"));
    expect(status()).toBe("Response ready");
    expect(screen.queryByText(/Cut off|stopped|declined/)).toBeNull();
    expect(result).toEqual({
      text: "30 days.",
      prompt: "What is the refund window?",
      usage: { inputTokens: 1_000, outputTokens: 1_024 },
      ending: "finished",
      model: "gpt-4.1",
    });
  });

  it("drops the note when the next run starts", async () => {
    await run("openai", "gpt-4.1", openai(HALF, "length"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(openai("30 days.", "stop"), { status: 200 }))
    );
    fireEvent.click(screen.getByRole("button", { name: "Run again" }));
    await screen.findByText("30 days.");
    expect(screen.queryByText(/Cut off/)).toBeNull();
    expect(status()).toBe("Response ready");
  });
});
