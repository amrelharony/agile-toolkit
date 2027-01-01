import { describe, expect, it } from "vitest";
import { bufferPlanLine } from "@/app/(tools)/sprint-planning/buffer-field";
import { planWarnings, velocityRangeText } from "@/app/(tools)/sprint-planning/view";
import { loggedPerSprint, storyRoom } from "@/lib/sprints/interrupts";
import { nextSprint } from "@/lib/sprints/next-sprint";
import type { InterruptItem, Sprint, Story } from "@/lib/stores/workspace-types";

const SPRINT = {
  id: "next",
  name: "Next",
  startDate: "2026-11-16",
  endDate: "2026-11-30",
  pointsPlanned: 0,
  goal: "Customers can pay with a saved card",
  status: "planned",
  interruptBuffer: { points: 6 },
} as Sprint;

const interrupt = (sprintId: string, size: number, more: Partial<InterruptItem> = {}) =>
  ({
    id: `${sprintId}-${size}-${Math.random()}`,
    sprintId,
    title: "A bug",
    kind: "bug",
    size,
    emergency: false,
    loggedAt: "2026-10-06T09:00:00.000Z",
    ...more,
  }) as InterruptItem;

const stories = (...points: number[]): Story[] =>
  points.map((p, i) => ({
    id: `st${i}`,
    title: `Story ${i}`,
    points: p,
    status: "todo",
    sprintId: "next",
  }));

/** Finished sprints without dates, one per number. */
const finished = (...points: number[]): Sprint[] =>
  points.map((p, i) => ({ ...SPRINT, id: `s${i}`, pointsCompleted: p, status: "completed" }));

describe("storyRoom", () => {
  it("keeps a fractional target exact after reserving the planned buffer", () => {
    expect(storyRoom(1.25, { interruptBuffer: { points: 1 } })?.room).toBe(0.25);
    expect(storyRoom(1.2, { interruptBuffer: { points: 1.1 } })?.room).toBe(0.1);
  });
  it("keeps the buffer free: 6 of 30 leaves 24 for stories", () => {
    expect(storyRoom(30, SPRINT)).toEqual({ room: 24, kept: 6, logged: 0 });
  });

  it("reads a share as a share of the points planned", () => {
    // 25 points of stories and 20% of them is 30.
    expect(storyRoom(30, { interruptBuffer: { pct: 20 } })).toMatchObject({ room: 25, kept: 5 });
  });

  it("doesn't take off what past sprints already did beside their stories", () => {
    // 24 points of stories and 6 of interrupts, sprint after sprint: 24 again.
    expect(storyRoom(24, SPRINT, 6)!.room).toBe(24);
    // Only the part above it comes off.
    expect(storyRoom(24, { interruptBuffer: { points: 8 } }, 6)!.room).toBe(22);
    // A smaller buffer than they needed is no reason to plan above the velocity.
    expect(storyRoom(24, { interruptBuffer: { points: 3 } }, 6)!.room).toBe(24);
  });

  it("holds steady for a team that finishes its plan, where taking the buffer off twice spiralled", () => {
    const again = (logged: number) => {
      const done = [24, 24, 24];
      for (let i = 0; i < 6; i++) {
        // Match velocity() in metrics.ts, which rounds the rolling average to tenths.
        const mean = done.slice(-3).reduce((a, b) => a + b, 0) / 3;
        const velocity = Math.round(mean * 10) / 10;
        done.push(storyRoom(velocity, SPRINT, logged)!.room);
      }
      return done.slice(3);
    };
    expect(again(6)).toEqual([24, 24, 24, 24, 24, 24]);
    // What the buffer's line said until now, for the same team.
    expect(again(0)).toEqual([18, 16, 13.3, 9.8, 7, 4]);
  });

  it("is 0 when the buffer is bigger than the target, and nothing without one", () => {
    expect(storyRoom(4, SPRINT)!.room).toBe(0);
    expect(storyRoom(30, { interruptBuffer: undefined })).toBeNull();
    expect(storyRoom(null, SPRINT)).toBeNull();
    expect(storyRoom(0, SPRINT)).toBeNull();
  });
});

