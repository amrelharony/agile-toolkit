/**
 * A card's quick fields on the property bar (property-sections/
 * card-sections): a chip each for its column, assignee, due date and
 * points, whose popover sets it on every selected card in one step. A due
 * date is a day, the same in every time zone (lib/card-due).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { cardFixture, kanbanFixture } from "./object-fixtures";
import { stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import {
  dayFromNow,
  dueDay,
  dueFromDay,
  dueLabel,
  isOverdue,
} from "@/app/(tools)/canvas/lib/card-due";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { exportSvg } from "@/lib/whiteboard/export";
import type { WhiteboardCard, WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-chips";
const one = cardFixture({
  id: "one",
  boardId: BOARD,
  x: 300,
  y: 300,
  w: 200,
  h: 120,
  title: "Login",
  assignee: undefined,
  due: undefined,
  points: undefined,
  status: undefined,
  sourceRef: undefined,
});
const two = { ...one, id: "two", x: 560, assignee: "Sam", points: 5 };

let restoreLayout: () => void;

function renderBoard(objects: WhiteboardObject[], selection: string[], readOnly = false) {
  useBoardChromeStore.setState({ selectMore: false, keepToolLocked: false, sheet: null });
  useWorkspaceStore.setState({
    whiteboardObjects: objects,
    teamMembers: [{ id: "t1", name: "Priya" }] as never,
  });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection,
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    marquee: null,
    drawing: null,
    tagFilter: [],
    presentationFrameIndex: null,
  });
  return render(
    <BoardPortalHost>
      <WhiteboardCanvas boardId={BOARD} readOnly={readOnly} />
    </BoardPortalHost>
  );
}

const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id) as WhiteboardCard;
const chip = (name: string | RegExp) => screen.getByRole("button", { name });
const popover = (field: string) => within(screen.getByTestId(`card-${field}-popover`));

beforeEach(() => {
  restoreLayout = stubBoardLayout();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  restoreLayout();
});

describe("lib/card-due", () => {
  it("keeps a day as a day", () => {
    expect(dueFromDay("2026-12-24")).toBe("2026-12-24T00:00:00.000Z");
    expect(dueDay("2026-12-24T00:00:00.000Z")).toBe("2026-12-24");
    expect(dueDay("soon")).toBeNull();
    expect(dayFromNow(1, new Date(2026, 11, 31, 23, 30))).toBe("2027-01-01");
    // Read as midnight here, it would be the 23rd west of Greenwich.
    expect(dueLabel("2026-12-24T00:00:00.000Z", new Date(2026, 0, 1))).toMatch(/24/);
  });

  it("is late the day after, unless the card is done", () => {
    const now = new Date(2026, 11, 24, 12);
    expect(isOverdue({ due: "2026-12-23" }, now)).toBe(true);
    expect(isOverdue({ due: "2026-12-24" }, now)).toBe(false);
    expect(isOverdue({ due: "2026-12-23", status: "done" }, now)).toBe(false);
  });
});

describe("the bar's card chips", () => {
  it("assigns a teammate, or any name typed, and unassigns", () => {
    renderBoard([one], ["one"]);
    fireEvent.click(chip("Assignee: none"));
    fireEvent.click(popover("assignee").getByRole("button", { name: "Priya" }));
    expect(find("one").assignee).toBe("Priya");
    fireEvent.click(chip("Assignee: Priya"));
    const field = popover("assignee").getByRole("textbox", { name: "Assignee name" });
    fireEvent.change(field, { target: { value: "  Omar " } });
    fireEvent.submit(field);
    expect(find("one").assignee).toBe("Omar");
    fireEvent.click(chip("Assignee: Omar"));
    fireEvent.click(popover("assignee").getByRole("button", { name: "Unassign" }));
    expect(find("one").assignee).toBeUndefined();
  });

  it("says when a name typed is too long, and keeps it to be cut", () => {
    renderBoard([one], ["one"]);
    fireEvent.click(chip("Assignee: none"));
    const field = popover("assignee").getByRole("textbox", { name: "Assignee name" });
    expect(field).not.toHaveAttribute("maxlength");
    fireEvent.change(field, { target: { value: "m".repeat(61) } });
    expect(popover("assignee").queryByRole("alert")).toBeNull();
    fireEvent.submit(field);
    expect(popover("assignee").getByRole("alert")).toHaveTextContent(
      "Keep the name to 60 characters."
    );
    expect(field).toHaveValue("m".repeat(61));
    expect(find("one").assignee).toBeUndefined();
    fireEvent.change(field, { target: { value: "m".repeat(60) } });
    expect(popover("assignee").queryByRole("alert")).toBeNull();
    fireEvent.submit(field);
    expect(find("one").assignee).toBe("m".repeat(60));
  });

  it("sets a due date, and its points", () => {
    renderBoard([one], ["one"]);
    fireEvent.click(chip("Due date: none"));
    fireEvent.click(popover("due-date").getByRole("button", { name: "Tomorrow" }));
    expect(dueDay(find("one").due)).toBe(dayFromNow(1));
    fireEvent.click(chip("Points: none"));
    fireEvent.click(popover("points").getByRole("button", { name: "8 points" }));
    expect(find("one").points).toBe(8);
    fireEvent.click(chip("Points: 8"));
    fireEvent.click(popover("points").getByRole("button", { name: "Clear" }));
    expect(find("one").points).toBeUndefined();
  });

  it("sets every selected card, as one step", () => {
    renderBoard([one, two], ["one", "two"]);
    fireEvent.click(chip("Points: Mixed"));
    fireEvent.click(popover("points").getByRole("button", { name: "3 points" }));
    expect([find("one").points, find("two").points]).toEqual([3, 3]);
    const board = screen.getByRole("application");
    board.focus();
    fireEvent.keyDown(board, { key: "z", ctrlKey: true });
    expect([find("one").points, find("two").points]).toEqual([undefined, 5]);
  });

  it("moves a card to another column, and offers no Column outside a kanban", () => {
    const k = kanbanFixture({
      id: "k",
      boardId: BOARD,
      x: 200,
      y: 200,
      w: 720,
      h: 400,
      z: 0,
      columns: ["todo", "done"],
      columnLabels: ["To Do", "Done"],
    });
    renderBoard([k, { ...one, status: "todo", frameId: "k" }], ["one"]);
    fireEvent.click(chip("Column: To Do"));
    fireEvent.click(popover("column").getByRole("button", { name: "Done" }));
    expect(find("one")).toMatchObject({ status: "done", x: 640, y: 232 });
    cleanup();
    renderBoard([one], ["one"]);
    expect(screen.queryByRole("button", { name: /^Column/ })).toBeNull();
  });

  it("shows a viewer none of them", () => {
    renderBoard([one], ["one"], true);
    expect(screen.queryByRole("button", { name: /^Assignee/ })).toBeNull();
  });
});

describe("the tag on a card in a kanban", () => {
  // As Edit columns saves it: "todo" renamed to Ideas, then a name of three
  // words and one in Arabic, whose key can only be "column".
  const kanban = kanbanFixture({
    id: "k",
    boardId: BOARD,
    x: 0,
    y: 0,
    w: 800,
    h: 400,
    columns: ["todo", "doing", "waiting_for_review", "column"],
    columnLabels: ["Ideas", "doing", "Waiting for review", "مراجعة"],
  });
  const inColumn = (id: string, status: string, frameId: string | undefined = "k") => ({
    ...one,
    id,
    status,
    frameId,
  });
  const cards = [
    inColumn("ideas", "todo"),
    inColumn("waiting", "waiting_for_review"),
    inColumn("arabic", "column"),
    inColumn("other", "ready_to_ship"),
    { ...inColumn("loose", "in_code_review"), frameId: undefined },
  ];
  const text = (id: string) =>
    document.querySelector(`[data-canvas-object-id="${id}"]`)!.textContent ?? "";

  it("says its column's name, as the kanban does", () => {
    renderBoard([kanban, ...cards], []);
    expect(text("ideas")).toBe("LoginIdeas");
    expect(text("waiting")).toBe("LoginWaiting for review");
    expect(text("arabic")).toBe("Loginمراجعة");
    // A status no column has, or no kanban: its own words, every one.
    expect(text("other")).toBe("Loginready to ship");
    expect(text("loose")).toBe("Loginin code review");
  });

  it("stays on one line, cut short, when the name is long", () => {
    const long = "Waiting for the security team to answer";
    renderBoard([{ ...kanban, columnLabels: ["Ideas", "doing", long, "مراجعة"] }, ...cards], []);
    expect(
      screen.getByText(long, { selector: "[data-canvas-object-id='waiting'] span" })
    ).toHaveStyle({
      whiteSpace: "nowrap",
      textOverflow: "ellipsis",
      maxWidth: "100%",
    });
  });

  it("follows the column's new name", () => {
    renderBoard([kanban, ...cards], []);
    act(() =>
      useWorkspaceStore.getState().upsertWhiteboardObject({
        ...kanban,
        columnLabels: ["Backlog", "doing", "Waiting for review", "مراجعة"],
        version: kanban.version + 1,
      })
    );
    expect(text("ideas")).toBe("LoginBacklog");
  });

  it("goes by the kanban it stands in, for an imported card and a copied kanban's", () => {
    // A Jira import's card has a status and no frameId. A copy of a kanban
    // has names of its own from then on, whatever its cards' frameId says.
    const copy = { ...kanban, id: "k2", y: 410, columnLabels: ["Next", "doing", "Hold", "تم"] };
    renderBoard(
      [
        kanban,
        copy,
        { ...inColumn("imported", "column"), frameId: undefined, x: 620, y: 40 },
        { ...inColumn("copied", "column"), x: 620, y: 450 },
      ],
      []
    );
    expect(text("imported")).toBe("Loginمراجعة");
    expect(text("copied")).toBe("Loginتم");
  });

  it("says the same in an SVG export", () => {
    let href = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      href = this.href;
    });
    exportSvg({ id: BOARD, name: "Retro" } as never, [kanban, ...cards]);
    click.mockRestore();
    const svg = decodeURIComponent(href.slice(href.indexOf(",") + 1));
    const tags = Array.from(
      svg.matchAll(/font-size="10"[^>]*>(?:<tspan [^>]*>)?([^<]*)</g),
      (m) => m[1]
    );
    expect(tags).toEqual(
      expect.arrayContaining([
        "Ideas",
        "Waiting for review",
        "مراجعة",
        "ready to ship",
        "in code review",
      ])
    );
  });
});
