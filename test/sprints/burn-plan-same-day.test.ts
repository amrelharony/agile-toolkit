import { describe, expect, it } from "vitest";
import type { Sprint, Story } from "@/lib/stores/workspace-types";
import { DEFAULT_CALENDAR } from "@/lib/sprints/calendar";
import { burnSeries, burnStatus } from "@/lib/sprints/burn";

/**
 * Stories planned in before the work began are the sprint's starting scope,
 * even on a sprint backdated past its first days. "Before" was read by the
 * day: a story that joined on the day the work began, after the first story
 * was already past To do, was folded into day 0's scope, so Burnup showed
 * nothing added (audit V3 J07). It is read by the moment now: what joins or
 * leaves after the work began that day is scope added or removed that day.
 *
 * A backdated sprint, 10–24 Dec 2026, read on 15 Dec (day 5): everything
 * happens on day 5.
 */

const sprint: Sprint = {
  id: "qa",
  name: "QA Sprint",
  startDate: "2026-12-10",
  endDate: "2026-12-24",
  pointsPlanned: 16,
  status: "active",
};
/** A local time on a December day, so the day reads the same in any time zone. */
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute).toISOString();

/** A day, an hour and (optionally) a minute in December 2026. */
type When = [day: number, hour: number, minute?: number];

/** A story that joined the sprint at `join`, done at `done` and gone at `leave` when given. */
function story(id: string, points: number, join: When, done?: When, leave?: When): Story {
  const joined = at(...join);
  return {
    id,
    title: id,
    points,
    status: done ? "done" : "todo",
    ...(leave ? {} : { sprintId: "qa" }),
    sprintHistory: [
      { sprintId: "qa", at: joined, points },
      ...(leave ? [{ from: "qa", at: at(...leave), points }] : []),
    ],
    statusHistory: [
      { status: "todo", from: "backlog", at: joined },
      ...(done ? [{ status: "done" as const, from: "todo" as const, at: at(...done) }] : []),
    ],
    ...(done ? { doneAt: at(...done) } : {}),
  };
}

const read = (stories: Story[], today = "2026-12-15") => {
  const burn = burnSeries({
    sprint,
    series: undefined,
    stories,
    calendar: DEFAULT_CALENDAR,
    today,
  });
  return { burn, status: burnStatus(burn, sprint) };
};

/** The 16-point plan, in by 08:00; A1 is done at 09:00, when the work began. */
const PLAN = [
  story("A1", 8, [15, 8], [15, 9]),
  story("A2", 5, [15, 8]),
  story("A3", 3, [15, 8, 30]),
];

describe("a story that joins on the day the work began, after it began", () => {
  it("is scope added that day, not part of day 0's scope", () => {
    const { burn, status } = read([...PLAN, story("A4", 5, [15, 13])]);
    expect(burn.days[0].scope).toBe(16);
    expect(burn.initialScope).toBe(16);
    expect(burn.days[5]).toMatchObject({ scope: 21, added: 5, done: 8 });
    expect(burn.scopeAdded).toBe(5);
    expect(burn.scopeNow).toBe(21);
    expect(status.scopeVerdict).toMatch(/the scope grew by 5 points since day 0/);
  });

  it("is scope removed that day when it leaves after the work began", () => {
    const { burn } = read([...PLAN, story("A5", 2, [15, 8], undefined, [15, 14])]);
    expect(burn.days[0].scope).toBe(18);
    expect(burn.days[5]).toMatchObject({ scope: 16, removed: 2 });
    expect(burn.scopeRemoved).toBe(2);
  });
});

describe("what stays the plan", () => {
  it("a story that joined that day before the first one moved past To do", () => {
    const { burn } = read(PLAN);
    expect(burn.days.slice(0, 6).map((d) => d.scope)).toEqual([16, 16, 16, 16, 16, 16]);
    expect(burn).toMatchObject({ initialScope: 16, scopeAdded: 0, scopeRemoved: 0 });
  });

  it("everything that day while nobody has moved past To do yet", () => {
    const idle = [story("B1", 8, [15, 8]), story("B2", 5, [15, 13])];
    const { burn } = read(idle);
    expect(burn).toMatchObject({ initialScope: 13, scopeAdded: 0 });
  });

  it("a join with no time of day on the day the work began (nothing to order it by)", () => {
    const undated: Story = { ...story("A4", 5, [15, 13]) };
    undated.sprintHistory = [{ sprintId: "qa", at: "2026-12-15", points: 5 }];
    const { burn } = read([...PLAN, undated]);
    expect(burn).toMatchObject({ initialScope: 21, scopeAdded: 0 });
  });

  it("control: the same join one day later is +5 on day 6, as before", () => {
    const { burn } = read([...PLAN, story("A4", 5, [16, 13])], "2026-12-16");
    expect(burn.days[0].scope).toBe(16);
    expect(burn.days[6].added).toBe(5);
    expect(burn.scopeAdded).toBe(5);
  });
});
