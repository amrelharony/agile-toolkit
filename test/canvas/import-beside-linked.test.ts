/**
 * Importing onto a board that already shows some of the same items another
 * way: a Sprint board's live card, or a card someone made of a story. Every
 * item still lands, and what was there stays.
 */
import { describe, expect, it } from "vitest";
import {
  newSprintBoard,
  reconcileLiveBoards,
  type LiveData,
} from "@/app/(tools)/canvas/lib/live-boards";
import {
  importFromOkrs,
  importFromRisks,
  importFromStories,
} from "@/lib/whiteboard/cross-tool-import";
import { issuesToCards } from "@/lib/whiteboard/jira-import";
import type { JiraIssue } from "@/lib/jira/csv-export";
import type {
  Okr,
  Risk,
  Sprint,
  Story,
  WhiteboardObject,
  WhiteboardSticky,
} from "@/lib/stores/workspace-types";
import { cardFixture, stickyFixture } from "./object-fixtures";

const BOARD = "b1";
const T0 = "2026-10-20T09:00:00.000Z";

const sprint: Sprint = {
  id: "s7",
  name: "Sprint 7",
  startDate: "2026-10-12",
  endDate: "2026-10-23",
  pointsPlanned: 20,
  status: "active",
};
const stories: Story[] = [
  { id: "a", title: "Pay by card", status: "todo", sprintId: "s7" },
  { id: "b", title: "Refund an order", status: "in_progress", sprintId: "s7" },
  { id: "c", title: "Later idea", status: "backlog" },
];
const data: LiveData = { stories, sprints: [sprint], storyMaps: [] };

/** `objects` with `added` written over them by id, as the store does. */
const upserted = (objects: readonly WhiteboardObject[], added: readonly WhiteboardObject[]) =>
  Array.from(new Map([...objects, ...added].map((o) => [o.id, o])).values());

/** What the live boards on `objects` settle to. */
const settled = (objects: readonly WhiteboardObject[]) => {
  const plan = reconcileLiveBoards(objects, data, T0);
  return upserted(objects, plan.upsert).filter((o) => !plan.remove.includes(o.id));
};

const stickies = (objects: readonly WhiteboardObject[]) =>
  objects.filter((o): o is WhiteboardSticky => o.type === "sticky");

describe("importing stories beside a live Sprint board", () => {
  const board = settled([
    newSprintBoard({ id: "wb_c1", boardId: BOARD, sprint, x: 0, y: 0, z: 1, now: T0 }),
  ]);

  it("lands a note for every story, and the sprint's cards stay", () => {
    expect(board.filter((o) => o.type === "card")).toHaveLength(2);
    const after = settled(upserted(board, importFromStories(BOARD, stories, board)));
    expect(
      stickies(after)
        .map((s) => s.content)
        .sort()
    ).toEqual(["Later idea", "Pay by card", "Refund an order"]);
    expect(after.filter((o) => o.type === "card")).toEqual(board.filter((o) => o.type === "card"));
  });

  it("still updates the notes it made the last time", () => {
    const once = upserted(board, importFromStories(BOARD, stories, board));
    const renamed = stories.map((s) => (s.id === "a" ? { ...s, title: "Pay by phone" } : s));
    const twice = upserted(once, importFromStories(BOARD, renamed, once));
    expect(stickies(twice)).toHaveLength(3);
    const [before, after] = [once, twice].map((objects) =>
      stickies(objects).find((s) => s.sourceRef?.entityId === "a")
    );
    expect(after).toMatchObject({ id: before!.id, content: "Pay by phone" });
    expect(after!.version).toBeGreaterThan(before!.version);
  });
});

describe("a card someone linked to the same item", () => {
  const linked = (tool: string, entityId: string) =>
    cardFixture({ id: "mine", boardId: BOARD, title: "Mine", sourceRef: { tool, entityId } });

  it("keeps its place and its details", () => {
    const risk = { id: "r1", title: "Late vendor", probability: 3, impact: 4 } as Risk;
    const okr = { id: "o1", objective: "Grow", keyResults: [] } as unknown as Okr;
    const imports = [
      importFromStories(BOARD, stories, [linked("story", "a")]),
      importFromRisks(BOARD, [risk], [linked("risk", "r1")]),
      importFromOkrs(BOARD, [okr], [linked("okr", "o1")]),
    ];
    for (const objects of imports) expect(objects.map((o) => o.id)).not.toContain("mine");
  });

  it("nor does a Jira import write a card over a note", () => {
    const issue: JiraIssue = { key: "PAY-1", summary: "Pay", status: "To Do" };
    const sourceRef = { tool: "jira", entityId: "PAY-1" };
    const note = stickyFixture({ id: "note", boardId: BOARD, sourceRef });
    expect(issuesToCards(BOARD, [issue], [note]).map((o) => o.id)).not.toContain("note");
    // Its own card is updated, as before.
    const card = cardFixture({ id: "card", boardId: BOARD, sourceRef });
    expect(issuesToCards(BOARD, [issue], [card]).map((o) => o.id)).toContain("card");
  });
});
