import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ModelEntry } from "@/lib/stores/workspace-types";

/**
 * Model Comparison's Add model checks each measurement with the shared rules
 * (lib/metrics/model-entry; audit E09, T091, S06): a negative price, latency
 * or context, an eval score over 1 (a percentage typed as 89) or a p95 below
 * its p50 is refused with a message under the field, nothing is saved, and
 * what was typed stays to be fixed. A free model with equal percentiles is
 * saved. A row stored before these rules stays in the table but is listed
 * after the ranked rows with a note, never ranked first on a bad value.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: () => null,
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { ModelComparisonClient } from "@/app/(tools)/model-comparison/model-comparison-client";

const models = () => useWorkspaceStore.getState().models ?? [];
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const addButton = () => screen.getByRole("button", { name: /Add model|Replace model/ });

const LABELS = {
  inCost: "Input cost ($ per 1k tokens)",
  outCost: "Output cost ($ per 1k tokens)",
  ctx: "Context window (tokens)",
  p50: "Latency p50 (ms)",
  p95: "Latency p95 (ms)",
  evalScore: "Eval score (0-1)",
} as const;

function fill(v: Partial<Record<keyof typeof LABELS, string>> & { name: string }) {
  type("Model name", v.name);
  type("Vendor", "Violet");
  for (const k of Object.keys(LABELS) as (keyof typeof LABELS)[]) {
    if (v[k] !== undefined) type(LABELS[k], v[k]);
  }
  fireEvent.click(addButton());
}

/** The message under a field, by its aria-describedby. */
function messageFor(label: string): string | null {
  const id = field(label).getAttribute("aria-describedby");
  return id ? (document.getElementById(id)?.textContent ?? null) : null;
}

beforeEach(() => {
  useWorkspaceStore.setState({ models: [] });
});

