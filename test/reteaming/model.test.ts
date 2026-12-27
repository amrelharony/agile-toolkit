// @vitest-environment node
/**
 * Reteaming's model: the reader that every page, verb and next step shares,
 * moves and sizes from the people's two placements, the map note and the
 * warnings, the board, teams renamed and removed in one write, people and
 * checklist lines added within their caps, the status rules, the start
 * form's check, Suggest a split's targets, and the decision's text.
 */

import { describe, expect, it } from "vitest";
import { layoutProblems } from "@/lib/boards/model";
import {
  EXAMPLE_ON_MAP as MEDDLERS_EXAMPLE_ON_MAP,
  mapHasExample as meddlersMapHasExample,
} from "@/lib/meddlers/model";
import {
  CHECK_IN_DAYS,
  EXAMPLE_ON_MAP,
  addDays,
  blankReteaming,
  boardCards,
  boardLayout,
  checkInDay,
  checkInDue,
  decisionText,
  doneByQuarter,
  fitsRow,
  mapHasExample,
  mapNote,
  movesOf,
  normalizeReteaming,
  patternLinesFor,
  peopleFromMap,
  readReteamings,
  reteamingWarnings,
  splitTargets,
  teamProblem,
  teamSizes,
  validateReteaming,
  withCardPlaced,
  withChecklistLines,
  withLine,
  withPeopleAdded,
  withSplit,
  withStatus,
  withTeamRemoved,
  withTeamRenamed,
} from "@/lib/reteaming/model";
import { COMMON_LINES, PATTERNS, patternOf, suggestedLines } from "@/lib/reteaming/patterns";
import { RETEAMING_MAX, type OrgTeam, type Reteaming } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { ORG_TEAM, RETEAMING } from "../stores/phase44-fixtures";

const AT = "2026-11-20T09:00:00.000Z";
const TODAY = "2026-12-01";

