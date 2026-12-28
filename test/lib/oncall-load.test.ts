import { describe, expect, it } from "vitest";
import {
  loadOf,
  rotaLoad,
  teamWeeks,
  teamWeeksText,
  unclearText,
  type LoadShift,
} from "@/lib/oncall/load";
import { generateOncallRosterPrompts } from "@/lib/ai-prompts/oncall-roster";
import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";

/**
 * On-Call Roster: every rate is over the days served, a person's and the
 * team's over those of the last 12 weeks. A planned shift is in no rate, and
 * amber or red needs three pages.
 */

const TODAY = "2026-12-20"; // a Sunday
const day = (offset: number) => isoFromDayNumber(isoDayNumber(TODAY)! + offset);

/** Week-long shifts, back to back, from `first` weeks before today's week. */
const weeks = (from: number, to: number, person: (w: number) => string): LoadShift[] =>
  Array.from({ length: to - from }, (_, i) => {
    const w = from + i;
    return { id: `w${w}`, person: person(w), startDate: day(w * 7 + 1), endDate: day(w * 7 + 7) };
  });
const pagesFor = (counts: Record<string, number>) =>
  Object.entries(counts).flatMap(([shiftId, n]) => Array.from({ length: n }, () => ({ shiftId })));
const byName = (load: ReturnType<typeof rotaLoad>, person: string) =>
  load.people.find((p) => p.person === person)!;

describe("planned shifts", () => {
  it("change no rate and no colour, however many there are", () => {
    // One week done by Ana with 7 pages. With 26 more weeks in the plan, the
    // tile read 0.3 a shift and Ana 2.45 a week, in green.
    const done = weeks(-1, 0, () => "Ana");
    const pages = pagesFor({ "w-1": 7 });
    for (const planned of [0, 12, 26]) {
      const load = rotaLoad(
        [...done, ...weeks(0, planned, (w) => (w % 2 ? "Ben" : "Ana"))],
        pages,
        TODAY
      );
      expect(load.team).toEqual({
        pages: 7,
        days: 7,
        recentPages: 7,
        recentDays: 7,
        per7Days: 7,
        band: "risk",
      });
      expect(byName(load, "Ana")).toMatchObject({ shifts: 1, days: 7, per7Days: 7, band: "risk" });
      expect(load.planned).toBe(planned);
    }
  });

  it("leave eight weeks of history as they were", () => {
    const done = weeks(-8, 0, (w) => (w % 2 ? "Ben" : "Ana"));
    const pages = pagesFor(Object.fromEntries(done.map((s) => [s.id, s.person === "Ana" ? 6 : 2])));
    const load = rotaLoad([...done, ...weeks(0, 26, (w) => (w % 2 ? "Ben" : "Ana"))], pages, TODAY);
    expect(load.team).toMatchObject({ per7Days: 4, band: "heavy" });
    expect(byName(load, "Ana")).toMatchObject({ per7Days: 6, band: "risk", planned: 13 });
    expect(byName(load, "Ben")).toMatchObject({ per7Days: 2, band: "light", planned: 13 });
  });

  it("list a person who has only planned shifts, last and without a rate", () => {
    const load = rotaLoad([...weeks(0, 1, () => "Cleo"), ...weeks(-1, 0, () => "Ana")], [], TODAY);
    expect(load.people.map((p) => p.person)).toEqual(["Ana", "Cleo"]);
    expect(byName(load, "Cleo")).toMatchObject({
      shifts: 0,
      planned: 1,
      per7Days: null,
      band: null,
    });
  });

  it("count from the day they start", () => {
    const shift = { id: "a", person: "Ana", startDate: TODAY, endDate: day(6) };
    expect(rotaLoad([shift], [], TODAY).byShift.a).toMatchObject({ started: true, days: 1 });
    expect(rotaLoad([shift], [], day(-1)).byShift.a).toMatchObject({ started: false, band: null });
    expect(rotaLoad([shift], [], day(30)).byShift.a.days).toBe(7);
  });
});

