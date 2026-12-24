/**
 * The run panel's costs: a model we have no price for reads "price unknown",
 * not $0, before the run and in the spend log after it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import AiRunPanel from "@/components/shared/ai-run-panel";
import { useLlmStore } from "@/lib/stores/llm-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ProviderId } from "@/lib/llm/types";

/** An OpenAI-shaped stream, which GLM shares. */
function stream(text: string, usage?: { prompt_tokens: number; completion_tokens: number }) {
  const events = [
    { choices: [{ delta: { content: text } }] },
    { choices: [{ delta: {}, finish_reason: "stop" }] },
    ...(usage ? [{ choices: [], usage }] : []),
  ];
  const body = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + "data: [DONE]\n\n";
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}
const show = (provider: ProviderId, model: string, reply: Response) => {
  useLlmStore.setState({
    activeProvider: provider,
    providers: { [provider]: { apiKey: "not-a-key", model } },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => reply)
  );
  return render(<AiRunPanel prompt={"x".repeat(4000)} toolName="Retro" />);
};
const run = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Run" }));
  await screen.findByText("Fine.");
};
const rows = () => useWorkspaceStore.getState().tokenSpend ?? [];
const TOKENS = { prompt_tokens: 8_000, completion_tokens: 1_000 };

beforeEach(() => useWorkspaceStore.setState({ tokenSpend: [] }));
afterEach(() => {
  cleanup();
  useLlmStore.setState(useLlmStore.getInitialState(), true);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("AiRunPanel: costs", () => {
  it("says the price is unknown, and logs the tokens with a mark", async () => {
    const { container } = show("openai", "my-model", stream("Fine.", TOKENS));
    expect(container).toHaveTextContent("~1,000 in · price unknown");
    await run();
    expect(container).toHaveTextContent("Used 8,000 in / 1,000 out · cost unknown");
    expect(container).not.toHaveTextContent("$0");
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({
      feature: "BYOK: Retro",
      model: "my-model",
      inputTokens: 8_000,
      outputTokens: 1_000,
      costUsd: 0,
      costUnknown: true,
    });
  });

  it("still reads $0 for a free model", async () => {
    const { container } = show("glm", "glm-4.5-flash", stream("Fine.", TOKENS));
    expect(container).toHaveTextContent("~1,000 in · $0 + $0 max out");
    await run();
    expect(container).toHaveTextContent("Used 8,000 in / 1,000 out · $0");
    expect(rows()[0].costUsd).toBe(0);
    expect(rows()[0]).not.toHaveProperty("costUnknown");
  });

  it("logs a priced run with its cost, and dates the price only once it's old", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 23, 12));
    const first = show("openai", "gpt-6-luna", stream("Fine.", TOKENS));
    // 1,000 in and at most 16,000 out at $0.10 and $0.50 per million.
    expect(first.container).toHaveTextContent("~1,000 in · <$0.001 + $0.0080 max out");
    await run();
    expect(rows()[0].costUsd).toBeCloseTo(0.0013, 9);
    expect(rows()[0]).not.toHaveProperty("costUnknown");
    expect(first.container).not.toHaveTextContent("prices checked on");
    first.unmount();

    vi.setSystemTime(new Date(2027, 5, 1, 12));
    const later = show("openai", "gpt-6-luna", stream("Fine.", TOKENS));
    await run();
    expect(later.container).toHaveTextContent("prices checked on 23 December 2026");
  });

  it("marks a run whose tokens weren't reported", async () => {
    show("openai", "gpt-6-luna", stream("Fine."));
    await run();
    expect(rows()[0]).toMatchObject({ inputTokens: 0, outputTokens: 0, costUnknown: true });
  });
});
