/**
 * What the Mood Tracker draws from the check-ins: a face per answer of a pulse,
 * the shares of a big one, and what each cell of the heatmap holds.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { MoodEntry, MoodPulse } from "@/lib/stores/workspace-types";
import { MoodHeatmap, startsWeek } from "@/app/(tools)/mood-tracker/heatmap";
import { FACES_MAX, PulseList, answerFaces } from "@/app/(tools)/mood-tracker/pulses";

afterEach(cleanup);

type Counts = MoodPulse["counts"];
const counts = (a: number, b: number, c: number, d: number, e: number): Counts => ({
  1: a,
  2: b,
  3: c,
  4: d,
  5: e,
});

describe("a pulse's faces", () => {
  it("has one for each answer, lowest first", () => {
    expect(answerFaces(counts(1, 0, 2, 0, 1))).toEqual([1, 3, 3, 5]);
    expect(answerFaces(counts(0, 0, 0, 0, 0))).toEqual([]);
  });

  it("shows twelve one by one, and not a thirteenth", () => {
    expect(answerFaces(counts(0, 0, FACES_MAX, 0, 0))).toHaveLength(FACES_MAX);
    expect(answerFaces(counts(0, 0, FACES_MAX, 1, 0))).toEqual([]);
    expect(answerFaces(counts(0, 0, 0, 0, 1_000_000))).toEqual([]);
  });

  const shown = (c: Counts) => {
    const pulse: MoodPulse = {
      id: "p",
      date: "2026-12-14",
      counts: c,
      source: "room",
      createdAt: "2026-12-14T09:00:00.000Z",
    };
    const { container } = render(
      <TooltipProvider>
        <PulseList pulses={[pulse]} readOnly={false} onRemove={() => {}} />
      </TooltipProvider>
    );
    return {
      faces: Array.from(container.querySelectorAll("[data-coat]"), (x) =>
        Number(x.getAttribute("data-coat"))
      ),
      shares: Array.from(
        container.querySelectorAll<HTMLElement>(".meter-fill"),
        (x) => x.style.width
      ),
    };
  };

  it("draws the faces of a small one, and the exact shares of a big one", () => {
    expect(shown(counts(1, 0, 0, 2, 0))).toEqual({ faces: [1, 4, 4], shares: [] });
    cleanup();
    expect(shown(counts(5, 0, 10, 0, 5))).toEqual({
      faces: [1, 3, 5],
      shares: ["25%", "50%", "25%"],
    });
    // The counts stay in words for whoever doesn't see the faces.
    expect(screen.getByText("5 Rough, 0 Low, 10 Neutral, 0 Good, 5 Great")).toBeInTheDocument();
  });
});

describe("the heatmap", () => {
  it("rules a line before each Monday but the first day shown", () => {
    expect(["2026-12-14", "2026-12-20", "2026-12-21"].map(startsWeek)).toEqual([true, false, true]);
    const { container } = render(
      <MoodHeatmap
        members={[{ id: "a", name: "Ana" }]}
        entries={[]}
        days={["2026-12-14", "2026-12-20", "2026-12-21", "2026-12-22"]}
        readOnly={false}
        onPick={() => {}}
      />
    );
    const rules = container.querySelectorAll<HTMLElement>("[data-week]");
    expect(Array.from(rules, (r) => r.dataset.week)).toEqual(["2026-12-21"]);
    // The first column has the names, so the third day stands in the fourth.
    expect(rules[0].style.gridColumnStart).toBe("4");
  });

  it("puts the day's face in its cell, and none where nobody picked one", () => {
    const entry = (date: string, score: MoodEntry["score"], more?: Partial<MoodEntry>) => ({
      id: date,
      memberId: "a",
      date,
      score,
      ...more,
    });
    render(
      <MoodHeatmap
        members={[{ id: "a", name: "Ana" }]}
        entries={[
          entry("2026-12-15", 5),
          entry("2026-12-16", 3, { isPlaceholder: true, note: "Later" }),
        ]}
        days={["2026-12-15", "2026-12-16", "2026-12-17"]}
        readOnly={false}
        onPick={() => {}}
      />
    );
    const face = (name: RegExp) =>
      screen.getByRole("button", { name }).querySelector("svg")?.getAttribute("data-mood") ?? null;
    expect(face(/15 Dec: Great/)).toBe("5");
    expect(face(/16 Dec: note only/)).toBeNull();
    expect(face(/17 Dec: no check-in/)).toBeNull();
  });
});
