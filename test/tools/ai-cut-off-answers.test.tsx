import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * The tools that keep or grade an AI answer, when our own output limit cut it
 * short, or the tool itself did to fit its log: each says so with the text, so
 * the model isn't blamed for it. The real run panel and adapter, with a
 * stand-in for the provider's reply.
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

import { AiClusterSummarize } from "@/app/(tools)/canvas/components/ai-cluster-summarize";
import { HallucinationLogClient } from "@/app/(tools)/hallucination-log/hallucination-log-client";
import { HitlQualityClient } from "@/app/(tools)/hitl-quality/hitl-quality-client";
import { LLMEvalTrackerClient } from "@/app/(tools)/llm-eval-tracker/llm-eval-tracker-client";
import { RlhfLogClient } from "@/app/(tools)/rlhf-log/rlhf-log-client";
import { useLlmStore } from "@/lib/stores/llm-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const HALF = "The refund window is 30 days, except";
const NOTE = "Cut off at your limit of 1,024 tokens.";
let reason = "length";
let answer = HALF;
const realFetch = globalThis.fetch;

beforeEach(() => {
  reason = "length";
  answer = HALF;
  globalThis.fetch = vi.fn(async () => {
    const events = [
      { choices: [{ delta: { content: answer } }] },
      { choices: [{ delta: {}, finish_reason: reason }] },
      { choices: [], usage: { prompt_tokens: 10, completion_tokens: 1_024 } },
    ];
    const body = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + "data: [DONE]\n\n";
    return new Response(body, { status: 200 });
  }) as unknown as typeof fetch;
  useLlmStore.setState({
    activeProvider: "openai",
    providers: { openai: { apiKey: "not-a-key", model: "gpt-4.1" } },
    maxOutputTokens: 1_024,
  });
  useWorkspaceStore.setState({
    tokenSpend: [],
    llmEvals: [],
    hallucinations: [],
    hitlReviews: [],
    rlhfPairs: [],
  });
});
afterEach(() => {
  cleanup();
  useLlmStore.setState(useLlmStore.getInitialState(), true);
  globalThis.fetch = realFetch;
});

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** The live form's score; the typed form below has one with the same name. */
const grade = (value: string) =>
  fireEvent.change(document.getElementById("live-eval-score")!, { target: { value } });
