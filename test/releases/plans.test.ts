/**
 * lib/releases/plans: the days a release was planned for. The on-time rate
 * read only the last one typed, so a release moved until it shipped was
 * always on time, and nothing said its date had moved.
 */

import { describe, expect, it } from "vitest";
import type { Release } from "@/lib/stores/workspace-types";
import { applyRelease, newRelease } from "@/app/(tools)/release-readiness/form";
import { movedText } from "@/app/(tools)/release-readiness/text";
import {
  firstDateText,
  overallVerdict,
  releaseVerdict,
} from "@/app/(tools)/release-readiness/verdict";
import { reopenRelease, rollBackRelease, shipRelease } from "@/lib/releases/auto-gates";
import { releaseStats, shipEvents } from "@/lib/releases/model";
import { planMoves } from "@/lib/releases/plans";

const add = (name: string, plannedDate: string, today: string) =>
  newRelease({ name, plannedDate }, name, today);
const move = (r: Release, plannedDate: string, today: string) =>
  applyRelease(r, { name: r.name, plannedDate }, today);
const ship = (r: Release, day: string) => shipRelease(r, undefined, {}, day);
const statsOf = (...releases: Release[]) =>
  releaseStats({ id: "releaseReadiness:current", releases });

/** Planned for 1 Dec, moved a week three times, out on 22 Dec. */
const slipped = (name: string) => {
  let r = add(name, "2026-12-01", "2026-11-02");
  r = move(r, "2026-12-08", "2026-11-30");
  r = move(r, "2026-12-15", "2026-12-07");
  r = move(r, "2026-12-22", "2026-12-14");
  return ship(r, "2026-12-22");
};

describe("four releases, each moved three times", () => {
  const stats = statsOf(slipped("a"), slipped("b"), slipped("c"), slipped("d"));

  it("are on time by their last date and three weeks late by their first", () => {
    expect(stats).toMatchObject({
      shipped: 4,
      onTime: 4,
      pct: 100,
      moved: 4,
      onTimeFirst: 0,
      avgDaysPastFirst: 21,
    });
  });

  it("say both", () => {
    // It said "4 of 4 ships were on time; ...", and 100% in green, and no more.
    expect(overallVerdict({ releases: [slipped("a")], stats, labelOf: (id) => id })).toMatch(
      /^4 of 4 ships were on time; none was rolled back; .*\. The date moved on all 4: by the first one planned, 0 of 4 were on time, 21 days late on average\.$/
    );
    expect(releaseVerdict(slipped("v1"), [], "2026-12-23")).toBe(
      "v1 shipped 22 Dec (on time, 21 days after the first date planned)."
    );
    expect(movedText(slipped("v1"))).toBe("first 1 Dec, moved 3 times");
  });
});

describe("a planned date that changes", () => {
  it("isn't a move on the day it was set, nor when it goes back", () => {
    let r = add("v1", "2026-12-01", "2026-11-02");
    r = move(r, "2026-12-10", "2026-11-02");
    expect(planMoves(r)).toEqual({ first: "2026-12-10", moves: 0, after: 0 });
    r = move(r, "2026-12-17", "2026-11-09");
    expect(planMoves(r)).toEqual({ first: "2026-12-10", moves: 1, after: 0 });
    // The same day, back to what it was: no move is left.
    r = move(r, "2026-12-10", "2026-11-09");
    expect(planMoves(r)).toEqual({ first: "2026-12-10", moves: 0, after: 0 });
    expect(movedText(r)).toBeNull();
  });

  it("isn't touched by an edit of the name or the description", () => {
    const r = add("v1", "2026-12-01", "2026-11-02");
    const renamed = applyRelease(
      r,
      { name: "v1.0", plannedDate: "2026-12-01", description: "Scope" },
      "2026-11-20"
    );
    expect(renamed.plans).toEqual(r.plans);
  });

  it("is said to have moved after the release went out", () => {
    // Late by 21 days, then its planned date was moved to the day it shipped.
    const late = ship(add("v1", "2026-12-01", "2026-11-02"), "2026-12-22");
    expect(statsOf(late)).toMatchObject({ onTime: 0, moved: 0, onTimeFirst: 0 });
    const edited = move(late, "2026-12-22", "2026-12-23");
    expect(statsOf(edited)).toMatchObject({ onTime: 1, moved: 1, onTimeFirst: 0 });
    expect(movedText(edited)).toBe("first 1 Dec, moved once, after it went out");
  });

  it("is a correction on a release logged after it went out", () => {
    const logged = ship(add("v1", "2026-12-01", "2026-12-20"), "2026-12-10");
    expect(statsOf(move(logged, "2026-12-10", "2026-12-21"))).toMatchObject({
      onTime: 1,
      onTimeFirst: 1,
      moved: 0,
    });
  });
});

describe("a release from before plans were kept", () => {
  const old: Release = {
    id: "old",
    name: "old",
    plannedDate: "2026-12-01",
    status: "planning",
    gates: {},
  };

  it("counts as it did, its earlier dates not guessed", () => {
    expect(planMoves(old)).toEqual({ first: "2026-12-01", moves: 0, after: 0 });
    expect(statsOf(ship(old, "2026-12-01"))).toMatchObject({ onTime: 1, onTimeFirst: 1, moved: 0 });
  });

  it("starts from the date it has at its next move", () => {
    const moved = move(old, "2026-12-08", "2026-12-02");
    expect(moved.plans).toEqual([{ date: "2026-12-01" }, { date: "2026-12-08", on: "2026-12-02" }]);
    expect(planMoves(moved)).toEqual({ first: "2026-12-01", moves: 1, after: 0 });
  });

  it("counts a date another writer changed without the log", () => {
    const r = { ...add("v1", "2026-12-01", "2026-11-02"), plannedDate: "2026-12-09" };
    expect(planMoves(r)).toEqual({ first: "2026-12-01", moves: 1, after: 0 });
  });
});

describe("a reopened release", () => {
  it("keeps each ship's own dates, and starts its next plan afresh", () => {
    const first = ship(
      move(add("v1", "2026-12-01", "2026-11-02"), "2026-12-04", "2026-11-28"),
      "2026-12-05"
    );
    const again = move(
      reopenRelease(rollBackRelease(first, "2026-12-06")),
      "2026-12-12",
      "2026-12-07"
    );
    expect(planMoves(again)).toEqual({ first: "2026-12-12", moves: 0, after: 0 });
    const events = shipEvents({
      id: "releaseReadiness:current",
      releases: [ship(again, "2026-12-11")],
    });
    expect(events.map((e) => [e.firstPlannedDate, e.plannedDate, e.moves])).toEqual([
      ["2026-12-01", "2026-12-04", 1],
      ["2026-12-12", "2026-12-12", 0],
    ]);
  });
});

describe("the sentence for the first date", () => {
  const text = (moved: number, onTimeFirst: number, days: number | null, shipped = 5) =>
    firstDateText({ shipped, moved, onTimeFirst, avgDaysPastFirst: days });

  it("fits how many moved and how many were late", () => {
    expect(text(0, 5, null)).toBe("");
    expect(text(2, 5, null)).toBe(
      "The date moved on 2 of them: by the first one planned, 5 of 5 were on time."
    );
    expect(text(2, 4, 1)).toBe(
      "The date moved on 2 of them: by the first one planned, 4 of 5 were on time; the other one was 1 day late."
    );
    expect(text(2, 3, 7.25)).toBe(
      "The date moved on 2 of them: by the first one planned, 3 of 5 were on time; the other 2 were 7.3 days late on average."
    );
  });
});
