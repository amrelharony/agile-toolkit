/**
 * lib/coaching/stances.ts: the twelve stances in STANCE_IDS order (eight,
 * then the four easy to slip into), a self reading's 20 points checked,
 * shares, the misread share, the change between two readings, the newest
 * reading, and the team round's sheet (lib/coaching/stance-sheet.ts),
 * which the vote kit accepts.
 */

import { describe, expect, it } from "vitest";
import {
  MISREAD_IDS,
  STANCES,
  STANCES_CREDIT,
  changeSince,
  latestReading,
  misreadShare,
  sharesOf,
  stanceInfo,
  validateReading,
} from "@/lib/coaching/stances";
import { stanceSheet } from "@/lib/coaching/stance-sheet";
import { choiceSheetProblem } from "@/lib/realtime/vote-room/choice";
import { getToolById } from "@/lib/constants/tools";
import { STANCE_IDS, type StanceReading } from "@/lib/stores/workspace-types";

const reading = (over: Partial<StanceReading>): StanceReading => ({
  id: "stance_1",
  date: "2026-11-20",
  source: "self",
  points: {},
  createdAt: "2026-11-20T09:00:00.000Z",
  ...over,
});

describe("the stances", () => {
  it("are the eight, then the four misread ones, in STANCE_IDS order, with our meanings", () => {
    expect(STANCES.map((s) => s.id)).toEqual([...STANCE_IDS]);
    expect(MISREAD_IDS).toEqual(["note-taker", "process-police", "team-boss", "go-between"]);
    for (const s of STANCES) {
      expect(s.meaning.length).toBeGreaterThan(20);
      expect(s.misread).toBe(MISREAD_IDS.includes(s.id));
      if (s.misread) expect(getToolById(s.nudge!), s.nudge).toBeDefined();
      else expect(s.nudge).toBeUndefined();
    }
    expect(stanceInfo("team-boss").nudge).toBe("raci");
    expect(STANCES_CREDIT.url).toBe("https://www.scrum.org/resources/8-stances-scrum-master");
    expect(STANCES_CREDIT.text).toMatch(/not endorsed by Scrum\.org/);
  });
});

describe("validateReading", () => {
  it("takes whole points adding up to exactly 20, dropping zeros", () => {
    expect(validateReading({ coach: 12, facilitator: 8, mentor: 0 })).toEqual({
      ok: true,
      points: { coach: 12, facilitator: 8 },
    });
    expect(validateReading({ coach: 12 })).toEqual({
      ok: false,
      problem: "Spread all 20 points: 8 left.",
      left: 8,
    });
    expect(validateReading({ coach: 15, mentor: 10 })).toMatchObject({ ok: false, left: -5 });
    expect(validateReading({ coach: 19.5, mentor: 0.5 }).ok).toBe(false);
    expect(validateReading({ coach: 21, mentor: -1 }).ok).toBe(false);
  });
});

describe("shares, the misread share and the change", () => {
  it("turns points into shares and the misread share into a whole percent", () => {
    const r = reading({ points: { coach: 10, "note-taker": 5, "team-boss": 1, facilitator: 4 } });
    expect(sharesOf(r.points).coach).toBe(0.5);
    expect(sharesOf({}).coach).toBe(0);
    expect(misreadShare(r)).toBe(30);
    expect(misreadShare(reading({ points: {} }))).toBe(0);
    // A team reading's dot totals read the same way.
    expect(misreadShare(reading({ source: "team", points: { coach: 30, "go-between": 10 } }))).toBe(
      25
    );
  });

  it("gives the change in whole percentage points", () => {
    const before = reading({ points: { coach: 4, "note-taker": 6, facilitator: 10 } });
    const after = reading({ points: { coach: 10, "note-taker": 2, facilitator: 8 } });
    const change = changeSince(after, before);
    expect(change.coach).toBe(30);
    expect(change["note-taker"]).toBe(-20);
    expect(change.facilitator).toBe(-10);
    expect(change.mentor).toBe(0);
  });

  it("finds the newest reading of one source", () => {
    const rows = [
      reading({ id: "a", date: "2026-10-01" }),
      reading({ id: "b", date: "2026-11-01" }),
      reading({ id: "c", date: "2026-11-01", createdAt: "2026-11-01T12:00:00.000Z" }),
      reading({ id: "t", date: "2026-11-15", source: "team" }),
    ];
    expect(latestReading(rows, "self")?.id).toBe("b");
    expect(latestReading(rows, "team")?.id).toBe("t");
    expect(latestReading([], "self")).toBeNull();
  });
});

describe("stanceSheet", () => {
  it("is a dots round of 10 over the twelve stances that the vote kit accepts", () => {
    const sheet = stanceSheet();
    expect(choiceSheetProblem(sheet)).toBeNull();
    expect(sheet).toMatchObject({ id: "coaching-stances", mode: "dots", limit: 10 });
    expect(sheet.title).toBe("Where does our Scrum Master's time go?");
    expect(sheet.options.map((o) => o.id)).toEqual([...STANCE_IDS]);
    expect(sheet.options.every((o) => o.hint && o.hint.length <= 200)).toBe(true);
  });
});
