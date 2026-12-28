import { beforeAll, describe, expect, it } from "vitest";
import type { MoodEntry, MoodPulse, Sprint, Workspace } from "@/lib/stores/workspace-types";
import { getNextStepRule, loadAllNextStepRules } from "@/lib/tools/next-steps";
import {
  dailyMood,
  lastDays,
  lowMoodStreak,
  moodDuring,
  moodShortfall,
  moodSummary,
} from "@/lib/team/mood";
import { sprintScores } from "@/lib/sprints/compare";
import { moodPromptData } from "@/app/(tools)/mood-tracker/prompt-data";
import { moodVerdict } from "@/app/(tools)/mood-tracker/verdict";
import { moodLine, teamMood } from "@/app/(tools)/card-decks/mood";
import { addDays } from "@/lib/impediments/model";
import { todayLocalISO } from "@/lib/utils/formatters";

/**
 * Three check-ins by one person read as "Team mood averaged 1 out of 5",
 * here and in the 1:1s, Sprint Comparison, the retro and Card Decks. In the
 * anonymous mode that is one person's mood. A team average now needs three
 * people, and every page says so.
 */

beforeAll(loadAllNextStepRules);

const TODAY = todayLocalISO();
const ago = (n: number) => addDays(TODAY, -n);
const START = ago(13);

const entry = (memberId: string, date: string, score: MoodEntry["score"]): MoodEntry => ({
  id: `${memberId}-${date}`,
  memberId,
  date,
  score,
});
const pulse = (counts: Partial<MoodPulse["counts"]>, date = ago(1)): MoodPulse => ({
  id: `p-${date}`,
  date,
  counts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, ...counts },
  source: "room",
  createdAt: `${date}T09:00:00.000Z`,
});
/** One person, a rough face on three days. */
const ONE = [entry("ana", ago(2), 1), entry("ana", ago(1), 1), entry("ana", TODAY, 1)];
/** Three people, one check-in each. */
const THREE = [entry("ana", ago(2), 1), entry("ben", ago(1), 2), entry("cy", TODAY, 3)];

const SPRINT = {
  id: "s1",
  name: "Sprint 7",
  startDate: ago(10),
  endDate: addDays(TODAY, 3),
  pointsPlanned: 10,
  status: "active",
} as Sprint;
const happiness = (moodEntries: MoodEntry[], moodPulses: MoodPulse[] = []) =>
  sprintScores({ sprint: SPRINT, sprints: [SPRINT], stories: [], moodEntries, moodPulses })[
    "Team Happiness"
  ];
const stepIds = (toolId: string, ws: Partial<Workspace>) => {
  const rule = getNextStepRule(toolId)!;
  return rule.steps(rule.select(ws as Workspace)).map((s) => s.id);
};

