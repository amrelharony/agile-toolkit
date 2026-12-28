import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { BacklogItem, PrioritizationItem } from "@/lib/stores/workspace-types";
import { registry } from "@/lib/actions/registry";
import { RICE } from "@/lib/prioritization/methods/rice";
import { rankMethodRows } from "@/lib/prioritization/rank";
import { itemPatchChanges } from "@/lib/prioritization/binding";
import { scoreDraft, validateScores } from "@/app/(tools)/prioritizer/hub-form";

/**
 * A weekly reach was always multiplied by 13, so 1,000 people who come back
 * every week counted as 13,000 and beat 5,000 different people. The form
 * now asks whether they are the same people; an answer nobody gave (every
 * row saved before) keeps its old score.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { RiceScoringClient, RICE_TOOL } from "@/app/(tools)/rice-scoring/rice-scoring-client";
import { toMarkdown } from "@/app/(tools)/rice-scoring/markdown";
import "@/lib/actions/tools/rice-scoring";

const base = { impact: 1, confidence: 80, effort: 2 };
const weekly = { ...base, reach: 1000, reachPeriod: "week" };
const score = (v: Record<string, unknown>) => RICE.evaluate(v as never).score;
const row = (id: string, title: string, fields: Record<string, unknown>) =>
  ({
    id,
    title,
    framework: "rice",
    score: 0,
    status: "todo",
    fields,
  }) as unknown as PrioritizationItem;
const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };

beforeEach(() => {
  localStorage.clear();
  useWorkspaceStore.setState({ backlogItems: [], prioritizations: [] });
});

describe("a weekly or monthly reach", () => {
  it("counts the same people once, and new ones every week", () => {
    expect(score({ ...weekly, reachPeople: "same" })).toBe(400);
    expect(score({ ...weekly, reachPeople: "new" })).toBe(5200);
    expect(score({ ...base, reach: 5000, reachPeriod: "quarter" })).toBe(2000);
    expect(score({ ...weekly, reach: 3000, reachPeriod: "month", reachPeople: "same" })).toBe(1200);
  });

  it("keeps the score of a row saved before the question", () => {
    expect(score(weekly)).toBe(5200);
    expect(RICE.read(weekly).reachPeople).toBe("new");
    // The backlog item the row is linked to reads the same.
    expect(RICE.fromBacklog!({ id: "b", name: "A", ...weekly } as BacklogItem).reachPeople).toBe(
      "new"
    );
    // Saving that reading back changes nothing on the item.
    expect(
      itemPatchChanges({ id: "b", name: "A", ...weekly } as BacklogItem, { reachPeople: "new" })
    ).toEqual({});
  });

  it("asks nothing for a quarter or a year, and keeps no stale answer there", () => {
    expect(RICE.validate({ ...base, reach: 5, reachPeriod: "quarter" }).ok).toBe(true);
    expect(RICE.validate({ ...base, reach: 5, reachPeriod: "year" }).ok).toBe(true);
    expect(score({ ...weekly, reachPeriod: "year", reachPeople: "same" })).toBe(100);
    expect(
      RICE.write(undefined, { ...weekly, reachPeriod: "quarter", reachPeople: "same" })
    ).not.toHaveProperty("reachPeople");
  });

  it("a new one needs the answer, in both forms", () => {
    const v = RICE.validate(weekly);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.errors.reachPeople).toBe("Say who comes each week.");
    const hub = validateScores("rice", weekly);
    expect(hub.ok).toBe(false);
    if (!hub.ok) expect(hub.errors.reachPeople).toBe("Say who comes each week.");
    // The hub opens a score saved before with the rule it was saved under.
    expect(scoreDraft("rice", { id: "b", name: "A", ...weekly } as BacklogItem).reachPeople).toBe(
      "new"
    );
  });
});

describe("the RICE page", () => {
  const fillAdd = () => {
    fireEvent.change(screen.getByLabelText(/^Initiative title/), { target: { value: "A" } });
    fireEvent.change(screen.getByLabelText(/^Reach \(people\)/), { target: { value: "1000" } });
    fireEvent.click(screen.getByRole("radio", { name: /^per week/ }));
  };

  it("asks who comes each week, and says which rule the score uses", () => {
    render(<RiceScoringClient />);
    expect(screen.queryByRole("radiogroup", { name: /^Who comes/ })).toBeNull();
    fillAdd();
    const who = screen.getByRole("radiogroup", { name: "Who comes each week?" });
    expect(screen.getByText("Pick who comes each week to see it per quarter.")).toBeInTheDocument();
    fireEvent.click(within(who).getByRole("radio", { name: /^The same people/ }));
    expect(
      screen.getByText("= 1,000 per quarter: the same people, counted once.")
    ).toBeInTheDocument();
    fireEvent.click(within(who).getByRole("radio", { name: /^New each week/ }));
    expect(screen.getByText("= 13,000 per quarter: new each week, × 13.")).toBeInTheDocument();
  });

  it("opens a row saved before on the rule it was scored with", () => {
    useWorkspaceStore.setState({ prioritizations: [row("a", "A", weekly)] });
    render(<RiceScoringClient />);
    fireEvent.click(screen.getByRole("button", { name: "Edit A" }));
    const editor = screen.getByRole("button", { name: "Save" }).closest("form")!;
    const who = within(editor).getByRole("radiogroup", { name: "Who comes each week?" });
    expect(within(who).getByRole("radio", { name: /^New each week/ })).toBeChecked();
  });

  it("names the rule wherever the reach is read", () => {
    const ranked = rankMethodRows("rice", [
      row("a", "A", { ...weekly, reachPeople: "same" }),
      row("b", "B", { ...base, reach: 5000, reachPeriod: "quarter" }),
      row("c", "C", weekly),
    ]);
    expect(ranked.map((r) => [r.row.title, r.result.score])).toEqual([
      ["C", 5200],
      ["B", 2000],
      ["A", 400],
    ]);
    const md = toMarkdown(ranked, new Date(2026, 11, 28));
    expect(md).toContain("| A | 1000 | per week, the same people |");
    expect(md).toContain("| C | 1000 | per week, new each week |");
    expect(md).toContain("| B | 5000 | per quarter |");
    const csv = RICE_TOOL.csv!(ranked);
    expect(csv.headers.at(-1)).toBe("Who comes");
    expect(csv.rows.map((r) => [r[4], r.at(-1)])).toEqual([
      [13000, "new each week"],
      [5000, ""],
      [1000, "the same people"],
    ]);
  });
});

describe("the agent", () => {
  const fields = { reach: 1000, reachPeriod: "week", impact: 1, confidencePct: 80, effort: 2 };

  it("may say who comes; left out, it counts as it always did", async () => {
    const compute = registry.get("tool.rice_scoring.compute_score")!;
    expect(await compute.handler({ ...fields, reachPeople: "same" }, ctx)).toMatchObject({
      score: 400,
      reachPerQuarter: 1000,
    });
    expect(await compute.handler(fields, ctx)).toMatchObject({ score: 5200 });
  });

  it("a persist without it still saves, and keeps the answer a row has", async () => {
    const save = registry.get("tool.rice_scoring.score_and_persist")!;
    expect(await save.handler({ id: "r", title: "A", fields }, ctx)).toMatchObject({ score: 5200 });
    await save.handler({ id: "r", title: "A", fields: { ...fields, reachPeople: "same" } }, ctx);
    expect(
      await save.handler({ id: "r", title: "A", fields: { ...fields, impact: 2 } }, ctx)
    ).toMatchObject({ score: 800 });
  });
});