describe("the bands", () => {
  it("give no amber or red on one or two pages", () => {
    // Was "7.0 / 7 days" in red for one page on a shift's first day.
    expect(loadOf(1, 1).band).toBe("unclear");
    expect(unclearText(loadOf(1, 1))).toBe("1 page in 1 day, too few to judge");
    expect(loadOf(2, 3).band).toBe("unclear");
    expect(loadOf(2, 7).band).toBe("light");
    expect(loadOf(0, 1).band).toBe("light");
  });

  it("still catch a bad start", () => {
    expect(loadOf(3, 3).band).toBe("risk");
    expect(loadOf(4, 1)).toMatchObject({ per7Days: 28, band: "risk" });
    expect(loadOf(4, 14)).toMatchObject({ per7Days: 2, band: "light" });
    expect(loadOf(3, 7).band).toBe("heavy");
    expect(loadOf(5, 7).band).toBe("heavy");
    expect(loadOf(6, 7).band).toBe("risk");
  });
});

describe("days on call", () => {
  it("count a hand-over day once for one person", () => {
    const shifts = [
      { id: "a", person: "Ana", startDate: day(-14), endDate: day(-7) },
      { id: "b", person: "Ana", startDate: day(-7), endDate: day(-1) },
      { id: "c", person: "Ben", startDate: day(-14), endDate: day(-1) },
    ];
    const load = rotaLoad(shifts, pagesFor({ a: 2, b: 2, c: 10 }), TODAY);
    expect(byName(load, "Ana").days).toBe(14);
    // Two people on call the whole time: 14 pages in 28 days of duty, and
    // 7 in each of the team's two weeks.
    expect(load.team).toMatchObject({ days: 28, per7Days: 3.5 });
    expect(load.weekly).toEqual({ perWeek: 7, weeks: 2 });
  });

  it("don't count a shift whose dates can't be read", () => {
    const load = rotaLoad(
      [{ id: "x", person: "Ana", startDate: "next Monday", endDate: "Friday" }],
      [],
      TODAY
    );
    expect(load.byShift.x.started).toBe(false);
    expect(load.planned).toBe(0);
    expect(load.team.per7Days).toBeNull();
  });
});

/** `n` pages in the shift, on its first day or on `date`. */
const on = (s: LoadShift, n: number, date = s.startDate) =>
  Array.from({ length: n }, () => ({ shiftId: s.id, ts: `${date}T10:00:00` }));

/** Four people in weekly turns, Monday to Sunday, up to Sunday 20 December. */
const turns = (n: number) => weeks(-n, 0, (w) => ["Ana", "Ben", "Chen", "Dee"][((w % 4) + 4) % 4]);

