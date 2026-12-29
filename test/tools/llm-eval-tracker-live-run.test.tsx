import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { LLMEval } from "@/lib/stores/workspace-types";

/**
 * AI-7: Live Eval Run saved each answer graded by hand as a run of the whole
 * dataset. One good answer lifted the headline by 3.6 points, and three hard
 * questions graded 0 raised a red regression alert at "99% conf" for a prompt
 * that hadn't changed. Answers graded in a row are one run now, with their
 * number, and a run on a handful isn't compared with full ones.
 */

const seen = vi.hoisted(() => ({
  csv: null as null | { headers: string[]; rows: (string | number)[][] },
  prompts: [] as { prompt: string }[],
  llm: { model: "gpt-4.1" },
}));

vi.mock("@/lib/llm/use-active-llm", () => ({
  useActiveLlm: () => ({
    isReady: true,
    provider: "openai",
    providerName: "OpenAI",
    model: seen.llm.model,
    openSettings: () => {},
  }),
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(() => {}, { success: () => {}, error: () => {} }),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: ({ config }: { config: { prompts: { prompt: string }[] } }) => {
    seen.prompts = config.prompts;
    return null;
  },
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ csvData }: { csvData: NonNullable<typeof seen.csv> }) => {
    seen.csv = csvData;
    return null;
  },
}));

import { LLMEvalTrackerClient } from "@/app/(tools)/llm-eval-tracker/llm-eval-tracker-client";

/** Nine runs of refund@1.2.0 near 80%, one a day. */
const fullRuns = (cases?: number): LLMEval[] =>
  [0.81, 0.79, 0.8, 0.8, 0.82, 0.8, 0.79, 0.81, 0.8].map((score, i) => ({
    id: `r${i}`,
    model: "gpt-4.1",
    dataset: "refunds-v2",
    promptVersion: "refund@1.2.0",
    score,
    cases,
    recordedAt: `2026-12-0${i + 1}T10:00:00.000Z`,
  }));

const evals = () => useWorkspaceStore.getState().llmEvals ?? [];
const tile = (label: string) =>
  screen.getByText(label).parentElement!.nextElementSibling!.textContent;
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const live = (dataset = "refunds-v2", version = "refund@1.2.0") => {
  type("Dataset name", dataset);
  // The typed form below has a field with the same name; the live one comes first.
  fireEvent.change(screen.getAllByLabelText("Prompt version (optional)")[0], {
    target: { value: version },
  });
};
const grade = (score: string) => {
  fireEvent.change(document.getElementById("live-eval-score")!, { target: { value: score } });
  fireEvent.click(screen.getByRole("button", { name: "Log score for OpenAI" }));
};

beforeEach(() => {
  window.localStorage.clear();
  seen.csv = null;
  seen.prompts = [];
  seen.llm.model = "gpt-4.1";
  useWorkspaceStore.setState({ llmEvals: [] });
});

