// @vitest-environment node
/**
 * lib/management-kit/sorts.ts — the motivator and values sorts and the
 * team's values: the board's cards and back (order, moves, piles, top
 * five), a person's sort (moves only against a change, a teammate only with
 * a name), the team's view merged only from 3 sorts and without examples,
 * values of one's own ("own-1" … "own-10", the lowest free), top-five counts
 * and the shortlist only from 3 sorts, a set's form, its vote cleared when
 * the shortlist changes, agreeing and back to draft, counted hands, and the
 * lines (3 a value, agreed values only, what stops a send).
 */

import { describe, expect, it } from "vitest";
import {
  EXAMPLE_SET_NOT_SENT,
  LINE_NEEDS_FILLING,
  SORTS_MIN,
  addLines,
  agreeProblem,
  applyHandCounts,
  backToDraft,
  cleanTop,
  defaultAgreed,
  fullMotivatorOrder,
  lineSendProblem,
  lineTextProblem,
  mergeMotivatorSorts,
  mergedBesideTeamViews,
  onePerPerson,
  motivatorCards,
  movedDown,
  movesCount,
  newValueSet,
  nextOwnId,
  ownValueProblem,
  personalMotivatorSort,
  personalValuesSort,
  pilesFromCards,
  rankedShortlist,
  shortlistFromSorts,
  sortFromMotivatorCards,
  teamOrder,
  teamSortFromSorts,
  topCards,
  topFiveCounts,
  topFiveCountsBesideSets,
  topFiveSorts,
  topFromCards,
  validateHandCounts,
  validateValueSet,
  valueName,
  valueSetDraftOf,
  valuesPileCards,
  withAgreed,
  withLineText,
  withOwnValue,
  withValueSetDetails,
  withoutLine,
} from "@/lib/management-kit/sorts";
import {
  MOTIVATOR_IDS,
  VALUES_DECK_IDS,
  type MotivatorId,
  type MotivatorSort,
  type TeamValueSet,
  type ValuesSort,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

const AT = "2026-11-20T09:00:00.000Z";

const personal = (id: string, order: MotivatorId[], over: Partial<MotivatorSort> = {}) =>
  ({
    id,
    kind: "personal",
    date: "2026-11-20",
    order: fullMotivatorOrder(order),
    createdAt: AT,
    updatedAt: AT,
    ...over,
  }) as MotivatorSort;

const valuesSort = (id: string, top: string[], over: Partial<ValuesSort> = {}): ValuesSort => ({
  id,
  date: "2026-11-20",
  piles: Object.fromEntries(top.map((v) => [v, "most" as const])),
  top,
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const set = (over: Partial<TeamValueSet> = {}): TeamValueSet => ({
  id: "tvs_1",
  title: "What we work by",
  date: "2026-11-20",
  shortlist: ["openness", "focus", "courage", "fun"],
  agreed: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

describe("motivator sorts", () => {
  it("maps a sort to the board's cards and back, moves included", () => {
    const order = fullMotivatorOrder(["mastery", "goal"]);
    const cards = motivatorCards({ order, moves: { goal: -1, mastery: 1 } });
    expect(cards.map((c) => c.ref)).toEqual(order);
    expect(cards[0]).toMatchObject({
      id: "mastery",
      text: "Mastery",
      col: "order",
      order: 0,
      shift: 1,
    });
    expect(cards[1].shift).toBe(-1);
    expect(sortFromMotivatorCards(cards)).toEqual({ order, moves: { mastery: 1, goal: -1 } });
    // Without a change, the cards carry no shift.
    expect(motivatorCards({ order, moves: { goal: -1 } }, false).some((c) => c.shift)).toBe(false);
  });

  it("holds all ten once, refilling and dropping as the reader does", () => {
    const order = fullMotivatorOrder(["status", "nope", "status", "goal"]);
    expect(order).toHaveLength(10);
    expect(order.slice(0, 2)).toEqual(["status", "goal"]);
    expect(new Set(order).size).toBe(10);
    const back = sortFromMotivatorCards(motivatorCards({ order: order.slice(0, 3), moves: {} }));
    expect(back.order).toHaveLength(10);
  });

  it("lists the cards a change moves down, and counts the moves", () => {
    const s = { order: [...MOTIVATOR_IDS], moves: { order: -1, power: 1, curiosity: -1 } as const };
    expect(movedDown(s)).toEqual(["curiosity", "order"]);
    expect(movesCount(s.moves)).toBe(3);
  });

  it("keeps moves only against a change, and a teammate only with a name", () => {
    const base = { order: [...MOTIVATOR_IDS], moves: { goal: 1 as const }, person: "", change: "" };
    const plain = personalMotivatorSort(base, "mot_1", AT, "2026-11-20");
    expect(plain).not.toHaveProperty("moves");
    expect(plain).not.toHaveProperty("change");
    const named = personalMotivatorSort(
      { ...base, change: "  New team  ", person: "Sam", teamMemberId: "member_1" },
      "mot_1",
      AT,
      "2026-11-20"
    );
    expect(named).toMatchObject({ kind: "personal", person: "Sam", teamMemberId: "member_1" });
    expect(named.change).toBe("New team");
    expect(named.moves).toEqual({ goal: 1 });
    const anonymous = personalMotivatorSort(
      { ...base, teamMemberId: "member_1" },
      "mot_1",
      AT,
      "d"
    );
    expect(anonymous).not.toHaveProperty("teamMemberId");
  });

  it("merges only from 3 personal sorts, leaving examples out", () => {
    const sorts = [
      personal("mot_a", ["mastery", "curiosity"]),
      personal("mot_b", ["mastery", "goal"]),
      personal(exampleId("mot"), ["status"]),
      { ...personal("mot_t", ["power"]), kind: "team" } as MotivatorSort,
    ];
    expect(mergeMotivatorSorts(sorts)).toBeNull();
    const three = [...sorts, personal("mot_c", ["curiosity", "mastery"])];
    const merged = mergeMotivatorSorts(three)!;
    expect(merged.sorts).toBe(SORTS_MIN);
    expect(merged.order[0]).toBe("mastery");
    expect(merged.averagePlace.mastery).toBeCloseTo(1.3, 1);
    expect(merged.points.reduce((a, b) => a + b, 0)).toBe(3 * 45);
    const team = teamSortFromSorts(merged, "mot_team", AT, "2026-11-21");
    expect(team).toMatchObject({ kind: "team", source: "sorts", ballots: 3, order: merged.order });
    expect(JSON.stringify(team)).not.toContain("person");
    expect(teamOrder(team)[0]).toEqual({ id: "mastery", place: 1, averagePlace: 1.3 });
  });

  it("gives equal average places the same place in the team's order", () => {
    // Points out of 3 sorts: two level at first, one alone, the rest level at the end.
    const order = [...MOTIVATOR_IDS];
    const points = order.map((_, i) => (i < 2 ? 24 : i === 2 ? 20 : 5));
    const places = teamOrder({ order, points, ballots: 3 }).map((x) => x.place);
    expect(places).toEqual([1, 1, 2, 3, 3, 3, 3, 3, 3, 3]);
    // With no points to go by, the order itself is the place.
    expect(teamOrder({ order }).map((x) => x.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("keeps the merged view from readers beside a team view saved a sort or two away", () => {
    const three = [
      personal("mot_a", ["mastery"]),
      personal("mot_b", ["goal"]),
      personal("mot_c", ["curiosity"]),
    ];
    const four = [...three, personal("mot_d", ["status"])];
    const view = teamSortFromSorts(mergeMotivatorSorts(three)!, "mot_v", AT, "2026-11-21");
    const merged4 = mergeMotivatorSorts(four);
    expect(mergedBesideTeamViews(mergeMotivatorSorts(three), [view])).not.toBeNull();
    expect(mergedBesideTeamViews(merged4, [view])).toBeNull();
    // A view from the room, or an example's, says nothing about the saved sorts.
    expect(mergedBesideTeamViews(merged4, [{ ...view, source: "room" }])).toBe(merged4);
    expect(mergedBesideTeamViews(merged4, [{ ...view, id: exampleId("mot-v") }])).toBe(merged4);
    expect(mergedBesideTeamViews(null, [view])).toBeNull();

    const sets = [
      set({ shortlist: ["openness", "fun"], counts: { openness: 3 }, ballots: 3, source: "sorts" }),
    ];
    const tally = (n: number) => ({ sorts: n, counts: { openness: 3, fun: 0 } });
    expect(topFiveCountsBesideSets(tally(3), sets)).toEqual(tally(3));
    expect(topFiveCountsBesideSets(tally(5), sets)).toBeNull();
    expect(topFiveCountsBesideSets({ sorts: 3, counts: { openness: 2, fun: 1 } }, sets)).toBeNull();
    expect(topFiveCountsBesideSets(tally(6), sets)).toEqual(tally(6));
  });

  it("counts each person once, by their newest sort, so one person's sorts never make a team view", () => {
    const ana = (id: string, date: string, first: MotivatorId) =>
      personal(id, [first], { person: id === "mot_1" ? "Ana" : " ana ", date });
    const sorts = [
      ana("mot_1", "2026-11-01", "status"),
      ana("mot_2", "2026-11-20", "goal"),
      ana("mot_3", "2026-11-10", "power"),
    ];
    expect(onePerPerson(sorts).map((s) => s.id)).toEqual(["mot_2"]);
    expect(mergeMotivatorSorts(sorts)).toBeNull();
    // Sorts with no name each count.
    const unnamed = [personal("mot_a", ["goal"]), personal("mot_b", ["goal"]), ...sorts];
    expect(mergeMotivatorSorts(unnamed)?.sorts).toBe(3);
    const values = [
      valuesSort("v1", ["fun"], { person: "Bo", date: "2026-11-01" }),
      valuesSort("v2", ["calm"], { person: "bo", date: "2026-11-02" }),
      valuesSort("v3", ["calm"]),
    ];
    expect(topFiveCounts(values)).toBeNull();
  });
});

describe("values sorts", () => {
  it("numbers a person's own values from the lowest free, ten at most", () => {
    expect(nextOwnId([])).toBe("own-1");
    expect(
      nextOwnId([
        { id: "own-1", name: "A" },
        { id: "own-3", name: "B" },
      ])
    ).toBe("own-2");
    const ten = Array.from({ length: 10 }, (_, i) => ({ id: `own-${i + 1}`, name: `V${i}` }));
    expect(nextOwnId(ten)).toBeNull();
    expect(ownValueProblem(ten, "Patience", "")).toBe("You have ten values of your own already.");
    expect(ownValueProblem([], "openness", "")).toBe("That value is in the deck already.");
    expect(ownValueProblem([], " ", "")).toBe("Name the value.");
    expect(ownValueProblem([], "x".repeat(41), "")).toBe("Keep the name to 40 characters.");
    const { custom, id } = withOwnValue([{ id: "own-2", name: "Calmness" }], "Patience", "We wait");
    expect(id).toBe("own-1");
    expect(custom.at(-1)).toEqual({ id: "own-1", name: "Patience", meaning: "We wait" });
    expect(valueName("own-1", custom)).toBe("Patience");
    expect(valueName("openness", custom)).toBe("Openness");
  });

  it("puts every value on the pile board and reads the piles back", () => {
    const custom = [{ id: "own-1", name: "Patience" }];
    const cards = valuesPileCards({ piles: { openness: "most", "own-1": "some" }, custom });
    expect(cards).toHaveLength(25);
    expect(cards.find((c) => c.id === "openness")?.col).toBe("most");
    expect(cards.find((c) => c.id === "own-1")).toMatchObject({ col: "some", text: "Patience" });
    expect(cards.find((c) => c.id === "fun")?.col).toBeNull();
    expect(pilesFromCards(cards)).toEqual({ openness: "most", "own-1": "some" });
  });

  it("keeps the top five within the Matters most pile", () => {
    const piles = { openness: "most", focus: "most", fun: "less" } as const;
    expect(cleanTop(["fun", "focus", "focus", "openness"], { ...piles })).toEqual([
      "focus",
      "openness",
    ]);
    const cards = topCards({ piles: { ...piles }, custom: [], top: ["focus"] });
    expect(cards.map((c) => [c.id, c.col])).toEqual([
      ["focus", "top"],
      ["openness", null],
    ]);
    expect(topFromCards(cards)).toEqual(["focus"]);
    const saved = personalValuesSort(
      {
        piles: { ...piles, ghost: "most" } as never,
        top: ["fun", "focus"],
        custom: [],
        person: "",
      },
      "vals_1",
      AT,
      "2026-11-20"
    );
    expect(saved.piles).toEqual(piles);
    expect(saved.top).toEqual(["focus"]);
  });

  it("counts top fives, and makes a shortlist, only from 3 sorts and deck values only", () => {
    const sorts = [
      valuesSort("vals_a", ["openness", "focus", "own-1"], {
        custom: [{ id: "own-1", name: "X" }],
      }),
      valuesSort("vals_b", ["openness", "fun"]),
      valuesSort(exampleId("vals"), ["calm"]),
    ];
    expect(topFiveCounts(sorts)).toBeNull();
    expect(shortlistFromSorts(sorts)).toBeNull();
    const three = [...sorts, valuesSort("vals_c", ["focus", "openness"])];
    expect(topFiveCounts(three)).toEqual({ sorts: 3, counts: { openness: 3, focus: 2, fun: 1 } });
    expect(shortlistFromSorts(three)).toEqual({
      sorts: 3,
      shortlist: ["openness", "focus", "fun"],
      counts: { openness: 3, focus: 2, fun: 1 },
    });
  });

  it("counts only sorts with a top five, so one person's top five never stands for the team", () => {
    const alice = valuesSort("vals_a", ["openness", "focus", "fun", "trust", "learning"]);
    // Saved with piles but no top five, and with a top five of one's own values only.
    const piles = valuesSort("vals_b", [], { piles: { calm: "most", fun: "some" } });
    const own = valuesSort("vals_c", ["own-1"], {
      piles: { "own-1": "most" },
      custom: [{ id: "own-1", name: "Patience" }],
    });
    const blank = valuesSort("vals_d", [], { piles: {} });
    expect(topFiveSorts([alice, piles, blank]).map((s) => s.id)).toEqual(["vals_a"]);
    expect(topFiveCounts([alice, piles, blank])).toBeNull();
    expect(topFiveCounts([alice, piles, own])).toBeNull();
    expect(shortlistFromSorts([alice, piles, own])).toBeNull();
    // A person's newest sort is theirs, even when it has no top five.
    const newer = { ...piles, id: "vals_e", person: "Bo", date: "2026-11-21" };
    const older = { ...valuesSort("vals_f", ["calm"]), person: "bo" };
    expect(topFiveSorts([alice, newer, older]).map((s) => s.id)).toEqual(["vals_a"]);
    // Three people with a top five each: counted.
    const three = [alice, piles, valuesSort("vals_g", ["fun"]), valuesSort("vals_h", ["focus"])];
    expect(topFiveCounts(three)).toEqual({
      sorts: 3,
      counts: { openness: 1, focus: 2, fun: 2, trust: 1, learning: 1 },
    });
  });
});

describe("team value sets", () => {
  it("checks the form: a title, a note's cap, a shortlist of 2 to 10", () => {
    const ok = validateValueSet({
      title: " Ours ",
      note: "",
      shortlist: ["openness", "fun"],
      custom: [],
    });
    expect(ok).toEqual({
      ok: true,
      values: { title: "Ours", note: "", shortlist: ["openness", "fun"], custom: [] },
    });
    const bad = validateValueSet({
      title: "",
      note: "x".repeat(1001),
      shortlist: ["openness", "ghost"],
      custom: [],
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors).toEqual({
        title: "Give the set a title.",
        note: "Keep the note to 1,000 characters.",
        shortlist: "Pick at least 2 values for the shortlist.",
      });
    }
  });

  it("keeps counts from the saved sorts on a new set, and the team's own values it uses", () => {
    const s = newValueSet(
      {
        title: "Ours",
        note: "",
        shortlist: ["openness", "own-1"],
        custom: [
          { id: "own-1", name: "Patience" },
          { id: "own-2", name: "Unused" },
        ],
      },
      "tvs_1",
      AT,
      "2026-11-20",
      { sorts: 4, counts: { openness: 3, focus: 2 } }
    );
    expect(s).toMatchObject({ counts: { openness: 3 }, ballots: 4, source: "sorts", agreed: [] });
    expect(s.custom).toEqual([{ id: "own-1", name: "Patience" }]);
  });

  it("clears the vote when the shortlist changes, and keeps it when it doesn't", () => {
    const voted = set({
      points: { openness: 9, focus: 3, courage: 6, fun: 0 },
      ballots: 3,
      source: "room",
    });
    const draft = { title: "New title", note: "n", shortlist: voted.shortlist, custom: [] };
    const same = withValueSetDetails(voted, draft, AT);
    expect(same).toMatchObject({ title: "New title", points: voted.points, ballots: 3 });
    const changed = withValueSetDetails(
      { ...voted, agreed: [] },
      { ...draft, shortlist: ["openness", "fun"] },
      AT
    );
    expect(changed).not.toHaveProperty("points");
    expect(changed).not.toHaveProperty("ballots");
    expect(changed.shortlist).toEqual(["openness", "fun"]);
  });

  it("saves only what the form changed since it opened, so another tab's save stays", () => {
    const at = set({ note: "Old note" });
    const opened = valueSetDraftOf(at);
    // Another tab adds a value and changes the note while the form is open.
    const meanwhile = set({
      note: "New note",
      shortlist: ["openness", "focus", "courage", "fun", "ownership"],
      points: { openness: 4, focus: 2, courage: 1, fun: 0, ownership: 9 },
      ballots: 4,
    });
    const next = withValueSetDetails(meanwhile, { ...opened, title: "Ours" }, AT, null, opened);
    expect(next).toMatchObject({
      title: "Ours",
      note: "New note",
      shortlist: meanwhile.shortlist,
      points: meanwhile.points,
      ballots: 4,
    });
  });

  it("checks values level with the third too, never one with no score, and splits no long tie", () => {
    const tied = set({ points: { openness: 4, focus: 9, courage: 6, fun: 4 }, ballots: 4 });
    expect(defaultAgreed(tied)).toEqual(["focus", "courage", "openness", "fun"]);
    const two = set({ points: { openness: 0, focus: 9, courage: 6, fun: 0 }, ballots: 4 });
    expect(defaultAgreed(two)).toEqual(["focus", "courage"]);
    const ids = VALUES_DECK_IDS.slice(0, 9);
    const level = set({
      shortlist: ids,
      points: Object.fromEntries(ids.map((id, i) => [id, i === 0 ? 9 : 2])),
      ballots: 4,
    });
    expect(defaultAgreed(level)).toEqual([ids[0]]);
    // No vote yet: the first three of the shortlist.
    expect(defaultAgreed(set())).toEqual(["openness", "focus", "courage"]);
  });

  it("ranks the shortlist, checks the top three to agree, and goes back to draft", () => {
    const voted = set({ points: { openness: 2, focus: 9, courage: 6, fun: 0 } });
    expect(rankedShortlist(voted).map((x) => x.id)).toEqual([
      "focus",
      "courage",
      "openness",
      "fun",
    ]);
    expect(rankedShortlist(set()).every((x) => x.score === null)).toBe(true);
    expect(defaultAgreed(voted)).toEqual(["focus", "courage", "openness"]);
    expect(agreeProblem(voted, [])).toBe("Pick at least one value to agree.");
    const agreed = withAgreed(voted, ["fun", "focus"], AT);
    expect(agreed).toMatchObject({ agreed: ["focus", "fun"], agreedAt: AT });
    const draft = backToDraft(
      { ...agreed, lines: [{ id: "l1", valueId: "fun", text: "We play." }] },
      AT
    );
    expect(draft.agreed).toEqual([]);
    expect(draft).not.toHaveProperty("agreedAt");
    expect(draft.lines).toHaveLength(1);
  });

  it("counts hands: whole numbers, each at most the people, three hands a person, from 3 people", () => {
    const shortlist = ["openness", "focus"];
    expect(
      validateHandCounts(shortlist, { counts: { openness: "3", focus: "2" }, people: "4" })
    ).toEqual({
      ok: true,
      counts: { openness: 3, focus: 2 },
      people: 4,
    });
    const bad = validateHandCounts(shortlist, {
      counts: { openness: "5", focus: "x" },
      people: "4",
    });
    expect(bad).toEqual({
      ok: false,
      errors: { openness: "More hands than people.", focus: "Enter a whole number, 0 or more." },
    });
    const few = validateHandCounts(shortlist, { counts: { openness: "1" }, people: "2" });
    expect(few.ok).toBe(false);
    if (!few.ok) expect(few.errors.people).toMatch(/from 3 people/);
    const many = validateHandCounts(["openness", "focus", "fun", "calm"], {
      counts: { openness: "3", focus: "3", fun: "3", calm: "1" },
      people: "3",
    });
    expect(many.ok).toBe(false);
    if (!many.ok) expect(many.errors.form).toMatch(/up to 3 values/);
    const counted = applyHandCounts(set({ points: { openness: 4 } }), { openness: 3 }, 4, AT);
    expect(counted).toMatchObject({
      counts: { openness: 3, focus: 0, courage: 0, fun: 0 },
      ballots: 4,
      source: "hands",
    });
    expect(counted).not.toHaveProperty("points");
  });

  it("adds lines for agreed values only, three a value, no repeats", () => {
    const agreed = set({ agreed: ["openness", "fun"] });
    const items = [
      { valueId: "openness", text: "We share bad news early." },
      { valueId: "openness", text: "we share bad news EARLY." },
      { valueId: "focus", text: "We finish first." },
      { valueId: "openness", text: "Two" },
      { valueId: "openness", text: "Three" },
      { valueId: "openness", text: "Four" },
      { valueId: "fun", text: "We play." },
    ];
    let n = 0;
    const out = addLines(agreed, items, () => `line_${++n}`, AT);
    expect(out.added.map((l) => l.text)).toEqual([
      "We share bad news early.",
      "Two",
      "Three",
      "We play.",
    ]);
    expect(out.left).toBe(3);
    expect(lineTextProblem(out.set, "WE PLAY.")).toBe("This set has that line already.");
    const edited = withLineText(out.set, "line_1", "We share bad news the same day.", AT);
    expect(edited.lines?.[0].text).toBe("We share bad news the same day.");
    expect(withoutLine(edited, "line_1", AT).lines).toHaveLength(3);
  });

  it("says why a line can't be sent: an example, or brackets to fill", () => {
    const line = { id: "l1", valueId: "fun", text: "We show Fun when we [say what we do]." };
    expect(lineSendProblem({ id: exampleId("tvs") }, { ...line, text: "We play." })).toBe(
      EXAMPLE_SET_NOT_SENT
    );
    expect(lineSendProblem({ id: "tvs_1" }, line)).toBe(LINE_NEEDS_FILLING);
    expect(lineSendProblem({ id: "tvs_1" }, { ...line, text: "We play." })).toBeNull();
  });
});