describe("Add model refuses a measurement that breaks its rule", () => {
  it("refuses the audit's all-negative Outlier with a message under each field", () => {
    render(<ModelComparisonClient />);
    fill({
      name: "Outlier",
      inCost: "-0.012",
      outCost: "-0.045",
      ctx: "-32000",
      p50: "-400",
      p95: "-290",
      evalScore: "1.2",
    });
    expect(models()).toEqual([]);
    expect(messageFor(LABELS.inCost)).toBe("Use 0 or more.");
    expect(messageFor(LABELS.outCost)).toBe("Use 0 or more.");
    expect(messageFor(LABELS.ctx)).toBe("Use a whole number above 0.");
    expect(messageFor(LABELS.p50)).toBe("Use 0 or more.");
    expect(messageFor(LABELS.p95)).toBe("Use 0 or more.");
    expect(messageFor(LABELS.evalScore)).toBe("Use a score from 0 to 1, like 0.89 for 89%.");
    expect(field(LABELS.inCost)).toHaveAttribute("aria-invalid", "true");
    // What was typed stays, and the first wrong field has focus.
    expect(field("Model name").value).toBe("Outlier");
    expect(field(LABELS.evalScore).value).toBe("1.2");
    expect(document.activeElement).toBe(field(LABELS.inCost));
  });

  it("refuses a p95 below its p50 (400 / 290 ms), the message on the p95", () => {
    render(<ModelComparisonClient />);
    fill({ name: "Slow", p50: "400", p95: "290", evalScore: "0.89" });
    expect(models()).toEqual([]);
    expect(messageFor(LABELS.p95)).toBe("Use a p95 of at least the p50.");
    expect(messageFor(LABELS.p50)).toBeNull();
    expect(field(LABELS.p50)).not.toHaveAttribute("aria-invalid");
  });

  it("refuses an eval score typed as a percentage, then saves it once fixed", () => {
    render(<ModelComparisonClient />);
    fill({ name: "Weak", evalScore: "89" });
    expect(models()).toEqual([]);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Use a score from 0 to 1, like 0.89 for 89%."
    );

    // The message follows the typing and clears once the value is right.
    type(LABELS.evalScore, "0.89");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(addButton());
    expect(models()).toHaveLength(1);
    expect(models()[0]).toMatchObject({ name: "Weak", evalScore: 0.89 });
  });

  it("saves a free model with p50 = p95 = 0 and eval 1, keeping the zeros", () => {
    render(<ModelComparisonClient />);
    fill({
      name: "Free",
      inCost: "0",
      outCost: "0",
      ctx: "8000",
      p50: "0",
      p95: "0",
      evalScore: "1",
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(models()).toHaveLength(1);
    expect(models()[0]).toMatchObject({
      name: "Free",
      inputCostPer1k: 0,
      outputCostPer1k: 0,
      contextWindow: 8000,
      latencyP50Ms: 0,
      latencyP95Ms: 0,
      evalScore: 1,
    });
  });

  it("refuses text the browser can't read as a number, not saving it as not measured", () => {
    // In a browser, a number field holding "1e", "--3" or "0.8.9" shows the
    // text while its value is "" and validity.badInput is set; React's
    // onChange may not even fire, since the value stays "". jsdom has no
    // badInput, so it is stubbed, and the input event leaves the value "".
    render(<ModelComparisonClient />);
    const evalField = field(LABELS.evalScore);
    let badInput = true;
    Object.defineProperty(evalField, "validity", {
      configurable: true,
      get: () => ({ badInput }),
    });
    fireEvent.input(evalField, { target: { value: "" } });
    fill({ name: "Garbled", ctx: "8000" });

    expect(models()).toEqual([]);
    expect(messageFor(LABELS.evalScore)).toBe("Enter a number.");
    expect(evalField).toHaveAttribute("aria-invalid", "true");
    expect(document.activeElement).toBe(evalField);
    expect(field("Model name").value).toBe("Garbled");
    expect(field(LABELS.ctx).value).toBe("8000");

    // Once the text reads as a number, the message goes and the row saves.
    badInput = false;
    fireEvent.input(evalField, { target: { value: "0.8" } });
    expect(messageFor(LABELS.evalScore)).toBeNull();
    fireEvent.click(addButton());
    expect(models()).toHaveLength(1);
    expect(models()[0]).toMatchObject({ name: "Garbled", contextWindow: 8000, evalScore: 0.8 });
  });

  it("marks the fields as hints for the browser: 0 or more, eval at most 1", () => {
    render(<ModelComparisonClient />);
    expect(field(LABELS.inCost)).toHaveAttribute("min", "0");
    expect(field(LABELS.ctx)).toHaveAttribute("min", "1");
    expect(field(LABELS.evalScore)).toHaveAttribute("max", "1");
  });
});

describe("a row stored before the rules", () => {
  const weak: ModelEntry = {
    id: "weak",
    name: "Weak",
    vendor: "Violet",
    evalScore: 89,
    status: "evaluation",
  };
  const good: ModelEntry = {
    id: "good",
    name: "Good",
    vendor: "Acme",
    evalScore: 0.92,
    inputCostPer1k: 0.5,
    status: "production",
  };
  const cheap: ModelEntry = {
    id: "cheap",
    name: "Cheap",
    vendor: "Acme",
    evalScore: 0.7,
    inputCostPer1k: -3,
    latencyP50Ms: 400,
    latencyP95Ms: 290,
    status: "evaluation",
  };

  it("is listed after the ranked rows with a note, not ranked first", () => {
    useWorkspaceStore.setState({ models: [weak, cheap, good] });
    render(<ModelComparisonClient />);
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((r) => r.querySelector("td")?.firstChild?.textContent)).toEqual([
      "Good",
      "Weak",
      "Cheap",
    ]);
    expect(within(rows[0]).queryByText(/Not ranked/)).not.toBeInTheDocument();
    expect(within(rows[1]).getByText("Not ranked: check eval score.")).toBeInTheDocument();
    // A p95 below its p50: either may be the wrong one, so both are named.
    expect(
      within(rows[2]).getByText("Not ranked: check input cost, p50 and p95.")
    ).toBeInTheDocument();
    // Its values are still shown as stored, so they can be checked.
    expect(within(rows[1]).getByText("8900%")).toBeInTheDocument();
  });
});
