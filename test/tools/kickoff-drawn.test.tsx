/**
 * Kickoff's pictures say what its data says: a trade-off's knob stands at its
 * rank, a worry's dot at its two ratings, and the sheet's parts leave no hole
 * whatever the format. Every format and every section has its drawing.
 */

import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { acrossTheSheet } from "@/app/(tools)/kickoff/kickoff-view";
import { WorryGrid } from "@/app/(tools)/kickoff/section";
import { knobAt } from "@/app/(tools)/kickoff/sliders";
import { FORMAT_ART, sectionArt } from "@/lib/ink/drawings/options/kickoff";
import { KICKOFF_FORMAT_LIST } from "@/lib/kickoff/formats";
import { isHighLevel, riskLevelOf } from "@/lib/risks/model";

it("has a drawing for every format and every section", () => {
  const without = KICKOFF_FORMAT_LIST.flatMap((f) => [
    ...(FORMAT_ART[f.id] ? [] : [f.id]),
    ...f.sections.filter((d) => !sectionArt(f.id, d.id)).map((d) => `${f.id}:${d.id}`),
  ]);
  expect(without).toEqual([]);
});

describe("a trade-off's knob", () => {
  it("stands at its rank, evenly from the firm end to the end that gives", () => {
    const four = [1, 2, 3, 4].map((rank) => knobAt(rank, 4));
    const step = four[1] - four[0];
    expect(step).toBeGreaterThan(0);
    expect(four[2] - four[1]).toBeCloseTo(step);
    expect(four[3] - four[2]).toBeCloseTo(step);
    // The ends are the same whatever the length of the list.
    expect(knobAt(1, 8)).toBe(four[0]);
    expect(knobAt(8, 8)).toBeCloseTo(four[3]);
  });

  it("stays on the track with one trade-off alone", () => {
    expect(knobAt(1, 1)).toBe(knobAt(1, 4));
  });
});

describe("a worry's grid", () => {
  const dots = (likelihood?: number, impact?: number) => {
    const { container, unmount } = render(
      <WorryGrid {...(likelihood ? { likelihood } : {})} {...(impact ? { impact } : {})} />
    );
    const cells = Array.from(container.querySelectorAll(".grid > span"));
    const at = cells.flatMap((c, i) => (c.hasAttribute("data-at") ? [i] : []));
    unmount();
    return { count: cells.length, at };
  };

  it("puts one dot where likely and bad meet, bad going up", () => {
    expect(dots(1, 1)).toEqual({ count: 25, at: [20] });
    expect(dots(5, 5)).toEqual({ count: 25, at: [4] });
    expect(dots(4, 5)).toEqual({ count: 25, at: [3] });
  });

  it("is coloured as the Risk Register reads the two ratings", () => {
    const { container } = render(<WorryGrid />);
    const cells = Array.from(container.querySelectorAll(".grid > span"));
    const tone = (likely: number, bad: number) =>
      /bg-(danger|warning|sub)/.exec(cells[(5 - bad) * 5 + likely - 1].className)?.[1];
    for (let likely = 1; likely <= 5; likely++)
      for (let bad = 1; bad <= 5; bad++) {
        const level = riskLevelOf({ probability: likely, impact: bad });
        const want = isHighLevel(level) ? "danger" : level === "medium" ? "warning" : "sub";
        expect(`${likely} by ${bad}: ${tone(likely, bad)}`).toBe(`${likely} by ${bad}: ${want}`);
      }
  });

  it("waits for both ratings", () => {
    expect(dots(3).at).toEqual([]);
    expect(dots(undefined, 3).at).toEqual([]);
    expect(dots().at).toEqual([]);
  });
});

it("fills the sheet's two columns, whatever the format", () => {
  for (const f of KICKOFF_FORMAT_LIST) {
    let column = 0;
    acrossTheSheet(f.sections).forEach((wide, i) => {
      if (wide) expect(`${f.id} ${i} at column ${column}`).toBe(`${f.id} ${i} at column 0`);
      else column = 1 - column;
    });
    expect(`${f.id} ends at column ${column}`).toBe(`${f.id} ends at column 0`);
  }
});
