import { beforeEach, describe, expect, it, vi } from "vitest";
import { putBackDoc } from "@/lib/utils/put-back-doc";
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

  it("leaves a changed list whole when nothing tells its records apart", () => {
    const row = (n: number) => ({ from: n });
    expect(putBackDoc([row(1), row(9)], [row(1), row(2)], [row(1)])).toEqual([row(1), row(9)]);
    expect(putBackDoc([row(1)], [row(1), row(2)], [row(1)])).toEqual([row(1), row(2)]);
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

  it("says what stays when it was changed again since", () => {
    expect(stillSaved(5, 3, "the vote")).toBe(false);
    expect(toastSpy).toHaveBeenCalledWith("Not undone: the vote changed again since.", {
      kind: "warning",
    });
  });
});
