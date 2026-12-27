import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { HitlReview } from "@/lib/stores/workspace-types";

/**
 * HITL Quality:
 * - The KPI counts reviews where the reviewer agreed with the model, so
 *   it's labelled "Reviewer–model agreement", not "Agreement rate" (which
 *   reads as agreement between reviewers), and shows the count behind it.
 * - Audit E16/T096: the form started at rating 3 and "agreed", so a Log
 *   with only Feature + Reviewer stored a judgment nobody made. Rating and
 *   agreement now start unanswered, Log asks for both, and the next form
 *   starts unanswered again.
 * - The list stopped at the latest 50 without a word, so an older review
 *   still counted but couldn't be found or removed.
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
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { HitlQualityClient } from "@/app/(tools)/hitl-quality/hitl-quality-client";

const review = (id: string, agreedWithModel: boolean): HitlReview => ({
  id,
  feature: "Summaries",
  reviewer: id === "r1" ? "Ana" : "Ben",
  rating: 4,
  agreedWithModel,
  loggedAt: "2026-10-01T09:00:00.000Z",
});

const stored = () => useWorkspaceStore.getState().hitlReviews ?? [];
const kpi = (label: string) => screen.getByText(label).parentElement!;
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const ratingSelect = () => screen.getByLabelText("Reviewer rating, 1 to 5") as HTMLSelectElement;
const agreement = () =>
  screen.getByRole("radiogroup", { name: "Did the reviewer agree with the model output?" });
const clickLog = () => fireEvent.click(screen.getByRole("button", { name: /^Log$/ }));

function logReview(reviewer: string, rating: string, choice: string) {
  type("Feature", "Translation");
  type("Reviewer", reviewer);
  fireEvent.change(ratingSelect(), { target: { value: rating } });
  fireEvent.click(within(agreement()).getByRole("radio", { name: choice }));
  clickLog();
}

describe("HITL Quality: agreement KPI label", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({
      hitlReviews: [
        review("r1", true),
        review("r2", true),
        review("r3", true),
        review("r4", false),
      ],
    });
  });

  it("labels the share of reviews that agreed with the model, with its count", () => {
    render(<HitlQualityClient />);
    const label = screen.getByText("Reviewer–model agreement");
    expect(label.parentElement).toHaveTextContent("75%");
    expect(label.parentElement).toHaveTextContent("3 of 4 reviews");
    expect(screen.queryByText("Agreement rate")).not.toBeInTheDocument();
  });
});

describe("HITL Quality: no judgment the reviewer didn't make (E16/T096)", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({ hitlReviews: [] });
  });

  it("starts with rating and agreement unanswered", () => {
    render(<HitlQualityClient />);
    expect(ratingSelect().value).toBe("");
    for (const radio of within(agreement()).getAllByRole("radio")) {
      expect(radio).toHaveAttribute("aria-checked", "false");
    }
  });

  it("a Log with only Feature + Reviewer saves nothing and says what's missing", () => {
    render(<HitlQualityClient />);
    type("Feature", "Translation");
    type("Reviewer", "Demo-1");
    clickLog();
    expect(stored()).toEqual([]);
    expect(screen.getByText("Choose a rating.")).toBeInTheDocument();
    expect(
      screen.getByText("Choose whether the reviewer agreed with the model.")
    ).toBeInTheDocument();
    expect(ratingSelect()).toHaveAttribute("aria-invalid", "true");
    expect(ratingSelect()).toHaveFocus();
    // Nothing logged, so there is no mean yet.
    // A dash, not 0.00 and "0 of 0 reviews": that read as the worst rating there is.
    expect(screen.getByText("Mean rating").parentElement).toHaveTextContent("Mean rating—");
    expect(screen.queryByText(/of 0 reviews/)).toBeNull();
  });

  it("4/agreed + 2/disagreed gives mean 3.00 and agreement 1 of 2", () => {
    render(<HitlQualityClient />);
    logReview("Demo-1", "4", "Agreed with the model");
    logReview("Demo-2", "2", "Disagreed with the model");
    expect(stored().map((r) => [r.reviewer, r.rating, r.agreedWithModel])).toEqual([
      ["Demo-1", 4, true],
      ["Demo-2", 2, false],
    ]);
    expect(kpi("Mean rating")).toHaveTextContent("3.00");
    expect(kpi("Reviewer–model agreement")).toHaveTextContent("50%");
    expect(kpi("Reviewer–model agreement")).toHaveTextContent("1 of 2 reviews");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("the next review starts unanswered again after a save", () => {
    render(<HitlQualityClient />);
    logReview("Demo-2", "1", "Disagreed with the model");
    expect(stored()).toHaveLength(1);
    expect(ratingSelect().value).toBe("");
    for (const radio of within(agreement()).getAllByRole("radio")) {
      expect(radio).toHaveAttribute("aria-checked", "false");
    }
    // Logging the untouched next form adds nothing.
    type("Feature", "Translation");
    clickLog();
    expect(stored()).toHaveLength(1);
  });

  it("an empty form saves nothing and asks for something to trace it by", () => {
    render(<HitlQualityClient />);
    clickLog();
    expect(stored()).toEqual([]);
    expect(screen.getByText("Add a feature, reviewer or reason.")).toBeInTheDocument();
    expect(screen.getByLabelText("Feature")).toHaveFocus();
  });
});

describe("HITL Quality: a list of more than 50 reviews", () => {
  const many = (n: number): HitlReview[] =>
    Array.from({ length: n }, (_, i) => ({
      ...review(`m${i}`, true),
      feature: `Feature ${i}`,
      loggedAt: new Date(Date.UTC(2026, 0, 1 + i, 12)).toISOString(),
    }));
  const rows = () => screen.getAllByRole("button", { name: "Remove review" });

  it("says it shows the latest 50, and shows and removes the oldest on request", () => {
    useWorkspaceStore.setState({ hitlReviews: many(57) });
    render(<HitlQualityClient />);
    expect(screen.getByText("Reviews (57)")).toBeInTheDocument();
    expect(rows()).toHaveLength(50);
    expect(screen.getByText(/Showing the latest 50 of 57 reviews/)).toBeInTheDocument();
    expect(screen.queryByText("Feature 0")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show all 57" }));
    expect(rows()).toHaveLength(57);
    expect(screen.getByText("Showing all 57 reviews.")).toBeInTheDocument();
    const oldest = screen.getByText("Feature 0").closest("li")!;
    fireEvent.click(within(oldest).getByRole("button", { name: "Remove review" }));
    expect(stored().some((r) => r.id === "m0")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Show the latest 50" }));
    expect(rows()).toHaveLength(50);
  });

  it("counts the reviews it can list, and says nothing when they all fit", () => {
    // Two rows with no usable rating are in the heading's count only.
    const broken = [98, 99].map((i) => ({ ...review(`x${i}`, true), rating: i as never }));
    useWorkspaceStore.setState({ hitlReviews: [...many(50), ...broken] });
    render(<HitlQualityClient />);
    expect(rows()).toHaveLength(50);
    expect(screen.queryByText(/Showing the latest/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Show all/ })).not.toBeInTheDocument();
  });
});
