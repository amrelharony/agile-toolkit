/**
 * lib/coaching/stances.ts, the Stances tab's helpers (P3.2's stances
 * chain): whole percents, the reading before the latest, the readings a
 * comparison reads (the example's only while none is real), the top stances,
 * the nudge's threshold, and a team round's totals turned into points
 * (only the twelve stances, each once, whole numbers the reader keeps, at
 * least one dot).
 */

import { describe, expect, it } from "vitest";
import {
  MISREAD_NUDGE_ABOVE,
  STANCE_SHEET_ID,
  TEAM_READING_MAX,
  comparedReadings,
  needsNudge,
  percentsOf,
  readingBefore,
  teamPointsFrom,
  topStances,
} from "@/lib/coaching/stances";
import { stanceSheet } from "@/lib/coaching/stance-sheet";
import { readStanceReadings } from "@/lib/coaching/rows";
import { STANCE_IDS, type StanceReading } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

const reading = (over: Partial<StanceReading>): StanceReading => ({
  id: "stance_1",
  date: "2026-11-20",
  source: "self",
  points: {},
  createdAt: "2026-11-20T09:00:00.000Z",
  ...over,
});

describe("percentsOf and topStances", () => {
  it("gives each stance's whole percent, all 0 with no points", () => {
    const p = percentsOf({ coach: 10, facilitator: 7, mentor: 3 });
    expect(p).toMatchObject({ coach: 50, facilitator: 35, mentor: 15, teacher: 0 });
    expect(Object.keys(p)).toEqual([...STANCE_IDS]);
    expect(Object.values(percentsOf({})).every((n) => n === 0)).toBe(true);
  });

  it("lists the stances with the most points, ties in the stances' order, none with 0", () => {
    expect(topStances({ coach: 4, facilitator: 8, mentor: 8 })).toEqual(["facilitator", "mentor"]);
    expect(topStances({ "go-between": 2, coach: 2 }, 3)).toEqual(["coach", "go-between"]);
    expect(topStances({ coach: 20 })).toEqual(["coach"]);
    expect(topStances({})).toEqual([]);
  });
});

describe("readingBefore", () => {
  it("finds the same source's reading before the latest, by day then by when it was made", () => {
    const rows = [
      reading({ id: "a", date: "2026-10-01" }),
      reading({ id: "b", date: "2026-11-01", createdAt: "2026-11-01T08:00:00.000Z" }),
      reading({ id: "c", date: "2026-11-01", createdAt: "2026-11-01T12:00:00.000Z" }),
      reading({ id: "t", date: "2026-11-02", source: "team" }),
      reading({ id: "later", date: "2026-12-01" }),
    ];
    const c = rows.find((r) => r.id === "c")!;
    expect(readingBefore(rows, c)?.id).toBe("b");
    expect(readingBefore(rows, rows[0])).toBeNull();
    expect(readingBefore(rows, rows[3])).toBeNull();
  });
});

describe("comparedReadings", () => {
  it("keeps only the person's own readings once there is one, else the example's", () => {
    const exSelf = reading({ id: exampleId("stances-latest") });
    const exTeam = reading({ id: exampleId("stances-team"), source: "team" });
    const exampleOnly = [exSelf, exTeam];
    expect(comparedReadings(exampleOnly)).toEqual(exampleOnly);
    // A real reading of either side: the example's leave the comparison.
    const mine = reading({ id: "stance_mine", date: "2026-11-30" });
    expect(comparedReadings([...exampleOnly, mine])).toEqual([mine]);
    const ours = reading({ id: "stance_team", source: "team" });
    expect(comparedReadings([ours, ...exampleOnly])).toEqual([ours]);
    expect(comparedReadings([])).toEqual([]);
  });
});

describe("the nudge", () => {
  it("comes when the stances easy to slip into take more than 25%", () => {
    expect(MISREAD_NUDGE_ABOVE).toBe(25);
    expect(needsNudge(reading({ points: { coach: 15, "note-taker": 5 } }))).toBe(false);
    expect(needsNudge(reading({ points: { coach: 14, "note-taker": 6 } }))).toBe(true);
  });
});

describe("teamPointsFrom", () => {
  const options = (totals: Record<string, number>) =>
    Object.entries(totals).map(([id, total]) => ({ id, total }));

  it("keeps each stance's dots, leaving out the stances with none", () => {
    expect(teamPointsFrom(options({ coach: 6, facilitator: 0, "go-between": 2 }))).toEqual({
      coach: 6,
      "go-between": 2,
    });
  });

  it("refuses an option that isn't a stance, a stance twice, a bad total and no dots at all", () => {
    expect(teamPointsFrom(options({ coach: 2, lunch: 1 }))).toBeNull();
    expect(
      teamPointsFrom([
        { id: "coach", total: 1 },
        { id: "coach", total: 2 },
      ])
    ).toBeNull();
    expect(teamPointsFrom(options({ coach: 1.5 }))).toBeNull();
    expect(teamPointsFrom(options({ coach: -1 }))).toBeNull();
    expect(teamPointsFrom(options({ coach: TEAM_READING_MAX + 1 }))).toBeNull();
    expect(teamPointsFrom(options({ coach: 0, mentor: 0 }))).toBeNull();
  });

  it("makes points the rows reader keeps as they are", () => {
    const points = teamPointsFrom(options({ coach: TEAM_READING_MAX, mentor: 3 }))!;
    const [read] = readStanceReadings([reading({ source: "team", points, answers: 20 })]);
    expect(read.points).toEqual(points);
  });

  it("matches the round's sheet id", () => {
    expect(stanceSheet().id).toBe(STANCE_SHEET_ID);
  });
});