describe("a team's mood needs three people", () => {
  it("one or two people give no average, however often they check in", () => {
    expect(moodDuring(ONE, START, TODAY)).toEqual({ average: null, checkIns: 3, people: 1 });
    expect(moodSummary(ONE, [], START, TODAY).average).toBeNull();
    expect(moodDuring([...ONE, entry("ben", TODAY, 5)], START, TODAY).average).toBeNull();
  });

  it("three people do, one check-in each, and so does one pulse of three answers", () => {
    expect(moodDuring(THREE, START, TODAY)).toEqual({ average: 2, checkIns: 3, people: 3 });
    expect(moodDuring([], START, TODAY, [pulse({ 2: 3 })])).toMatchObject({
      average: 2,
      anonymous: 3,
    });
    // A pulse of three and one person's own: three people at least.
    expect(moodDuring(ONE, START, TODAY, [pulse({ 5: 3 })]).average).toBe(3);
    // Two small pulses an older build kept may be the same two people.
    expect(
      moodDuring([], START, TODAY, [pulse({ 1: 2 }), pulse({ 1: 2 }, ago(3))]).average
    ).toBeNull();
  });

  it("a pulse of one or two answers is in no average, face or day", () => {
    const small = pulse({ 1: 2 }, ago(3));
    const five = pulse({ 2: 1, 3: 2, 4: 2 });
    const days = lastDays(TODAY, 14);
    // Else the faces less the bigger pulse's would be those two people's.
    expect(moodSummary([], [five, small], START, TODAY)).toEqual(
      moodSummary([], [five], START, TODAY)
    );
    expect(moodDuring(THREE, START, TODAY, [small])).toEqual(moodDuring(THREE, START, TODAY));
    expect(dailyMood([], [five, small], days)).toEqual(dailyMood([], [five], days));
    const summary = moodSummary(THREE, [small], START, TODAY);
    const { entries } = moodPromptData(THREE, [small], days, summary, "named");
    expect(entries).toHaveLength(3);
    // One person's rough face beside it isn't a low day of three check-ins.
    const low = [ago(2), ago(1), TODAY];
    expect(
      lowMoodStreak(
        ONE,
        low.map((d) => pulse({ 1: 2 }, d)),
        TODAY
      )
    ).toBeNull();
  });

  it("alone, it is still said to be too few, and its faces aren't given", () => {
    expect(moodSummary([], [pulse({ 1: 2 })], START, TODAY)).toEqual({
      average: null,
      checkIns: 2,
      people: 0,
      anonymous: 2,
      days: 1,
      distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    });
  });

  it("says why", () => {
    const why = (entries: MoodEntry[], pulses: MoodPulse[] = []) => {
      const w = moodDuring(entries, START, TODAY, pulses);
      return moodShortfall(w, `${w.checkIns} check-ins`);
    };
    expect(why(ONE)).toBe("3 check-ins, all from one person: a team average needs three people.");
    expect(why([...ONE, entry("ben", TODAY, 5)])).toBe(
      "4 check-ins, from two people: a team average needs three people."
    );
    expect(why([], [pulse({ 1: 2 }), pulse({ 1: 2 }, ago(3))])).toBe(
      "4 check-ins, perhaps from fewer than three people: a team average needs three people."
    );
    expect(why(THREE)).toBeNull();
    expect(why([])).toBeNull();
    expect(moodVerdict(moodSummary(ONE, [], START, TODAY), null, { days: 14 })).toBe(
      "3 check-ins in the last 14 days, all from one person: a team average needs three people."
    );
  });
});

describe("the other tools", () => {
  it("Sprint Comparison suggests no Team Happiness and says why", () => {
    expect(happiness(ONE)).toMatchObject({
      value: null,
      basis:
        "3 Mood Tracker check-ins during the sprint, all from one person: a team average needs three people.",
    });
    expect(happiness(THREE).basis).toBe("2/5 from 3 check-ins by 3 people");
  });

  it("the Mood Tracker's and One-on-One's next steps say nothing of one person's days", () => {
    const base = { moodPulses: [], moodTrackerDocs: [], retroBoards: [], sprints: [SPRINT] };
    expect(stepIds("mood-tracker", { ...base, moodEntries: ONE })).not.toContain(
      "mood-sprint-compare"
    );
    expect(stepIds("mood-tracker", { ...base, moodEntries: THREE })).toContain(
      "mood-sprint-compare"
    );
    expect(stepIds("one-on-one", { teamMembers: [], moodEntries: ONE })).not.toContain(
      "one-on-one-mood"
    );
    expect(stepIds("one-on-one", { teamMembers: [], moodEntries: THREE })).toContain(
      "one-on-one-mood"
    );
  });

  it("Card Decks picks a light card", () => {
    const mood = teamMood(ONE, [], TODAY);
    expect(mood.average).toBeNull();
    expect(moodLine(mood)).toBe(
      "Fewer than three people have checked in on the Mood Tracker in the last 14 days, so there is no team mood to go on: Amr picks a light card."
    );
  });
});
