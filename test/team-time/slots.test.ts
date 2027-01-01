/**
 * Meeting times: the burden of a meeting's worst minute on each person's
 * clock, the ranking (the past skipped, the cap), answers filled from hours,
 * tallies and the best slot, and the Quick Vote labels (UTC, 30 characters
 * at most, 12 at most).
 */

import { describe, expect, it } from "vitest";
import { VOTE_LIMITS } from "@/lib/realtime/vote-room/protocol";
import {
  QUICK_VOTE_SLOTS,
  RANKED_SLOTS_MAX,
  answerNames,
  answerRowIndex,
  bestSlot,
  burden,
  fillFromHours,
  quickVoteLabels,
  rankSlots,
  tallies,
} from "@/lib/team-time/slots";
import { LINK_OPTION_CHARS } from "@/lib/quick-vote/link";
import {
  TEAM_TIME_MAX,
  type TeamTimeAnswer,
  type TeamTimePoll,
} from "@/lib/stores/workspace-types";
import { AT, london, newYork, person, t, tokyo } from "./fixtures";

const hour = (start: string, minutes = 60) => [t(start), t(start) + minutes * 60_000] as const;

describe("burden", () => {
  it("is 0 in hours, 1 early or late, 2 at night or on a day off", () => {
    expect(burden(london, ...hour("2026-11-16T10:00:00Z"))).toBe(0);
    expect(burden(london, ...hour("2026-11-16T08:00:00Z"))).toBe(1);
    expect(burden(london, ...hour("2026-11-16T17:00:00Z"))).toBe(1);
    expect(burden(london, ...hour("2026-11-16T06:00:00Z"))).toBe(2);
    expect(burden(london, ...hour("2026-11-16T21:30:00Z"))).toBe(2);
    expect(burden(london, ...hour("2026-11-21T12:00:00Z"))).toBe(2);
  });

  it("counts a night shift's hours past midnight as in hours", () => {
    const night = person({ id: "n", timeZone: "Europe/London", start: "22:00", end: "06:00" });
    expect(burden(night, ...hour("2026-11-21T03:00:00Z"))).toBe(0);
    expect(burden(night, ...hour("2026-11-21T12:00:00Z"))).toBe(2);
    expect(burden(night, ...hour("2026-11-17T12:00:00Z"))).toBe(1);
  });
});

describe("rankSlots", () => {
  it("ranks the times everyone is in hours first, the earliest first, never in the past", () => {
    const ranked = rankSlots([london, newYork], {
      minutes: 60,
      from: t("2026-11-16T10:10:00Z"),
      days: 1,
    });
    expect(ranked.slice(0, 6).map((s) => s.start.slice(11, 16))).toEqual([
      "14:00",
      "14:30",
      "15:00",
      "15:30",
      "16:00",
      "16:30",
    ]);
    expect(ranked[0]).toMatchObject({ night: 0, outside: 0, burdens: { london: 0, ny: 0 } });
    expect(ranked.every((s) => t(s.start) >= t("2026-11-16T10:10:00Z"))).toBe(true);
    // Then fewest at night, then fewest early or late.
    const keys = ranked.map((s) => s.night * 100 + s.outside);
    expect([...keys].sort((a, b) => a - b)).toEqual(keys);
  });

  it("returns at most 20, and nothing without people", () => {
    const ranked = rankSlots([london, newYork, tokyo], {
      minutes: 30,
      from: t(AT),
      days: 14,
    });
    expect(ranked).toHaveLength(RANKED_SLOTS_MAX);
    expect(rankSlots([], { minutes: 30, from: t(AT) })).toEqual([]);
  });
});