describe("the last 12 weeks", () => {
  // The day after TODAY, and the first of the 84 days before it.
  const MONDAY = day(1);
  const FIRST = -83;

  it.each([26, 52])("show a bad month after %i weeks on call", (n) => {
    const shifts = turns(n);
    const pages = shifts.flatMap((s, i) => on(s, i < n - 4 ? 1 : 10));
    const load = rotaLoad(shifts, pages, MONDAY);
    // 2.4 for the half year and 1.7 for the year, with everybody light.
    expect(load.team).toMatchObject({
      recentPages: 48,
      recentDays: 84,
      per7Days: 4,
      band: "heavy",
    });
    expect(load.people).toHaveLength(4);
    for (const p of load.people)
      expect(p).toMatchObject({ recentPages: 12, recentDays: 21, per7Days: 4, band: "heavy" });
    // The last four, and all there has been, are still there to read.
    expect(load.weekly).toEqual({ perWeek: 10, weeks: 4 });
    expect(load.team).toMatchObject({ pages: n - 4 + 40, days: n * 7 });
    expect(load.byShift["w-1"].band).toBe("risk");
  });

  it("leave a steady 2 a week light, and a bad spring behind", () => {
    const shifts = turns(26);
    const steady = rotaLoad(
      shifts,
      shifts.flatMap((s) => on(s, 2)),
      MONDAY
    );
    expect(steady.team).toMatchObject({ per7Days: 2, band: "light" });
    // 10 a week until 13 weeks ago and 1 since: it was 5.8, a burnout risk.
    const spring = rotaLoad(
      shifts,
      shifts.flatMap((s, i) => on(s, i < 14 ? 10 : 1)),
      MONDAY
    );
    expect(spring.team).toMatchObject({ pages: 152, days: 182, per7Days: 1, band: "light" });
  });

  it("judge nobody who had no shift in them", () => {
    const left = (s: LoadShift) => s.person === "Dee" && s.endDate > day(FIRST);
    const shifts = turns(26).filter((s) => !left(s));
    const load = rotaLoad(
      shifts,
      shifts.flatMap((s) => on(s, 6)),
      MONDAY
    );
    expect(byName(load, "Dee")).toEqual({
      person: "Dee",
      shifts: 4,
      planned: 0,
      pages: 24,
      days: 28,
      recentPages: 0,
      recentDays: 0,
      per7Days: null,
      band: null,
    });
    expect(byName(load, "Ana")).toMatchObject({ per7Days: 6, band: "risk" });
    expect(load.team).toMatchObject({ recentPages: 54, recentDays: 63, band: "risk" });
    // Nor the team when nobody had one.
    const old = turns(26).slice(0, 13);
    expect(
      rotaLoad(
        old,
        old.flatMap((s) => on(s, 6)),
        MONDAY
      ).team
    ).toMatchObject({ pages: 78, days: 91, recentDays: 0, per7Days: null, band: null });
  });

  it("start on a day, not on a shift", () => {
    const across = { id: "x", person: "Ana", startDate: day(FIRST - 7), endDate: day(FIRST + 6) };
    const pages = [...on(across, 5, day(FIRST - 1)), ...on(across, 4, day(FIRST))];
    expect(byName(rotaLoad([across], pages, MONDAY), "Ana")).toMatchObject({
      pages: 9,
      days: 14,
      recentPages: 4,
      recentDays: 7,
      per7Days: 4,
      band: "heavy",
    });
    const ending = (offset: number) =>
      rotaLoad([{ ...across, endDate: day(offset) }], [], MONDAY).team.recentDays;
    expect([ending(FIRST - 1), ending(FIRST), ending(FIRST + 1)]).toEqual([0, 1, 2]);
    // A hand-over on their first day still counts once.
    const handOver = [
      { ...across, id: "a", endDate: day(FIRST) },
      { ...across, id: "b", startDate: day(FIRST) },
    ];
    expect(rotaLoad(handOver, [], MONDAY).team).toMatchObject({ days: 14, recentDays: 7 });
  });

  it("count a page on its shift's days, whenever it was written down", () => {
    const old = { id: "old", person: "Ana", startDate: day(-100), endDate: day(-94) };
    const last = { id: "last", person: "Ana", startDate: day(-6), endDate: day(0) };
    const pages = [...on(old, 5, day(-2)), { shiftId: "last" }, { shiftId: "last", ts: "soon" }];
    expect(rotaLoad([old, last], pages, MONDAY).team).toMatchObject({
      pages: 7,
      recentPages: 2,
      recentDays: 7,
      per7Days: 2,
    });
  });

  it("still need 3 pages for a colour, and count no planned shift", () => {
    const spring = weeks(-40, -14, () => "Ana");
    const first = { id: "first", person: "Ana", startDate: MONDAY, endDate: day(7) };
    const team = (n: number, planned: number) =>
      rotaLoad(
        [...spring, first, ...weeks(1, 1 + planned, () => "Ana")],
        [...spring.flatMap((s) => on(s, 5)), ...on(first, n)],
        MONDAY
      ).team;
    for (const planned of [0, 26]) {
      expect(team(2, planned)).toMatchObject({ recentPages: 2, recentDays: 1, band: "unclear" });
      expect(team(3, planned)).toMatchObject({ recentPages: 3, per7Days: 21, band: "risk" });
    }
  });
});

