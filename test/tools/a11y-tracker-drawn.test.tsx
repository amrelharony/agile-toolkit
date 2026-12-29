/**
 * What the accessibility tracker draws beside its words: a square for each
 * open issue of a component, the principle an issue breaks, and its level.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { A11yTrackerClient } from "@/app/(tools)/a11y-tracker/a11y-tracker-client";
import { IssueSquares } from "@/app/(tools)/a11y-tracker/issue-marks";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { A11yIssue, A11ySeverity } from "@/lib/stores/workspace-types";

// The chart needs a real layout, and draws nothing here.
vi.mock("next/dynamic", () => ({ default: () => () => null }));

const issue = (x: Partial<A11yIssue> & { id: string }): A11yIssue => ({
  component: "Checkout",
  wcagCriterion: "1.4.3",
  severity: "minor",
  status: "open",
  openedAt: "2026-12-01",
  ...x,
});
const show = (issues: A11yIssue[]) => {
  useWorkspaceStore.setState({ a11yTrackers: [{ id: "a11yTracker:current", issues }] });
  render(<A11yTrackerClient />, { wrapper: TooltipProvider });
};
/** How high each square is filled, in the order they stand. */
const fills = (squares: Element) =>
  Array.from(
    squares.querySelectorAll<HTMLElement>(":scope > span > span"),
    (fill) => fill.style.height
  );
const card = (label: string) =>
  screen.getByLabelText(`Status for ${label}`).closest<HTMLElement>(".ink-box")!;
const pictureOn = (label: string) =>
  card(label).querySelector("[data-ink]")!.getAttribute("data-ink");

beforeEach(() => {
  window.localStorage.clear();
  useWorkspaceStore.setState({ a11yTrackers: [] });
});
afterEach(cleanup);

describe("the figures' pictures", () => {
  const LABELS = [
    "Open issues",
    "Critical / Serious",
    "A and AA criteria missed",
    "Half fixed within",
  ];
  const pictures = () =>
    LABELS.map((label) =>
      screen
        .getByText(label)
        .closest(".taped")!
        .querySelector("[data-ink]")!
        .getAttribute("data-ink")
    );

  it("show an issue, the two worst severities and the levels missed", () => {
    show([issue({ id: "1", severity: "serious" })]);
    expect(pictures()).toEqual(["page-issue", "worst-two", "levels-missed", "half-time-none"]);
  });

  it("show none of it once every issue is fixed, and half the clock once half has a time", () => {
    show(
      Array.from({ length: 30 }, (_, i) =>
        issue({ id: `${i}`, severity: "serious", status: "resolved", resolvedAt: "2026-12-05" })
      )
    );
    expect(pictures()).toEqual(["page", "none-worst", "levels", "half-time"]);
  });
});

describe("a component's squares", () => {
  it("are one to an open issue, the worst first and fullest", () => {
    show([
      issue({ id: "1", severity: "minor" }),
      issue({ id: "2", severity: "critical" }),
      issue({ id: "3", severity: "moderate" }),
      issue({ id: "4", severity: "serious" }),
      issue({ id: "5", severity: "critical", status: "resolved" }),
      issue({ id: "6", component: "Header", status: "in_progress" }),
    ]);
    const rows = Array.from(document.querySelectorAll("[data-squares]"), fills);
    expect(rows).toEqual([["100%", "75%", "50%", "25%"], ["25%"]]);
    expect(screen.getByText("4 open")).toBeInTheDocument();
    expect(screen.getByText("worst: critical")).toBeInTheDocument();
  });

  it("stop at twelve, with a plus for the rest", () => {
    const all = (n: number): A11ySeverity[] => Array.from({ length: n }, () => "serious");
    const { container, rerender } = render(<IssueSquares severities={all(12)} />);
    expect(fills(container.firstElementChild!)).toHaveLength(12);
    expect(container.textContent).toBe("");
    rerender(<IssueSquares severities={all(60)} />);
    expect(fills(container.firstElementChild!)).toHaveLength(12);
    expect(container.textContent).toBe("+");
  });
});

describe("an issue's card", () => {
  it("shows the principle its criterion belongs to", () => {
    show([
      issue({ id: "1", component: "One", wcagCriterion: "1.1.1" }),
      issue({ id: "2", component: "Two", wcagCriterion: "2.4.13" }),
      issue({ id: "3", component: "Three", wcagCriterion: "3.3.1" }),
      issue({ id: "4", component: "Four", wcagCriterion: "4.1.2" }),
      issue({ id: "5", component: "Five", wcagCriterion: "best practice" }),
      // Written like one, but not in WCAG 2.2.
      issue({ id: "6", component: "Six", wcagCriterion: "1.4.33" }),
    ]);
    expect(
      [
        "One, WCAG 1.1.1",
        "Two, WCAG 2.4.13",
        "Three, WCAG 3.3.1",
        "Four, WCAG 4.1.2",
        "Five, WCAG best practice",
        "Six, WCAG 1.4.33",
      ].map(pictureOn)
    ).toEqual([
      "perceivable",
      "operable",
      "understandable",
      "robust",
      "no-criterion",
      "no-criterion",
    ]);
  });

  it("still reads the level in brackets, and words where none is known", () => {
    show([
      issue({ id: "1", component: "One", wcagCriterion: "2.4.13" }),
      issue({ id: "2", component: "Two", wcagCriterion: "label" }),
    ]);
    expect(card("One, WCAG 2.4.13").textContent).toContain("WCAG 2.4.13 (AAA)");
    expect(card("Two, WCAG label").textContent).toContain("WCAG label (level not known)");
  });

  it("gets its tick only while it is resolved", () => {
    show([
      issue({ id: "1", component: "One", status: "resolved", resolvedAt: "2026-12-05" }),
      // Opened again, it keeps the day of its last fix.
      issue({ id: "2", component: "Two", resolvedAt: "2026-12-05" }),
    ]);
    const tick = (label: string) => card(label).querySelector('[data-ink="tick"]');
    expect(tick("One, WCAG 1.4.3")).not.toBeNull();
    expect(tick("Two, WCAG 1.4.3")).toBeNull();
  });
});