const poll = (over: Partial<TeamTimePoll> = {}): TeamTimePoll => ({
  id: "p1",
  title: "Review",
  minutes: 60,
  slots: [
    { id: "a", start: "2026-11-17T10:00:00.000Z" },
    { id: "b", start: "2026-11-17T15:00:00.000Z" },
  ],
  answers: [],
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

describe("answers and tallies", () => {
  it("fills each person's missing picks from their hours, keeping what's recorded", () => {
    const names = new Map([
      ["london", "Lou"],
      ["ny", "Noor"],
    ]);
    const filled = fillFromHours(
      poll({ answers: [{ name: "lou", picks: { a: "no" } }] }),
      [london, newYork],
      names
    );
    expect(filled).toEqual([
      { personId: "london", name: "lou", picks: { a: "no", b: "yes" } },
      { personId: "ny", name: "Noor", picks: { a: "no", b: "yes" } },
    ]);
  });

  it("finds a person's answers under the name their row keeps after a rename, once each", () => {
    // The roster renamed Lou to Louise; the answer was recorded as "Lou".
    const shown = (id: string) => (id === "london" ? "Louise" : "Noor");
    const names = answerNames([london, newYork], shown);
    expect(names.get("london")).toEqual(["Louise", "Lou"]);
    const p = poll({ answers: [{ name: "Lou", picks: { a: "no" } }] });
    expect(answerRowIndex(p.answers, names.get("london")!)).toBe(0);
    const filled = fillFromHours(p, [london, newYork], names);
    expect(filled).toEqual([
      { personId: "london", name: "Louise", picks: { a: "no", b: "yes" } },
      { personId: "ny", name: "Noor", picks: { a: "no", b: "yes" } },
    ]);
    expect(tallies({ ...p, answers: filled }).a).toEqual({ yes: 0, maybe: 0, no: 2 });
  });

  it("matches an answer to a renamed guest before any newer person with that name", () => {
    const renamed = { ...london, name: "Lou Jones" };
    const newcomer = { ...newYork, id: "new", name: "Lou" };
    const rows = [newcomer, renamed];
    const names = answerNames(rows, (id) => rows.find((p) => p.id === id)!.name);
    const answered = poll({
      answers: [{ personId: london.id, name: "Lou", picks: { a: "maybe" } }],
    });
    expect(answerRowIndex(answered.answers, ["Lou"], newcomer.id)).toBe(-1);
    expect(answerRowIndex(answered.answers, ["Lou Jones"], renamed.id)).toBe(0);
    const result = fillFromHours(answered, rows, names);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      personId: "london",
      name: "Lou Jones",
      picks: { a: "maybe" },
    });
    expect(result[1]).toMatchObject({ personId: "new", name: "Lou", picks: { a: "no" } });
  });

  it("adds nobody new past the poll's 50 answers", () => {
    const people = Array.from({ length: TEAM_TIME_MAX.people }, (_, i) =>
      person({ id: `p${i}`, name: `P${i}` })
    );
    const names = new Map(people.map((p) => [p.id, p.name]));
    const p = poll({ answers: [{ name: "Kim", picks: { a: "yes" } }] });
    const filled = fillFromHours(p, people, names);
    expect(filled).toHaveLength(TEAM_TIME_MAX.answers);
    expect(filled[0]).toEqual({ name: "Kim", picks: { a: "yes" } });
    expect(filled.at(-1)?.name).toBe(`P${TEAM_TIME_MAX.answers - 2}`);
  });

  it("never takes someone else's name today as another name of a person", () => {
    const guest = person({ id: "guest", name: "Lou" });
    const names = answerNames([london, guest], (id) => (id === "london" ? "Louise" : "Lou"));
    expect(names.get("london")).toEqual(["Louise"]);
    expect(names.get("guest")).toEqual(["Lou"]);
  });

  it("tallies yes, if needed and no, and picks the slot most can make", () => {
    const p = poll({
      answers: [
        { name: "Lou", picks: { a: "yes", b: "yes" } },
        { name: "Noor", picks: { a: "no", b: "maybe" } },
        { name: "Taro", picks: { a: "yes", b: "yes" } },
      ],
    });
    expect(tallies(p)).toEqual({
      a: { yes: 2, maybe: 0, no: 1 },
      b: { yes: 2, maybe: 1, no: 0 },
    });
    expect(bestSlot(p)).toBe("b");
    expect(bestSlot(poll())).toBeNull();
  });

  // Tuesday was "most can make it" with 5 yes and 2 no, over a Wednesday
  // that all seven could make, three of them if needed.
  it.each<[string, [number, number, number], [number, number, number], string | null]>([
    ["everyone over the most yes", [5, 0, 2], [4, 3, 0], "b"],
    ["everyone if needed over six yes and a no", [6, 0, 1], [0, 7, 0], "b"],
    ["the most yes when the same number can", [4, 1, 0], [3, 2, 0], "a"],
    ["the later time when more want it", [3, 2, 0], [4, 1, 0], "b"],
    ["one person who could, over nobody", [0, 0, 2], [0, 1, 1], "b"],
    ["none when nobody can make either", [0, 0, 3], [0, 0, 3], null],
  ])("marks %s", (_, a, b, best) => {
    const picks = ([yes, maybe, no]: [number, number, number]) => [
      ...Array<TeamTimeAnswer>(yes).fill("yes"),
      ...Array<TeamTimeAnswer>(maybe).fill("maybe"),
      ...Array<TeamTimeAnswer>(no).fill("no"),
    ];
    const [forA, forB] = [picks(a), picks(b)];
    const answers = forA.map((pick, i) => ({ name: `P${i}`, picks: { a: pick, b: forB[i] } }));
    expect(bestSlot(poll({ answers }))).toBe(best);
  });

  it("breaks a tie by the earliest time", () => {
    const p = poll({ answers: [{ name: "Lou", picks: { a: "yes", b: "yes" } }] });
    expect(bestSlot(p)).toBe("a");
  });
});

describe("Quick Vote labels", () => {
  it("sends at most the 12 options a live round takes, each in UTC and short enough", () => {
    expect(QUICK_VOTE_SLOTS).toBe(VOTE_LIMITS.maxChoiceOptions);
    const slots = Array.from({ length: 20 }, (_, i) => ({
      id: `s${i}`,
      start: new Date(t("2026-11-17T09:00:00Z") + i * 3_600_000).toISOString(),
    }));
    const labels = quickVoteLabels(poll({ slots }));
    expect(labels).toHaveLength(12);
    expect(labels[0]).toBe("Tue 17 Nov 09:00 UTC");
    for (const l of labels) expect(l.length).toBeLessThanOrEqual(LINK_OPTION_CHARS);
  });
});
