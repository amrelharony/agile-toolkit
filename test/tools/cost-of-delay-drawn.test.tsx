import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  CodBlock,
  LANE_ART,
  StartLine,
  URGENCY_ART,
  codBlock,
  startLine,
} from "@/app/(tools)/cost-of-delay/cod-art";
import { LANE_ORDER, fixedDateStart } from "@/app/(tools)/cost-of-delay/lanes";
import { COD_URGENCIES } from "@/lib/prioritization/methods/cost-of-delay";
import { rankMethodRows } from "@/lib/prioritization/rank";
import { isoDayNumber } from "@/lib/sprints/calendar";
import type { PrioritizationItem } from "@/lib/stores/workspace-types";

/** What the drawings beside a row are worked out from: its cost, its weeks and its dates. */

const TODAY = "2026-10-27";
const day = (iso: string) => isoDayNumber(iso)!;
const row = (id: string, fields: Record<string, number | string>): PrioritizationItem => ({
  id,
  framework: "cost-of-delay",
  title: id,
  fields,
  status: "scored",
  updatedAt: "2026-10-20T09:00:00.000Z",
});
const rank = (rows: PrioritizationItem[]) =>
  rankMethodRows("cost-of-delay", rows, [], { today: TODAY });

describe("Cost of Delay's drawings", () => {
  it("has a curve for every profile and every lane, no two profiles alike", () => {
    const curves = COD_URGENCIES.map((id) => URGENCY_ART[id].name);
    expect(new Set(curves).size).toBe(COD_URGENCIES.length);
    for (const id of COD_URGENCIES) expect(LANE_ART[id]).toBe(URGENCY_ART[id]);
    for (const id of LANE_ORDER) expect(LANE_ART[id]).toBeDefined();
  });

  it("draws a row as high as its cost and as wide as its weeks, against the most in the list", () => {
    const rows = rank([
      row("dear", { perWeekUsd: 40000, durationWeeks: 1, urgency: "standard" }),
      row("half", { perWeekUsd: 20000, durationWeeks: 2, urgency: "standard" }),
      row("long", { perWeekUsd: 10000, durationWeeks: 8, urgency: "standard" }),
      row("free", { perWeekUsd: 0, durationWeeks: 4, urgency: "standard" }),
      row("cheap", { perWeekUsd: 1, durationWeeks: 4, urgency: "standard" }),
      row("old", { perWeekUsd: 900000, weeksDelayed: 2 }),
    ]);
    const of = (id: string) => codBlock(rows.find((r) => r.row.id === id)!, rows);
    expect(of("dear")).toEqual({ width: 7, height: 34 });
    expect(of("half")).toEqual({ width: 14, height: 17 });
    expect(of("long")).toEqual({ width: 56, height: 8.5 });
    expect(of("free")).toEqual({ width: 28, height: 0 });
    // Too small to see at its size: a pen line, not nothing.
    expect(of("cheap")).toEqual({ width: 28, height: 1.5 });
    // Without a duration there's no block, and its cost doesn't measure the others.
    expect(of("old")).toBeNull();
    const { container } = render(<CodBlock ranked={rows[0]} rows={rows} />);
    expect(container.innerHTML).not.toMatch(/NaN|undefined/);
  });

  const line = (fixedDate: string, weeks: number, others: PrioritizationItem[] = []) => {
    const rows = rank([
      row("f", { perWeekUsd: 1000, durationWeeks: weeks, urgency: "fixed_date", fixedDate }),
      ...others,
    ]);
    const start = fixedDateStart(rows.find((r) => r.row.id === "f")!, TODAY)!;
    const { container } = render(<StartLine start={start} today={TODAY} />);
    expect(container.innerHTML).not.toMatch(/NaN|undefined/);
    return { start, ...startLine(start, TODAY)! };
  };
  const at = (marks: ReturnType<typeof line>["marks"], kind: string) =>
    marks.flatMap((m) => ("at" in m && m.kind === kind ? [m.at] : []));
  const spans = (marks: ReturnType<typeof line>["marks"]) =>
    marks.flatMap((m) => ("from" in m ? [[m.from, m.to]] : []));

  it("puts the work between its last day to start and the date", () => {
    const l = line("2026-12-01", 4);
    expect(l.start.startBy).toBe("2026-11-03");
    expect([l.min, l.max]).toEqual([day(TODAY), day("2026-12-01")]);
    expect(at(l.marks, "now")).toEqual([day(TODAY)]);
    expect(at(l.marks, "gate")).toEqual([day("2026-11-03")]);
    expect(at(l.marks, "flag")).toEqual([day("2026-12-01")]);
    expect(spans(l.marks)).toEqual([[day("2026-11-03"), day("2026-12-01")]]);
  });

  it("runs late work past the flag, from today", () => {
    const l = line("2026-11-10", 4);
    expect(l.start.late).toBe(true);
    // It had to start on 13 October; four weeks from today is 24 November.
    expect(at(l.marks, "gate")).toEqual([day("2026-10-13")]);
    expect(spans(l.marks)).toEqual([
      [day(TODAY), day("2026-11-10")],
      [day("2026-11-10"), day("2026-11-24")],
    ]);
    expect([l.min, l.max]).toEqual([day("2026-10-13"), day("2026-11-24")]);
  });

  it("leaves the flag behind once the date has gone by", () => {
    const l = line("2026-10-20", 1);
    expect(l.start.missed).toBe(true);
    expect(at(l.marks, "gate")).toEqual([]);
    expect(at(l.marks, "flag")).toEqual([day("2026-10-20")]);
    expect(spans(l.marks)).toEqual([[day(TODAY), day("2026-11-03")]]);
    expect([l.min, l.max]).toEqual([day("2026-10-20"), day("2026-11-03")]);
  });

  it("starts the work where the queue gets to it when that is too late", () => {
    const urgent = row("now", { perWeekUsd: 90000, durationWeeks: 3, urgency: "expedite" });
    const l = line("2026-11-24", 2, [urgent]);
    // Three weeks of the urgent work first, then its own two: a week past the date.
    expect([l.start.doneOn, l.start.daysLate]).toEqual(["2026-12-01", 7]);
    expect(spans(l.marks)).toEqual([
      [day("2026-11-17"), day("2026-11-24")],
      [day("2026-11-24"), day("2026-12-01")],
    ]);
  });
});
