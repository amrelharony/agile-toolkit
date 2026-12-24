/**
 * The cadence's optional working week and holidays: kept only when set,
 * validated for agents (a bad weekday or date is rejected, not defaulted),
 * round-tripped by tool.ceremony_cadence.set, and honoured by the ceremony
 * dates (none of them on a day the team has off).
 */

import { beforeEach, describe, expect, it } from "vitest";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { CEREMONY_CADENCE_ID, type Sprint } from "@/lib/stores/workspace-types";
import {
  DEFAULT_CADENCE,
  cadenceCalendar,
  ceremonyDates,
  dailyDays,
  normalizeCadence,
  pickedSprintLength,
  withWorkingDays,
  type CeremonyCadence,
} from "@/lib/sprints/cadence";
import { CeremonyCadencePatchSchema, CeremonyCadenceSchema } from "@/lib/sprints/cadence-schema";
import { DEFAULT_CALENDAR } from "@/lib/sprints/calendar";

import "@/lib/actions/tools/ceremony-cadence";
import "@/lib/actions/workspace/index";

function ctx() {
  return { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
}

// Monday 19 Oct to Friday 30 Oct 2026.
const SPRINT: Sprint = {
  id: "s1",
  name: "Sprint 1",
  startDate: "2026-10-19",
  endDate: "2026-10-30",
  pointsPlanned: 30,
  status: "active",
};

beforeEach(() => {
  useWorkspaceStore.setState({ ceremonyCadences: [] });
});

describe("normalizeCadence: working week and holidays", () => {
  it("has neither by default, so older documents read and save as before", () => {
    expect("workingDays" in DEFAULT_CADENCE).toBe(false);
    expect("holidays" in normalizeCadence(undefined)).toBe(false);
    expect(cadenceCalendar(DEFAULT_CADENCE)).toEqual(DEFAULT_CALENDAR);
  });

  it("keeps valid values, sorted and unique, and drops the rest", () => {
    const c = normalizeCadence({
      workingDays: [4, 0, 1, 2, 3, 3],
      holidays: ["2026-12-25", "2026-12-24", "2026-12-25", "2026-02-30"],
    });
    expect(c.workingDays).toEqual([0, 1, 2, 3, 4]);
    expect(c.holidays).toEqual(["2026-12-24", "2026-12-25"]);
    expect(cadenceCalendar(c)).toEqual({
      workingDays: [0, 1, 2, 3, 4],
      holidays: ["2026-12-24", "2026-12-25"],
    });
  });

  it("leaves out an empty or wholly invalid list", () => {
    const c = normalizeCadence({ workingDays: [9], holidays: [] });
    expect("workingDays" in c).toBe(false);
    expect("holidays" in c).toBe(false);
  });
});

describe("ceremonyDates on holidays", () => {
  it("skips the Daily Scrum and refinement on a holiday", () => {
    const cadence: CeremonyCadence = { ...DEFAULT_CADENCE, holidays: ["2026-10-21"] }; // a Wednesday
    const all = ceremonyDates(SPRINT, cadence);
    expect(all.filter((o) => o.kind === "daily")).toHaveLength(8);
    expect(all.filter((o) => o.kind === "refinement")).toHaveLength(1);
    expect(all.some((o) => o.at.getDate() === 21 && o.kind === "daily")).toBe(false);
  });
});

describe("ceremonies on the days the team works", () => {
  const sprint = (startDate: string, endDate: string): Sprint => ({
    ...SPRINT,
    startDate,
    endDate,
  });
  const iso = (at: Date) =>
    `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
  const on = (s: Sprint, cadence: CeremonyCadence, kind: string) =>
    ceremonyDates(s, cadence)
      .filter((o) => o.kind === kind)
      .map((o) => iso(o.at));

  // Monday 21 December to Friday 1 January, off from the 24th.
  const christmas = sprint("2026-12-21", "2027-01-01");
  const holidays = [
    "2026-12-24",
    "2026-12-25",
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
  ];

  it("reviews on the last working day, not on New Year's Day", () => {
    const cadence = { ...DEFAULT_CADENCE, holidays };
    expect(on(christmas, cadence, "planning")).toEqual(["2026-12-21"]);
    expect(on(christmas, cadence, "review")).toEqual(["2026-12-23"]);
    expect(on(christmas, cadence, "retro")).toEqual(["2026-12-23"]);
    expect(on(christmas, cadence, "daily")).toEqual(["2026-12-22", "2026-12-23"]);
    expect(ceremonyDates(christmas, cadence).at(-1)).toMatchObject({ kind: "retro", day: 2 });
    // The last day's refinement gives way to the review, as before.
    expect(on(christmas, cadence, "refinement")).toEqual([]);
  });

  it("plans on the first working day, not on Easter Monday", () => {
    const cadence = { ...DEFAULT_CADENCE, holidays: ["2027-03-29"] };
    const easter = sprint("2027-03-29", "2027-04-09");
    expect(on(easter, cadence, "planning")).toEqual(["2027-03-30"]);
    expect(on(easter, cadence, "daily")[0]).toBe("2027-03-31");
    expect(on(easter, cadence, "review")).toEqual(["2027-04-09"]);
  });

  it("follows the week the team said it works", () => {
    // Sunday 1 to Friday 13 November: the team doesn't work the Friday.
    const cadence = {
      ...DEFAULT_CADENCE,
      ...withWorkingDays(DEFAULT_CADENCE, [0, 1, 2, 3, 4]),
    };
    const s = sprint("2026-11-01", "2026-11-13");
    expect(on(s, cadence, "review")).toEqual(["2026-11-12"]);
    expect(on(s, cadence, "daily")).toEqual([
      "2026-11-02",
      "2026-11-03",
      "2026-11-04",
      "2026-11-05",
      "2026-11-08",
      "2026-11-09",
      "2026-11-10",
      "2026-11-11",
      "2026-11-12",
    ]);
    // Set by an agent before the Daily Scrum moved along: still none on a Friday.
    const older = { ...DEFAULT_CADENCE, workingDays: [0, 1, 2, 3, 4] };
    expect(on(s, older, "daily")).not.toContain("2026-11-06");
    // Nor a refinement on a day off.
    const friday = { ...cadence, refinement: { weekday: 5, time: "11:00" } };
    expect(on(s, friday, "refinement")).toEqual([]);
  });

  it("goes by the sprint and the ceremonies while the team hasn't said", () => {
    // Two calendar weeks, Monday to Sunday: the Friday.
    expect(on(sprint("2026-11-02", "2026-11-15"), DEFAULT_CADENCE, "review")).toEqual([
      "2026-11-13",
    ]);
    // Sunday to Thursday, and Sunday to Sunday: planned and reviewed on their own days.
    expect(on(sprint("2026-11-01", "2026-11-12"), DEFAULT_CADENCE, "planning")).toEqual([
      "2026-11-01",
    ]);
    expect(on(sprint("2026-11-01", "2026-11-15"), DEFAULT_CADENCE, "review")).toEqual([
      "2026-11-15",
    ]);
    // A Daily Scrum on Saturdays says the team works them.
    const six = { ...DEFAULT_CADENCE, dailyWeekdays: [1, 2, 3, 4, 5, 6] };
    expect(on(sprint("2026-11-02", "2026-11-15"), six, "review")).toEqual(["2026-11-14"]);
  });

  it("has none in a sprint the team is off all through", () => {
    const s = sprint("2026-12-28", "2027-01-01");
    expect(ceremonyDates(s, { ...DEFAULT_CADENCE, holidays })).toEqual([]);
    expect(ceremonyDates(s, DEFAULT_CADENCE)).not.toEqual([]);
  });

  it("moves the Daily Scrum with the working week until it has days of its own", () => {
    const sundays = [0, 1, 2, 3, 4];
    expect(withWorkingDays(DEFAULT_CADENCE, sundays)).toEqual({
      workingDays: sundays,
      dailyWeekdays: sundays,
    });
    const three = { ...DEFAULT_CADENCE, dailyWeekdays: [1, 3, 5] };
    expect(withWorkingDays(three, sundays)).toEqual({ workingDays: sundays });
    expect(dailyDays({ ...three, workingDays: sundays })).toEqual([1, 3]);
    expect(dailyDays(three)).toEqual([1, 3, 5]);
  });
});

describe("schemas", () => {
  const accepts = (schema: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) =>
    schema.safeParse(v).success;

  it("accepts a working week and holidays, and a cadence without them", () => {
    expect(accepts(CeremonyCadenceSchema, DEFAULT_CADENCE)).toBe(true);
    expect(
      accepts(CeremonyCadenceSchema, {
        ...DEFAULT_CADENCE,
        workingDays: [0, 1, 2, 3, 4],
        holidays: ["2026-12-25"],
      })
    ).toBe(true);
    expect(accepts(CeremonyCadencePatchSchema, { holidays: [] })).toBe(true);
  });

  it("rejects no working days, bad weekdays and dates that aren't real", () => {
    expect(accepts(CeremonyCadencePatchSchema, { workingDays: [] })).toBe(false);
    expect(accepts(CeremonyCadencePatchSchema, { workingDays: [1, 7] })).toBe(false);
    expect(accepts(CeremonyCadencePatchSchema, { holidays: ["2026-02-30"] })).toBe(false);
    expect(accepts(CeremonyCadencePatchSchema, { holidays: ["25/12/2026"] })).toBe(false);
    expect(accepts(CeremonyCadencePatchSchema, { holidays: ["2026-12-25T00:00"] })).toBe(false);
  });
});

describe("tool.ceremony_cadence: working week and holidays", () => {
  const set = () => registry.get("tool.ceremony_cadence.set")!;
  const get = () => registry.get("tool.ceremony_cadence.get")!;

  it("sets them, keeps the other fields, and [] clears the holidays", async () => {
    await set().handler({ dailyTime: "08:45" }, ctx());
    const written = (await set().handler(
      { workingDays: [1, 2, 3, 4], holidays: ["2026-12-25", "2026-12-24"] },
      ctx()
    )) as { cadence: CeremonyCadence };
    expect(written.cadence).toMatchObject({
      dailyTime: "08:45",
      workingDays: [1, 2, 3, 4],
      holidays: ["2026-12-24", "2026-12-25"],
    });
    const doc = useWorkspaceStore
      .getState()
      .ceremonyCadences?.find((d) => d.id === CEREMONY_CADENCE_ID);
    expect(doc?.holidays).toEqual(["2026-12-24", "2026-12-25"]);

    await set().handler({ holidays: [] }, ctx());
    const read = (await get().handler({}, ctx())) as { cadence: CeremonyCadence };
    expect(read.cadence.holidays).toBeUndefined();
    expect(read.cadence.workingDays).toEqual([1, 2, 3, 4]);
  });

  it("takes the Daily Scrum along to a new week, unless it has days of its own", async () => {
    const days = async (params: object) => {
      const { cadence } = (await set().handler(params as never, ctx())) as {
        cadence: CeremonyCadence;
      };
      return cadence.dailyWeekdays;
    };
    expect(await days({ workingDays: [4, 0, 1, 2, 3] })).toEqual([0, 1, 2, 3, 4]);
    expect(await days({ workingDays: [1, 2, 3, 4], dailyWeekdays: [1, 3] })).toEqual([1, 3]);
    expect(await days({ workingDays: [1, 2, 3, 4, 5] })).toEqual([1, 3]);
  });

  it("goes back to no picked length when told so alone", async () => {
    const cadence = async (params: object) =>
      ((await set().handler(params as never, ctx())) as { cadence: CeremonyCadence }).cadence;
    expect(pickedSprintLength(await cadence({ sprintLengthDays: 7 }))).toBe(7);
    // It said {updated: true} and kept the week.
    const back = await cadence({ sprintLengthSet: false });
    expect(pickedSprintLength(back)).toBeNull();
    expect(back.sprintLengthDays).toBe(14);
    // Through the generic update too.
    await set().handler({ sprintLengthDays: 21 }, ctx());
    await registry
      .get("workspace.ceremony_cadence.update")!
      .handler({ id: CEREMONY_CADENCE_ID, patch: { sprintLengthSet: false } }, ctx());
    const read = (await get().handler({}, ctx())) as { cadence: CeremonyCadence };
    expect(pickedSprintLength(read.cadence)).toBeNull();
  });

  it("workspace.ceremony_cadence.update keeps them through a patch", async () => {
    await set().handler({ holidays: ["2026-12-25"] }, ctx());
    await registry
      .get("workspace.ceremony_cadence.update")!
      .handler({ id: CEREMONY_CADENCE_ID, patch: { dailyTime: "10:15" } }, ctx());
    const doc = useWorkspaceStore
      .getState()
      .ceremonyCadences?.find((d) => d.id === CEREMONY_CADENCE_ID);
    expect(doc).toMatchObject({ dailyTime: "10:15", holidays: ["2026-12-25"] });
  });
});
