import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * Google answers gemini-2.5-flash with gemini-3.5-flash-lite. The panel says
 * so, and the saved eval and the cost row name the model that answered, with
 * the one asked for beside it. The real panel and adapter, with a stand-in
 * for the reply.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { LLMEvalTrackerClient } from "@/app/(tools)/llm-eval-tracker/llm-eval-tracker-client";
import { TokenCostTrackerClient } from "@/app/(tools)/token-cost-tracker/token-cost-tracker-client";
import AiRunPanel from "@/components/shared/ai-run-panel";
import { useLlmStore } from "@/lib/stores/llm-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { LLMEval } from "@/lib/stores/workspace-types";
import { todayLocalISO } from "@/lib/utils/formatters";

const realFetch = globalThis.fetch;
const reply = (modelVersion?: string) => {
  const event = {
    modelVersion,
    candidates: [{ content: { parts: [{ text: "30 days." }] }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount: 1_000, candidatesTokenCount: 100 },
  };
  globalThis.fetch = vi.fn(
    async () => new Response(`data: ${JSON.stringify(event)}\n\n`, { status: 200 })
  ) as unknown as typeof fetch;
};
/** A request that gets no answer until the run is stopped. */
const noReply = () => {
  globalThis.fetch = vi.fn(
    (_url: unknown, { signal }: { signal: AbortSignal }) =>
      new Promise((_resolve, reject) => {
        const stopped = () => reject(new DOMException("Aborted", "AbortError"));
        if (signal.aborted) stopped();
        signal.addEventListener("abort", stopped);
      })
  ) as unknown as typeof fetch;
};
const use = (model: string) =>
  useLlmStore.setState({
    activeProvider: "gemini",
    providers: { gemini: { apiKey: "not-a-key", model } },
  });
const run = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Run" }, { timeout: 10_000 }));
  await screen.findByRole("button", { name: "Run again" });
};
const spend = () => useWorkspaceStore.getState().tokenSpend ?? [];
const evals = () => useWorkspaceStore.getState().llmEvals ?? [];

beforeEach(() => {
  use("gemini-2.5-flash");
  useWorkspaceStore.setState({ tokenSpend: [], llmEvals: [] });
});
afterEach(() => {
  cleanup();
  useLlmStore.setState(useLlmStore.getInitialState(), true);
  globalThis.fetch = realFetch;
});

describe("the run panel", () => {
  it("says which model answered when it's another one, and logs that one", async () => {
    reply("gemini-3.5-flash-lite");
    const onResult = vi.fn();
    render(<AiRunPanel prompt="What is the refund window?" onResult={onResult} />);
    await run();
    expect(
      screen.getByText("Answered by gemini-3.5-flash-lite. You asked for gemini-2.5-flash.")
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Response ready, answered by gemini-3.5-flash-lite"
    );
    expect(onResult.mock.calls[0][0]).toMatchObject({
      model: "gemini-3.5-flash-lite",
      requestedModel: "gemini-2.5-flash",
    });
    expect(spend()[0]).toMatchObject({
      model: "gemini-3.5-flash-lite",
      requestedModel: "gemini-2.5-flash",
    });
    expect(spend()[0].costUsd).toBeCloseTo(0.00055, 9);
  });

  it("calls the cost unknown when the one that answered has no price of its own", async () => {
    use("gemini-3.5-flash-lite");
    reply("gemini-4.2-flash-lite");
    const { container } = render(<AiRunPanel prompt="What is the refund window?" />);
    await run();
    expect(
      screen.getByText("Answered by gemini-4.2-flash-lite. You asked for gemini-3.5-flash-lite.")
    ).toBeInTheDocument();
    // Not the $0.00055 that gemini-3.5-flash-lite would have cost.
    expect(container).toHaveTextContent("Used 1,000 in / 100 out · cost unknown");
    expect(spend()[0]).toMatchObject({
      model: "gemini-4.2-flash-lite",
      requestedModel: "gemini-3.5-flash-lite",
      costUsd: 0,
      costUnknown: true,
    });
  });

  it("names a dated snapshot without making a point of it", async () => {
    use("gemini-3.5-flash-lite");
    reply("gemini-3.5-flash-lite-001");
    const { container } = render(<AiRunPanel prompt="What is the refund window?" />);
    await run();
    expect(screen.queryByText(/^Answered by/)).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(/^Response ready$/);
    expect(container).toHaveTextContent("gemini-3.5-flash-lite-001");
    expect(spend()[0].model).toBe("gemini-3.5-flash-lite");
    expect(spend()[0]).not.toHaveProperty("requestedModel");
  });

  it("looks as before when the reply names the same model, or none", async () => {
    use("gemini-3.5-flash-lite");
    for (const name of ["gemini-3.5-flash-lite", undefined]) {
      reply(name);
      const onResult = vi.fn();
      const view = render(<AiRunPanel prompt="What is the refund window?" onResult={onResult} />);
      await run();
      expect(screen.queryByText(/^Answered by/)).toBeNull();
      expect(onResult.mock.calls[0][0]).toEqual({
        text: "30 days.",
        prompt: "What is the refund window?",
        usage: { inputTokens: 1_000, outputTokens: 100 },
        ending: "finished",
        model: "gemini-3.5-flash-lite",
      });
      view.unmount();
    }
  });
});