const change = (over: Partial<Reteaming> = {}): Reteaming => ({
  id: "reteam_1",
  title: "Payments splits",
  pattern: "grow-and-split",
  status: "planned",
  teams: ["Payments", "Cards", "Refunds"],
  people: [],
  checklist: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const person = (id: string, label: string, from?: string, to?: string, role?: string) => ({
  id,
  label,
  ...(from ? { from } : {}),
  ...(to ? { to } : {}),
  ...(role ? { role } : {}),
});
const team = (over: Partial<OrgTeam> & Pick<OrgTeam, "id" | "name">): OrgTeam => ({
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

let n = 0;
const ids = () => `id${++n}`;

describe("the patterns", () => {
  it("names five patterns, each with when to use it and a starter checklist", () => {
    expect(PATTERNS.map((p) => p.id)).toEqual([
      "one-by-one",
      "grow-and-split",
      "isolation",
      "merge",
      "switch",
    ]);
    expect(PATTERNS.map((p) => p.name)).toEqual([
      "One by one",
      "Grow and split",
      "Isolation",
      "Merging",
      "Switching",
    ]);
    for (const p of PATTERNS) {
      expect(p.useWhen.length).toBeGreaterThan(20);
      expect(p.lines.length).toBeGreaterThanOrEqual(5);
      for (const line of [...p.lines, ...COMMON_LINES]) {
        expect(line.text.length).toBeLessThanOrEqual(RETEAMING_MAX.item);
      }
    }
    expect(patternOf("nope").id).toBe("one-by-one");
  });

  it("suggests the pattern's lines then the common ones, without those already there", () => {
    const merge = patternOf("merge");
    const lines = suggestedLines(
      "merge",
      [{ text: `  ${merge.lines[0].text.toUpperCase()} ` }],
      50
    );
    expect(lines[0]).toEqual(merge.lines[1]);
    expect(lines).toHaveLength(merge.lines.length - 1 + COMMON_LINES.length);
    expect(suggestedLines("merge", [], 3)).toHaveLength(3);
  });
});

describe("readReteamings", () => {
  it("reads the base's fixture as it is, but for its map stamp, kept only while done", () => {
    const { appliedAt, ...planned } = RETEAMING;
    expect(appliedAt).toBeDefined();
    expect(normalizeReteaming(RETEAMING)).toEqual(planned);
    expect(normalizeReteaming({ ...RETEAMING, status: "done" })).toEqual({
      ...RETEAMING,
      status: "done",
    });
  });

  it("repairs a malformed row: unknowns read as the first, teams and labels once, from and to among the teams", () => {
    const r = normalizeReteaming({
      id: "reteam_x",
      pattern: "reorg",
      status: "soon",
      teams: ["Payments", " payments ", "Cards", 7, ""],
      people: [
        { id: "p1", label: "Ana", from: "payments", to: "Nowhere", role: "Dev" },
        { id: "p2", label: "ana", from: "Cards" },
        { id: "p1", label: "Sam" },
        { id: "p3", label: "  " },
        { label: "No id" },
      ],
      checklist: [
        { id: "c1", text: "Tell them", when: "later", done: "yes", due: "2026-13-01" },
        { id: "c2", text: "" },
      ],
      appliedAt: AT,
      sentTo: [{ route: "decision", targetId: "d1", at: AT }, { route: "nope" }],
    })!;
    expect(r.title).toBe("Untitled change");
    expect(r.pattern).toBe("one-by-one");
    expect(r.status).toBe("idea");
    expect(r.teams).toEqual(["Payments", "Cards"]);
    expect(r.people).toEqual([{ id: "p1", label: "Ana", from: "Payments", role: "Dev" }]);
    expect(r.checklist).toEqual([{ id: "c1", text: "Tell them", when: "before" }]);
    // Applied only while done.
    expect(r.appliedAt).toBeUndefined();
    expect(r.sentTo).toEqual([{ route: "decision", targetId: "d1", at: AT }]);
  });

  it("caps every list, drops rows without an id, and sorts the newest change first", () => {
    const many = Array.from({ length: 70 }, (_, i) => ({ id: `p${i}`, label: `P${i}` }));
    const rows = readReteamings([
      { ...change({ id: "a", updatedAt: "2026-11-01T00:00:00Z" }), people: many },
      change({ id: "b", updatedAt: "2026-11-05T00:00:00Z" }),
      { title: "no id" },
      null,
    ]);
    expect(rows.map((r) => r.id)).toEqual(["b", "a"]);
    expect(rows[1].people).toHaveLength(RETEAMING_MAX.people);
    expect(readReteamings("nope")).toEqual([]);
  });
});

describe("moves and sizes", () => {
  const r = change({
    people: [
      person("1", "Ana", "Payments", "Cards"),
      person("2", "Sam", "Payments", "Payments"),
      person("3", "Lea", undefined, "Refunds"),
      person("4", "Kim", "Payments"),
    ],
  });

  it("counts a move as a team after that differs from the team before", () => {
    expect(movesOf(r).map((m) => [m.person, m.from, m.to])).toEqual([
      ["Ana", "Payments", "Cards"],
      ["Lea", null, "Refunds"],
      ["Kim", "Payments", null],
    ]);
  });

  it("sizes each team before and after from the people listed", () => {
    expect(teamSizes(r)).toEqual([
      { team: "Payments", before: 3, after: 1 },
      { team: "Cards", before: 0, after: 1 },
      { team: "Refunds", before: 0, after: 1 },
    ]);
  });

  it("notes a team the map says is bigger than the people listed", () => {
    const map = [
      team({ id: "t1", name: "payments", members: ["A", "B", "C", "D", "E", "F", "G"] }),
    ];
    expect(mapNote(r, map)).toEqual(["The map says payments has 7 people; 3 are listed here."]);
    expect(mapNote(r, [team({ id: exampleId("t"), name: "Payments", size: 9 })])).toEqual([]);
  });
});

describe("reteamingWarnings", () => {
  it("warns about a team over nine, a team losing more than half, and a team not on the map", () => {
    const people = Array.from({ length: 10 }, (_, i) =>
      person(`p${i}`, `P${i}`, "Payments", "Cards")
    );
    const r = change({ people });
    const map = [team({ id: "t1", name: "Payments" })];
    expect(reteamingWarnings(r, [r], map, TODAY)).toEqual([
      "Payments loses 10 of its 10 people.",
      "Cards would have 10 people after the change. Nine is a common upper limit for one team.",
      "Cards isn't on the team map. It will be added to the map when you apply the change.",
    ]);
    // With no map, nothing is said about it.
    expect(reteamingWarnings(r, [r], [], TODAY)).toHaveLength(2);
  });

  it("warns about someone who moved in another done change within 90 days, by label", () => {
    const earlier = change({
      id: "reteam_old",
      title: "Ana joins",
      status: "done",
      date: addDays(TODAY, -40),
      people: [person("x", "ana", undefined, "Payments")],
    });
    const older = { ...earlier, id: "reteam_older", date: addDays(TODAY, -91) };
    const r = change({
      people: [
        person("1", "Ana", "Payments", "Cards"),
        person("2", "Sam", "Payments", "Payments"),
        person("3", "Kim", "Payments", "Payments"),
      ],
    });
    expect(reteamingWarnings(r, [r, earlier, older], [], TODAY)).toEqual([
      "Ana also moved in “Ana joins” 40 days ago.",
    ]);
    // An example change never counts.
    expect(reteamingWarnings(r, [r, { ...earlier, id: exampleId("old") }], [], TODAY)).toEqual([]);
  });
});

describe("the board", () => {
  const r = change({
    teams: ["Payments", "A team with a name far longer than forty characters"],
    people: [person("1", "Ana", "Payments", "Payments"), person("2", "Lea")],
  });

  it("is a sound layout: the teams as columns, labels cut to 40 with the full name as the hint", () => {
    const layout = boardLayout(r);
    expect(layoutProblems(layout)).toEqual([]);
    expect(layout.columns[1].label).toHaveLength(40);
    expect(layout.columns[1].hint).toBe(r.teams[1]);
    expect(layout.tray?.label).toBe("Not in these teams");
  });

  it("puts each person where they'll be after, and a move sets their team after", () => {
    const cards = boardCards(r);
    expect(cards.map((c) => [c.id, c.col])).toEqual([
      ["1", "team-1"],
      ["2", null],
    ]);
    const moved = withCardPlaced(r, [{ ...cards[1], col: "team-2" }], "2");
    expect(moved.people[1].to).toBe(r.teams[1]);
    // To the tray: not in these teams after.
    const left = withCardPlaced(r, [{ ...cards[0], col: null }], "1");
    expect(left.people[0]).toEqual({ id: "1", label: "Ana", from: "Payments" });
  });
});

describe("teams", () => {
  const r = change({
    people: [person("1", "Ana", "Payments", "Cards"), person("2", "Lea", "Cards", "Payments")],
  });

  it("renames a team and every person's team with it", () => {
    const next = withTeamRenamed(r, 0, "Payins");
    expect(next.teams).toEqual(["Payins", "Cards", "Refunds"]);
    expect(next.people.map((p) => [p.from, p.to])).toEqual([
      ["Payins", "Cards"],
      ["Cards", "Payins"],
    ]);
  });

  it("removes a team, leaving its people without a team there", () => {
    const next = withTeamRemoved(r, 1);
    expect(next.teams).toEqual(["Payments", "Refunds"]);
    expect(next.people).toEqual([
      { id: "1", label: "Ana", from: "Payments" },
      { id: "2", label: "Lea", to: "Payments" },
    ]);
  });

  it("refuses a blank, long, repeated name or an eleventh team", () => {
    expect(teamProblem(r, " ")).toBe("Name the team.");
    expect(teamProblem(r, "x".repeat(61))).toMatch(/60 characters/);
    expect(teamProblem(r, "cards")).toBe("cards is already one of this change's teams.");
    expect(teamProblem(r, "Cards", 1)).toBeNull();
    const full = change({ teams: Array.from({ length: 10 }, (_, i) => `T${i}`) });
    expect(teamProblem(full, "New")).toMatch(/10 teams at most/);
  });
});

describe("people and lines", () => {
  it("adds people where they are now, skipping repeated labels and past the cap", () => {
    const r = change({ people: [person("1", "Ana", "Payments", "Payments")] });
    const next = withPeopleAdded(
      r,
      [{ label: "ana" }, { label: "Sam", from: "cards", role: "Tester" }, { label: "Lea" }],
      ids
    );
    expect(next.skipped).toBe(1);
    expect(next.reteaming.people.slice(1)).toEqual([
      { id: next.added[0], label: "Sam", from: "Cards", to: "Cards", role: "Tester" },
      { id: next.added[1], label: "Lea" },
    ]);
    const full = change({
      people: Array.from({ length: 60 }, (_, i) => person(`p${i}`, `P${i}`)),
    });
    expect(withPeopleAdded(full, [{ label: "One more" }]).skipped).toBe(1);
  });

  it("offers the map's members of the change's teams, examples left out", () => {
    const r = change();
    const map = [
      team({ id: "t1", name: "payments", members: ["Ana", "Sam"] }),
      team({ id: exampleId("t2"), name: "Cards", members: ["Example person"] }),
    ];
    expect(peopleFromMap(r, map)).toEqual([
      { label: "Ana", from: "Payments" },
      { label: "Sam", from: "Payments" },
    ]);
  });

  it("offers a long name as the change keeps it, marked, and a person in two teams once", () => {
    // Offered under the long name, it was never found on the board: it stayed
    // on offer after it was added.
    const long = "x".repeat(70);
    const map = [
      team({ id: "t1", name: "Payments", members: [long, "Sam"] }),
      team({ id: "t2", name: "Cards", members: ["sam"] }),
    ];
    expect(peopleFromMap(change(), map)).toEqual([
      { label: "x".repeat(60), from: "Payments", cut: true },
      { label: "Sam", from: "Payments" },
    ]);
  });

  it("adds checklist lines not there yet, and counts the ones that don't fit", () => {
    const r = change({
      checklist: [{ id: "c1", text: "Agree what each new team will own", when: "before" }],
    });
    expect(patternLinesFor(r)[0].text).toBe(
      "Decide who goes where together with the people involved"
    );
    const full = change({
      checklist: Array.from({ length: 29 }, (_, i) => ({
        id: `c${i}`,
        text: `Line ${i}`,
        when: "after" as const,
      })),
    });
    const next = withChecklistLines(
      full,
      [
        { text: "Line 1", when: "after" },
        { text: "New one", when: "day" },
        { text: "Another", when: "day" },
      ],
      ids
    );
    expect(next.added).toHaveLength(1);
    expect(next.skipped).toBe(1);
    expect(next.reteaming.checklist).toHaveLength(30);
  });

  it("ticks a line and drops a cleared owner", () => {
    const r = change({
      checklist: [{ id: "c1", text: "Tell them", when: "before", owner: "Ana" }],
    });
    expect(withLine(r, "c1", { done: true, owner: undefined }).checklist[0]).toEqual({
      id: "c1",
      text: "Tell them",
      when: "before",
      done: true,
    });
    expect(withLine(r, "nope", { done: true })).toBe(r);
  });
});

describe("the status", () => {
  it("dates a done change, never after today, and sets the check-in four weeks on", () => {
    const planned = change({ date: "2026-12-20" });
    const done = withStatus(planned, "done", TODAY);
    expect("reteaming" in done && done.reteaming).toMatchObject({
      status: "done",
      date: TODAY,
      checkInOn: addDays(TODAY, CHECK_IN_DAYS),
    });
    expect(withStatus(planned, "done", TODAY, "2026-12-02")).toEqual({
      problem: "A change that's done can't be dated after today.",
    });
    const past = withStatus(change({ date: "2026-11-20" }), "done", TODAY);
    expect("reteaming" in past && past.reteaming.date).toBe("2026-11-20");
  });

  it("drops the map stamp when it leaves done", () => {
    const applied = change({ status: "done", appliedAt: AT, date: "2026-11-01" });
    const back = withStatus(applied, "planned", TODAY);
    expect("reteaming" in back && back.reteaming.appliedAt).toBeUndefined();
  });

  /** The change after each status in turn, saved and read between them. */
  const through = (r: Reteaming, today: string, ...statuses: Reteaming["status"][]) =>
    statuses.reduce((cur, status) => {
      const out = withStatus(cur, status, today);
      if ("problem" in out) throw new Error(out.problem);
      return normalizeReteaming(JSON.parse(JSON.stringify(out.reteaming)))!;
    }, r);

  // Finding 208: the arrow keys pass Done on the way to Dropped.
  it("keeps the plan when done is passed or picked by mistake", () => {
    const planned = change({ date: "2027-03-01" });
    expect(through(planned, TODAY, "done", "planned")).toEqual(planned);
    expect(through(planned, TODAY, "done", "dropped", "planned")).toEqual(planned);
    // An idea with no day has none again.
    const idea = change({ status: "idea" });
    expect(through(idea, TODAY, "planned", "done", "dropped", "idea")).toEqual(idea);
    // Done on its day, the check-in is four weeks from there.
    const back = through(planned, TODAY, "done", "planned");
    expect(checkInDay(through(back, "2027-03-01", "done"))).toBe("2027-03-29");
  });

  it("leaves alone a check-in day that was set, and a day changed while it was done", () => {
    const set = change({ date: "2027-03-01", checkInOn: "2027-04-12" });
    expect(through(set, TODAY, "done", "planned")).toEqual(set);
    const done = through(change({ date: "2027-03-01" }), TODAY, "done");
    const edited = through({ ...done, date: "2026-11-28" }, TODAY, "planned");
    expect(edited.date).toBe("2026-11-28");
    expect(edited).not.toHaveProperty("dayMoved");
    // A day given with the status wins over the plan.
    const given = withStatus(done, "planned", TODAY, "2027-02-01");
    expect("reteaming" in given && given.reteaming.date).toBe("2027-02-01");
    // Done moved to another day takes its check-in along, and keeps the plan it had before.
    const again = withStatus(done, "done", TODAY, "2026-11-30");
    expect("reteaming" in again && again.reteaming.checkInOn).toBe("2026-12-28");
    expect("reteaming" in again && through(again.reteaming, TODAY, "planned")).toEqual(
      change({ date: "2027-03-01" })
    );
  });

  it("is due a check-in once done and its day has come", () => {
    const r = change({ status: "done", date: "2026-10-01" });
    expect(checkInDay(r)).toBe("2026-10-29");
    expect(checkInDue(r, TODAY)).toBe(true);
    expect(checkInDue({ ...r, checkInOn: "2026-12-05" }, TODAY)).toBe(false);
    expect(checkInDue({ ...r, status: "planned" }, TODAY)).toBe(false);
  });
});

describe("starting one", () => {
  it("needs a title and one to ten teams, each once", () => {
    expect(validateReteaming({ title: " ", why: "", date: "2026-02-30", teams: [] })).toEqual({
      ok: false,
      errors: {
        title: "Give the change a title, such as “Payments splits in two”.",
        date: "Pick a day.",
        teams: "Add at least one team the change is about.",
      },
    });
    expect(
      validateReteaming({ title: "x", why: "", date: "", teams: ["Cards", "cards"] })
    ).toMatchObject({ ok: false, errors: { teams: "Each team once." } });
    expect(
      validateReteaming({ title: " Split ", why: " Too big ", date: "2026-12-20", teams: ["A"] })
    ).toEqual({
      ok: true,
      values: { title: "Split", why: "Too big", date: "2026-12-20", teams: ["A"] },
    });
  });

  it("starts planned with a day, else an idea, with the pattern's checklist", () => {
    const r = blankReteaming({
      id: "reteam_new",
      pattern: "merge",
      values: { title: "Merge", teams: ["A", "B"] },
      now: AT,
      makeId: ids,
    });
    expect(r.status).toBe("idea");
    expect(r.checklist.map((c) => c.text)).toEqual(patternOf("merge").lines.map((l) => l.text));
    expect(fitsRow(r)).toBe(true);
    expect(
      blankReteaming({
        id: "x",
        pattern: "merge",
        values: { title: "Merge", teams: ["A"], date: TODAY },
        now: AT,
      }).status
    ).toBe("planned");
  });
});

describe("Suggest a split", () => {
  it("offers a grow-and-split team of four or more and two teams that start empty", () => {
    const people = Array.from({ length: 4 }, (_, i) =>
      person(`p${i}`, `P${i}`, "Payments", "Payments")
    );
    const r = change({ people });
    const split = splitTargets(r)!;
    expect(split.from).toBe("Payments");
    expect(split.into).toEqual(["Cards", "Refunds"]);
    expect(splitTargets({ ...r, pattern: "merge" })).toBeNull();
    expect(splitTargets({ ...r, people: people.slice(0, 3) })).toBeNull();
    const next = withSplit(
      r,
      [
        ["P0", "p1"],
        ["P2", "P3"],
      ],
      split.into
    );
    expect(next.people.map((p) => p.to)).toEqual(["Cards", "Cards", "Refunds", "Refunds"]);
  });
});

describe("the decision and the history", () => {
  it("titles the decision with the pattern and says how many move", () => {
    const r = change({
      why: "Too many for one stand-up.",
      people: [person("1", "Ana", "Payments", "Cards"), person("2", "Sam", "Payments", "Payments")],
    });
    expect(decisionText(r)).toEqual({
      title: "Payments splits (Grow and split)",
      description: "Too many for one stand-up.\n\n1 person moves.",
    });
    expect(decisionText(change()).description).toBe("0 people move.");
  });

  it("counts done changes by quarter, examples left out", () => {
    expect(
      doneByQuarter([
        change({ id: "a", status: "done", date: "2026-11-02" }),
        change({ id: "b", status: "done", date: "2026-10-02" }),
        change({ id: "c", status: "done", date: "2026-05-02" }),
        change({ id: exampleId("d"), status: "done", date: "2026-11-02" }),
        change({ id: "e", status: "planned", date: "2026-11-02" }),
      ])
    ).toEqual([
      { quarter: "2026 Q4", count: 2 },
      { quarter: "2026 Q2", count: 1 },
    ]);
  });

  it("keeps the base's map fixture readable", () => {
    expect(mapNote(change({ teams: ["Payments"] }), [ORG_TEAM])).toEqual([
      "The map says Payments has 2 people; 0 are listed here.",
    ]);
  });
});

describe("Team Types' example on the map", () => {
  it("is spotted in the stored rows, malformed ones included", () => {
    expect(mapHasExample(undefined)).toBe(false);
    expect(mapHasExample([null, { id: 3 }, { id: "orgteam_1" }])).toBe(false);
    expect(mapHasExample([{ id: "orgteam_1" }, { id: "example-t1" }])).toBe(true);
  });

  it("is refused in the same words by Reteaming and the Team Structure Game", () => {
    expect(EXAMPLE_ON_MAP).toBe(MEDDLERS_EXAMPLE_ON_MAP);
    expect(meddlersMapHasExample([{ id: "example-t1" }])).toBe(true);
  });
});