/** The panel loads with the first prompt. */
const run = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Run" }, { timeout: 10_000 }));
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("an answer cut off by our own limit", () => {
  it("LLM Eval Tracker: is graded with the note, and logged with it", async () => {
    render(<LLMEvalTrackerClient />);
    type("Dataset name", "refunds-v2");
    type("Prompt to test", "What is the refund window?");
    await run();
    expect(
      await screen.findByText(`Your score will be saved with this note: ${NOTE}`)
    ).toBeInTheDocument();
    grade("0.2");
    click(/^Log score for/);
    const [saved] = useWorkspaceStore.getState().llmEvals ?? [];
    expect(saved).toMatchObject({ model: "gpt-4.1", score: 0.2, notes: NOTE });
    // The log: other tables may stand on the page.
    const log = screen.getByRole("columnheader", { name: "Dataset" }).closest("table")!;
    const row = within(log).getByText("refunds-v2").closest("tr")!;
    expect(row).toHaveTextContent(NOTE);
  }, 15_000);

  it("LLM Eval Tracker: a whole answer is saved without one", async () => {
    reason = "stop";
    render(<LLMEvalTrackerClient />);
    type("Dataset name", "refunds-v2");
    type("Prompt to test", "What is the refund window?");
    await run();
    await screen.findByRole("button", { name: "Run again" });
    expect(screen.queryByText(/Your score will be saved with this note/)).toBeNull();
    grade("0.9");
    click(/^Log score for/);
    expect(useWorkspaceStore.getState().llmEvals?.[0]).not.toHaveProperty("notes");
  }, 15_000);

  it("Hallucination Log: marks the text where it was cut, and logs it like that", async () => {
    render(<HallucinationLogClient />);
    type("Input (what was sent to the model)", "What is the refund window?");
    click("Reproduce with BYOK");
    await run();
    const field = screen.getByLabelText("Actual response (the bad output)");
    await waitFor(() => expect(field).toHaveValue(`${HALF}\n\n[${NOTE}]`));
    click("Log incident");
    expect(useWorkspaceStore.getState().hallucinations?.[0].actual).toBe(`${HALF}\n\n[${NOTE}]`);
  }, 15_000);

  it("Hallucination Log: leaves a whole answer as it is", async () => {
    reason = "stop";
    render(<HallucinationLogClient />);
    type("Input (what was sent to the model)", "What is the refund window?");
    click("Reproduce with BYOK");
    await run();
    await waitFor(() =>
      expect(screen.getByLabelText("Actual response (the bad output)")).toHaveValue(HALF)
    );
  }, 15_000);

  it("RLHF Feedback Log: says it under the two responses, until they're edited", async () => {
    render(<RlhfLogClient />);
    type("Shared prompt for A and B", "What is the refund window?");
    // Both panels are on the page before the pair is generated.
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Run" })).toHaveLength(2), {
      timeout: 10_000,
    });
    click("Generate A & B");
    expect(await screen.findByText(`Response A: ${NOTE}`)).toBeInTheDocument();
    expect(await screen.findByText(`Response B: ${NOTE}`)).toBeInTheDocument();
    expect(screen.getByLabelText("Response A")).toHaveValue(HALF);
    type("Response A", "The refund window is 30 days.");
    expect(screen.queryByText(`Response A: ${NOTE}`)).toBeNull();
    expect(screen.getByText(`Response B: ${NOTE}`)).toBeInTheDocument();
  }, 15_000);

  it("HITL Quality: shows the note beside the answer under review", async () => {
    render(<HitlQualityClient />);
    type("Prompt under review", "What is the refund window?");
    await run();
    expect(await screen.findByText(HALF)).toBeInTheDocument();
    expect(screen.getByText(`${NOTE} Raise it in AI settings and run again.`)).toBeInTheDocument();
  }, 15_000);

  it("Canvas: half a cluster summary stays in the panel, off the board colleagues read", async () => {
    const stickies: string[] = [];
    const cluster = { id: "c1", bbox: { x: 0, y: 0, w: 1, h: 1 } } as never;
    const members = [{ id: "s1", type: "sticky", content: "Refunds take too long" }] as never;
    render(
      <AiClusterSummarize
        cluster={cluster}
        memberObjects={members}
        onApplySummary={(_cluster, text) => stickies.push(text)}
      />
    );
    const next = async () => {
      const [text] = await waitFor(
        () => {
          expect(stickies).toHaveLength(1);
          return stickies.splice(0);
        },
        { timeout: 10_000 }
      );
      return text;
    };
    // The first press opens the panel, the ones after it run.
    click("Summarize cluster");
    await run();
    expect(
      await screen.findByText(`${NOTE} Raise it in AI settings and run again.`)
    ).toBeInTheDocument();
    expect(screen.getByText(HALF)).toBeInTheDocument();
    expect(stickies).toEqual([]);
    reason = "stop";
    click("Summarize cluster");
    expect(await next()).toBe(HALF);
    // Far over the 280 characters we ask for: our cut shows too.
    answer = "word ".repeat(200);
    click("Summarize cluster");
    const long = await next();
    expect(long).toHaveLength(500);
    expect(long.endsWith("…")).toBe(true);
  }, 15_000);
});

