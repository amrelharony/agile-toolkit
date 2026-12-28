/**
 * The run panel when the provider refuses the model or the key: it says which
 * of the two it was, and offers AI settings right there.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const toastError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/utils/toast", () => ({
  toast: { error: toastError, success: vi.fn(), info: vi.fn() },
}));

import AiRunPanel from "@/components/shared/ai-run-panel";
import { useLlmStore } from "@/lib/stores/llm-store";
import { useLlmUiStore } from "@/lib/stores/llm-ui-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ProviderId } from "@/lib/llm/types";

const setup = (provider: ProviderId, model: string, status: number, body: unknown) => {
  useLlmStore.setState({
    activeProvider: provider,
    providers: { [provider]: { apiKey: "not-a-key", model } },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status }))
  );
  render(<AiRunPanel prompt="Summarise this retro." toolName="Retro" />);
  fireEvent.click(screen.getByRole("button", { name: "Run" }));
};

beforeEach(() => {
  toastError.mockReset();
  useWorkspaceStore.setState({ tokenSpend: [] });
  useLlmUiStore.setState({ settingsOpen: false });
});
afterEach(() => {
  cleanup();
  useLlmStore.setState(useLlmStore.getInitialState(), true);
  vi.unstubAllGlobals();
});

describe("AiRunPanel: a refused model", () => {
  it("says the model was shut down, and opens AI settings", async () => {
    setup("openai", "gpt-5-mini", 404, { error: { code: "model_not_found" } });
    const text =
      "OpenAI shut gpt-5-mini down on 11 December 2026. Pick another model in AI settings.";
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(toastError).toHaveBeenCalledWith(`AI run failed: ${text}`);
    fireEvent.click(screen.getByRole("button", { name: "Open AI settings" }));
    expect(useLlmUiStore.getState().settingsOpen).toBe(true);
    // Nothing ran, so nothing is logged.
    expect(useWorkspaceStore.getState().tokenSpend).toEqual([]);
  });

  it("names a model it knows nothing about", async () => {
    setup("anthropic", "claude-in-house-9", 404, { error: { type: "not_found_error" } });
    expect(
      await screen.findByText(
        "Claude doesn't offer claude-in-house-9 to this key. It may be retired. Pick another model in AI settings."
      )
    ).toBeInTheDocument();
  });
});

describe("AiRunPanel: a refused key", () => {
  it("still says the key was rejected, with the same way to AI settings", async () => {
    setup("openai", "gpt-6-luna", 401, { error: { code: "invalid_api_key" } });
    expect(
      await screen.findByText("API key rejected — re-check it in AI settings")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open AI settings" })).toBeInTheDocument();
  });
});

describe("AiRunPanel: a refused output limit", () => {
  it("names the limit, and the way to lower it", async () => {
    setup("openai", "ft:gpt-4o-mini:team::x", 400, {
      error: { message: "max_tokens is too large: 16000." },
    });
    expect(
      await screen.findByText(
        "The provider refused a limit of 16,000 output tokens for this model. Lower it in AI settings and run again."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open AI settings" })).toBeInTheDocument();
  });
});

describe("AiRunPanel: any other failure", () => {
  it("doesn't send people to AI settings", async () => {
    setup("openai", "gpt-6-luna", 500, {});
    expect(await screen.findByText("Provider returned HTTP 500")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open AI settings" })).toBeNull();
  });
});
