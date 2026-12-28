import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { TeamMember, Workspace } from "@/lib/stores/workspace-types";

/**
 * Team page: renaming or removing someone and the work under their name.
 * Owners are typed names in every tool, so both used to leave the items
 * behind with nothing said.
 */

const undo = vi.hoisted(() => ({
  calls: [] as { label: string; description?: string; apply: () => void; revert: () => void }[],
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; description?: string; apply: () => void; revert: () => void }) => {
    undo.calls.push(a);
    a.apply();
  },
}));

import { TeamClient } from "@/app/(meta)/team/team-client";
import { personKey } from "@/app/(tools)/standup/model";

const PRIYA: TeamMember = { id: "m1", name: "Priya", role: "Developer" };
const OMAR: TeamMember = { id: "m2", name: "Omar" };

const DAY = "2026-12-01T09:00:00.000Z";
const theirs = (): Partial<Workspace> => ({
  stories: [
    { id: "s1", title: "Checkout", status: "in_progress", owner: "Priya" },
    { id: "s2", title: "Refunds", status: "todo", owner: "priya " },
    { id: "s3", title: "Search", status: "todo", owner: "Omar" },
  ],
  risks: [
    {
      id: "r1",
      title: "Late vendor",
      probability: 3,
      impact: 4,
      status: "open",
      raisedAt: DAY,
      owner: "Priya",
    },
  ],
});
const finished = { id: "s4", title: "Login", status: "done", owner: "Priya" } as const;

const ws = () => useWorkspaceStore.getState();
const owners = () => [...ws().stories, ...ws().risks].map((i) => i.owner);
const names = () => ws().teamMembers.map((m) => m.name);
/** What the standup's board walk shows for someone (standup/board-walk.tsx). */
const walk = (name: string) =>
  ws()
    .stories.filter((s) => personKey(s.owner) === personKey(name))
    .map((s) => s.title);

function open(state: Partial<Workspace> = theirs(), members = [PRIYA, OMAR]) {
  useWorkspaceStore.setState({ ...state, teamMembers: members });
  render(<TeamClient />);
}
function rename(from: string, to: string) {
  fireEvent.click(screen.getByRole("button", { name: `Edit ${from}` }));
  fireEvent.change(screen.getByRole("textbox", { name: /^Name/ }), { target: { value: to } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
}
const remove = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name: `Remove ${name}` }));

beforeEach(() => {
  undo.calls = [];
  useWorkspaceStore.setState({
    teamMembers: [],
    stories: [],
    risks: [],
    retroBoards: [],
    meetingNotes: [],
    okrs: [],
    impediments: [],
    standupEntries: [],
    whiteboardObjects: [],
  });
});

