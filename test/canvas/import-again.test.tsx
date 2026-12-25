/**
 * Where an import lands: beside what the board has, in view, everything in
 * its lane, cell or column; and brought in again, on what the last one
 * made, with what people did to it kept.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {}, toolRunId: "test" }),
}));

import { ImportModal } from "@/app/(tools)/canvas/components/import-modal";
import { inKanban } from "@/app/(tools)/canvas/lib/kanban-columns";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { importFromRisks, importFromStories } from "@/lib/whiteboard/cross-tool-import";
import { issuesToCards, parseJiraCsv } from "@/lib/whiteboard/jira-import";
import { templateBounds } from "@/lib/whiteboard/templates";
import type {
  Okr,
  Risk,
  Story,
  WhiteboardKanbanFrame,
  WhiteboardObject,
  WhiteboardObjectKind,
} from "@/lib/stores/workspace-types";
import { cardFixture, stickyFixture } from "./object-fixtures";

const BOARD = "b-again";
const mine = stickyFixture({ id: "mine", boardId: BOARD, x: 0, y: 0, w: 900, h: 900, z: 7 });
const story = (n: number, extra: Partial<Story> = {}) =>
  ({ id: `s${n}`, title: `Story ${n}`, status: "todo", ...extra }) as Story;
const risk = (n: number, extra: Partial<Risk> = {}) =>
  ({
    id: `r${n}`,
    title: `Risk ${n}`,
    probability: 3,
    impact: 4,
    status: "open",
    ...extra,
  }) as Risk;
const okr = {
  id: "o1",
  objective: "Grow",
  keyResults: [
    { id: "k1", title: "Sign-ups", baseline: 0, target: 10, current: 4 },
    { id: "k2", title: "Sales", baseline: 0, target: 10, current: 5 },
  ],
} as unknown as Okr;

const objects = () => useWorkspaceStore.getState().whiteboardObjects ?? [];
const made = () => objects().filter((o) => o.id !== "mine");
const ofType = (type: WhiteboardObjectKind) => made().filter((o) => o.type === type);
const about = (entityId: string) => objects().find((o) => o.sourceRef?.entityId === entityId)!;
const change = (id: string, patch: Partial<WhiteboardObject>) =>
  useWorkspaceStore
    .getState()
    .upsertWhiteboardObjects([
      { ...objects().find((o) => o.id === id)!, ...patch } as WhiteboardObject,
    ]);

/** Whether two boxes share any room. */
const over = (a: WhiteboardObject, b: WhiteboardObject) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (o: WhiteboardObject, box: WhiteboardObject) =>
  o.x >= box.x && o.y >= box.y && o.x + o.w <= box.x + box.w && o.y + o.h <= box.y + box.h;

const onApplied = vi.fn();
const JIRA = [
  "Issue key,Summary,Status",
  ...Array.from({ length: 9 }, (_, i) => `PAY-${i + 1},Issue ${i + 1},${i < 8 ? "To Do" : "Done"}`),
].join("\n");

function bringIn(what: RegExp | "jira" | "table" | "diagram") {
  render(<ImportModal boardId={BOARD} onClose={() => {}} onApplied={onApplied} />);
  const paste = (label: string, csv: string, button: RegExp) => {
    fireEvent.change(screen.getByLabelText(label), { target: { value: csv } });
    fireEvent.click(screen.getByRole("button", { name: button }));
  };
  if (what === "jira") paste("Jira → Kanban", JIRA, /Import 9 issues/);
  else if (what === "table") paste("CSV → Table", "Name,Note\nAlex,'=SUM(A1)", /as table/);
  else if (what === "diagram") paste("Smart Diagram → Cards", "name,parent\nA,\nB,A", /rows as/);
  else fireEvent.click(screen.getByRole("button", { name: what }));
  cleanup();
}

beforeEach(() => {
  onApplied.mockClear();
  useWorkspaceStore.setState({
    stories: Array.from({ length: 8 }, (_, i) => story(i + 1)),
    risks: [risk(1), risk(2), risk(3)],
    okrs: [okr],
    whiteboardObjects: [mine],
  });
});

afterEach(() => {
  cleanup();
  useWorkspaceStore.setState({ stories: [], risks: [], okrs: [], whiteboardObjects: [] });
});

const ALL = [/Stories/, /Risks/, /OKRs/, "jira", "table", "diagram"] as const;