describe("a whole answer that a log cuts to fit", () => {
  /** An answer of so many characters; its last sentence is what gets lost. */
  const long = (chars: number) => {
    const end = "Conclusion: refund it.";
    return "Check the date. ".repeat(1_000).slice(0, chars - end.length) + end;
  };
  const pair = async () => {
    render(<RlhfLogClient />);
    type("Shared prompt for A and B", "How do we handle a refund?");
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Run" })).toHaveLength(2), {
      timeout: 10_000,
    });
    click("Generate A & B");
    const a = screen.getByLabelText<HTMLTextAreaElement>("Response A");
    await waitFor(() => expect(a.value).not.toBe(""));
    return a;
  };
  const reproduce = async () => {
    render(<HallucinationLogClient />);
    type("Input (what was sent to the model)", "How do we handle a refund?");
    click("Reproduce with BYOK");
    await run();
    const field = screen.getByLabelText<HTMLTextAreaElement>("Actual response (the bad output)");
    await waitFor(() => expect(field.value).not.toBe(""));
    return field;
  };
  const logged = () => {
    click("Log incident");
    return useWorkspaceStore.getState().hallucinations?.[0].actual;
  };

  it("RLHF Feedback Log: the note says that the log cut it", async () => {
    reason = "stop";
    answer = long(6_000);
    const a = await pair();
    expect(a.value).not.toContain("Conclusion");
    expect(a.value.length).toBeLessThanOrEqual(4_000);
    // The cut falls behind a space here; the note shows all the same.
    expect(answer.slice(0, 4_000)).toMatch(/ $/);
    for (const side of ["A", "B"]) {
      expect(
        await screen.findByText(`Response ${side}: Cut to 4,000 characters to fit this log.`)
      ).toBeInTheDocument();
    }
  }, 15_000);

  it("RLHF Feedback Log: a response of exactly 4,000 characters is whole", async () => {
    reason = "stop";
    answer = long(4_000);
    expect((await pair()).value).toBe(answer);
    expect(screen.queryByText(/to fit this log/)).toBeNull();
  }, 15_000);

  it("RLHF Feedback Log: names both cuts when our limit had cut it first", async () => {
    answer = long(6_000);
    await pair();
    expect(
      await screen.findByText(`Response A: ${NOTE} Then cut to 4,000 characters to fit this log.`)
    ).toBeInTheDocument();
  }, 15_000);

  it("Hallucination Log: marks it within the 8,000 characters it keeps", async () => {
    reason = "stop";
    answer = long(10_400);
    const shown = (await reproduce()).value;
    expect(shown).toHaveLength(8_000);
    expect(shown.endsWith("\n\n[Cut to 8,000 characters to fit this log.]")).toBe(true);
    // Logging it doesn't cut or mark it a second time.
    expect(logged()).toBe(shown);
  }, 15_000);

  it("Hallucination Log: leaves exactly 8,000 characters alone", async () => {
    reason = "stop";
    answer = long(8_000);
    expect((await reproduce()).value).toBe(answer);
    expect(logged()).toBe(answer);
  }, 15_000);

  it("Hallucination Log: doesn't cut an emoji in two", async () => {
    reason = "stop";
    // Every cut inside this text falls on one of the two halves of an emoji.
    for (const start of ["", "a"]) {
      answer = start + "\u{1F600}".repeat(4_200);
      const { value } = await reproduce();
      const [text] = value.split("\n\n[Cut to");
      expect(text).toBe(start + "\u{1F600}".repeat((text.length - start.length) / 2));
      cleanup();
    }
  }, 15_000);

  it("Hallucination Log: counts the mark, and names both cuts", async () => {
    // Short enough by itself, too long with the note about our limit.
    answer = long(7_990);
    const field = await reproduce();
    expect(field.value).toHaveLength(8_000);
    expect(
      field.value.endsWith(`\n\n[${NOTE} Then cut to 8,000 characters to fit this log.]`)
    ).toBe(true);
  }, 15_000);

  it("Hallucination Log: marks a pasted answer that is too long as well", async () => {
    render(<HallucinationLogClient />);
    type("Input (what was sent to the model)", "How do we handle a refund?");
    type("Actual response (the bad output)", long(9_000));
    const actual = logged();
    expect(actual).toHaveLength(8_000);
    expect(actual?.endsWith("\n\n[Cut to 8,000 characters to fit this log.]")).toBe(true);
  });
});