describe("what the team gets a week", () => {
  // Monday to Friday, the four weeks before Monday 21 December.
  const MONDAY = day(1);
  const weekdays = [-27, -20, -13, -6].map((from, i) => ({
    id: `d${i}`,
    person: i % 2 ? "Ana" : "Ben",
    startDate: day(from),
    endDate: day(from + 4),
  }));
  const each = (shifts: readonly LoadShift[], n: number) =>
    shifts.flatMap((s) =>
      Array.from({ length: n }, () => ({ shiftId: s.id, ts: `${s.startDate}T10:00:00` }))
    );

  it("counts the week, not the days on call", () => {
    // It was 7.0 a week for a rota that covers Monday to Friday, "5 expected".
    const load = rotaLoad(weekdays, each(weekdays, 5), MONDAY);
    expect(load.weekly).toEqual({ perWeek: 5, weeks: 4 });
    expect(load.team.per7Days).toBe(7);
    // And 3.5 for one page every weekend.
    const weekends = [-22, -15, -8, -1].map((from, i) => ({
      id: `e${i}`,
      person: "Ana",
      startDate: day(from),
      endDate: day(from + 1),
    }));
    expect(teamWeeks(weekends, each(weekends, 1), MONDAY)).toEqual({ perWeek: 1, weeks: 3 });
  });

  it("looks at the last four weeks, not at a quiet year before them", () => {
    const year = weeks(-52, 0, (w) => ["Ana", "Ben", "Cleo", "Dan"][((w % 4) + 4) % 4]);
    const pages = [...each(year.slice(0, 48), 1), ...each(year.slice(48), 10)];
    // It was 1.7 a week, beside 2 expected.
    expect(teamWeeks(year, pages, MONDAY)).toEqual({ perWeek: 10, weeks: 4 });
    expect(teamWeeksText({ perWeek: 10, weeks: 4 })).toBe("10.0 a week over the last 4 weeks");
  });

  it("waits for the rota's first whole week, and leaves today out", () => {
    const first = [{ id: "a", person: "Ana", startDate: day(-6), endDate: day(0) }];
    const pages = [...each(first, 3), { shiftId: "a", ts: `${day(0)}T10:00:00` }];
    expect(teamWeeks(first, pages, day(0))).toBeNull();
    expect(teamWeeks(first, pages, MONDAY)).toEqual({ perWeek: 4, weeks: 1 });
    expect(teamWeeksText({ perWeek: 4, weeks: 1 })).toBe("4 in the last week");
    expect(teamWeeks([], [], MONDAY)).toBeNull();
    expect(
      teamWeeks(
        weeks(1, 3, () => "Ana"),
        [],
        MONDAY
      )
    ).toBeNull();
  });

  it("puts a page written down late on its shift's days", () => {
    const old = [{ id: "old", person: "Ana", startDate: day(-55), endDate: day(-49) }, ...weekdays];
    const late = { shiftId: "old", ts: `${day(-2)}T10:00:00` };
    expect(teamWeeks(old, [late], MONDAY)).toEqual({ perWeek: 0, weeks: 4 });
    // One without a time that can be read counts on its shift's last day.
    expect(teamWeeks(weekdays, [{ shiftId: "d3", ts: "soon" }, { shiftId: "d2" }], MONDAY)).toEqual(
      { perWeek: 0.5, weeks: 4 }
    );
    expect(teamWeeks(weekdays, [{ shiftId: "deleted", ts: late.ts }], MONDAY)?.perWeek).toBe(0);
  });
});

