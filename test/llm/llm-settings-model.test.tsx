/**
 * AI settings and models: the suggested model is one the vendor serves, a
 * saved model that's gone is kept and explained, and the Test button names
 * the model when that is what the provider refused.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { LlmSettingsDialog } from "@/components/ai/llm-settings-dialog";
import { useLlmStore } from "@/lib/stores/llm-store";
import { useLlmUiStore } from "@/lib/stores/llm-ui-store";
import type { ProviderId } from "@/lib/llm/types";

const open = (provider: ProviderId, model?: string) => {
  act(() => {
    useLlmStore.setState({
      providers: model ? { [provider]: { apiKey: "not-a-key", model } } : {},
      activeProvider: model ? provider : null,
      maxOutputTokens: 16_000,
      ownLimit: undefined,
    });
    useLlmUiStore.setState({ settingsOpen: true });
  });
  render(<LlmSettingsDialog />);
};
const reply = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status }))
  );
const picker = () => screen.getByRole("combobox", { name: "Model" });
const status = (p: ProviderId) => screen.getByTestId(`llm-status-${p}`);
const pressTest = () => fireEvent.click(screen.getByRole("button", { name: "Test" }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 23, 12));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("AI settings: the model", () => {
  it("suggests a model Claude serves", () => {
    open("anthropic");
    expect(picker()).toHaveTextContent("Claude Haiku 5.5");
    expect(picker()).toHaveTextContent("$0.10 in, $0.50 out per 1M tokens");
    expect(picker()).not.toHaveAttribute("aria-describedby");
  });

  it("keeps a saved model that was shut down, and says so beside the picker", () => {
    open("openai", "gpt-5-mini");
    expect(screen.getByLabelText("Custom model id")).toHaveValue("gpt-5-mini");
    expect(picker()).toHaveAccessibleDescription(
      "OpenAI shut gpt-5-mini down on 11 December 2026. A run with it fails, so pick another model."
    );
    expect(useLlmStore.getState().providers.openai?.model).toBe("gpt-5-mini");
  });

  it("says when another model answers, and when a model's last day is known", () => {
    open("gemini", "gemini-2.5-flash");
    expect(picker()).toHaveAccessibleDescription(
      "Since 1 December 2026, Google answers requests for gemini-2.5-flash with gemini-3.5-flash-lite."
    );
    act(() => {
      useLlmStore.setState({
        providers: { openai: { apiKey: "not-a-key", model: "gpt-4.1" } },
        activeProvider: "openai",
      });
    });
    expect(picker()).toHaveTextContent("until 14 January 2027");
    expect(picker()).toHaveAccessibleDescription(
      "OpenAI shuts gpt-4.1 down on 14 January 2027. Pick another model before then."
    );
  });

  it("gives a snapshot typed by hand the last day of its model", () => {
    open("openai", "gpt-4o-2024-08-06");
    expect(picker()).toHaveAccessibleDescription(
      "OpenAI shuts gpt-4o-2024-08-06 down on 14 January 2027. Pick another model before then."
    );
  });

  it("shows the price with its date and the vendor's page, GLM's in yuan", () => {
    open("glm", "glm-5.1");
    expect(picker()).toHaveTextContent("¥6 in, ¥24 out per 1M tokens");
    const link = screen.getByRole("link", { name: "Zhipu's price page" });
    expect(link).toHaveAttribute("href", "https://docs.bigmodel.cn/cn/guide/start/pricing");
    expect(link.closest("p")).toHaveTextContent(
      "Prices checked on 23 December 2026 against Zhipu's price page. Converted from yuan, at 6.71 to the dollar. A request with a prompt over 32,000 tokens costs more."
    );
  });

  it("says so when the vendor's page gives no price", () => {
    open("glm", "glm-4.6");
    expect(picker()).toHaveTextContent("no price on Zhipu's page");
    expect(screen.queryByRole("link", { name: "Zhipu's price page" })).toBeNull();
  });

  it("only says it has no price for a custom id it doesn't know", () => {
    open("anthropic", "claude-in-house-9");
    expect(screen.getByLabelText("Custom model id")).toHaveValue("claude-in-house-9");
    expect(picker()).not.toHaveAttribute("aria-describedby");
    expect(screen.getByText(/^We have no price for this model\./)).toHaveTextContent(
      "We have no price for this model. The Token-Cost Tracker counts its tokens and shows its cost as unknown."
    );
  });

  it("doesn't talk about the price of a model that's gone", () => {
    open("openai", "gpt-5-mini");
    expect(screen.queryByText(/We have no price/)).toBeNull();
  });
});

describe("AI settings: the Test button", () => {
  it("names the model, not the key, when the provider doesn't serve it", async () => {
    reply(404, { type: "error", error: { type: "not_found_error", message: "model: x" } });
    open("anthropic", "claude-in-house-9");
    pressTest();
    await waitFor(() =>
      expect(status("anthropic")).toHaveTextContent(
        "Claude doesn't offer claude-in-house-9 to this key. It may be retired. Pick another model."
      )
    );
  });

  it("still says the key was rejected on a 401", async () => {
    reply(401, { error: { message: "bad key" } });
    open("openai", "gpt-6-luna");
    pressTest();
    await waitFor(() =>
      expect(status("openai")).toHaveTextContent("OpenAI test failed: key rejected.")
    );
  });
});

describe("AI settings: the output limit", () => {
  const field = () => screen.getByLabelText("Max output tokens per call");

  it("explains what counts toward it", () => {
    open("anthropic");
    expect(field()).toHaveAccessibleDescription(
      "Caps the cost of one run. Thinking counts toward it, so a low limit can cut an answer off."
    );
  });

  it("takes up to 64,000, and an emptied field keeps the limit there was", () => {
    open("anthropic");
    fireEvent.change(field(), { target: { value: "90000" } });
    fireEvent.blur(field());
    expect(useLlmStore.getState().maxOutputTokens).toBe(64_000);
    expect(field()).toHaveValue(64_000);
    fireEvent.change(field(), { target: { value: "" } });
    fireEvent.blur(field());
    expect(useLlmStore.getState().maxOutputTokens).toBe(64_000);
    expect(field()).toHaveValue(64_000);
    expect(within(document.body).queryByText(/caps cost per request/)).toBeNull();
  });

  const pick = (model: string) =>
    fireEvent.change(screen.getByLabelText("Custom model id"), { target: { value: model } });
  const save = () => fireEvent.click(screen.getByRole("button", { name: "Save & make active" }));
  const oldLimit = () => act(() => useLlmStore.setState({ maxOutputTokens: 1024 }));

  it("raises the old default with a change of model, and says so", () => {
    open("openai", "gpt-5-mini");
    oldLimit();
    pick("gpt-6-luna");
    save();
    expect(status("openai")).toHaveTextContent(
      "Saved. OpenAI is now your active AI. The output limit went from 1,024 tokens, the old default, to 16,000."
    );
    expect(field()).toHaveValue(16_000);
    expect(useLlmStore.getState().providers.openai?.model).toBe("gpt-6-luna");
  });

  it("raises it with another saved key too", () => {
    open("openai", "gpt-5-mini");
    act(() =>
      useLlmStore.setState((s) => ({
        providers: { ...s.providers, gemini: { apiKey: "not-a-key", model: "gemini-3.8-flash" } },
        activeProvider: "gemini",
        maxOutputTokens: 1024,
      }))
    );
    fireEvent.mouseDown(screen.getByRole("tab", { name: /OpenAI/ }), { button: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Make active" }));
    expect(status("openai")).toHaveTextContent(
      "OpenAI is now your active AI. The output limit went from 1,024 tokens, the old default, to 16,000."
    );
  });

  it("keeps it for a key saved again, and once the user typed it", () => {
    open("openai", "gpt-5-mini");
    oldLimit();
    save();
    expect(status("openai").textContent).toBe("Saved. OpenAI is now your active AI.");
    pick("a-model-of-my-own");
    save();
    expect(useLlmStore.getState().maxOutputTokens).toBe(16_000);
    fireEvent.change(field(), { target: { value: "1024" } });
    fireEvent.blur(field());
    pick("another-of-my-own");
    save();
    expect(status("openai").textContent).toBe("Saved. OpenAI is now your active AI.");
    expect(useLlmStore.getState().maxOutputTokens).toBe(1024);
  });

  it("isn't marked as typed by a press of Tab through the field", () => {
    open("openai", "gpt-5-mini");
    oldLimit();
    fireEvent.blur(field());
    pick("gpt-6-luna");
    save();
    expect(useLlmStore.getState().maxOutputTokens).toBe(16_000);
  });
});