describe("LLM Eval Tracker", () => {
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  // The form for a score typed by hand has a field with the same label.
  const version = (value: string) =>
    fireEvent.change(screen.getByPlaceholderText(/^Prompt version \(optional, /), {
      target: { value },
    });
  const start = async (dataset = "refunds-v2") => {
    render(<LLMEvalTrackerClient />);
    type("Dataset name", dataset);
    type("Prompt to test", "What is the refund window?");
    await run();
  };
  const grade = (value: string) => {
    fireEvent.change(document.getElementById("live-eval-score")!, { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: /^Log score for/ }));
  };
  /** The log: other tables may stand on the page. */
  const evalLog = () =>
    within(screen.getByRole("columnheader", { name: "Dataset" }).closest("table")!);

  it("saves the grade under the model that answered, with the one asked for", async () => {
    reply("gemini-3.5-flash-lite");
    await start();
    grade("0.9");
    expect(evals()[0]).toMatchObject({
      model: "gemini-3.5-flash-lite",
      requestedModel: "gemini-2.5-flash",
      score: 0.9,
    });
    const row = evalLog().getByText("refunds-v2").closest("tr")!;
    expect(row).toHaveTextContent("gemini-3.5-flash-lite");
    expect(row).toHaveTextContent("asked for gemini-2.5-flash");
  }, 15_000);

  it("keeps the snapshot a reply names, so a later one shows in the log", async () => {
    use("gemini-3.5-flash-lite");
    reply("gemini-3.5-flash-lite-001");
    await start();
    grade("0.9");
    expect(evals()[0]).toMatchObject({
      model: "gemini-3.5-flash-lite",
      modelVersion: "gemini-3.5-flash-lite-001",
    });
    expect(evals()[0]).not.toHaveProperty("requestedModel");
  }, 15_000);

  it("doesn't move the grade to a model picked after the run", async () => {
    use("gemini-3.5-flash-lite");
    reply("gemini-3.5-flash-lite");
    await start();
    act(() => use("gemini-4-neon"));
    grade("0.9");
    expect(evals()[0].model).toBe("gemini-3.5-flash-lite");
  }, 15_000);

  it("lets go of the answer when the next run is stopped", async () => {
    reply("gemini-3.5-flash-lite");
    await start();
    act(() => use("gemini-4-neon"));
    noReply();
    fireEvent.click(screen.getByRole("button", { name: "Run again" }));
    // From the start of the run, not from its end.
    expect(screen.getByRole("button", { name: "Log score for Gemini" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await screen.findByRole("button", { name: "Run" });
    grade("0.4");
    expect(evals()).toHaveLength(1);
    expect(evals()[0].model).toBe("gemini-4-neon");
    expect(evals()[0]).not.toHaveProperty("requestedModel");
  }, 15_000);

  it("keeps the answer to its own prompt", async () => {
    reply("gemini-3.5-flash-lite");
    await start();
    type("Prompt to test", "What is the refund window? Answer kindly.");
    grade("0.7");
    expect(evals()[0].model).toBe("gemini-2.5-flash");
    expect(evals()[0]).not.toHaveProperty("requestedModel");
    // The same prompt again: the answer on screen is still the one to it.
    type("Prompt to test", "What is the refund window?");
    grade("0.8");
    expect(evals()[1]).toMatchObject({
      model: "gemini-3.5-flash-lite",
      requestedModel: "gemini-2.5-flash",
    });
  }, 15_000);

  it.each([
    [
      "the prompt is cleared",
      () => {
        type("Prompt to test", "");
        type("Prompt to test", "What is the refund window?");
      },
    ],
    [
      "the key is removed",
      () => {
        act(() => useLlmStore.setState({ activeProvider: null, providers: {} }));
        act(() => use("gemini-2.5-flash"));
      },
    ],
  ])(
    "lets go of the answer when the panel goes: %s",
    async (_, leaveAndReturn) => {
      reply("gemini-3.5-flash-lite");
      await start();
      expect(screen.getByText("30 days.")).toBeInTheDocument();
      leaveAndReturn();
      expect(screen.queryByText("30 days.")).toBeNull();
      grade("0.4");
      expect(evals()[0].model).toBe("gemini-2.5-flash");
      expect(evals()[0]).not.toHaveProperty("requestedModel");
    },
    15_000
  );

  it("takes a dataset filled in after the run, and uses the answer for that one only", async () => {
    reply("gemini-3.5-flash-lite");
    await start("");
    grade("0.9"); // "Set a dataset name first"
    expect(evals()).toHaveLength(0);
    type("Dataset name", "refunds-v2");
    version("greet@2");
    grade("0.9");
    expect(evals()[0]).toMatchObject({
      model: "gemini-3.5-flash-lite",
      requestedModel: "gemini-2.5-flash",
      dataset: "refunds-v2",
    });
    // Graded: a score for another version, or another dataset, isn't about this answer.
    version("greet@3");
    grade("0.5");
    version("greet@2");
    type("Dataset name", "tone-v1");
    grade("0.6");
    for (const e of evals().slice(1)) {
      expect(e.model).toBe("gemini-2.5-flash");
      expect(e).not.toHaveProperty("requestedModel");
    }
    expect(evals()).toHaveLength(3);
  }, 15_000);

  it("saves a grade without a run under the active model, and older rows load unchanged", () => {
    const old: LLMEval = {
      id: "old",
      model: "gemini-2.5-flash",
      dataset: "refunds-v1",
      score: 0.8,
      recordedAt: "2026-10-01T10:00:00.000Z",
    };
    useWorkspaceStore.setState({ llmEvals: [old] });
    render(<LLMEvalTrackerClient />);
    fireEvent.change(screen.getByLabelText("Dataset name"), { target: { value: "refunds-v2" } });
    grade("0.7");
    expect(evals()[0]).toEqual(old);
    expect(evals()[1].model).toBe("gemini-2.5-flash");
    expect(evalLog().queryByText(/asked for/)).toBeNull();
  });
});

describe("Token-Cost Tracker", () => {
  it("shows both names in the spend log", () => {
    useWorkspaceStore.setState({
      tokenSpend: [
        {
          id: "a",
          feature: "BYOK: Retro",
          model: "gemini-3.5-flash-lite",
          requestedModel: "gemini-2.5-flash",
          date: todayLocalISO(),
          inputTokens: 1_000,
          outputTokens: 100,
          costUsd: 0.00055,
        },
      ],
    });
    render(<TokenCostTrackerClient />);
    const row = within(screen.getByRole("table")).getAllByRole("row")[1];
    expect(row).toHaveTextContent("gemini-3.5-flash-lite");
    expect(row).toHaveTextContent("asked for gemini-2.5-flash");
  });
});
