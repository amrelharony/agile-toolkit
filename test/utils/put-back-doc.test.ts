import { beforeEach, describe, expect, it, vi } from "vitest";
import { putBackDoc, withOldIds } from "@/lib/utils/put-back-doc";
import { stillSaved } from "@/lib/utils/still-saved";

const toastSpy = vi.hoisted(() => vi.fn());
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));

beforeEach(() => {
  toastSpy.mockClear();
});

/** The Undo of a "Clear all": the old document back, over what was done since. */

interface Doc {
  title: string;
  people: { id: string; name: string }[];
  scores: Record<string, number>;
  note?: string;
  tags?: string[];
}
const was: Doc = {
  title: "Team",
  people: [
    { id: "a", name: "Mona" },
    { id: "b", name: "Omar" },
  ],
  scores: { a: 3, b: 5 },
  note: "Agreed in May",
  tags: ["core"],
};
const saved: Doc = { title: "", people: [], scores: {} };

describe("putBackDoc", () => {
  it("is the old document again when nothing changed since", () => {
    expect(putBackDoc(saved, was, saved)).toEqual(was);
  });

  it("keeps what was added since beside what comes back", () => {
    const now: Doc = {
      ...saved,
      people: [{ id: "c", name: "Sara" }],
      scores: { c: 1 },
      tags: ["new"],
    };
    expect(putBackDoc(now, was, saved)).toEqual({
      ...was,
      people: [...was.people, { id: "c", name: "Sara" }],
      scores: { c: 1, a: 3, b: 5 },
      tags: ["core", "new"],
    });
  });

  it("keeps a text or a score written again since", () => {
    const now: Doc = { ...saved, title: "New team", scores: { a: 1 } };
    const back = putBackDoc(now, was, saved);
    expect(back.title).toBe("New team");
    expect(back.scores).toEqual({ a: 1, b: 5 });
    expect(back.note).toBe("Agreed in May");
  });

  it("leaves alone what the change never touched", () => {
    const now: Doc = { ...saved, title: "Renamed since" };
    const kept = { ...saved, people: was.people };
    expect(putBackDoc(now, kept, saved)).toEqual({ ...now, people: was.people });
  });

  it("puts back a field the change removed, and drops one it added", () => {
    interface F {
      a?: number;
      b?: number;
      c?: number;
    }
    expect(putBackDoc<F>({ b: 2, c: 9 }, { a: 1 }, { b: 2 })).toEqual({ a: 1, c: 9 });
  });

  it("takes what the change put in a list that wasn't there, and keeps what was added since", () => {
    const saved: { notes?: string[]; title?: string } = { notes: ["Theirs"] };
    expect(putBackDoc({ notes: ["Theirs", "New"] }, {}, saved)).toEqual({ notes: ["New"] });
    // Emptied by hand since: the list is not there again, as before.
    expect(putBackDoc({ notes: [], title: "x" }, {}, saved)).toEqual({ title: "x" });
  });

  it("tells records without an id apart by their name", () => {
    const list = [
      { name: "Mona", points: 1 },
      { name: "Omar", points: 2 },
    ];
    const zero = list.map((x) => ({ ...x, points: 0 }));
    const now = [{ name: "Mona", points: 4 }, zero[1], { name: "Sara", points: 0 }];
    expect(putBackDoc(now, list, zero)).toEqual([now[0], list[1], now[2]]);
  });

  describe("a list whose records have no id and no name", () => {
    const row = (n: number) => ({ from: n });

    it("gets its old records back beside one added since", () => {
      expect(putBackDoc([row(1)], [row(1), row(2)], [row(1)])).toEqual([row(1), row(2)]);
      expect(putBackDoc([row(1), row(9)], [row(1), row(2)], [row(1)])).toEqual([
        row(1),
        row(2),
        row(9),
      ]);
      const twice = [row(1), row(1)];
      expect(putBackDoc([row(1), row(9)], twice, [row(1)])).toEqual([...twice, row(9)]);
    });

    it("stays as it is when the record the change wrote was changed since, and the caller hears of it", () => {
      const onKept = vi.fn();
      const now = [row(1), row(7)];
      expect(putBackDoc(now, [row(1), row(2)], [row(1), row(3)], onKept)).toBe(now);
      expect(onKept).toHaveBeenCalledTimes(1);
      // Not one the change wrote: the old records come back beside it.
      const edited = [row(7), row(9)];
      expect(putBackDoc(edited, [row(1), row(2)], [row(1)], onKept)).toEqual([
        row(7),
        row(2),
        row(9),
      ]);
      expect(onKept).toHaveBeenCalledTimes(1);
      // The record the change added, reworded since, or deleted since.
      expect(putBackDoc([row(1), row(4)], [row(1)], [row(1), row(3)], onKept)).toEqual([
        row(1),
        row(4),
      ]);
      expect(onKept).toHaveBeenCalledTimes(2);
      expect(putBackDoc([row(1)], [row(1)], [row(1), row(3)], onKept)).toEqual([row(1)]);
      // Written back by hand already.
      const old = [row(1), row(2)];
      expect(putBackDoc([...old], old, [row(1), row(3)], onKept)).toEqual(old);
      expect(onKept).toHaveBeenCalledTimes(2);
    });
  });

  it("takes out what the change put in a field that was missing", () => {
    interface F {
      log?: { at: string }[];
    }
    const saved: F = { log: [{ at: "one" }] };
    const now: F = { log: [{ at: "one" }, { at: "two" }] };
    expect(putBackDoc<F>(now, {}, saved)).toEqual({ log: [{ at: "two" }] });
    // Its last item gone since: no field again, as before.
    expect(putBackDoc<F>({ log: [] }, {}, saved)).toStrictEqual({});
  });

  it("puts back what the change took from a list that is gone since", () => {
    expect(putBackDoc<{ tags?: string[] }>({}, { tags: ["a", "b"] }, { tags: ["a"] })).toEqual({
      tags: ["b"],
    });
  });

  it("tells the caller once when something stays, and hands back the same document when all of it does", () => {
    const onKept = vi.fn();
    const now: Doc = { ...saved, title: "New team", scores: { a: 1 }, people: was.people };
    putBackDoc(now, was, saved, onKept);
    expect(onKept).toHaveBeenCalledTimes(1);
    const moved: Doc = { ...was, title: "Third" };
    expect(putBackDoc(moved, was, { ...was, title: "Second" }, onKept)).toBe(moved);
    expect(onKept).toHaveBeenCalledTimes(2);
  });

  it("says nothing when only a stamp is newer, or the old value is there already", () => {
    const onKept = vi.fn();
    const row = (name: string, note: string, updatedAt: string) => ({ name, note, updatedAt });
    const back = putBackDoc(row("B", "new", "3"), row("A", "", "1"), row("B", "", "2"), onKept);
    expect(back).toEqual(row("A", "new", "3"));
    putBackDoc(row("A", "new", "3"), row("A", "", "1"), row("B", "", "2"), onKept);
    expect(onKept).not.toHaveBeenCalled();
  });

  it("takes a document that came back from the account with its keys in another order for the same", () => {
    const rows = { rows: [{ from: 1, to: 2 }] };
    const synced = { rows: [{ to: 2, from: 1 }] };
    expect(putBackDoc(synced, { rows: [{ from: 5, to: 6 }] }, rows)).toEqual({
      rows: [{ from: 5, to: 6 }],
    });
  });
});