describe("the AI prompts", () => {
  const prompt = (
    shifts: LoadShift[],
    pages: Parameters<typeof rotaLoad>[1],
    expectedPagesPerWeek?: number
  ) => {
    const load = rotaLoad(shifts, pages, day(1));
    const [burnout] = generateOncallRosterPrompts({
      shifts: shifts.map((s) => ({
        ...s,
        pageCount: load.byShift[s.id].pages,
        started: load.byShift[s.id].started,
      })),
      today: day(1),
      people: load.people,
      team: load.team,
      weekly: load.weekly,
      expectedPagesPerWeek,
      totalPagesThisMonth: 7,
      topPagedPerson: "Ana",
    });
    return burnout.prompt;
  };
  /** The start dates in the table of shifts, in its order. */
  const listed = (text: string) =>
    text.split("\n").flatMap((line) => /^\| \w+ \| (\d{4}-\d\d-\d\d) \|/.exec(line)?.[1] ?? []);

  it("get the page's rates, and planned shifts as planned", () => {
    const shifts = [...weeks(-1, 0, () => "Ana"), ...weeks(1, 14, () => "Ana")];
    const text = prompt(shifts, pagesFor({ "w-1": 7 }), 2);
    // Was "Ana | 14 | 7 | 0.50" under "who is at risk of burnout?".
    expect(text).toMatch(/\| Ana \| 1 \| 13 \| 7 \| 7 \| 7\.0 \|/);
    expect(text).toMatch(/\| planned \|/);
    expect(text).toContain("The team got 7 in the last week and expected 2 a week.");
    expect(text).toContain("or say that nobody's does");
    expect(text).not.toContain("(Showing");
  });

  it("get the last 12 weeks, the last four, and the latest 20 shifts", () => {
    const shifts = turns(26);
    const pages = shifts.flatMap((s, i) => on(s, i < 22 ? 1 : 10));
    const text = prompt(shifts, pages);
    // It said 2.4, left the 10 a week out without an expected load, and
    // stopped at 8 November.
    expect(text).toContain(
      "In the last 12 weeks each person on call got 4.0 pages per 7 days on average. The team got 10.0 a week over the last 4 weeks. "
    );
    expect(text).toMatch(/\| Dee \| 7 \| 0 \| 49 \| 16 \| 4\.0 \|/);
    expect(text).toContain("(Showing 20 of 26 shifts: the latest ones and the next few)");
    expect(listed(text)).toEqual(shifts.slice(6).map((s) => s.startDate));
    expect(text).toMatch(/\| Dee \| 2026-12-14 \| 2026-12-20 \| 10 \|/);
    // Whatever order they were added in.
    expect(listed(prompt([...shifts].reverse(), pages))).toEqual(listed(text));
  });

  it("list the next five planned shifts, or more while there is room", () => {
    const ana = () => "Ana";
    const many = prompt([...weeks(1, 27, ana), ...turns(26)], []);
    expect(many).toContain("(Showing 20 of 52 shifts: the latest ones and the next few)");
    expect(listed(many)).toEqual(
      [...turns(26).slice(11), ...weeks(1, 6, ana)].map((s) => s.startDate)
    );
    expect(many.match(/\| planned \|/g)).toHaveLength(5);
    const few = prompt([...weeks(1, 21, ana), ...weeks(-1, 0, ana)], []);
    expect(few).toContain("(Showing 20 of 21 shifts: ");
    expect(listed(few)).toEqual(
      [...weeks(-1, 0, ana), ...weeks(1, 20, ana)].map((s) => s.startDate)
    );
    expect(prompt(turns(20), [])).not.toContain("(Showing");
  });

  it("say why there is no rate", () => {
    const old = turns(26).slice(0, 13);
    const text = prompt(
      old,
      old.flatMap((s) => on(s, 6))
    );
    expect(text).toContain(
      "Nobody has been on call in the last 12 weeks, so there is no rate to judge."
    );
    expect(text).toMatch(/\| Ana \| 3 \| 0 \| 21 \| 18 \| no shift in the last 12 weeks \|/);
    expect(
      prompt(
        weeks(1, 3, () => "Ana"),
        []
      )
    ).toContain("No shift has started yet, so there is no load to judge.");
    const first = { id: "first", person: "Ana", startDate: day(1), endDate: day(7) };
    expect(prompt([first], on(first, 1))).toContain(
      "In the last 12 weeks: 1 page in 1 day, too few to judge."
    );
  });
});
