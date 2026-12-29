/**
 * The audit's pictures are its numbers: a head for each person, an hour to a clock,
 * the ratings as steps, and the week as strips as long as each meeting's hours.
 */

import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import {
  CostPicture,
  RatingSteps,
  WeekStrips,
  clocksOf,
} from "@/app/(tools)/meeting-audit/pictures";
import { QUESTION_ART, RHYTHM_ART, VERDICT_ART } from "@/lib/ink/drawings/options/meeting-audit";
import { AUDIT_QUESTION_IDS, resetPlan, weeklyHours } from "@/lib/meeting-audit/model";
import {
  MEETING_CADENCES,
  MEETING_VERDICTS,
  type MeetingAudit,
} from "@/lib/stores/workspace-types";

const meeting = (id: string, over: Partial<MeetingAudit> = {}): MeetingAudit => ({
  id,
  meeting: id,
  cadence: "weekly",
  minutes: 60,
  attendees: 6,
  purpose: "",
  ratings: {},
  createdAt: "",
  updatedAt: "",
  ...over,
});

describe("clocksOf", () => {
  it("fills one clock an hour, the last by what is left", () => {
    expect(clocksOf(0)).toEqual({ faces: [], more: 0 });
    expect(clocksOf(15)).toEqual({ faces: [0.25], more: 0 });
    expect(clocksOf(60)).toEqual({ faces: [1], more: 0 });
    expect(clocksOf(90)).toEqual({ faces: [1, 0.5], more: 0 });
    expect(clocksOf(24 * 60)).toEqual({ faces: [1, 1, 1, 1], more: 20 });
  });
});

describe("what a meeting costs", () => {
  const cost = (over: Partial<MeetingAudit>, costliest: number) => {
    const { container, unmount } = render(
      <CostPicture audit={meeting("m", over)} costliest={costliest} />
    );
    const found = {
      heads: container.querySelector("[data-tally]")?.getAttribute("data-tally"),
      more: container.textContent,
      rhythm: container.querySelector("[data-ink]")?.getAttribute("data-ink"),
      share: container.querySelector<HTMLElement>(".meter-fill")?.style.width,
    };
    unmount();
    return found;
  };

  it("is people by time by rhythm, against the costliest meeting", () => {
    // 6 × 60 min × 1 a week = 6 h, of the costliest's 12.
    expect(cost({}, 12)).toEqual({
      heads: "6/6",
      more: "",
      rhythm: "meets-weekly",
      share: "50%",
    });
    // 6 × 30 min × 5 = 15 h.
    expect(cost({ cadence: "daily", minutes: 30 }, 15).share).toBe("100%");
  });

  it("counts on past twelve heads and four clocks", () => {
    expect(cost({ attendees: 1000, minutes: 300 }, 5000)).toMatchObject({
      heads: "12/12",
      more: "+988+1",
      share: "100%",
    });
  });

  it("is an empty tube for a meeting that takes nothing", () => {
    expect(cost({ minutes: 0 }, 0).share).toBe("0%");
  });
});

it("shows each rating as its steps, and an unrated question as none", () => {
  const { container } = render(
    <RatingSteps audit={{ ratings: { purpose: 5, people: 2, outcome: 1 } }} />
  );
  const steps = Array.from(container.querySelectorAll("[data-rating]"));
  expect(steps.map((s) => s.getAttribute("data-rating"))).toEqual([
    "purpose:5",
    "people:2",
    "outcome:1",
    "length:0",
    "energy:0",
  ]);
  const painted = (tone: string) =>
    steps.map((s) => s.querySelectorAll(`svg [fill="var(--pigment-${tone})"]`).length);
  expect(painted("success")).toEqual([5, 0, 0, 0, 0]);
  expect(painted("warning")).toEqual([0, 2, 1, 0, 0]);
});

describe("the week in strips", () => {
  const audits = [
    meeting("keep", { verdict: "keep", attendees: 5 }),
    meeting("drop", { verdict: "drop", attendees: 3 }),
    meeting("open", { attendees: 2 }),
    meeting("nothing", { minutes: 0 }),
  ];
  const strips = (list: MeetingAudit[]) => {
    const { container, unmount } = render(<WeekStrips plan={resetPlan(list)} />);
    const all = Array.from(container.querySelectorAll<HTMLElement>("[data-strip]")).map((s) => [
      s.dataset.strip,
      s.style.width,
      s.dataset.gone !== undefined,
    ]);
    unmount();
    return all;
  };

  it("gives each meeting its share, and leaves the dropped ones' place empty after", () => {
    expect(strips(audits)).toEqual([
      ["keep", "50%", false],
      ["open", "20%", false],
      ["drop", "30%", false],
      ["keep", "50%", false],
      ["open", "20%", false],
      ["drop", "30%", true],
    ]);
  });

  it("is one row while nothing is dropped, and none while nothing takes time", () => {
    expect(strips([meeting("a"), meeting("b")]).map(([id]) => id)).toEqual(["a", "b"]);
    expect(strips([meeting("a", { minutes: 0 })])).toEqual([]);
    expect(strips([])).toEqual([]);
  });

  it("always fills the week, whatever the meetings", () => {
    const many = Array.from({ length: 60 }, (_, i) =>
      meeting(`m${i}`, { attendees: 1 + (i % 9), minutes: 5 + i, cadence: MEETING_CADENCES[i % 5] })
    );
    const total = strips(many).reduce((sum, [, w]) => sum + parseFloat(String(w)), 0);
    expect(total).toBeCloseTo(100, 1);
    expect(many.every((m) => weeklyHours(m) > 0)).toBe(true);
  });
});

it("has a drawing for every rhythm, question and verdict", () => {
  expect(MEETING_CADENCES.filter((c) => !RHYTHM_ART[c])).toEqual([]);
  expect(AUDIT_QUESTION_IDS.filter((q) => !QUESTION_ART[q])).toEqual([]);
  expect(MEETING_VERDICTS.filter((v) => !VERDICT_ART[v])).toEqual([]);
});
