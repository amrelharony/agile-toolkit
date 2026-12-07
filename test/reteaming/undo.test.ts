// @vitest-environment node
/**
 * Reteaming's Undo helpers (lib/reteaming/model): each takes back one edit
 * against the change as it is when Undo is pressed, so an edit made in
 * between stays. A removed line, person or team goes back at its old place
 * (a team with the people who were in it and have no team there since); a
 * rename is taken back while the team still has the new name; added lines
 * and people go only while they're there; a split's moves go back only for
 * people still where it put them. A full list or a taken name says why.
 */

import { describe, expect, it } from "vitest";
import {
  normalizeReteaming,
  removedLine,
  removedPerson,
  removedTeam,
  toMoves,
  withLine,
  withLineBack,
  withMovesUndone,
  withPersonBack,
  withPersonTo,
  withRenameUndone,
  withSplit,
  withTeamAdded,
  withTeamBack,
  withTeamRemoved,
  withTeamRenamed,
  withoutAddedLines,
  withoutAddedPeople,
  withoutLines,
} from "@/lib/reteaming/model";
import { RETEAMING_MAX, type Reteaming } from "@/lib/stores/workspace-types";

const AT = "2026-11-20T09:00:00.000Z";
const change = (over: Partial<Reteaming> = {}): Reteaming => ({
  id: "reteam_1",
  title: "Payments splits",
  pattern: "grow-and-split",
  status: "planned",
  teams: ["Payments", "Cards", "Refunds"],
  people: [
    { id: "p1", label: "Ana", from: "Payments", to: "Payments", role: "Developer" },
    { id: "p2", label: "Sam", from: "Payments", to: "Cards" },
    { id: "p3", label: "Lea", from: "Cards", to: "Payments" },
  ],
  checklist: [
    { id: "c1", text: "Agree what each new team will own", when: "before" },
    { id: "c2", text: "Move the board", when: "before" },
  ],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const asChange = (out: Reteaming | string | null): Reteaming => {
  if (out === null || typeof out === "string") throw new Error(`not a change: ${String(out)}`);
  return out;
};

describe("a removed line back", () => {
  it("goes back at its place, and a line ticked since stays ticked", () => {
    const r = change();
    const removed = removedLine(r, "c1")!;
    const now = withLine(withoutLines(r, ["c1"]), "c2", { done: true });
    expect(asChange(withLineBack(now, removed)).checklist).toEqual([
      r.checklist[0],
      { ...r.checklist[1], done: true },
    ]);
  });

  it("says why when it's on the checklist again or the list is full", () => {
    const r = change();
    const removed = removedLine(r, "c1")!;
    expect(withLineBack(r, removed)).toBe("That line is already on the checklist.");
    const full = {
      ...r,
      checklist: Array.from({ length: RETEAMING_MAX.checklist }, (_, i) => ({
        id: `x${i}`,
        text: `Line ${i}`,
        when: "after" as const,
      })),
    };
    expect(withLineBack(full, removed)).toBe(
      `A checklist holds ${RETEAMING_MAX.checklist} lines, so this one can't come back.`
    );
  });

  it("takes off only the lines an add put on, while they're there", () => {
    const r = change();
    expect(withoutAddedLines(r, ["c2"])!.checklist.map((c) => c.id)).toEqual(["c1"]);
    expect(withoutAddedLines(r, ["gone"])).toBeNull();
  });
});

describe("people back and taken off", () => {
  it("puts a removed person back at their place, in teams that are still the change's", () => {
    const r = change();
    const removed = removedPerson(r, "p2")!;
    const now = withTeamRemoved({ ...r, people: r.people.filter((p) => p.id !== "p2") }, 1);
    const back = asChange(withPersonBack(now, removed));
    expect(back.people.map((p) => p.id)).toEqual(["p1", "p2", "p3"]);
    // Cards is gone since: Sam is back from Payments, with no team after.
    expect(back.people[1]).toEqual({ id: "p2", label: "Sam", from: "Payments" });
    expect(normalizeReteaming(back)).toEqual(back);
  });

  it("says why when someone of that name is on the board again or it's full", () => {
    const r = change();
    const removed = removedPerson(r, "p2")!;
    const again = {
      ...r,
      people: [...r.people.filter((p) => p.id !== "p2"), { id: "p9", label: "sam" }],
    };
    expect(withPersonBack(again, removed)).toBe("Sam is already on the board.");
    const full = {
      ...r,
      people: Array.from({ length: RETEAMING_MAX.people }, (_, i) => ({
        id: `q${i}`,
        label: `Person ${i}`,
      })),
    };
    expect(withPersonBack(full, removed)).toBe(
      `A change lists ${RETEAMING_MAX.people} people at most, so Sam can't come back.`
    );
  });

  it("takes off only the people an add put on, while they're there", () => {
    const r = change();
    expect(withoutAddedPeople(r, ["p3"])!.people.map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(withoutAddedPeople(r, ["gone"])).toBeNull();
  });
});

describe("teams renamed and removed, taken back", () => {
  it("renames back with the people, while the team still has the new name", () => {
    const r = change();
    const renamed = withTeamRenamed(r, 1, "Card payments");
    expect(asChange(withRenameUndone(renamed, "Card payments", "Cards"))).toEqual(r);
    expect(withRenameUndone(withTeamRenamed(renamed, 1, "Other"), "Card payments", "Cards")).toBe(
      null
    );
    expect(withRenameUndone(withTeamAdded(renamed, "Cards"), "Card payments", "Cards")).toBe(
      "Cards is already one of this change's teams."
    );
  });

  it("puts a removed team back with its people, keeping a move made since", () => {
    const r = change();
    const removed = removedTeam(r, 0)!;
    let now = withTeamRemoved(r, 0);
    // Ana is put in Refunds after: that move stays.
    now = withPersonTo(now, "p1", "Refunds");
    const back = asChange(withTeamBack(now, removed));
    expect(back.teams).toEqual(r.teams);
    expect(back.people).toEqual([
      { id: "p1", label: "Ana", from: "Payments", to: "Refunds", role: "Developer" },
      { id: "p2", label: "Sam", from: "Payments", to: "Cards" },
      { id: "p3", label: "Lea", from: "Cards", to: "Payments" },
    ]);
    expect(withTeamBack(withTeamAdded(now, "payments"), removed)).toBe(
      "Payments is already one of this change's teams."
    );
  });
});

describe("a split taken back", () => {
  it("moves back only the people still where the split put them", () => {
    const r = change({ teams: ["Payments", "Cards", "Refunds"] });
    const split = withSplit(r, [["Ana"], ["Lea"]], ["Cards", "Refunds"]);
    const moved = toMoves(r, split);
    expect(moved).toEqual([
      { id: "p1", was: "Payments", now: "Cards" },
      { id: "p3", was: "Payments", now: "Refunds" },
    ]);
    // Lea is moved again after the split: she stays where she was moved.
    const now = withPersonTo(split, "p3", "Cards");
    const back = withMovesUndone(now, moved)!;
    expect(back.people.map((p) => [p.id, p.to])).toEqual([
      ["p1", "Payments"],
      ["p2", "Cards"],
      ["p3", "Cards"],
    ]);
    expect(withMovesUndone(r, moved)).toBeNull();
  });
});
