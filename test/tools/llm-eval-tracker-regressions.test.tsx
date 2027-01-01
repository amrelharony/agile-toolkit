import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { LLMEval } from "@/lib/stores/workspace-types";
import { CONSTANT_RUNS_NOTE, SERIES_BOUNDARY_NOTE } from "@/lib/analytics/eval-regression";
import { recentSignals, __resetSignalBus } from "@/lib/signals/signal-bus";

/**
 * LLM Eval Tracker's Detected regressions card (SYS-02). Pass/fail grading
 * logs runs that all score the same, so a collapse from 1,1,1 to 0,0,0 has
 * no spread for a t-test: it used to show "Regressions 0" in green, no card
 * and no llmEval.regressionDetected signal. Now the card shows the exact drop
 * with no confidence figure, the KPI counts it and the signal goes out once.
 * A tested drop shows its likely range. Series are a prompt version and
 * dataset by design, not a model, and the card says so: a switch from one
 * model to another under one prompt version is compared as one series. When
 * the drop crosses a model change, its row names the models on each side
 * (E17); a drop within one model names none.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(() => {}, {
    success: () => {},
    error: () => {},
    info: () => {},
    warning: () => {},
    message: () => {},
    dismiss: () => {},
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
// The score chart (recharts) and the BYOK run panel load lazily.
vi.mock("next/dynamic", () => ({
  default: () =>
    function DynamicStub() {
      return null;
    },
}));

import { LLMEvalTrackerClient } from "@/app/(tools)/llm-eval-tracker/llm-eval-tracker-client";

function evals(scores: number[], models: string[] = []): LLMEval[] {
  return scores.map((score, i) => ({
    id: `e${i}`,
    model: models[i] ?? "Lime",
    dataset: "pass-fail",
    score,
    promptVersion: "v3",
    recordedAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
  }));
}

type Row = [model: string, dataset: string, prompt: string, score: number];

/** Runs in the order given, one a day. */
function runs(rows: Row[]): LLMEval[] {
  return rows.map(([model, dataset, promptVersion, score], i) => ({
    id: `r${i}`,
    model,
    dataset,
    score,
    promptVersion,
    recordedAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
  }));
}

const regressionsKpi = () => screen.getByText("Regressions").parentElement?.textContent ?? "";
const regressionSignals = () =>
  recentSignals().filter((s) => s.kind === "llmEval.regressionDetected");