describe("Team page — a new name", () => {
  it("offers to rename their items, and the board walk then shows them", () => {
    open();
    rename("Priya", "Priya Kapoor");
    expect(names()).toEqual(["Priya Kapoor", "Omar"]);

    const ask = screen.getByRole("dialog", { name: "Rename Priya's items too?" });
    expect(ask).toHaveTextContent("3 open items are still under “Priya”.");
    expect(
      within(ask)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
    ).toEqual(["2 stories in Sprint Cockpit", "1 risk in Risk Register"]);
    expect(walk("Priya Kapoor")).toEqual([]);

    fireEvent.click(within(ask).getByRole("button", { name: "Rename 3 items" }));
    expect(owners()).toEqual(["Priya Kapoor", "Priya Kapoor", "Omar", "Priya Kapoor"]);
    expect(walk("Priya Kapoor")).toEqual(["Checkout", "Refunds"]);
    expect(screen.queryByRole("dialog")).toBeNull();

    // Undo puts the owners back as they were typed, and leaves the new name.
    expect(undo.calls).toHaveLength(1);
    expect(undo.calls[0].label).toBe("Renamed 3 items to “Priya Kapoor”");
    act(() => undo.calls[0].revert());
    expect(owners()).toEqual(["Priya", "priya ", "Omar", "Priya"]);
    expect(names()).toEqual(["Priya Kapoor", "Omar"]);
  });

  it("takes finished items along: it is the same person", () => {
    open({ ...theirs(), stories: [...theirs().stories!, finished] });
    rename("Priya", "Priya Kapoor");
    const ask = screen.getByRole("dialog");
    expect(ask).toHaveTextContent("4 items are still under “Priya”, 3 of them open.");
    fireEvent.click(within(ask).getByRole("button", { name: "Rename 4 items" }));
    expect(ws().stories[3].owner).toBe("Priya Kapoor");
  });

  it("counts an action carried from retro to retro once, and renames every copy", () => {
    const action = (id: string, more: object) => ({
      id,
      text: "Write the runbook",
      isActionItem: true,
      assignee: "Priya",
      ...more,
    });
    open({
      stories: [],
      risks: [],
      retroBoards: [
        { id: "b1", cards: [action("a1", {})] },
        { id: "b2", cards: [action("a2", { carriedFrom: "a1" })] },
        { id: "b3", cards: [action("a3", { carriedFrom: "a2" })] },
      ] as unknown as Workspace["retroBoards"],
    });
    rename("Priya", "Priya Kapoor");
    const ask = screen.getByRole("dialog");
    expect(ask).toHaveTextContent("1 open item is still under “Priya”.");
    expect(ask).toHaveTextContent("1 action in Retro Actions");
    fireEvent.click(within(ask).getByRole("button", { name: "Rename 1 item" }));
    expect(undo.calls[0].label).toBe("Renamed 1 item to “Priya Kapoor”");
    expect(ws().retroBoards?.map((b) => b.cards[0].assignee)).toEqual(
      Array(3).fill("Priya Kapoor")
    );
  });

  it("says so when none of the items are open", () => {
    open({ stories: [finished], risks: [] });
    rename("Priya", "Priya Kapoor");
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "1 item is still under “Priya”, not open any more."
    );
  });

  it("asks about an item that was sent on, when that is all there is", () => {
    const item = { id: "n1", text: "Fix the login bug", owner: "Priya", status: "sent" };
    open({
      stories: [],
      risks: [],
      meetingNotes: [{ id: "note", items: [item] }] as unknown as Workspace["meetingNotes"],
    });
    rename("Priya", "Priya Kapoor");
    const ask = screen.getByRole("dialog");
    expect(ask).toHaveTextContent("1 item is still under “Priya”, not open any more.");
    fireEvent.click(within(ask).getByRole("button", { name: "Rename 1 item" }));
    expect(ws().meetingNotes?.[0].items[0].owner).toBe("Priya Kapoor");
  });

  it("leaves the items alone on “Leave them”", () => {
    open();
    rename("Priya", "Priya Kapoor");
    fireEvent.click(screen.getByRole("button", { name: "Leave them" }));
    expect(owners()).toEqual(["Priya", "priya ", "Omar", "Priya"]);
    expect(names()).toEqual(["Priya Kapoor", "Omar"]);
    expect(undo.calls).toEqual([]);
  });

  it("asks nothing with no items, for a new role, or for capitals only", () => {
    open({ ...theirs(), risks: [], stories: [theirs().stories![2]] });
    rename("Priya", "Priya Kapoor");
    expect(screen.queryByRole("dialog")).toBeNull();
    rename("Omar", "OMAR");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Edit OMAR" }));
    fireEvent.change(screen.getByRole("textbox", { name: /^Role/ }), { target: { value: "PO" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("gives focus back to the person's Edit button", async () => {
    open();
    rename("Priya", "Priya Kapoor");
    fireEvent.click(screen.getByRole("button", { name: "Leave them" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Edit Priya Kapoor" })).toHaveFocus()
    );
  });
});

describe("Team page — someone leaves", () => {
  const choose = (option: string) => {
    const select = screen.getByRole("combobox", { name: "Their 3 open items" });
    const found = within(select).getByRole("option", { name: option }) as HTMLOptionElement;
    fireEvent.change(select, { target: { value: found.value } });
  };

  it("gives their open items to someone else; Undo puts back the person and the owners", () => {
    open({ ...theirs(), stories: [...theirs().stories!, finished] });
    remove("Priya");
    const ask = screen.getByRole("dialog", { name: "Remove Priya from the team?" });
    expect(names()).toEqual(["Priya", "Omar"]);
    expect(ask).toHaveTextContent("3 open items belong to Priya.");
    expect(ask).toHaveTextContent("1 item that isn't open stays under their name.");
    choose("Give them to Omar");
    fireEvent.click(within(ask).getByRole("button", { name: "Remove Priya" }));

    expect(names()).toEqual(["Omar"]);
    // Finished work is never handed on.
    expect(ws().stories.map((s) => s.owner)).toEqual(["Omar", "Omar", "Omar", "Priya"]);
    expect(ws().risks[0].owner).toBe("Omar");
    expect(undo.calls[0].label).toBe("Removed “Priya”");
    expect(undo.calls[0].description).toBe("Their 3 open items are Omar's now.");

    act(() => undo.calls[0].revert());
    expect(ws().teamMembers).toEqual([OMAR, PRIYA]);
    expect(ws().stories.map((s) => s.owner)).toEqual(["Priya", "priya ", "Omar", "Priya"]);
    expect(ws().risks[0].owner).toBe("Priya");
  });

  it("clears the owner, or leaves the items as they are", () => {
    open();
    remove("Priya");
    choose("Clear the owner");
    fireEvent.click(screen.getByRole("button", { name: "Remove Priya" }));
    expect(owners()).toEqual([undefined, undefined, "Omar", undefined]);
    expect(undo.calls[0].description).toBe("Their 3 open items have no owner now.");
    act(() => undo.calls[0].revert());
    expect(owners()).toEqual(["Priya", "priya ", "Omar", "Priya"]);

    // Leaving them is what it starts on.
    remove("Priya");
    fireEvent.click(screen.getByRole("button", { name: "Remove Priya" }));
    expect(names()).toEqual(["Omar"]);
    expect(owners()).toEqual(["Priya", "priya ", "Omar", "Priya"]);
    expect(undo.calls[1].description).toBe("Their 3 open items stay under their name.");
  });

  it("changes nothing on Cancel", () => {
    open();
    remove("Priya");
    choose("Give them to Omar");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(names()).toEqual(["Priya", "Omar"]);
    expect(owners()).toEqual(["Priya", "priya ", "Omar", "Priya"]);
    expect(undo.calls).toEqual([]);
  });

  it("asks nothing when all they have is finished", () => {
    open({ stories: [finished], risks: [] });
    remove("Priya");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(names()).toEqual(["Omar"]);
    expect(ws().stories[0].owner).toBe("Priya");
  });

  it("says that Undo leaves their Canvas cards unassigned", () => {
    const card = { id: "c1", type: "card", assignee: "m1", version: 1 };
    open({ whiteboardObjects: [card] as unknown as Workspace["whiteboardObjects"] });
    remove("Priya");
    expect(undo.calls[0].description).toBe("Undo leaves their Canvas cards unassigned.");
  });

  it("removes a double entry without asking: the other one still has the items", () => {
    open(theirs(), [PRIYA, { id: "m3", name: "Priya" }]);
    fireEvent.click(screen.getAllByRole("button", { name: "Remove Priya" })[1]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(ws().teamMembers).toEqual([PRIYA]);
    expect(owners()).toEqual(["Priya", "priya ", "Omar", "Priya"]);
  });

  it("puts focus on “Add member” once their row is gone", async () => {
    open();
    remove("Priya");
    fireEvent.click(screen.getByRole("button", { name: "Remove Priya" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Add member" })).toHaveFocus());
  });
});
