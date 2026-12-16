import { describe, expect, it } from "vitest";
import {
  NO_ROUND_LINES,
  lineFromPost,
  linesAfterSave,
  linesAfterUndo,
  linesFromPosts,
  linesOfRound,
  listsOfSave,
  plainLineNow,
  resaveWords,
  roundSave,
  unsaveLines,
  type RoundLines,
  type SavedLine,
} from "@/lib/realtime/wall-room/collect";

/**
 * A wall round's posts as lines for a tool's list: the shared helper lifted
 * from Kickoff's "Collect from the room" (whose tests run it through its own
 * names, unchanged).
 */

const post = (text: string, merged: string[] = []) => ({ text, votes: 0, merged });

describe("lineFromPost", () => {
  it("is the post's text, then what was merged into it as (also: …)", () => {
    expect(lineFromPost(post("Fewer meetings"), 200)).toBe("Fewer meetings");
    expect(
      lineFromPost(post("Fewer meetings", ["No Friday meetings", "Shorter standups"]), 200)
    ).toBe("Fewer meetings (also: No Friday meetings; Shorter standups)");
  });

  it("is one line, with runs of spaces and line breaks as one space", () => {
    expect(lineFromPost(post("  Pair  on\nbugs  "), 200)).toBe("Pair on bugs");
  });

  it("cuts to max with an ellipsis, never splitting an emoji", () => {
    const cut = lineFromPost(post("a".repeat(30)), 10);
    expect(cut).toBe(`${"a".repeat(9)}…`);
    expect(cut).toHaveLength(10);
    const emoji = lineFromPost(post(`${"a".repeat(8)}😀😀😀`), 10);
    expect(emoji.length).toBeLessThanOrEqual(10);
    expect(emoji.endsWith("…")).toBe(true);
    expect(emoji).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    // Exactly at max: kept whole.
    expect(lineFromPost(post("b".repeat(10)), 10)).toBe("b".repeat(10));
  });
});

describe("linesFromPosts", () => {
  const posts = [
    post("Ship smaller"),
    post("Fewer meetings", ["No meetings on Friday"]),
    post("ship   SMALLER"),
    post("   "),
    post("Pair on bugs"),
  ];

  it("keeps the posts' order, without blanks or repeats (case and spaces ignored)", () => {
    expect(linesFromPosts(posts, [], 10, 200)).toEqual({
      texts: ["Ship smaller", "Fewer meetings (also: No meetings on Friday)", "Pair on bugs"],
      left: 0,
    });
  });

  it("leaves out lines the list already holds", () => {
    expect(linesFromPosts(posts, ["  pair ON bugs"], 10, 200).texts).toEqual([
      "Ship smaller",
      "Fewer meetings (also: No meetings on Friday)",
    ]);
  });

  it("takes only as many as there is room for, and counts the rest", () => {
    expect(linesFromPosts(posts, [], 2, 200)).toEqual({
      texts: ["Ship smaller", "Fewer meetings (also: No meetings on Friday)"],
      left: 1,
    });
    expect(linesFromPosts(posts, [], 0, 200)).toEqual({ texts: [], left: 3 });
  });

  it("reads a room that isn't a whole number of lines safely", () => {
    expect(linesFromPosts(posts, [], -2, 200)).toEqual({ texts: [], left: 3 });
    expect(linesFromPosts(posts, [], Number.NaN, 200)).toEqual({ texts: [], left: 3 });
    expect(linesFromPosts(posts, [], 1.7, 200).texts).toHaveLength(1);
  });

  it("compares lines after the cut, so two long posts that cut alike count once", () => {
    const long = [post(`${"x".repeat(20)} one`), post(`${"x".repeat(20)} two`)];
    expect(linesFromPosts(long, [], 5, 10).texts).toEqual([`${"x".repeat(9)}…`]);
  });

  it("has nothing to give from no posts", () => {
    expect(linesFromPosts([], ["a"], 5, 200)).toEqual({ texts: [], left: 0 });
  });
});