describe("LLM Eval Tracker: Detected regressions", () => {
  beforeEach(() => {
    __resetSignalBus();
    window.localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    useWorkspaceStore.setState({ llmEvals: [] });
  });

  it.each([
    ["Support|EN", "v1", "EN", "v1|Support"],
    ["Billing", undefined, "Billing", "default"],
    ["Billing", undefined, "Billing", "No version"],
  ] as const)(
    "keeps unrelated version and dataset pairs separate (%s, %s)",
    (first, v1, second, v2) => {
      const runs = evals([0.92, 0.92, 0.92, 0.2, 0.2, 0.2]).map((e, i) => ({
        ...e,
        dataset: i < 3 ? first : second,
        promptVersion: i < 3 ? v1 : v2,
      }));
      useWorkspaceStore.setState({ llmEvals: runs });
      render(<LLMEvalTrackerClient />);
      expect(screen.queryByText("Detected regressions")).toBeNull();
      expect(regressionSignals()).toHaveLength(0);
    }
  );

  it("flags a collapse between constant windows as an exact drop", () => {
    useWorkspaceStore.setState({ llmEvals: evals([1, 1, 1, 0, 0, 0]) });
    render(<LLMEvalTrackerClient />);

    expect(screen.getByText("Detected regressions")).toBeTruthy();
    const row = screen.getByText("v3|pass-fail").closest("li") as HTMLElement;
    expect(row.textContent).toContain("100.0% → 0.0%");
    expect(within(row).getByText(/Δ -100\.0 pts/).textContent).toContain(CONSTANT_RUNS_NOTE);
    expect(row.textContent).not.toMatch(/likely/);
    // One model (Lime) on both sides: no model change to name.
    expect(row.textContent).not.toMatch(/model change|Lime/);
    expect(regressionsKpi()).toMatch(/Regressions1$/);
    expect(regressionSignals()).toHaveLength(1);
    expect(regressionSignals()[0].payload).toMatchObject({ constantRuns: true, delta: -1 });
  });

  it("gives the likely range of a tested drop", () => {
    useWorkspaceStore.setState({ llmEvals: evals([1, 1, 0.99, 0.01, 0, 0]) });
    render(<LLMEvalTrackerClient />);

    const row = screen.getByText("v3|pass-fail").closest("li") as HTMLElement;
    expect(row.textContent).toMatch(/pts · likely -\d+\.\d to -\d+\.\d/);
    expect(row.textContent).not.toContain(CONSTANT_RUNS_NOTE);
    expect(regressionsKpi()).toMatch(/Regressions1$/);
  });

  it("says a series pools every model, where a model switch is read as a drop", () => {
    const models = ["Lime", "Lime", "Lime", "Violet", "Violet", "Violet"];
    useWorkspaceStore.setState({ llmEvals: evals([0.9, 0.92, 0.91, 0.6, 0.62, 0.61], models) });
    render(<LLMEvalTrackerClient />);

    const list = screen.getByText("v3|pass-fail").closest("ul") as HTMLElement;
    const note = screen.getByText(SERIES_BOUNDARY_NOTE);
    // Under the alerts, in the same card.
    expect(note.parentElement).toBe(list.parentElement);
    expect(SERIES_BOUNDARY_NOTE).toMatch(/not a model/);
  });

  it("names the models on each side of a drop across a model change (E17)", () => {
    useWorkspaceStore.setState({
      llmEvals: runs([
        // E17 sequence 1: one model, two datasets, no regression.
        ["Atlas", "easy", "1", 0.9],
        ["Atlas", "easy", "1", 0.88],
        ["Atlas", "hard", "1", 0.52],
        ["Atlas", "hard", "1", 0.55],
        ["Atlas", "easy", "1", 0.89],
        ["Atlas", "hard", "1", 0.57],
        // Sequence 2: Violet-A, then Violet-B, under one prompt version.
        ["Violet-A", "fixed-panel", "2", 0.88],
        ["Violet-A", "fixed-panel", "2", 0.89],
        ["Violet-A", "fixed-panel", "2", 0.9],
        ["Violet-B", "fixed-panel", "2", 0.32],
        ["Violet-B", "fixed-panel", "2", 0.31],
        ["Violet-B", "fixed-panel", "2", 0.3],
      ]),
    });
    render(<LLMEvalTrackerClient />);

    const rows = Array.from(document.querySelectorAll("li"));
    expect(rows).toHaveLength(1);
    const row = rows[0].textContent ?? "";
    expect(row).toContain("2|fixed-panel (model change: Violet-A → Violet-B) — 89.0% → 31.0%");
    expect(row).toContain("likely -59.7 to -56.3");
    expect(regressionSignals()).toHaveLength(1);
    expect(regressionSignals()[0].payload).toMatchObject({
      group: "2|fixed-panel",
      baselineModels: ["Violet-A"],
      recentModels: ["Violet-B"],
    });
  });

  it("shows no card while the scores hold", () => {
    useWorkspaceStore.setState({ llmEvals: evals([1, 1, 1, 1, 1, 1]) });
    render(<LLMEvalTrackerClient />);
    expect(screen.queryByText("Detected regressions")).toBeNull();
    expect(regressionsKpi()).toMatch(/Regressions0$/);
    expect(regressionSignals()).toHaveLength(0);
  });
});