describe("an import the first time", () => {
  it.each(ALL)("lands beside what the board has, above it, and is shown: %s", (what) => {
    bringIn(what);
    const landed = made().filter((o) => o.type !== "connector");
    expect(landed.length).toBeGreaterThan(0);
    for (const o of landed) expect(over(o, mine)).toBe(false);
    for (const o of made()) expect(o.z).toBeGreaterThan(mine.z);
    expect(onApplied).toHaveBeenCalledExactlyOnceWith(templateBounds(landed));
  });

  it("keeps a full lane's stories in the lane", () => {
    bringIn(/Stories/);
    const lane = ofType("frame").find((o) => o.type === "frame" && o.label === "todo")!;
    for (const note of ofType("sticky")) expect(inside(note, lane)).toBe(true);
  });

  it("puts risks that score the same beside each other in their cell", () => {
    bringIn(/Risks/);
    const notes = ofType("sticky");
    notes.forEach((a, i) => notes.slice(i + 1).forEach((b) => expect(over(a, b)).toBe(false)));
    expect(ofType("rect").filter((cell) => notes.every((n) => inside(n, cell)))).toHaveLength(1);
  });

  it("keeps every Jira card inside its column", () => {
    bringIn("jira");
    const board = ofType("kanban")[0] as WhiteboardKanbanFrame;
    const colW = board.w / 3;
    for (const card of ofType("card")) {
      const left = board.x + (card.type === "card" && card.status === "done" ? 2 : 0) * colW;
      expect(inside(card, { ...board, x: left, w: colW })).toBe(true);
    }
  });

  it("a guarded cell of the board's own CSV reads as it was typed", () => {
    bringIn("table");
    expect(ofType("table")[0]).toMatchObject({
      rows: [
        ["Name", "Note"],
        ["Alex", "=SUM(A1)"],
      ],
    });
  });
});

