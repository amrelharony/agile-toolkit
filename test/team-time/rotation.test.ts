/**
 * Rotations: the occurrence of each cycle on its option's clock, In turn
 * against Fairest, a skip that keeps the turn, holidays skipped, a meeting
 * that started less than a day ago still listed and one nobody marked
 * counted as held, the totals and the fairness line, and the held cap.
 */

import { describe, expect, it } from "vitest";
import {
  burdenTotals,
  cycleOf,
  fairnessLine,
  nextOccurrences,
  rotationAttendees,
} from "@/lib/team-time/rotation";
import { rotationFrom, withHeld } from "@/lib/team-time/model";
import { validateRotation, type RotationOptionDraft } from "@/lib/team-time/validate";
import { TEAM_TIME_MAX, type TeamTimeRotation } from "@/lib/stores/workspace-types";
import { AT, london, newYork, person, t } from "./fixtures";

/** A: Tuesday 09:00 London (04:00 in New York). B: Tuesday 15:00 New York (20:00 in London). */
const rotation = (over: Partial<TeamTimeRotation> = {}): TeamTimeRotation => ({
  id: "r1",
  meeting: "Retro",
  minutes: 60,
  everyWeeks: 1,
  startDate: "2026-11-16",
  mode: "in-turn",
  options: [
    { id: "A", weekday: 2, time: "09:00", timeZone: "Europe/London" },
    { id: "B", weekday: 2, time: "15:00", timeZone: "America/New_York" },
  ],
  held: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const people = [london, newYork];
const FROM = t("2026-11-16T00:00:00Z");
const plan = (r: TeamTimeRotation, from = FROM, opts = {}) =>
  nextOccurrences(r, people, from, 4, opts).map((o) => `${o.date} ${o.optionId}`);

describe("occurrences", () => {
  it("puts each cycle's meeting on its option's weekday, at its time on its clock", () => {
    const [first] = nextOccurrences(rotation(), people, FROM, 1);
    expect(first).toMatchObject({
      cycle: 0,
      date: "2026-11-17",
      optionId: "A",
      start: "2026-11-17T09:00:00.000Z",
      end: "2026-11-17T10:00:00.000Z",
      burdens: { london: 0, ny: 2 },
    });
    expect(cycleOf(rotation({ everyWeeks: 2 }), "2026-11-30")).toBe(1);
  });

  it("goes round the options in turn", () => {
    expect(plan(rotation())).toEqual([
      "2026-11-17 A",
      "2026-11-24 B",
      "2026-12-01 A",
      "2026-12-08 B",
    ]);
  });

  it("picks the fairest option, the in-turn order breaking ties", () => {
    // B first (Lou early or late beats Noor at night), then a tie the turn
    // breaks (A), then whichever keeps the worst-off total lowest.
    expect(plan(rotation({ mode: "fairest" }))).toEqual([
      "2026-11-17 B",
      "2026-11-24 A",
      "2026-12-01 B",
      "2026-12-08 B",
    ]);
  });

  it("goes on after the last held meeting, with the next option", () => {
    const held = rotation({ held: [{ date: "2026-11-17", optionId: "A" }] });
    expect(plan(held)[0]).toBe("2026-11-24 B");
  });

  it("keeps the turn after a skipped meeting", () => {
    const skipped = rotation({ held: [{ date: "2026-11-17", optionId: "A", skipped: true }] });
    expect(plan(skipped)[0]).toBe("2026-11-24 A");
  });

  it("skips a team holiday, keeping the turn", () => {
    expect(plan(rotation(), FROM, { holidays: ["2026-11-24"] })).toEqual([
      "2026-11-17 A",
      "2026-12-01 B",
      "2026-12-08 A",
      "2026-12-15 B",
    ]);
  });

  it("still lists a meeting that started less than a day ago, then counts it as held", () => {
    expect(plan(rotation(), t("2026-11-17T12:00:00Z"))[0]).toBe("2026-11-17 A");
    expect(plan(rotation(), t("2026-11-18T12:00:00Z"))[0]).toBe("2026-11-24 B");
  });

  it("keeps going round when nobody marks three meetings", () => {
    expect(plan(rotation(), t("2026-12-02T12:00:00Z"))).toEqual([
      "2026-12-08 B",
      "2026-12-15 A",
      "2026-12-22 B",
      "2026-12-29 A",
    ]);
  });

  it("plans the same meetings later as it did before, in turn and fairest", () => {
    // Three meetings (Tue 17 Nov to Tue 1 Dec) are more than a day past.
    const later = t("2026-12-03T00:00:00Z");
    for (const mode of ["in-turn", "fairest"] as const) {
      const r = rotation({ mode });
      const before = nextOccurrences(r, people, FROM, 8).map((o) => `${o.date} ${o.optionId}`);
      const after = nextOccurrences(r, people, later, 5).map((o) => `${o.date} ${o.optionId}`);
      expect(after).toEqual(before.slice(3));
    }
  });

  it("still keeps the turn for a skip between meetings nobody marked", () => {
    const skipped = rotation({ held: [{ date: "2026-11-24", optionId: "B", skipped: true }] });
    expect(plan(skipped, t("2026-11-26T00:00:00Z"))[0]).toBe("2026-12-01 B");
  });

  it("counts its attendees only, everyone when it names none", () => {
    expect(rotationAttendees(rotation(), people).map((p) => p.id)).toEqual(["london", "ny"]);
    expect(rotationAttendees(rotation({ attendees: ["ny"] }), people).map((p) => p.id)).toEqual([
      "ny",
    ]);
  });
});

describe("totals", () => {
  it("adds the held and planned points per attendee, and the spread", () => {
    const r = rotation({ held: [{ date: "2026-11-10", optionId: "A" }], startDate: "2026-11-09" });
    const totals = burdenTotals(r, people, FROM, 2);
    // Held A (London 0, New York 2), then B (1, 0) and A (0, 2).
    expect(totals.totals).toEqual([
      { personId: "london", points: 1 },
      { personId: "ny", points: 4 },
    ]);
    expect(totals.total).toBe(5);
    expect(totals.spread).toBe(3);
    const names = { london: "Lou", ny: "Noor" } as Record<string, string>;
    expect(
      fairnessLine(
        totals,
        (id) => names[id],
        () => "New York"
      )
    ).toBe("Noor carries 4 of 5 late or night points. Add a time that suits New York.");
  });

  it("counts the points of past meetings nobody marked", () => {
    // A, B and A passed unmarked (Noor 2 at night on each A, Lou 1 late on B), then B planned.
    const totals = burdenTotals(rotation(), people, t("2026-12-02T12:00:00Z"), 1);
    expect(totals.totals).toEqual([
      { personId: "london", points: 2 },
      { personId: "ny", points: 4 },
    ]);
  });

  it("says when the points are shared, or when there are none", () => {
    const shared = {
      totals: [
        { personId: "a", points: 2 },
        { personId: "b", points: 2 },
      ],
      total: 4,
      spread: 0,
    };
    expect(
      fairnessLine(
        shared,
        (id) => id,
        () => ""
      )
    ).toBe("The late and night calls are shared: the most anyone carries is 2 of 4 points.");
    expect(
      fairnessLine(
        { totals: [], total: 0, spread: 0 },
        (id) => id,
        () => ""
      )
    ).toBe("Every meeting falls in everyone's working hours.");
  });
});

describe("rotationFrom", () => {
  const edit = (options: RotationOptionDraft[]) => {
    const prev = rotation({
      held: [
        { date: "2026-11-17", optionId: "A" },
        { date: "2026-11-24", optionId: "B", skipped: true },
      ],
    });
    const checked = validateRotation({ ...prev, options });
    if (!checked.ok) throw new Error(JSON.stringify(checked.errors));
    return rotationFrom(checked.values, prev, prev.id, (i) => `new${i}`, AT);
  };

  it("keeps a time's id and held meetings when it moves or is relabelled", () => {
    const next = edit([
      { label: "Americas", weekday: 2, time: "15:00", timeZone: "america/new_york" },
      { id: "B", label: "Europe", weekday: 2, time: "09:00", timeZone: "Europe/London" },
    ]);
    expect(next.options.map((o) => o.id)).toEqual(["B", "A"]);
    expect(next.held).toHaveLength(2);
  });

  it("gives a changed time a new id, so its held meetings go", () => {
    const next = edit([
      { id: "A", label: "", weekday: 3, time: "15:00", timeZone: "America/Toronto" },
      { id: "B", label: "", weekday: 2, time: "15:00", timeZone: "America/New_York" },
    ]);
    expect(next.options.map((o) => o.id)).toEqual(["new0", "B"]);
    expect(next.held).toEqual([{ date: "2026-11-24", optionId: "B", skipped: true }]);
  });
});

describe("withHeld", () => {
  it("marks a meeting held or skipped, the newest 52 kept", () => {
    const r = rotation({
      held: Array.from({ length: TEAM_TIME_MAX.held }, (_, i) => ({
        date: `2025-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`,
        optionId: "A",
      })),
    });
    const next = withHeld(r, { date: "2026-11-17", optionId: "B" }, true, AT);
    expect(next.held).toHaveLength(TEAM_TIME_MAX.held);
    expect(next.held.at(-1)).toEqual({ date: "2026-11-17", optionId: "B", skipped: true });
  });
});

// "Shared" was said whenever nobody had more than half the points, so two
// people at a far-away office could take every night call and still share.
describe("the fairness line on whole plans", () => {
  const NOBODY = "Every meeting falls in everyone's working hours.";
  const ZONES = {
    London: "Europe/London",
    "New York": "America/New_York",
    "Los Angeles": "America/Los_Angeles",
    Sydney: "Australia/Sydney",
    Bengaluru: "Asia/Kolkata",
  } as const;
  type City = keyof typeof ZONES;
  /**
   * The line for so many people in each city (P1, P2, …, in order), the next eight weekly
   * meetings on these London times. The people named in `offTuesdays` don't work on Tuesdays.
   */
  const line = (
    team: Partial<Record<City, number>>,
    times: string[],
    mode: TeamTimeRotation["mode"] = "in-turn",
    {
      startDate = "2026-11-16",
      from = FROM,
      weekday = 2,
      offTuesdays = [] as string[],
    }: { startDate?: string; from?: number; weekday?: number; offTuesdays?: string[] } = {}
  ) => {
    const everyone = (Object.entries(team) as [City, number][])
      .flatMap(([city, n]) => Array.from({ length: n }, () => city))
      .map((city, i) => ({ city, ...person({ id: `P${i + 1}`, timeZone: ZONES[city] }) }))
      .map((p) => (offTuesdays.includes(p.id) ? { ...p, workingDays: [1, 3, 4, 5] } : p));
    const r = rotation({
      mode,
      startDate,
      options: times.map((time, i) => ({
        id: `o${i}`,
        weekday,
        time,
        timeZone: "Europe/London",
      })),
    });
    return fairnessLine(
      burdenTotals(r, everyone, from),
      (id) => id,
      (id) => everyone.find((p) => p.id === id)!.city
    );
  };
  /** The line for these points; a person's place is the part of the key after the dot. */
  const pointsLine = (points: Record<string, number>) => {
    const totals = Object.entries(points).map(([personId, n]) => ({ personId, points: n }));
    const values = totals.map((x) => x.points);
    return fairnessLine(
      {
        totals,
        total: values.reduce((a, b) => a + b, 0),
        spread: Math.max(...values) - Math.min(...values),
      },
      (id) => id.split(".")[0],
      (id) => id.split(".")[1]
    );
  };

  it.each<[string, Partial<Record<City, number>>, string[], string]>([
    [
      "two in Sydney, one London time",
      { London: 4, Sydney: 2 },
      ["16:00"],
      "Your 2 people in Sydney carry all 32 late or night points; nobody else has any. Add a time that suits Sydney.",
    ],
    [
      "two in Sydney, two London times in turn",
      { London: 4, Sydney: 2 },
      ["16:00", "10:00"],
      "Your 2 people in Sydney carry all 24 late or night points; nobody else has any. Add a time that suits Sydney.",
    ],
    [
      "three in Bengaluru, half the team",
      { London: 3, Bengaluru: 3 },
      ["15:00"],
      "Your 3 people in Bengaluru carry all 24 late or night points; nobody else has any. Add a time that suits Bengaluru.",
    ],
    [
      "one in Sydney",
      { London: 4, Sydney: 1 },
      ["16:00"],
      "P5 carries 16 of 16 late or night points. Add a time that suits Sydney.",
    ],
    [
      "most of the team in Sydney: one time still suits them all",
      { London: 1, Sydney: 4 },
      ["16:00"],
      "Your 4 people in Sydney carry all 64 late or night points; nobody else has any. Add a time that suits Sydney.",
    ],
    [
      "two far-away places",
      { London: 4, Sydney: 1, "Los Angeles": 1 },
      ["10:00", "12:00"],
      "1 person in Los Angeles and 1 in Sydney carry all 28 late or night points; nobody else has any. Add a time that suits Los Angeles or Sydney.",
    ],
    [
      "most of the team, in two places: no one time suits them all",
      { London: 3, Sydney: 2, "Los Angeles": 2 },
      ["10:00"],
      "Your 3 people in London carry the fewest late or night points: 0 of 48. Add a time outside their hours that suits more of the others.",
    ],
    [
      "one attendee",
      { Sydney: 1 },
      ["16:00"],
      "P1 carries 16 of 16 late or night points. Add a time that suits Sydney.",
    ],
    ["nobody outside their hours", { London: 2 }, ["10:00"], NOBODY],
  ])("%s", (_, team, times, expected) => {
    expect(line(team, times)).toBe(expected);
  });

  it("still says shared when the calls are", () => {
    expect(line({ London: 2, Sydney: 2 }, ["08:00", "21:00"])).toBe(
      "The late and night calls are shared: the most anyone carries is 8 of 32 points."
    );
    // Four cities, the fairest of three times: 8, 7, 7 and 8 points.
    expect(
      line(
        { London: 1, "New York": 1, "Los Angeles": 1, Sydney: 1 },
        ["16:00", "22:00", "07:00"],
        "fairest"
      )
    ).toBe("The late and night calls are shared: the most anyone carries is 8 of 30 points.");
    // Taking turns, an odd number of meetings: nobody is singled out for the last one.
    expect(pointsLine({ "Lou.London": 5, "Noor.New York": 4 })).toBe(
      "The late and night calls are shared: the most anyone carries is 5 of 9 points."
    );
  });

  // The limit stayed at one night call however many meetings added up, so the
  // plan above named two people after seven months: 41, 40, 38 and 41 points.
  it("still says shared once the same even plan has run for months", () => {
    const four = { London: 1, "New York": 1, "Los Angeles": 1, Sydney: 1 };
    const times = ["16:00", "22:00", "07:00"];
    const from = t("2026-12-23T12:00:00Z");
    expect(line(four, times, "fairest", { startDate: "2026-05-19", from })).toBe(
      "The late and night calls are shared: the most anyone carries is 41 of 160 points."
    );
    expect(line(four, times, "in-turn", { startDate: "2025-12-23", from })).toBe(
      "The late and night calls are shared: the most anyone carries is 62 of 241 points."
    );
  });

  it("allows a tenth of what people carry on average once that is more than a night call", () => {
    const points = (lou: number, noor: number, eli: number) =>
      pointsLine({ "Lou.London": lou, "Noor.New York": noor, "Eli.Sydney": eli });
    // 21 points each on average: three apart is shared, four isn't.
    expect(points(22, 19, 22)).toMatch(/are shared: the most anyone carries is 22 of 63 points\.$/);
    expect(points(20, 19, 24)).toBe(
      "Eli carries 24 of 63 late or night points. Add a time that suits Sydney."
    );
    // 20 each: still one night call.
    expect(points(20, 19, 21)).toMatch(/are shared/);
    expect(points(19, 19, 22)).toBe(
      "Eli carries 22 of 60 late or night points. Add a time that suits Sydney."
    );
  });

  it("doesn't name somebody with less than an even share", () => {
    expect(
      pointsLine({ "Lou.London": 0, "Lea.London": 0, "Noor.New York": 4, "Eli.Sydney": 16 })
    ).toBe("Eli carries 16 of 20 late or night points. Add a time that suits Sydney.");
  });

  // Points for a day off read as late or night ones, and it asked for another time.
  it("says when the day is the trouble: points for a day off, and another day helps", () => {
    const team = (london: number, offTuesdays: string[]) =>
      line({ London: london }, ["10:00"], "in-turn", { offTuesdays });
    expect(team(3, ["P2", "P3"])).toBe(
      "2 of your 3 people in London carry all 32 late, night or day-off points; nobody else has any. Add a day or time that suits London."
    );
    expect(team(3, ["P2"])).toBe(
      "P2 carries 16 of 16 late, night or day-off points. Add a day or time that suits London."
    );
    expect(team(2, ["P1", "P2"])).toBe(
      "The late, night and day-off calls are shared: the most anyone carries is 16 of 32 points."
    );
    const one = [
      { personId: "Ana", points: 0 },
      { personId: "Ben", points: 2, dayOff: 2 },
    ];
    expect(
      fairnessLine(
        { totals: one, total: 2, spread: 2 },
        (id) => id,
        () => "London"
      )
    ).toBe("There are few late, night or day-off calls: the most anyone carries is 2 points.");
    // Friday afternoon in London is Saturday morning in Sydney.
    expect(line({ London: 4, Sydney: 1 }, ["16:00"], "in-turn", { weekday: 5 })).toBe(
      "P5 carries 16 of 16 late, night or day-off points. Add a day or time that suits Sydney."
    );
    expect(
      line({ London: 2, "New York": 2, Sydney: 2 }, ["15:00"], "in-turn", {
        offTuesdays: ["P3", "P4"],
      })
    ).toBe(
      "Your 2 people in London carry the fewest late, night or day-off points: 0 of 64. Add a day or time that suits more of the others."
    );
  });

  it("counts the points for a day off apart, only for whoever has some", () => {
    const partTimer = person({ id: "p", timeZone: "Europe/London", workingDays: [1, 3, 4] });
    // Tuesday 09:00 in London, 04:00 in New York: the same 2 points, for two reasons.
    const r = rotation({ options: [rotation().options[0]] });
    expect(burdenTotals(r, [london, newYork, partTimer], FROM, 2).totals).toEqual([
      { personId: "london", points: 0 },
      { personId: "ny", points: 4 },
      { personId: "p", points: 4, dayOff: 4 },
    ]);
  });

  it("calls a point or two few, never shared, while somebody has none", () => {
    expect(pointsLine({ "Lou.London": 0, "Eli.Sydney": 2, "Fay.Sydney": 2 })).toBe(
      "There are few late or night calls: the most anyone carries is 2 points."
    );
    expect(pointsLine({ "Lou.London": 0, "Eli.Sydney": 1 })).toBe(
      "There are few late or night calls: the most anyone carries is 1 point."
    );
    expect(pointsLine({ "Lou.London": 0, "Eli.Sydney": 3 })).toBe(
      "Eli carries 3 of 3 late or night points. Add a time that suits Sydney."
    );
  });

  it("counts part of a place, whatever its spelling, and the places it doesn't name", () => {
    expect(
      pointsLine({
        "a.Sydney": 9,
        "b.sydney ": 9,
        "c.Sydney": 1,
        "d.Oslo": 1,
        "e.Oslo": 1,
      })
    ).toBe(
      "2 of your 3 people in Sydney carry 18 of 21 late or night points. Add a time that suits Sydney."
    );
    expect(
      pointsLine({
        ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`l${i}.London`, 0])),
        "a.Sydney": 9,
        "b.Tokyo": 8,
        "c.Seoul": 7,
        "d.Perth": 6,
        "e.Manila": 6,
      })
    ).toBe(
      "1 person in Sydney, 1 in Tokyo, 1 in Seoul and 2 elsewhere carry all 36 late or night points; nobody else has any. Add a time that suits Sydney or Tokyo or Seoul."
    );
  });
});