describe("LLM Eval Tracker: logging and comparing", () => {
  beforeEach(() => {
    __resetSignalBus();
    window.localStorage.clear();
    useWorkspaceStore.setState({ llmEvals: [] });
  });
  afterEach(() => {
    cleanup();
    useWorkspaceStore.setState({ llmEvals: [] });
  });

  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const log = () => fireEvent.click(screen.getByRole("button", { name: "Log" }));

  it("says why a run can't be logged, then logs it with its test cases", () => {
    render(<LLMEvalTrackerClient />);
    log();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the model that was tested.");
    type("Model", "Lime");
    type("Dataset", "faq");
    type("Score 0–1", "84");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter the score from 0 to 1: 84% is 0.84."
    );
    type("Score 0–1", "0.84");
    type("Test cases (optional)", "2.5");
    expect(screen.getByRole("alert")).toHaveTextContent("Test cases is a whole number");
    type("Test cases (optional)", "50");
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
    log();
    expect(useWorkspaceStore.getState().llmEvals).toMatchObject([{ score: 0.84, cases: 50 }]);
    // In the versions table and in the log.
    expect(screen.getAllByText("74–91%")).toHaveLength(2);
    expect(screen.getByText(/Only No version · Lime has run on this dataset/)).toBeInTheDocument();
  });

  it("refuses test cases the browser can't read as a number, not logging the run without them", () => {
    // A number field holding "1e" shows the text while its value is "" and
    // validity.badInput is set. jsdom has no badInput, so it is stubbed.
    render(<LLMEvalTrackerClient />);
    type("Model", "Lime");
    type("Dataset", "faq");
    type("Score 0–1", "0.84");
    const cases = screen.getByLabelText("Test cases (optional)");
    let badInput = true;
    Object.defineProperty(cases, "validity", {
      configurable: true,
      get: () => ({ badInput }),
    });
    fireEvent.input(cases, { target: { value: "" } });
    log();
    expect(useWorkspaceStore.getState().llmEvals).toEqual([]);
    expect(screen.getByRole("alert")).toHaveTextContent("Test cases is a whole number");

    badInput = false;
    fireEvent.input(cases, { target: { value: "50" } });
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
    log();
    expect(useWorkspaceStore.getState().llmEvals).toMatchObject([{ score: 0.84, cases: 50 }]);
  });

  it("counts one test case as one in the versions table", () => {
    const [a, b] = evals([1, 0.5]);
    useWorkspaceStore.setState({
      llmEvals: [
        { ...a, promptVersion: "v1", cases: 1 },
        { ...b, promptVersion: "v2", cases: 2 },
      ],
    });
    render(<LLMEvalTrackerClient />);
    expect(screen.getByText("1 run, 1 test case")).toBeInTheDocument();
    expect(screen.getByText("1 run, 2 test cases")).toBeInTheDocument();
  });

  it("doesn't show a green 0 before anything could be checked", () => {
    useWorkspaceStore.setState({ llmEvals: evals([0.9, 0.2]) });
    render(<LLMEvalTrackerClient />);
    expect(regressionsKpi()).toMatch(/^Regressions—Checked from 6 runs/);
  });

  it("compares two versions, swaps them, and settles it case by case", () => {
    const [a, b] = evals([0.84, 0.94]);
    useWorkspaceStore.setState({
      llmEvals: [
        { ...a, promptVersion: "v1", cases: 50 },
        { ...b, promptVersion: "v2", cases: 50 },
      ],
    });
    render(<LLMEvalTrackerClient />);
    const verdict = () => document.querySelector("[data-field=eval-comparison]")!;
    expect(verdict()).toHaveTextContent(/^Too close to call\. v2 · Lime scores 94\.0%/);
    type("Right only in v2 · Lime", "5");
    type("Right only in v1 · Lime", "0");
    expect(document.querySelector("[data-field=case-by-case]")).toHaveTextContent(
      "v2 · Lime is better than v1 · Lime, case by case."
    );
    // Picking the other side's version swaps the two and clears the counts.
    const version = screen.getByLabelText("Version") as HTMLSelectElement;
    fireEvent.change(version, { target: { value: version.options[1].value } });
    expect(verdict()).toHaveTextContent(/^Too close to call\. v1 · Lime scores 84\.0%/);
    expect(document.querySelector("[data-field=case-by-case]")).toBeNull();
  });
});