describe("stillSaved", () => {
  it("lets the old value back while the new one is as saved, in any key order", () => {
    expect(stillSaved({ b: 1, a: 2 }, { a: 2, b: 1 }, "the vote")).toBe(true);
    expect(stillSaved(undefined, null, "the vote")).toBe(true);
    expect(toastSpy).not.toHaveBeenCalled();
  });

  it("says nothing when the value before it is there again already", () => {
    expect(stillSaved("now", "next", "the place", "now")).toBe(false);
    expect(stillSaved(undefined, "next", "the place", null)).toBe(false);
    expect(toastSpy).not.toHaveBeenCalled();
    expect(stillSaved("later", "next", "the place", undefined)).toBe(false);
    expect(toastSpy).toHaveBeenCalledTimes(1);
  });

  it("says what stays when it was changed again since", () => {
    expect(stillSaved(5, 3, "the vote")).toBe(false);
    expect(toastSpy).toHaveBeenCalledWith("Not undone: the vote changed again since.", {
      kind: "warning",
    });
  });

  it("puts back the other entries of a map in a map that was written again since", () => {
    type Grid = { grid: Record<string, Record<string, number>> };
    const was: Grid = { grid: { ship: { ann: 3, sam: 1 }, test: { ann: 2 } } };
    const kept = vi.fn();
    expect(putBackDoc({ grid: { ship: { ann: 5 } } }, was, { grid: {} }, kept)).toEqual({
      grid: { ship: { ann: 5, sam: 1 }, test: { ann: 2 } },
    });
    expect(kept).toHaveBeenCalledTimes(1);
  });

  it("holds an item once when it was written again under a new id since the clear", () => {
    type Doc = {
      rows: { id: string; name: string; why?: string }[];
      cells: Record<string, string>;
    };
    const was: Doc = { rows: [{ id: "a", name: "Ann", why: "Lead" }], cells: { a: "x" } };
    const now: Doc = {
      rows: [
        { id: "n1", name: "Ann" },
        { id: "n2", name: "Bo" },
      ],
      cells: { n2: "y" },
    };
    const kept = vi.fn();
    const again = withOldIds(
      now,
      was,
      (d) => d.rows,
      (r) => r.name
    );
    expect(putBackDoc(again, was, { rows: [], cells: {} }, kept)).toEqual({
      rows: [was.rows[0], { id: "n2", name: "Bo" }],
      cells: { a: "x", n2: "y" },
    });
    expect(kept).not.toHaveBeenCalled();
    // Nothing written again: the document itself.
    const other: Doc = { rows: [{ id: "n2", name: "Bo" }], cells: {} };
    expect(
      withOldIds(
        other,
        was,
        (d) => d.rows,
        (r) => r.name
      )
    ).toBe(other);
    // An old row renamed to another old one's name isn't that one written again.
    const two: Doc = { rows: [...was.rows, { id: "b", name: "Bo" }], cells: { a: "x", b: "z" } };
    const renamed: Doc = { rows: [{ id: "a", name: "Bo" }], cells: { a: "x", b: "z" } };
    expect(
      withOldIds(
        renamed,
        two,
        (d) => d.rows,
        (r) => r.name
      )
    ).toBe(renamed);
  });
});
