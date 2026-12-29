import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { LLMEval } from "@/lib/stores/workspace-types";

/** The rulers of the eval tracker: a mark stands where its score is, on a band only when there is one. */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/app/(tools)/llm-eval-tracker/charts", () => ({ ScoreOverTimeChart: () => null }));

import { LLMEvalTrackerClient } from "@/app/(tools)/llm-eval-tracker/llm-eval-tracker-client";

let day = 0;
const run = (promptVersion: string, score: number, cases?: number): LLMEval => ({
  id: `${promptVersion}-${++day}`,
  promptVersion,
  model: "luna",
  dataset: "faith",
  score,
  cases,
  recordedAt: new Date(Date.UTC(2026, 0, day, 12)).toISOString(),
});

const show = (evals: LLMEval[]) => {
  useWorkspaceStore.setState({ llmEvals: evals });
  render(<LLMEvalTrackerClient />);
};
const rowOf = (version: string) =>
  within(screen.getByRole("table", { name: /Versions run on/ }))
    .getByText(new RegExp(`^${version}`))
    .closest("tr")!;
/** A row's dot. */
const dot = (row: Element) => row.querySelector<HTMLElement>("[data-ruler] .h-3.w-3")!;
const band = (row: Element) => row.querySelector<HTMLElement>("[data-ruler] .h-2.rounded-full");

beforeEach(() => {
  day = 0;
  localStorage.clear();
});

describe("a version's score on its ruler", () => {
  it("stands at the score: nothing, part and all of it right", () => {
    show([run("v0", 0, 50), run("v1", 0.62, 50), run("v2", 1, 50)]);
    expect(dot(rowOf("v0")).style.left).toBe("0%");
    expect(dot(rowOf("v1")).style.left).toBe("62%");
    expect(dot(rowOf("v2")).style.left).toBe("100%");
    // Two of the three are compared, in the paint of their fields.
    expect(dot(rowOf("v2")).style.backgroundColor).toBe("var(--accent)");
    expect(dot(rowOf("v1")).style.backgroundColor).toBe("var(--accent2)");
    expect(dot(rowOf("v0")).style.backgroundColor).toBe("var(--sub)");
  });

  it("has a band only with a number of test cases", () => {
    show([run("v1", 0.6, 40), run("v2", 0.8)]);
    expect(band(rowOf("v1"))).not.toBeNull();
    expect(band(rowOf("v2"))).toBeNull();
  });
});

it("a detected drop runs from the scores before it to the recent ones", () => {
  show([
    ...[0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9].map((s) => run("v3", s, 200)),
    ...[0.5, 0.5, 0.5].map((s) => run("v3", s, 200)),
  ]);
  const row = screen.getByText("v3|faith").closest("li")!;
  const words = /([\d.]+)% → ([\d.]+)%/.exec(row.textContent ?? "")!;
  const [before, now] = Array.from(row.querySelectorAll<HTMLElement>("[data-ruler] .h-3.w-3"));
  expect(parseFloat(before.style.left)).toBeCloseTo(Number(words[1]));
  expect(parseFloat(now.style.left)).toBeCloseTo(Number(words[2]));
});
