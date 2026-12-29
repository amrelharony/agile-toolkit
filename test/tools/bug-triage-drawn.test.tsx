import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AllBugs } from "@/app/(tools)/bug-triage/all-bugs";
import { PlaceSketch, SWARM_MAX, squareAt } from "@/app/(tools)/bug-triage/bug-art";
import { BugGrid } from "@/app/(tools)/bug-triage/bug-grid";
import { gridCounts } from "@/lib/bug-triage/model";
import type { BugReport } from "@/lib/stores/workspace-types";

/** What Bug Triage draws from the bugs: a mark each, the suggested square, the age tube. */

describe("the grid's bugs", () => {
  it.each([
    [0, 0],
    [1, 1],
    [4, 4],
    [50, SWARM_MAX],
  ])("draws %i open bugs as %i, and writes the number", (count, drawn) => {
    const counts = gridCounts([]);
    counts.major.next = count;
    render(<BugGrid counts={counts} selected={null} onSelect={vi.fn()} />);
    const cell = screen.getByRole("button", { name: /^Major × Next/ });
    expect(cell).toHaveTextContent(String(count));
    expect(cell.querySelectorAll("[data-swarm] svg")).toHaveLength(drawn);
  });
});

describe("the suggested place", () => {
  it("paints the square the sentence names, by row and column", () => {
    const first = squareAt({ severity: "critical", priority: "now" });
    const last = squareAt({ severity: "cosmetic", priority: "someday" });
    const minorLater = squareAt({ severity: "minor", priority: "later" });
    expect(last.x - first.x).toBe(3 * 12.5);
    expect(last.y - first.y).toBe(3 * 12.5);
    expect(minorLater).toEqual({ x: first.x + 25, y: first.y + 25 });
  });

  it("outlines the picked square only once it is another one", () => {
    const place = { severity: "minor", priority: "later" } as const;
    const { container, rerender } = render(<PlaceSketch suggested={place} picked={place} />);
    expect(container.querySelector("[data-picked]")).toBeNull();
    rerender(<PlaceSketch suggested={place} picked={{ ...place, priority: "now" }} />);
    expect(container.querySelector("svg")).toHaveAttribute("data-picked", "minor:now");
  });
});

describe("the age tube", () => {
  const TODAY = "2026-06-20";
  const bug = (over: Partial<BugReport>): BugReport => ({
    id: "bug_a",
    title: "The receipt shows the wrong currency",
    status: "triaged",
    severity: "major",
    priority: "next",
    createdAt: `${TODAY}T12:00:00.000Z`,
    updatedAt: `${TODAY}T12:00:00.000Z`,
    ...over,
  });
  const slices = { stories: [], interrupts: [] };
  /** The tube in the table (the phone's cards draw the same). */
  const tube = (over: Partial<BugReport>) => {
    const { container, unmount } = render(
      <AllBugs bugs={[bug(over)]} slices={slices} today={TODAY} onOpen={vi.fn()} />
    );
    const fill = container.querySelector<HTMLElement>("table .meter-fill");
    const seen = fill && {
      width: fill.style.width,
      over: fill.closest("[data-over]") !== null,
    };
    unmount();
    return seen;
  };

  it.each([
    ["logged today", "2026-06-20T12:00:00.000Z", { width: "0%", over: false }],
    ["half way to its fix-by day", "2026-06-13T12:00:00.000Z", { width: "50%", over: false }],
    ["on its fix-by day", "2026-06-06T12:00:00.000Z", { width: "100%", over: false }],
    ["past it", "2026-05-01T12:00:00.000Z", { width: "100%", over: true }],
  ])("is filled by the share of its days gone: %s", (_, createdAt, seen) => {
    expect(tube({ createdAt })).toEqual(seen);
  });

  it("is left out where there is no target", () => {
    expect(tube({ severity: "cosmetic" })).toBeNull();
    expect(tube({ status: "new", severity: undefined, priority: undefined })).toBeNull();
    expect(tube({ status: "closed", closeReason: "fixed" })).toBeNull();
  });
});