describe("roundSave: a round saved again keeps one line per post", () => {
  type Item = { id: string; text: string; owner?: string };
  const line = (p: { text: string; merged: string[] }) => lineFromPost(p, 200);
  let n = 0;

  /** Save `posts` into `items` as a tool does: the plan, written, and the round's lines after. */
  function saveInto(items: Item[], posts: { text: string; merged: string[] }[], kept: RoundLines) {
    const plan = roundSave(posts, {
      kept,
      list: "goals",
      items,
      now: (l) =>
        plainLineNow(
          items.find((i) => i.id === l.id),
          l
        ),
      room: 10 - items.length,
      line,
    });
    const dropped = new Set(plan.drop.map((l) => l.id));
    const changed = new Map(plan.keep.map((k) => [k.line.id, k.text]));
    const added = plan.add.map((a) => ({ id: `n${++n}`, text: a.text }));
    const next = [
      ...items
        .filter((i) => !dropped.has(i.id))
        .map((i) => (changed.has(i.id) ? { ...i, text: changed.get(i.id)! } : i)),
      ...added,
    ];
    return { plan, items: next, kept: linesAfterSave(kept, plan, "goals", added), added };
  }

  const texts = (items: Item[]) => items.map((i) => i.text);

  it("with nothing kept, is the first save: the same lines as linesFromPosts", () => {
    const posts = [post("Ship smaller"), post("ship  SMALLER"), post(" "), post("Pair on bugs")];
    const plan = roundSave(posts, {
      kept: linesOfRound(NO_ROUND_LINES, "r1"),
      list: "goals",
      items: [{ id: "x", text: "pair on bugs" }],
      now: () => "as-saved",
      room: 5,
      line,
    });
    expect(plan.add.map((a) => a.text)).toEqual(
      linesFromPosts(posts, ["pair on bugs"], 5, 200).texts
    );
    expect(plan).toMatchObject({ drop: [], keep: [], left: 0 });
  });

  it("changes a post's line in place when it took a merge, and takes the merged-away post's line out", () => {
    const first = saveInto(
      [{ id: "mine", text: "Typed by hand" }],
      [post("Ship weekly"), post("Ship every week")],
      linesOfRound(NO_ROUND_LINES, "r1")
    );
    expect(texts(first.items)).toEqual(["Typed by hand", "Ship weekly", "Ship every week"]);
    const weekly = first.items[1].id;
    const again = saveInto(first.items, [post("Ship weekly", ["Ship every week"])], first.kept);
    expect(texts(again.items)).toEqual(["Typed by hand", "Ship weekly (also: Ship every week)"]);
    // The same line, changed where it was.
    expect(again.items[1].id).toBe(weekly);
    expect(again.plan.add).toEqual([]);
    // Saved once more, as it stands: nothing to change.
    const third = saveInto(again.items, [post("Ship weekly", ["Ship every week"])], again.kept);
    expect(third.plan).toMatchObject({ drop: [], add: [], left: 0 });
    expect(third.plan.keep.every((k) => k.text === k.line.text)).toBe(true);
  });

  it("takes out a hidden post's line, keeps the rest, and adds a new post once", () => {
    const first = saveInto(
      [],
      [post("Fewer handoffs"), post("Ship weekly")],
      linesOfRound(NO_ROUND_LINES, "r1")
    );
    const again = saveInto(first.items, [post("Ship weekly"), post("Pair more")], first.kept);
    expect(texts(again.items)).toEqual(["Ship weekly", "Pair more"]);
    expect(again.plan.drop.map((l) => l.text)).toEqual(["Fewer handoffs"]);
  });

  it("leaves a line the host edited or deleted alone, and never adds its post again", () => {
    const first = saveInto(
      [],
      [post("Ship weekly"), post("Fewer handoffs")],
      linesOfRound(NO_ROUND_LINES, "r1")
    );
    const edited = first.items
      .filter((i) => i.text !== "Fewer handoffs")
      .map((i) => ({ ...i, text: "Ship every Friday" }));
    const again = saveInto(
      edited,
      [post("Ship weekly", ["Ship each week"]), post("Fewer handoffs")],
      first.kept
    );
    expect(texts(again.items)).toEqual(["Ship every Friday"]);
    // Given an owner since: theirs too, even with its text as it was.
    const owned = saveInto(
      [{ ...first.items[0], owner: "Sam" }],
      [post("Ship weekly", ["Ship each week"])],
      first.kept
    );
    expect(owned.items).toEqual([{ ...first.items[0], owner: "Sam" }]);
  });

  it("takes the round's lines out of the list it went in before, as the round goes in another now", () => {
    const first = saveInto([], [post("Ship weekly")], linesOfRound(NO_ROUND_LINES, "r1"));
    const plan = roundSave([post("Ship weekly")], {
      kept: first.kept,
      list: "risks",
      items: [],
      now: () => "as-saved",
      room: 5,
      line,
    });
    expect(plan.drop.map((l) => [l.list, l.text])).toEqual([["goals", "Ship weekly"]]);
    expect(plan.add.map((a) => [a.text, a.from?.list])).toEqual([["Ship weekly", "goals"]]);
    expect(resaveWords(plan)).toBe("1 moved here");
  });

  describe("a round saved again into another list with too little room", () => {
    /** The round saved into "goals" first, then planned for "values" with `room` left. */
    const moveTo = (room: number, posts: { text: string; merged: string[] }[], kept: RoundLines) =>
      roundSave(posts, { kept, list: "values", items: [], now: () => "as-saved", room, line });
    const where = (lines: SavedLine[]) => lines.map((l) => [l.list, l.text]);

    it("leaves every saved line where it was when the list is full, so no post is left with no line", () => {
      const first = saveInto([], [post("A"), post("B")], linesOfRound(NO_ROUND_LINES, "r1"));
      const plan = moveTo(0, [post("A"), post("B"), post("C")], first.kept);
      expect(plan).toMatchObject({ drop: [], add: [], left: 1, stayed: 2 });
      expect(plan.keep.map((k) => [k.line.list, k.text])).toEqual([
        ["goals", "A"],
        ["goals", "B"],
      ]);
      expect(listsOfSave(plan, "values")).toEqual(["values"]);
    });

    it("gives the room to a post with no line first, then moves saved lines in the posts' order", () => {
      const first = saveInto([], [post("A"), post("B")], linesOfRound(NO_ROUND_LINES, "r1"));
      const one = moveTo(1, [post("A"), post("B"), post("C")], first.kept);
      expect(one.add.map((a) => [a.text, a.from])).toEqual([["C", undefined]]);
      expect(one).toMatchObject({ drop: [], left: 0, stayed: 2 });
      const two = moveTo(2, [post("A"), post("B"), post("C")], first.kept);
      expect(two.add.map((a) => [a.text, a.from?.text])).toEqual([
        ["A", "A"],
        ["C", undefined],
      ]);
      // A line comes out of "goals" only as its new line goes in.
      expect(where(two.drop)).toEqual([["goals", "A"]]);
      expect(two.keep.map((k) => [k.line.list, k.text])).toEqual([["goals", "B"]]);
      expect(two).toMatchObject({ left: 0, stayed: 1 });
      expect(resaveWords(two)).toBe("1 moved here");
    });

    it("changes a line that stays in place when its post took a merge, and takes the merged-away line out", () => {
      const first = saveInto([], [post("X"), post("Y")], linesOfRound(NO_ROUND_LINES, "r1"));
      const plan = moveTo(0, [post("X", ["Y"])], first.kept);
      expect(plan.keep.map((k) => [k.line.list, k.line.text, k.text])).toEqual([
        ["goals", "X", "X (also: Y)"],
      ]);
      expect(where(plan.drop)).toEqual([["goals", "Y"]]);
      expect(plan).toMatchObject({ add: [], left: 0, stayed: 1 });
      expect(resaveWords(plan)).toBe("1 changed, 1 taken out");
      expect(listsOfSave(plan, "values")).toEqual(["values", "goals"]);
    });

    it("takes a line out of the list it was in when the list the round goes in holds its post already", () => {
      const first = saveInto([], [post("A")], linesOfRound(NO_ROUND_LINES, "r1"));
      const plan = roundSave([post("A")], {
        kept: first.kept,
        list: "values",
        items: [{ id: "v1", text: "a" }],
        now: () => "as-saved",
        room: 0,
        line,
      });
      expect(where(plan.drop)).toEqual([["goals", "A"]]);
      expect(plan).toMatchObject({ add: [], keep: [], left: 0, stayed: 0 });
      expect(resaveWords(plan)).toBe("1 taken out");
    });
  });

  it("counts the room a line taken out frees", () => {
    const first = saveInto([], [post("A"), post("B")], linesOfRound(NO_ROUND_LINES, "r1"));
    const plan = roundSave([post("A"), post("C")], {
      kept: first.kept,
      list: "goals",
      items: first.items,
      now: () => "as-saved",
      room: 0,
      line,
    });
    expect(plan).toMatchObject({ add: [{ text: "C" }], left: 0 });
    expect(plan.drop.map((l) => l.text)).toEqual(["B"]);
  });

  it("keeps two posts that read the same as two lines with repeats", () => {
    const plan = roundSave([post("Great demo"), post("Great demo")], {
      kept: linesOfRound(NO_ROUND_LINES, "r1"),
      list: "",
      items: [{ id: "f0", text: "Great demo" }],
      now: () => "as-saved",
      room: Infinity,
      line,
      repeats: true,
    });
    expect(plan.add.map((a) => a.text)).toEqual(["Great demo", "Great demo"]);
  });

  it("starts afresh for another round", () => {
    const first = saveInto([], [post("A")], linesOfRound(NO_ROUND_LINES, "r1"));
    expect(linesOfRound(first.kept, "r1")).toBe(first.kept);
    expect(linesOfRound(first.kept, "r2").lines.size).toBe(0);
  });

  it("puts a save's lines back as they were on Undo, and its kept lines with them", () => {
    const first = saveInto([], [post("A"), post("B")], linesOfRound(NO_ROUND_LINES, "r1"));
    const again = saveInto(first.items, [post("A", ["B"]), post("C")], first.kept);
    expect(texts(again.items)).toEqual(["A (also: B)", "C"]);
    const back = unsaveLines(again.items, first.items, {
      added: new Set(again.added.map((a) => a.id)),
      changed: new Set(again.plan.keep.map((k) => k.line.id)),
      dropped: new Set(again.plan.drop.map((l) => l.id)),
    });
    expect(back).toEqual(first.items);
    const ids = [
      ...again.plan.drop.map((l) => l.id),
      ...again.plan.keep.map((k) => k.line.id),
      ...again.added.map((a) => a.id),
    ];
    const kept = linesAfterUndo(again.kept, first.kept, ids, (id) => back.some((i) => i.id === id));
    expect(Array.from(kept.lines.values())).toEqual(Array.from(first.kept.lines.values()));
    // A round opened since keeps its own lines.
    const other: RoundLines = { round: "r2", lines: new Map<string, SavedLine>() };
    expect(linesAfterUndo(other, first.kept, ids, () => true)).toBe(other);
  });
});