describe("loggedPerSprint", () => {
  it("averages over the velocity's sprints, one with nothing logged as 0", () => {
    const items = [interrupt("a", 5), interrupt("a", 4), interrupt("b", 3), interrupt("other", 50)];
    expect(loggedPerSprint(items, ["a", "b", "c"])).toBe(4);
    expect(loggedPerSprint(items, [])).toBe(0);
  });

  it("leaves out one sent on as a story: finishing it counts in the velocity", () => {
    const sent: Partial<InterruptItem> = {
      sentTo: [{ route: "backlog-story", targetId: "st", at: "2026-10-06" }],
    };
    expect(loggedPerSprint([interrupt("a", 5), interrupt("a", 4, sent)], ["a"])).toBe(5);
  });
});

describe("the buffer's line", () => {
  it("says the same number Fill stops at", () => {
    expect(bufferPlanLine(SPRINT, 0, 30)).toBe(
      "Keeps 6 points of the 30 for interrupts: plan about 24 points of stories."
    );
  });

  it("says when the velocity already leaves them out", () => {
    expect(bufferPlanLine(SPRINT, 0, 24, 6)).toBe(
      "Keeps 6 points for interrupts. Recent sprints handled 6 points of interrupts beside their stories, so the velocity already leaves them out: plan about 24 points of stories."
    );
    expect(bufferPlanLine({ interruptBuffer: { points: 8 } }, 0, 24, 6)).toMatch(
      /already leaves that much out: plan about 22 points of stories\.$/
    );
  });
});

describe("the check before starting", () => {
  const check = (planned: number[], target: number, logged = 0) =>
    planWarnings({
      sprint: SPRINT,
      stories: stories(...planned),
      targetPoints: target,
      room: storyRoom(target, SPRINT, logged),
      otherActive: [],
    }).map((w) => w.text);

  it("says when the plan spends the buffer", () => {
    // Fill used to put 30 in with 6 kept, and nothing said so until 33.1.
    expect(check([8, 8, 8, 3, 3], 30)).toEqual([
      "30 points planned leaves none of the 6 points kept for interrupts: about 24 fit beside them.",
    ]);
    expect(check([8, 8, 8, 4], 30)).toEqual([
      "28 points planned leaves only 2 of the 6 points kept for interrupts: about 24 fit beside them.",
    ]);
  });

  it("stays quiet at the room, and for the velocity that already leaves them out", () => {
    expect(check([8, 8, 8], 30)).toEqual([]);
    expect(check([8, 8, 8], 24, 6)).toEqual([]);
  });

  it("over the target itself, says that instead", () => {
    expect(check([20, 20], 30)).toEqual([
      "40 points planned against a capacity of 30: more than 10% over.",
    ]);
  });
});

describe("how far off the velocity a sprint may land", () => {
  const text = (...points: number[]) => {
    const sprints = finished(...points);
    return velocityRangeText(nextSprint(sprints), points.slice(-3));
  };

  it("gives the 80% range from the fourth finished sprint on", () => {
    expect(text(30, 24, 36, 30)).toBe(
      "A sprint this long lands between 21 and 39 about 4 times in 5."
    );
  });

  it("gives the lowest and highest before that, never as a forecast", () => {
    expect(text(18, 41, 25)).toBe("They finished between 18 and 41.");
  });

  it("cautions on one or two", () => {
    expect(text(41)).toBe("One sprint isn't a pattern yet: plan with care.");
    expect(text(41, 20)).toBe("Two sprints aren't a pattern yet: plan with care.");
  });

  it("says nothing without a finished sprint, or for three alike", () => {
    expect(text()).toBeNull();
    expect(text(20, 20, 20)).toBeNull();
  });
});
