import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { HitlReview } from "@/lib/stores/workspace-types";

/**
 * AI-15: "Reviewer–model agreement" turned green above 80% after a single
 * review, and mixed every feature: 90 agreed reply drafts beside 10 refund
 * decisions, 8 of them rejected, read "92%" in green. The page lists each
 * feature now, the lowest first, against the team's own bar, and the agent
 * and the AI prompt give the same list.
 */

const seen = vi.hoisted(() => ({ prompts: [] as { prompt: string }[] }));

vi.mock("next/dynamic", () => ({ default: () => () => null }));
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
  ExportButton: () => null,
}));

import "@/lib/actions/tools/hitl-quality";
import { HitlQualityClient } from "@/app/(tools)/hitl-quality/hitl-quality-client";

const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

const reviews = (
  feature: string | undefined,
  agreed: number,
  total: number,
  over: Partial<HitlReview> = {}
): HitlReview[] =>
  Array.from({ length: total }, (_, i) => ({
    id: `${feature}-${over.reviewer ?? ""}-${i}`,
    feature,
    rating: 4,
    agreedWithModel: i < agreed,
    loggedAt: daysAgo(3),
    ...over,
  }));

const show = (hitlReviews: HitlReview[]) => {
  useWorkspaceStore.setState({ hitlReviews });
  return render(<HitlQualityClient />);
};
const tile = (label: string) => screen.getByText(label).nextElementSibling as HTMLElement;
const features = () =>
  within(screen.getByRole("list", { name: "Agreement by feature, lowest first" })).getAllByRole(
    "listitem"
  );
/** Each row's words, one per span. */
const words = (rows: HTMLElement[]) =>
  rows.map((li) => Array.from(li.children, (c) => c.textContent));

type Agreement = {
  days: number;
  bar: number;
  byFeature: { name: string; agreed: number; total: number; share: number; verdict: string }[];
  byReviewer: { name: string; agreed: number; total: number }[];
};
const agent = async (params: { days?: number; bar?: number } = {}) =>
  (
    (await registry.get("tool.hitl_quality.list_state")!.handler(params, ctx())) as {
      agreement: Agreement;
    }
  ).agreement;

beforeEach(() => {
  window.localStorage.clear();
  seen.prompts = [];
  useWorkspaceStore.setState({ hitlReviews: [] });
});