describe("LLM Eval Tracker: answers graded in a row are one run (AI-7)", () => {
  it("five answers save one run of 5 cases with their mean", () => {
    render(<LLMEvalTrackerClient />);
    live();
    for (const s of ["1", "1", "1", "1", "0"]) grade(s);
    expect(evals()).toHaveLength(1);
    expect(evals()[0]).toMatchObject({
      model: "gpt-4.1",
      dataset: "refunds-v2",
      promptVersion: "refund@1.2.0",
      score: 0.8,
      cases: 5,
      gradedByHand: true,
    });
    expect(
      screen.getByText(/Graded so far: 5 answers, 80\.0% on average, saved as one run/)
    ).toHaveTextContent("saved as one run on “refunds-v2”.");
    expect(tile("Total runs")).toBe("1");
    expect(seen.csv!.headers).toEqual([
      "Date",
      "Model",
      "Dataset",
      "Prompt Version",
      "Score",
      "Test Cases",
      "Model Asked For",
      "Model Version",
      "Note",
    ]);
    expect(seen.csv!.rows[0].slice(1, 6)).toEqual([
      "gpt-4.1",
      "refunds-v2",
      "refund@1.2.0",
      0.8,
      5,
    ]);
  });

  it("three hard questions graded 0 raise no alert, and the page says what it left out", () => {
    // Older runs don't say how many cases they had; newer ones do.
    for (const cases of [undefined, 200]) {
      useWorkspaceStore.setState({ llmEvals: fullRuns(cases) });
      const { unmount } = render(<LLMEvalTrackerClient />);
      live();
      for (let i = 0; i < 3; i++) grade("0");
      expect(evals()).toHaveLength(10);
      expect(tile("Regressions")).toBe("0");
      expect(screen.queryByText("Detected regressions")).toBeNull();
      const note =
        "1 run is left out of the regression check: it covers only 3 test cases of “refunds-v2”. A score on so few swings too far to compare with the other runs.";
      expect(screen.getByText(note)).toBeInTheDocument();
      expect(seen.prompts[0].prompt).toContain(note);
      expect(seen.prompts[0].prompt).toContain(
        "| gpt-4.1 | refunds-v2 | refund@1.2.0 | 0.0% | 3 |"
      );
      unmount();
    }
  });

  it("three full runs at 60% still raise the alert", () => {
    const drop = fullRuns(200).map((e, i) => (i >= 6 ? { ...e, score: 0.6 } : e));
    useWorkspaceStore.setState({ llmEvals: drop });
    render(<LLMEvalTrackerClient />);
    expect(tile("Regressions")).toBe("1");
    expect(screen.getByText("Detected regressions")).toBeInTheDocument();
    expect(screen.queryByText(/left out of the regression check/)).toBeNull();
  });

  it("one run on 1,000 cases doesn't switch the check off for runs of 200", () => {
    const drop = fullRuns(200).map((e, i) => (i >= 6 ? { ...e, score: 0.6 } : e));
    const large = { ...fullRuns(1000)[2], id: "large", recordedAt: "2026-11-20T10:00:00.000Z" };
    useWorkspaceStore.setState({ llmEvals: [large, ...drop] });
    render(<LLMEvalTrackerClient />);
    expect(tile("Regressions")).toBe("1");
    expect(screen.queryByText(/left out of the regression check/)).toBeNull();
  });

  it("a team that only grades by hand still gets its alert", () => {
    // 30 answers from before a sitting was one run, 27 right; then sittings of 8 with 2 right.
    const old = Array.from({ length: 30 }, (_, i) => ({
      ...fullRuns()[0],
      id: `a${i}`,
      score: i % 10 === 5 ? 0 : 1,
      recordedAt: `2026-11-${String(i + 1).padStart(2, "0")}T10:00:00.000Z`,
    }));
    const sitting = (n: number) => ({
      ...fullRuns(8)[n],
      id: `b${n}`,
      score: 0.25,
      gradedByHand: true,
    });
    const alert = (sittings: number) => {
      const evals = [...old, ...Array.from({ length: sittings }, (_, n) => sitting(n))];
      useWorkspaceStore.setState({ llmEvals: evals });
      const { unmount } = render(<LLMEvalTrackerClient />);
      expect(screen.queryByText(/left out of the regression check/)).toBeNull();
      const seenNow = tile("Regressions");
      unmount();
      return seenNow;
    };
    expect(alert(0)).toBe("0");
    expect(alert(3)).toBe("1");
    expect(alert(9)).toBe("1");
  });

  it("one good answer isn't the latest score of a dataset with full runs", () => {
    useWorkspaceStore.setState({ llmEvals: fullRuns(200) });
    const { unmount } = render(<LLMEvalTrackerClient />);
    expect(tile("Latest score")).toBe("80.0%");
    live();
    grade("1");
    // 100.0% before.
    expect(tile("Latest score")).toBe("80.0%");
    unmount();
    // With nothing but answers graded by hand, the last sitting is.
    useWorkspaceStore.setState({ llmEvals: [] });
    render(<LLMEvalTrackerClient />);
    live();
    grade("1");
    expect(tile("Latest score")).toBe("100.0%");
  });

  it("another dataset, version or model starts a run of its own", () => {
    const { rerender } = render(<LLMEvalTrackerClient />);
    live();
    grade("1");
    live("refunds-v3");
    grade("0");
    live("refunds-v3", "refund@1.3.0");
    grade("0");
    seen.llm.model = "gpt-5";
    rerender(<LLMEvalTrackerClient />);
    grade("1");
    grade("1");
    expect(evals().map((e) => [e.dataset, e.promptVersion, e.model, e.score, e.cases])).toEqual([
      ["refunds-v2", "refund@1.2.0", "gpt-4.1", 1, 1],
      ["refunds-v3", "refund@1.2.0", "gpt-4.1", 0, 1],
      ["refunds-v3", "refund@1.3.0", "gpt-4.1", 0, 1],
      ["refunds-v3", "refund@1.3.0", "gpt-5", 1, 2],
    ]);
  });

  it("Start a new run, and a run deleted from the log, also start over", () => {
    render(<LLMEvalTrackerClient />);
    live();
    grade("1");
    grade("1");
    fireEvent.click(screen.getByRole("button", { name: "Start a new run" }));
    expect(screen.queryByText(/Graded so far/)).toBeNull();
    expect(document.getElementById("live-eval-score")).toHaveFocus();
    grade("0");
    expect(evals().map((e) => [e.score, e.cases])).toEqual([
      [1, 2],
      [0, 1],
    ]);

    fireEvent.click(screen.getAllByRole("button", { name: /^Remove eval/ })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove eval/ })[0]);
    expect(evals()).toEqual([]);
    expect(screen.queryByText(/Graded so far/)).toBeNull();
    grade("1");
    expect(evals().map((e) => [e.score, e.cases])).toEqual([[1, 1]]);
  });

  it("Undo last grade takes back one grade, and the run with its only one", () => {
    render(<LLMEvalTrackerClient />);
    live();
    grade("1");
    grade("0");
    fireEvent.click(screen.getByRole("button", { name: "Undo last grade" }));
    expect(evals().map((e) => [e.score, e.cases])).toEqual([[1, 1]]);
    expect(screen.getByText(/Graded so far: 1 answer, 100\.0% on average/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo last grade" }));
    expect(evals()).toEqual([]);
    expect(document.getElementById("live-eval-score")).toHaveFocus();
  });

  it("a grade outside 0 to 1, or no dataset, saves nothing", () => {
    render(<LLMEvalTrackerClient />);
    grade("1");
    live();
    for (const s of ["", "1.5", "-1"]) grade(s);
    expect(evals()).toEqual([]);
  });

  it("the log shows how many cases each run had, or that it didn't say", () => {
    useWorkspaceStore.setState({
      llmEvals: [fullRuns(200)[0], { ...fullRuns()[1], id: "old" }],
    });
    render(<LLMEvalTrackerClient />);
    const log = screen.getByRole("columnheader", { name: "Prompt v" }).closest("table")!;
    const head = within(log)
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    const cases = head.indexOf("Cases");
    const rows = within(log).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.children[cases].textContent)).toEqual(["—", "200"]);
  });
});
