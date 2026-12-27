/**
 * Run with AI for the signed-in owner with no personal key: the AI Prompts
 * drawer's run panel asks the owner route's prompt.run and shows the text as
 * it streams in. A visitor with no key sees no change (Run stays off), and a
 * personal key keeps today's own-key run.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";

const h = vi.hoisted(() => ({
  auth: null as { status: string; user: { id: string } | null } | null,
  adapterCall: vi.fn(),
}));

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => h.auth,
}));

// The personal-key run's adapter, so nothing leaves the machine.
vi.mock("@/lib/llm/registry", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/llm/registry")>();
  return {
    ...actual,
    getAdapter: async (id: string) => ({
      id,
      models: [],
      defaultModelId: "test-model",
      call: h.adapterCall,
      testKey: async () => {},
    }),
  };
});

import AiRunPanel from "@/components/shared/ai-run-panel";
import { TOOL_AI_ERROR_TEXT } from "@/lib/ai/contract";
import { PROVIDER_META } from "@/lib/llm/registry";
import type { LlmStopReason } from "@/lib/llm/types";
import { useLlmStore } from "@/lib/stores/llm-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const enc = new TextEncoder();

function textStream(parts: string[], ending?: string): Response {
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const p of parts) c.enqueue(enc.encode(`data: ${JSON.stringify({ text: p })}\n\n`));
      if (ending) c.enqueue(enc.encode(`data: ${JSON.stringify({ error: ending })}\n\n`));
      c.enqueue(enc.encode("data: [DONE]\n\n"));
      c.close();
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  h.auth = { status: "authenticated", user: { id: "owner-1" } };
  h.adapterCall.mockReset();
  h.adapterCall.mockImplementation(async (params: { onChunk: (t: string) => void }) => {
    params.onChunk("Own key answer.");
    return { inputTokens: 10, outputTokens: 4 };
  });
  useLlmStore.setState({ activeProvider: null, providers: {} });
  fetchMock = vi.fn(async () => textStream(["Three themes ", "stood out."]));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  useLlmStore.setState({ activeProvider: null, providers: {} });
  window.localStorage.removeItem("agile-toolkit:llm");
  vi.unstubAllGlobals();
});

describe("AiRunPanel for the owner without a personal key", () => {
  it("runs on the owner's gateway and shows the streamed text", async () => {
    const onResult = vi.fn();
    render(<AiRunPanel prompt="Summarise this retro." toolName="Retro" onResult={onResult} />);
    expect(screen.getByText("Amr's AI")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByText("Three themes stood out.")).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/ai/tool");
    expect(JSON.parse(init.body as string)).toEqual({
      task: "prompt.run",
      input: { prompt: "Summarise this retro.", toolName: "Retro" },
    });
    await waitFor(() =>
      expect(onResult).toHaveBeenCalledWith({
        text: "Three themes stood out.",
        usage: { inputTokens: -1, outputTokens: -1 },
        prompt: "Summarise this retro.",
      })
    );
  });

  it("says when the answer stopped early", async () => {
    fetchMock.mockImplementation(async () => textStream(["Partial"], "time_limit"));
    render(<AiRunPanel prompt="Summarise this retro." toolName="Retro" />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(
      await screen.findByText("The answer stopped early. Run it again for the rest.")
    ).toBeInTheDocument();
  });

  it("keeps the text when the connection drops, and says it stopped early", async () => {
    let sent = false;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        if (sent) return c.error(new TypeError("network error"));
        sent = true;
        c.enqueue(enc.encode(`data: ${JSON.stringify({ text: "Three themes" })}\n\n`));
      },
    });
    fetchMock.mockImplementation(async () => new Response(body, { status: 200 }));
    render(<AiRunPanel prompt="Summarise this retro." toolName="Retro" />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(
      await screen.findByText("The answer stopped early. Run it again for the rest.")
    ).toBeInTheDocument();
    expect(screen.getByText("Three themes")).toBeInTheDocument();
  });

  it("says it stopped early when the stream closes before the route's last word", async () => {
    const half = `data: ${JSON.stringify({ text: "Three themes" })}\n\n`;
    fetchMock.mockImplementation(async () => new Response(half, { status: 200 }));
    render(<AiRunPanel prompt="Summarise this retro." toolName="Retro" />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(
      await screen.findByText("The answer stopped early. Run it again for the rest.")
    ).toBeInTheDocument();
    expect(screen.getByText("Three themes")).toBeInTheDocument();
  });

  it("says so when nothing came back", async () => {
    fetchMock.mockImplementation(async () => textStream([]));
    const onResult = vi.fn();
    render(<AiRunPanel prompt="Summarise this retro." toolName="Retro" onResult={onResult} />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(
      await screen.findByText("The AI sent back an empty answer. Run it again.")
    ).toBeInTheDocument();
    expect(onResult).not.toHaveBeenCalled();
  });

  it("shows the route's refusal in plain words", async () => {
    fetchMock.mockImplementation(
      async () => new Response(JSON.stringify({ error: "rate_limited" }), { status: 429 })
    );
    render(<AiRunPanel prompt="Summarise this retro." toolName="Retro" />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByText(TOOL_AI_ERROR_TEXT.rate_limited)).toBeInTheDocument();
  });

  it("refuses a prompt over the limit without sending it", async () => {
    render(<AiRunPanel prompt={"x".repeat(24_001)} toolName="Retro" />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByText(/longer than Amr's AI takes/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("AiRunPanel for a visitor without a key", () => {
  it("is unchanged: Run stays off and nothing is sent", () => {
    h.auth = null;
    render(<AiRunPanel prompt="Summarise this retro." toolName="Retro" />);
    expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
    expect(screen.queryByText("Amr's AI")).toBeNull();
  });
});

describe("AiRunPanel for the owner with a personal key", () => {
  it("keeps today's own-key run: the key's provider, never the owner route", async () => {
    useLlmStore.setState({
      activeProvider: "openai",
      providers: { openai: { apiKey: "placeholder-not-a-key", model: "test-model" } },
    });
    const onResult = vi.fn();
    render(<AiRunPanel prompt="Summarise this retro." toolName="Retro" onResult={onResult} />);
    expect(screen.queryByText("Amr's AI")).toBeNull();
    expect(screen.getByText(PROVIDER_META.openai.name)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByText("Own key answer.")).toBeInTheDocument();
    expect(h.adapterCall).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.some(([url]) => url === "/api/ai/tool")).toBe(false);
    await waitFor(() =>
      expect(onResult).toHaveBeenCalledWith({
        text: "Own key answer.",
        usage: { inputTokens: 10, outputTokens: 4 },
        prompt: "Summarise this retro.",
        model: "test-model",
      })
    );
  });

  it("plain sends the prompt alone, and still names the run in the spend log", async () => {
    useLlmStore.setState({
      activeProvider: "openai",
      providers: { openai: { apiKey: "placeholder-not-a-key", model: "test-model" } },
    });
    useWorkspaceStore.setState({ tokenSpend: [] });
    const sent = async (panel: ReactElement) => {
      const { unmount } = render(panel);
      h.adapterCall.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Run" }));
      await waitFor(() => expect(screen.getByText("Own key answer.")).toBeInTheDocument());
      unmount();
      const { prompt, system } = h.adapterCall.mock.calls[0][0];
      return { prompt, system };
    };
    expect(await sent(<AiRunPanel prompt="A question?" toolName="Retro" />)).toEqual({
      prompt: "A question?",
      system: expect.stringContaining('reviewing data from the "Retro" tool'),
    });
    expect(await sent(<AiRunPanel prompt="A question?" toolName="Reproduce" plain />)).toEqual({
      prompt: "A question?",
      system: undefined,
    });
    expect(
      useWorkspaceStore
        .getState()
        .tokenSpend!.map((s) => s.feature)
        .sort()
    ).toEqual(["BYOK: Reproduce", "BYOK: Retro"]);
  });

  it("says which prompt an answer is for, also when the prompt changed while it ran", async () => {
    useLlmStore.setState({
      activeProvider: "openai",
      providers: { openai: { apiKey: "placeholder-not-a-key", model: "test-model" } },
    });
    let finish = () => {};
    h.adapterCall.mockImplementation(
      (params: { onChunk: (t: string) => void }) =>
        new Promise((resolve) => {
          finish = () => {
            params.onChunk("Thirty days.");
            resolve({ inputTokens: 1, outputTokens: 1 });
          };
        })
    );
    const onResult = vi.fn();
    const view = render(<AiRunPanel prompt="Returning a laptop?" onResult={onResult} />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await waitFor(() => expect(h.adapterCall).toHaveBeenCalledTimes(1));
    view.rerender(<AiRunPanel prompt="Returning a phone?" onResult={onResult} />);
    await act(async () => finish());
    await waitFor(() => expect(onResult).toHaveBeenCalledTimes(1));
    expect(onResult.mock.calls[0][0]).toMatchObject({
      text: "Thirty days.",
      prompt: "Returning a laptop?",
    });
  });
});

describe("AiRunPanel with a personal key, when the answer isn't whole", () => {
  const notice = /cut off at the limit|stopped early|content filter/;

  beforeEach(() => {
    useWorkspaceStore.setState({ tokenSpend: [] });
    useLlmStore.setState({
      activeProvider: "openai",
      providers: { openai: { apiKey: "placeholder-not-a-key", model: "test-model" } },
      maxOutputTokens: 1024,
    });
  });
  afterEach(() => useWorkspaceStore.setState({ tokenSpend: [] }));

  function answer(text: string, stopped?: LlmStopReason) {
    h.adapterCall.mockImplementation(async (params: { onChunk: (t: string) => void }) => {
      if (text) params.onChunk(text);
      return { inputTokens: 900, outputTokens: 1024, ...(stopped ? { stopped } : {}) };
    });
    const onResult = vi.fn();
    render(<AiRunPanel prompt="Summarise this retro." toolName="Retro" onResult={onResult} />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    return onResult;
  }

  it("says that the limit cut it off, and which setting raises it", async () => {
    const onResult = answer("The top risk is", "limit");
    const said =
      "The answer was cut off at the limit of 1,024 tokens. Raise Max output tokens per call in AI settings.";
    expect(await screen.findByText(said)).toBeInTheDocument();
    expect(screen.getByText("The top risk is")).toBeInTheDocument();
    expect(screen.getByText(`Response ready. ${said}`)).toHaveAttribute("role", "status");
    expect(onResult).toHaveBeenCalledWith({
      text: "The top risk is",
      usage: { inputTokens: 900, outputTokens: 1024 },
      cut: true,
    });
  });

  it("doesn't send anyone to raise a limit that is as high as it goes", async () => {
    useLlmStore.setState({ maxOutputTokens: 8192 });
    answer("The top risk is", "limit");
    expect(
      await screen.findByText("The answer was cut off at the limit of 8,192 tokens.")
    ).toBeInTheDocument();
  });

  it("keeps the text of an answer the provider broke off", async () => {
    answer("The top risk is", "interrupted");
    expect(
      await screen.findByText("The answer stopped early. Run it again for the rest.")
    ).toBeInTheDocument();
    expect(screen.getByText("The top risk is")).toBeInTheDocument();
  });

  it("keeps the text when the connection drops part way", async () => {
    h.adapterCall.mockImplementation(async (params: { onChunk: (t: string) => void }) => {
      params.onChunk("The top risk is");
      throw new TypeError("network error");
    });
    const onResult = vi.fn();
    render(<AiRunPanel prompt="Summarise this retro." toolName="Retro" onResult={onResult} />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(
      await screen.findByText("The answer stopped early. Run it again for the rest.")
    ).toBeInTheDocument();
    expect(screen.getByText("The top risk is")).toBeInTheDocument();
    expect(onResult).not.toHaveBeenCalled();
  });

  it("a whole answer has no notice, and isn't marked cut", async () => {
    const onResult = answer("The top risk is the release.");
    await waitFor(() => expect(onResult).toHaveBeenCalled());
    expect(onResult.mock.calls[0][0]).not.toHaveProperty("cut");
    expect(screen.getByText("Response ready")).toBeInTheDocument();
    expect(screen.queryByText(notice)).toBeNull();
  });

  it.each<[LlmStopReason | undefined, string]>([
    [
      "limit",
      "The model used its whole limit of 1,024 tokens before it answered. Raise Max output tokens per call in AI settings.",
    ],
    ["declined", "The provider declined to answer this prompt."],
    ["interrupted", "The provider broke off before it answered. Run it again."],
    [undefined, "The AI sent back an empty answer. Run it again."],
  ])("says so when nothing came back (%s), and still records the spend", async (stopped, said) => {
    const onResult = answer("", stopped);
    expect(await screen.findByText(said)).toBeInTheDocument();
    expect(onResult).not.toHaveBeenCalled();
    expect(useWorkspaceStore.getState().tokenSpend).toHaveLength(1);
  });
});