describe("HITL Quality: agreement per feature against the team's bar (AI-15)", () => {
  it("lists the refund decisions first, and nothing green covers for them", async () => {
    show([...reviews("Reply drafts", 90, 90), ...reviews("Refund decisions", 2, 10)]);
    expect(words(features())).toEqual([
      ["Refund decisions", "2 of 10 agreed (20%)", "Below your 80% bar", "likely 6 to 51%"],
      ["Reply drafts", "90 of 90 agreed (100%)", "Above your 80% bar", "likely 96 to 100%"],
    ]);
    expect(features()[0].querySelector(".text-success")).toBeNull();
    // The overall figure mixes both, so it has no colour.
    expect(tile("Reviewer–model agreement")).toHaveTextContent("92%");
    expect(tile("Reviewer–model agreement").className).not.toMatch(/text-(success|danger)/);

    const a = await agent();
    expect(a.byFeature.map((f) => [f.name, f.agreed, f.total, f.share, f.verdict])).toEqual([
      ["Refund decisions", 2, 10, 0.2, "below"],
      ["Reply drafts", 90, 90, 1, "above"],
    ]);

    const { prompt } = seen.prompts[0];
    expect(prompt).toContain("## Agreement by feature, last 90 days, lowest first");
    expect(prompt).toContain(
      "- Refund decisions: 2 of 10 agreed (likely 6 to 51%). Below your 80% bar."
    );
    expect(prompt).toContain("1. Which features could take less human review");
  });

  it("one agreed review, or five of five, is too few to judge", () => {
    const { unmount } = show(reviews("Payouts", 1, 1));
    expect(words(features())).toEqual([
      ["Payouts", "1 of 1 agreed (100%)", "Too few to judge", "likely 21 to 100%"],
    ]);
    expect(features()[0].querySelector(".text-success")).toBeNull();
    unmount();
    show(reviews("Payouts", 5, 5));
    expect(words(features())[0][2]).toBe("Too few to judge");
  });

  it("one disagreed review isn't red either", async () => {
    show(reviews("Refund decisions", 0, 1));
    expect(words(features())).toEqual([
      ["Refund decisions", "0 of 1 agreed (0%)", "Too few to judge", "likely 0 to 79%"],
    ]);
    expect(features()[0].querySelector(".text-danger")).toBeNull();
    expect(screen.getByText(/None is judged on fewer than 5 reviews\./)).toBeInTheDocument();
    expect((await agent()).byFeature[0]).toMatchObject({ agreed: 0, total: 1, verdict: "unclear" });
    expect(seen.prompts[0].prompt).toContain(
      "- Refund decisions: 0 of 1 agreed (likely 0 to 79%). Too few to judge."
    );
    expect(seen.prompts[0].prompt).toContain('"Too few to judge" means fewer than 5 reviews');
  });

  it("says that the overall tile is over all time, above a list of the last 90 days", () => {
    show([
      ...reviews("Reply drafts", 180, 180, { loggedAt: daysAgo(200) }),
      ...reviews("Refund decisions", 6, 20),
    ]);
    const overall = tile("Reviewer–model agreement");
    expect(overall).toHaveTextContent("93%");
    expect(overall.nextElementSibling).toHaveTextContent(
      /^All time, every feature: 186 of 200 reviews$/
    );
    expect(words(features())).toEqual([
      ["Refund decisions", "6 of 20 agreed (30%)", "Below your 80% bar", "likely 15 to 52%"],
    ]);
    const { prompt } = seen.prompts[0];
    expect(prompt).toContain("Reviewer–model agreement, all time and every feature: 93%");
    expect(prompt).toContain("## Agreement by feature, last 90 days, lowest first");
    // The old reviews are only in the overall figures.
    expect(prompt).not.toContain("Reply drafts");
  });

  it("three spellings of a feature are one row", async () => {
    show([
      ...reviews("Refund  decisions", 8, 8, { loggedAt: daysAgo(9) }),
      ...reviews("refund decisions", 8, 8, { loggedAt: daysAgo(6) }),
      ...reviews("Refund decisions", 8, 9),
    ]);
    expect(words(features())).toEqual([
      ["Refund decisions", "24 of 25 agreed (96%)", "Above your 80% bar", "likely 80.5 to 99%"],
    ]);
    expect((await agent()).byFeature).toMatchObject([{ name: "Refund decisions", total: 25 }]);
  });

  it("shows a dash with no reviews, and no card", () => {
    show([]);
    expect(tile("Mean rating")).toHaveTextContent("—");
    expect(tile("Reviewer–model agreement")).toHaveTextContent("—");
    expect(screen.queryByText(/All time, every feature/)).toBeNull();
    expect(screen.queryByText("Agreement by feature")).toBeNull();
  });

  it("leaves a review that doesn't say out of every count, the prompt's too", () => {
    show([
      ...reviews("Payouts", 6, 6),
      { ...reviews("Payouts", 1, 1)[0], id: "old", agreedWithModel: undefined as never },
    ]);
    expect(tile("Reviewer–model agreement")).toHaveTextContent("100%");
    expect(screen.getByText("All time, every feature: 6 of 6 reviews")).toBeInTheDocument();
    expect(words(features())[0].slice(0, 2)).toEqual(["Payouts", "6 of 6 agreed (100%)"]);
    const { prompt } = seen.prompts[0];
    expect(prompt).toContain("Reviewer–model agreement, all time and every feature: 100%");
    // It isn't a disagreement either.
    expect(prompt).toContain("_none_");
  });

  it("judges by the team's own bar, keeps it, and refuses one that can't work", async () => {
    show(reviews("Payouts", 49, 54));
    expect(words(features())[0][2]).toBe("Above your 80% bar");
    const box = () => screen.getByLabelText("Your bar (%)") as HTMLInputElement;
    const set = (value: string) => {
      fireEvent.change(box(), { target: { value } });
      fireEvent.blur(box());
    };
    set("90");
    expect(words(features())[0][2]).toBe("Too few to judge");
    expect(seen.prompts[0].prompt).toContain("bar for less human review is 90% agreement");
    expect((await agent({ bar: 90 })).byFeature[0].verdict).toBe("unclear");
    expect(window.localStorage.getItem("agile-toolkit:hitl-agreement-bar")).toBe("90");
    for (const [bad, why] of [
      ["100", "A whole number from 1 to 99. “100” wasn't saved."],
      ["0", "A whole number from 1 to 99. “0” wasn't saved."],
      ["85.5", "A whole number from 1 to 99. “85.5” wasn't saved."],
    ]) {
      set(bad);
      expect(box().value).toBe("90");
      expect(box()).toHaveAccessibleDescription(expect.stringContaining(why));
    }
    // Emptied, the bar in use comes back; that needs no word.
    set("");
    expect(box().value).toBe("90");
    expect(screen.queryByRole("alert")).toBeNull();
    set("100");
    expect(screen.getByRole("alert")).toBeInTheDocument();
    // It goes as soon as something is typed, the bar in use included.
    fireEvent.change(box(), { target: { value: "9" } });
    expect(screen.queryByRole("alert")).toBeNull();
    set("90");
    expect(screen.queryByRole("alert")).toBeNull();
    set("85");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(box().value).toBe("85");
    // "80-90": the browser's box has no value for it, and says only that it is bad.
    Object.defineProperty(box(), "validity", { value: { badInput: true }, configurable: true });
    fireEvent.blur(box());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "A whole number from 1 to 99. What you typed wasn't saved."
    );
    expect(box().value).toBe("85");
  });

  it("starts with the last 90 days, and older reviews are one choice away", async () => {
    show([
      ...reviews("Payouts", 0, 20, { loggedAt: daysAgo(200) }),
      ...reviews("Drafts", 3, 3, { loggedAt: daysAgo(100) }),
    ]);
    expect(
      screen.getByText("No reviews in the last 90 days. 23 older ones are under All time.")
    ).toBeInTheDocument();
    expect((await agent()).byFeature).toEqual([]);

    fireEvent.change(screen.getByLabelText("Reviews from"), { target: { value: "all" } });
    expect(words(features()).map((r) => r.slice(0, 2))).toEqual([
      ["Payouts", "0 of 20 agreed (0%)"],
      ["Drafts", "3 of 3 agreed (100%)"],
    ]);
    expect((await agent({ days: 0 })).byFeature.map((f) => f.total)).toEqual([20, 3]);
    expect(seen.prompts[0].prompt).toContain("## Agreement by feature, all time, lowest first");
  });

  it("lists reviewers with their counts, and no verdict on a person", async () => {
    show([
      ...reviews("Payouts", 60, 60, { reviewer: "Ana" }),
      ...reviews("Payouts", 12, 20, { reviewer: "Ben" }),
    ]);
    const rows = within(screen.getByRole("list", { name: "Agreement by reviewer" })).getAllByRole(
      "listitem"
    );
    expect(words(rows)).toEqual([
      ["Ben", "12 of 20 agreed (60%)", "likely 39 to 78%"],
      ["Ana", "60 of 60 agreed (100%)", "likely 94 to 100%"],
    ]);
    for (const row of rows) expect(row.innerHTML).not.toMatch(/text-(success|danger)/);
    const [first] = (await agent()).byReviewer;
    expect(first).toEqual({ name: "Ben", agreed: 12, total: 20, share: 0.6, likely: [0.39, 0.78] });
    // Names of people stay out of the AI prompt.
    expect(seen.prompts[0].prompt).not.toMatch(/\b(Ana|Ben)\b/);
  });

  it("leaves the reviewers out when there is only one", () => {
    show(reviews("Payouts", 5, 6, { reviewer: "Ana" }));
    expect(screen.queryByText("By reviewer")).toBeNull();
  });

  it("shows the ten lowest of many features, and all on request", () => {
    show(Array.from({ length: 14 }, (_, i) => reviews(`Feature ${i}`, i, 14)).flat());
    expect(features()).toHaveLength(10);
    expect(words(features())[0][0]).toBe("Feature 0");
    const more = screen.getByRole("button", { name: "Show all 14 features" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(features()).toHaveLength(14);
    fireEvent.click(screen.getByRole("button", { name: "Show the lowest 10" }));
    expect(features()).toHaveLength(10);
  });
});