describe("the same import again", () => {
  it.each([/Stories/, /Risks/, /OKRs/, "jira"] as const)("stacks nothing twice: %s", (what) => {
    bringIn(what);
    const once = made().map(({ id, type, x, y, w, h }) => ({ id, type, x, y, w, h }));
    bringIn(what);
    expect(made().map(({ id, type, x, y, w, h }) => ({ id, type, x, y, w, h }))).toEqual(once);
  });

  it("fills the lanes where they were moved to, and makes room", () => {
    bringIn(/Stories/);
    for (const lane of ofType("frame")) change(lane.id, { x: lane.x + 5000, y: lane.y - 300 });
    useWorkspaceStore.setState({
      stories: [
        ...Array.from({ length: 8 }, (_, i) => story(i + 1)),
        story(9, { status: "done" }),
        ...Array.from({ length: 4 }, (_, i) => story(i + 10)),
      ],
    });
    bringIn(/Stories/);
    expect(ofType("frame")).toHaveLength(5);
    expect(inside(about("s9"), about("story:done"))).toBe(true);
    expect(inside(about("s13"), about("story:todo"))).toBe(true);
  });

  it("keeps tags, stamps, dots and lines written under a story", () => {
    bringIn(/Stories/);
    const { id } = about("s1");
    change(id, {
      tags: ["blocker"],
      content: "Story 1\nask Sam",
      dotVotes: 3,
      stamps: { me: { e: ["👍"], at: 1 } },
    });
    change(about("s2").id, { content: "Story two" });
    bringIn(/Stories/);
    expect(about("s1")).toMatchObject({
      id,
      tags: ["blocker"],
      content: "Story 1\nask Sam",
      dotVotes: 3,
      stamps: { me: { e: ["👍"], at: 1 } },
    });
    // Other words give way to the story's, as before.
    expect(about("s2")).toMatchObject({ content: "Story 2" });
  });

  it("covers no note someone wrote in a lane, nor one whose story was deleted", () => {
    bringIn(/Stories/);
    const left = about("s2").id;
    const at = about("s8");
    const own = stickyFixture({
      id: "own",
      boardId: BOARD,
      x: at.x,
      y: at.y + 130,
      w: 176,
      h: 150,
    });
    useWorkspaceStore.getState().upsertWhiteboardObjects([own]);
    // Stuck on a note that stays where it is: both do.
    const pin = stickyFixture({ id: "pin", boardId: BOARD, x: at.x + 90, w: 80, h: 60 });
    useWorkspaceStore.getState().upsertWhiteboardObjects([{ ...pin, y: about("s1").y + 40 }]);
    const { y } = about("s1");
    useWorkspaceStore.getState().removeStory("s2");
    useWorkspaceStore.getState().upsertStory(story(9));
    for (let i = 0; i < 2; i++) {
      bringIn(/Stories/);
      expect(about("s1").y).toBe(y);
      const lane = about("story:todo");
      const notes = ofType("sticky").filter((o) => o.id !== "pin");
      expect(notes).toHaveLength(10);
      expect(notes.map((o) => o.id)).toEqual(expect.arrayContaining(["own", left]));
      for (const note of notes) expect(inside(note, lane)).toBe(true);
      notes.forEach((a, n) => notes.slice(n + 1).forEach((b) => expect(over(a, b)).toBe(false)));
    }
  });

  it("puts a risk beside the note of a deleted one in its cell", () => {
    bringIn(/Risks/);
    useWorkspaceStore.getState().removeRisk("r1");
    useWorkspaceStore.getState().removeRisk("r3");
    for (let i = 0; i < 2; i++) {
      bringIn(/Risks/);
      const notes = ofType("sticky");
      expect(notes).toHaveLength(3);
      notes.forEach((a, n) => notes.slice(n + 1).forEach((b) => expect(over(a, b)).toBe(false)));
      for (const note of notes) expect(inside(note, about("risk:3:4"))).toBe(true);
    }
  });

  it.each([
    [/Stories/, "frame", 5, () => importFromStories(BOARD, useWorkspaceStore.getState().stories)],
    [/Risks/, "rect", 25, () => importFromRisks(BOARD, useWorkspaceStore.getState().risks)],
    ["jira", "kanban", 1, () => issuesToCards(BOARD, parseJiraCsv(JIRA).issues)],
  ] as const)(
    "fills what an import drew before its lanes were marked: %s",
    (what, type, n, was) => {
      const old = was().map((o) => (o.type === type ? { ...o, sourceRef: undefined } : o));
      useWorkspaceStore.getState().upsertWhiteboardObjects(old);
      for (let i = 0; i < 2; i++) {
        bringIn(what);
        expect(ofType(type)).toHaveLength(n);
        expect(made()).toHaveLength(old.length);
      }
    }
  );

  it("leaves two such imports that lie on each other for a place of its own", () => {
    const plain = (o: WhiteboardObject) =>
      o.type === "frame" || o.type === "kanban" ? { ...o, sourceRef: undefined } : o;
    const { stories, upsertWhiteboardObjects } = useWorkspaceStore.getState();
    const jira = issuesToCards(BOARD, parseJiraCsv(JIRA).issues);
    upsertWhiteboardObjects([...importFromStories(BOARD, stories), ...jira].map(plain));
    bringIn(/Stories/);
    const lanes = ofType("frame").filter((o) => o.sourceRef);
    expect(lanes).toHaveLength(5);
    for (const o of [...lanes, ...ofType("sticky")]) {
      for (const card of [...ofType("kanban"), ...ofType("card")])
        expect(over(o, card)).toBe(false);
    }
  });

  it("goes in the Jira kanban as it is now, with the cards people put there", () => {
    bringIn("jira");
    const [board] = ofType("kanban") as WhiteboardKanbanFrame[];
    change(board.id, {
      x: board.x + 3000,
      w: 1500,
      label: "Payments",
      columns: ["todo", "in_progress", "qa", "done"],
      columnLabels: ["To Do", "In Progress", "QA", "Done"],
    });
    const own = cardFixture({
      id: "own",
      boardId: BOARD,
      x: board.x + 3000 + 3.5 * 375 - 100,
      y: board.y + 60,
      w: 200,
      h: 100,
      status: "done",
    });
    useWorkspaceStore.getState().upsertWhiteboardObjects([own]);
    bringIn("jira");
    const after = ofType("kanban") as WhiteboardKanbanFrame[];
    expect(after).toHaveLength(1);
    expect(after[0].label).toBe("Payments");
    const cards = ofType("card");
    expect(cards).toHaveLength(10);
    for (const card of cards) expect(inKanban(after[0], card)).toBe(true);
    cards.forEach((a, i) => cards.slice(i + 1).forEach((b) => expect(over(a, b)).toBe(false)));
    expect(Math.floor((about("PAY-9").x + 110 - after[0].x) / 375)).toBe(3);
  });

  it("starts afresh beside the board once its lanes are gone", () => {
    bringIn(/Stories/);
    useWorkspaceStore.setState({
      whiteboardObjects: objects().filter((o) => o.type !== "frame"),
    });
    bringIn(/Stories/);
    expect(ofType("frame")).toHaveLength(5);
    expect(ofType("sticky")).toHaveLength(8);
    for (const o of made()) expect(over(o, mine)).toBe(false);
  });
});
