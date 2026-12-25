import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { PrioritizationItem } from "@/lib/stores/workspace-types";
import { FeatureRow } from "@/app/(tools)/kano-model/rows";
import { featureView, kanoRows, tieText } from "@/app/(tools)/kano-model/model";

/**
 * Audit V3 T103: a survey whose top two classes have the same count gets
 * its category from the documented tie rule (M, O, A, I, R, Q). The export
 * and the AI prompt show every class count, but the row showed only the
 * winning chip: now it says what it tied with, and how many answers each.
 */

afterEach(() => cleanup());

const counts = (A: number, O: number, M: number, I: number, R = 0, Q = 0) => ({
  kanoA: A,
  kanoO: O,
  kanoM: M,
  kanoI: I,
  kanoR: R,
  kanoQ: Q,
  kanoN: A + O + M + I + R + Q,
  kanoSource: "counts",
});

const view = (fields: Record<string, number | string>) => {
  const row: PrioritizationItem = {
    id: "f1",
    framework: "kano",
    title: "Survey",
    fields,
    status: "scored",
    updatedAt: "2026-12-01T09:00:00.000Z",
  };
  return featureView(kanoRows([row])[0]);
};

const renderRow = (fields: Record<string, number | string>) =>
  render(
    <TooltipProvider>
      <FeatureRow feature={view(fields)} onEdit={() => {}} onRemove={() => {}} />
    </TooltipProvider>
  );

describe("a link as a feature's title", () => {
  it("wraps instead of widening a phone", () => {
    // The inline-flex line took the width of its longest word, whatever its
    // text may do: 978 px on a 360 px screen.
    renderRow(counts(2, 2, 1, 1));
    expect(screen.getByText("Survey").parentElement).toHaveClass("max-w-full");
  });
});

describe("Kano row names a tie the rule broke", () => {
  it("says Performance tied with Attractive at 2 answers each", () => {
    const f = view(counts(2, 2, 1, 1));
    expect(f.category).toBe("performance");
    expect(f.tiedWith).toEqual(["attractive"]);
    renderRow(counts(2, 2, 1, 1));
    expect(screen.getByText("Performance")).toBeInTheDocument();
    expect(screen.getByText("Tied with Attractive (2 answers each)")).toBeInTheDocument();
  });

  it("names every category in the tie, and says nothing without one", () => {
    expect(tieText(view(counts(1, 1, 1, 0)))).toBe(
      "Tied with Performance and Attractive (1 answer each)"
    );
    expect(view(counts(3, 2, 1, 0)).tiedWith).toEqual([]);
    renderRow(counts(3, 2, 1, 0));
    expect(screen.getByText("Attractive")).toBeInTheDocument();
    expect(screen.queryByText(/Tied with/)).not.toBeInTheDocument();
  });

  it("says nothing for one person's answer pair or under 3 answers", () => {
    const pair = view({ functional: "like", dysfunctional: "dislike" });
    expect(pair.category).toBe("performance");
    expect(pair.tiedWith).toEqual([]);
    expect(view(counts(1, 1, 0, 0)).tiedWith).toEqual([]);
  });
});
