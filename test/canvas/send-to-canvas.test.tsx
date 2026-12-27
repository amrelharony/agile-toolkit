/**
 * Send to… (canvas round 2 PR 8): a board's stickies and cards sent on to
 * a retro action, the backlog, an impediment, a decision or a risk.
 *
 *  - What an object hands over, where the board's objects went (read from
 *    the targets' own sourceRefs) and the "→ Backlog" badge's words.
 *  - With a mouse: the object menu's Send to… opens a dialog below the
 *    site header, with a preview and a count; one toast and one Undo for
 *    the lot (sendHandoffBatch); sent objects show their badge, and an
 *    object sent there already isn't sent twice.
 *  - On a phone: the selection's More sheet → Send to… opens a half sheet
 *    with 44 px rows.
 *  - Guests and viewers: no Send to…, and no badges on a guest's board.
 *  - The AI's Extract action items has the team for owners, and opens the
 *    same dialog for its cards, the suggested tool chosen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  cardFixture,
  frameFixture,
  kanbanFixture,
  shapeFixture,
  stickyFixture,
} from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";

const undo = vi.hoisted(() => ({
  last: null as null | {
    label: string;
    description?: string;
    apply: () => void;
    revert: () => void;
  },
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; description?: string; apply: () => void; revert: () => void }) => {
    undo.last = a;
    a.apply();
  },
}));
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));
vi.mock("@/lib/llm/use-active-llm", () => ({
  useActiveLlm: () => ({ isReady: true, openSettings: vi.fn() }),
}));
// The AI's answer, given by a button in place of the run panel.
const ai = vi.hoisted(() => ({ answer: "" }));
vi.mock("next/dynamic", () => ({
  default: () =>
    function FakeRun(props: { prompt?: string | null; onResult?: (r: { text: string }) => void }) {
      if (!props.onResult || !props.prompt) return null;
      return (
        <button type="button" onClick={() => props.onResult?.({ text: ai.answer })}>
          Fake AI answer
        </button>
      );
    },
}));
vi.mock("@/lib/whiteboard/ai-actions", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/whiteboard/ai-actions")>();
  return { ...real, extractActionItemsPrompt: vi.fn(real.extractActionItemsPrompt) };
});

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { HEADER_END } from "@/app/(tools)/canvas/components/board-dialog-frame";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { BoardBottomRow } from "@/app/(tools)/canvas/components/thumb-dock";
import { BottomRowBar } from "@/app/(tools)/canvas/components/selection-action-bar";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { BOARD_Z } from "@/app/(tools)/canvas/lib/layers";
import {
  CANVAS_HANDOFF_TOOL,
  aiTargetRoute,
  blockedSummary,
  canvasHeldIds,
  canvasSentLinks,
  handoffSourceOf,
  mostSuggestedRoute,
  sendBlock,
  sendDoneLabel,
  sentBadgeLabel,
} from "@/app/(tools)/canvas/lib/canvas-handoffs";
import {
  SPRINT_BOARD_TOOL,
  STORY_MAP_TOOL,
  liveChildId,
} from "@/app/(tools)/canvas/lib/live-board-ids";
import { SOURCE_TOOLS, sourceHref, sourceLabel } from "@/lib/handoffs/registry";
import { extractActionItemsPrompt } from "@/lib/whiteboard/ai-actions";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Story, WhiteboardCard, WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-send";
const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 1 });
const s2 = stickyFixture({
  id: "s2",
  boardId: BOARD,
  x: 300,
  y: 100,
  w: 100,
  h: 100,
  z: 2,
  content: "<p>Book the room</p><p>Ask facilities</p>",
});
const blank = stickyFixture({ id: "s3", boardId: BOARD, x: 500, y: 100, z: 3, content: "" });
const rect = shapeFixture("rect", { id: "r1", boardId: BOARD, x: 100, y: 400, w: 100, h: 100 });

let restoreLayout: () => void;

function setBoard(objects: WhiteboardObject[], selection: string[] = []) {
  useWorkspaceStore.setState({
    whiteboardObjects: objects,
    stories: [],
    impediments: [],
    risks: [],
    decisions: [],
    retroBoards: [],
    teamMembers: [],
  });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection,
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    resize: null,
    rotation: null,
    marquee: null,
    drawing: null,
    presentationFrameIndex: null,
    styleClip: null,
    showAIPanel: false,
  });
}

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  undo.last = null;
  useBoardChromeStore.setState({ sheet: null, selectMore: false });
  setBoard([{ ...s1, content: "Fix the flaky CI" }, s2, blank, rect]);
});

afterEach(() => {
  cleanup();
  restoreLayout();
  localStorage.clear();
  document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
  useBoardChromeStore.setState({ sheet: null });
  vi.mocked(extractActionItemsPrompt).mockClear();
});

const board = () => screen.getByRole("application");
const objectEl = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-object-id="${id}"]`)!;
const badge = (id: string) => document.querySelector<HTMLElement>(`[data-sent-badge="${id}"]`);
const ws = () => useWorkspaceStore.getState();

/** A mouse's right-click on `el` at (x, y): its press, then its menu event. */
function rightClick(el: Element, x: number, y: number) {
  fireEvent(el, pointerAt("pointerdown", "mouse", x, y, { button: 2, buttons: 2 }));
  act(() => {
    el.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        button: 2,
        clientX: x,
        clientY: y,
      })
    );
  });
  fireEvent(el, pointerAt("pointerup", "mouse", x, y, { button: 2 }));
}

function renderBoard(props: { readOnly?: boolean; isGuest?: boolean } = {}) {
  return render(
    <BoardPortalHost>
      <WhiteboardCanvas boardId={BOARD} {...props} />
    </BoardPortalHost>
  );
}

/** Send to… from the object menu, on what's selected. */
function openFromMenu(id: string, x: number, y: number) {
  rightClick(objectEl(id), x, y);
  const menu = screen.getByRole("menu", { name: "Object actions" });
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Send to…" }));
  return screen.getByRole("dialog", { name: "Send to" });
}

describe("what a board's object hands over", () => {
  it("a sticky's first line as its title, the rest its description, its markup off", () => {
    expect(handoffSourceOf(s2, BOARD)).toEqual({
      title: "Book the room",
      description: "Ask facilities",
      sourceRef: { tool: "canvas", id: "s2", doc: BOARD },
    });
  });

  it("a card's title, notes, owner, points, due day and tags; a risk's rating", () => {
    const card = cardFixture({
      id: "c1",
      boardId: BOARD,
      title: " Ship it ",
      description: "Before Friday",
      assignee: "Alex",
      points: 3,
      due: "2026-12-20T00:00:00.000Z",
      tags: ["release", " "],
    });
    expect(handoffSourceOf(card, BOARD, { likelihood: 3, impact: 4 })).toEqual({
      title: "Ship it",
      description: "Before Friday",
      owner: "Alex",
      points: 3,
      due: "2026-12-20",
      tags: ["release"],
      likelihood: 3,
      impact: 4,
      sourceRef: { tool: "canvas", id: "c1", doc: BOARD },
    });
  });

  it("a retro action keeps every line, as it has no notes: they join its title", () => {
    expect(handoffSourceOf(s2, BOARD, undefined, "retro-action")).toEqual({
      title: "Book the room — Ask facilities",
      sourceRef: { tool: "canvas", id: "s2", doc: BOARD },
    });
    const card = cardFixture({
      id: "c2",
      boardId: BOARD,
      title: "Ship it",
      description: "Before\nFriday",
    });
    expect(handoffSourceOf(card, BOARD, undefined, "retro-action").title).toBe(
      "Ship it — Before — Friday"
    );
    // Every other route keeps them as its description.
    expect(handoffSourceOf(s2, BOARD, undefined, "backlog-story").description).toBe(
      "Ask facilities"
    );
    // Notes and no title: still no text.
    expect(handoffSourceOf({ ...card, title: "" }, BOARD, undefined, "retro-action").title).toBe(
      ""
    );
  });

  it("canvas is a source with a back-link to the boards", () => {
    expect(SOURCE_TOOLS[CANVAS_HANDOFF_TOOL]).toBeDefined();
    const ref = { tool: CANVAS_HANDOFF_TOOL, id: "s1", doc: BOARD };
    expect(sourceLabel(ref)).toBe("From canvas");
    expect(sourceHref(ref)).toBe("/canvas");
  });

  it("keeps a live Sprint board's card out of the backlog, where it is already", () => {
    const sprint = kanbanFixture({
      id: "sb",
      boardId: BOARD,
      sourceRef: { tool: SPRINT_BOARD_TOOL, entityId: "sprint-1" },
    });
    const child = cardFixture({ id: liveChildId("sb", "story-1"), boardId: BOARD });
    const byId = new Map<string, WhiteboardObject>([
      [sprint.id, sprint],
      [child.id, child],
    ]);
    const held = canvasHeldIds({});
    expect(sendBlock(child, "backlog-story", byId, held)).toBe("Already a story");
    expect(sendBlock(child, "impediment", byId, held)).toBeNull();
    expect(sendBlock(s1, "backlog-story", byId, held)).toBeNull();
  });

  it("keeps what is a story or a risk already from going there again: imports and Story map cards", () => {
    // Import → Stories and Import → Risks (lib/whiteboard/cross-tool-import).
    const story = stickyFixture({
      id: "i1",
      boardId: BOARD,
      sourceRef: { tool: "story", entityId: "st1" },
    });
    const risk = stickyFixture({
      id: "i2",
      boardId: BOARD,
      sourceRef: { tool: "risk", entityId: "rk1" },
    });
    // The canvas wizard's older name for a story link.
    const wizard = cardFixture({
      id: "i3",
      boardId: BOARD,
      sourceRef: { tool: "backlog", entityId: "st2" },
    });
    // A live Story map's cards: one sent to the backlog in Story Mapper, one not yet.
    const map = frameFixture({
      id: "map",
      boardId: BOARD,
      sourceRef: { tool: STORY_MAP_TOOL, entityId: "story-map" },
    });
    const linked = cardFixture({
      id: liveChildId("map", "card_a"),
      boardId: BOARD,
      sourceRef: { tool: "story", entityId: "st3" },
      locked: true,
    });
    const unlinked = cardFixture({
      id: liveChildId("map", "card_b"),
      boardId: BOARD,
      sourceRef: { tool: STORY_MAP_TOOL, entityId: "card_b" },
      locked: true,
    });
    const byId = new Map<string, WhiteboardObject>(
      [story, risk, wizard, map, linked, unlinked].map((o) => [o.id, o])
    );
    const held = canvasHeldIds({
      stories: [{ id: "st1" }, { id: "st2" }, { id: "st3" }],
      risks: [{ id: "rk1" }],
    });
    expect(sendBlock(story, "backlog-story", byId, held)).toBe("Already a story");
    expect(sendBlock(wizard, "backlog-story", byId, held)).toBe("Already a story");
    expect(sendBlock(linked, "backlog-story", byId, held)).toBe("Already a story");
    expect(sendBlock(unlinked, "backlog-story", byId, held)).toBe("Send it from Story Mapper");
    expect(sendBlock(risk, "risk", byId, held)).toBe("Already a risk");
    // Elsewhere they can go: an imported story can be a risk, a risk a story.
    expect(sendBlock(story, "risk", byId, held)).toBeNull();
    expect(sendBlock(risk, "backlog-story", byId, held)).toBeNull();
    expect(sendBlock(unlinked, "retro-action", byId, held)).toBeNull();
    // A link with no entity (a removed story clears it) holds nothing back.
    expect(
      sendBlock(
        { ...story, sourceRef: { tool: "story", entityId: "" } },
        "backlog-story",
        byId,
        held
      )
    ).toBeNull();
    expect(blockedSummary("Already a story", 1)).toBe("1 already a story");
    expect(blockedSummary("Already a story", 2)).toBe("2 already stories");
    expect(blockedSummary("Already a risk", 3)).toBe("3 already risks");
    expect(blockedSummary("Send it from Story Mapper", 2)).toBe("2 to send from Story Mapper");
  });

  it("lets what is linked to a story or a risk that's gone go there: a link can outlive it", () => {
    // Links from before the removal cascade (board-insights' card-disconnected),
    // which the board has no way to undo.
    const story = stickyFixture({
      id: "i1",
      boardId: BOARD,
      sourceRef: { tool: "story", entityId: "gone" },
    });
    const wizard = cardFixture({
      id: "i3",
      boardId: BOARD,
      sourceRef: { tool: "backlog", entityId: "gone" },
    });
    const risk = stickyFixture({
      id: "i2",
      boardId: BOARD,
      sourceRef: { tool: "risk", entityId: "gone" },
    });
    // A Story map card whose story is gone is one not yet a story.
    const map = frameFixture({
      id: "map",
      boardId: BOARD,
      sourceRef: { tool: STORY_MAP_TOOL, entityId: "story-map" },
    });
    const linked = cardFixture({
      id: liveChildId("map", "card_a"),
      boardId: BOARD,
      sourceRef: { tool: "story", entityId: "gone" },
      locked: true,
    });
    const byId = new Map<string, WhiteboardObject>(
      [story, wizard, risk, map, linked].map((o) => [o.id, o])
    );
    const held = canvasHeldIds({ stories: [{ id: "st1" }], risks: [{ id: "rk1" }] });
    expect(sendBlock(story, "backlog-story", byId, held)).toBeNull();
    expect(sendBlock(wizard, "backlog-story", byId, held)).toBeNull();
    expect(sendBlock(risk, "risk", byId, held)).toBeNull();
    expect(sendBlock(linked, "backlog-story", byId, held)).toBe("Send it from Story Mapper");
  });
});

describe("where a board's objects went", () => {
  const ref = (id: string, doc = BOARD) => ({ tool: "canvas", id, doc });

  it("reads each target's sourceRef, this board's only, a retro card once", () => {
    const card = { id: "k1", sourceRef: ref("s1") };
    const links = canvasSentLinks(
      {
        stories: [
          { id: "st1", sourceRef: ref("s1") },
          { id: "st2", sourceRef: ref("s1", "other-board") },
          { id: "st3", sourceRef: { tool: "retro", id: "s1" } },
          { id: "st4" },
        ],
        risks: [{ id: "rk1", sourceRef: ref("s2") }],
        // An archived retro keeps its cards' ids.
        retroBoards: [{ cards: [card] }, { cards: [card] }],
      },
      BOARD
    );
    expect(links.get("s1")?.map((l) => [l.route, l.targetId])).toEqual([
      ["backlog-story", "st1"],
      ["retro-action", "k1"],
    ]);
    expect(links.get("s2")?.map((l) => l.route)).toEqual(["risk"]);
    expect(links.has("s3")).toBe(false);
  });

  it("names them on the badge, the first two and a count", () => {
    const l = (route: string) => ({ route, targetId: "t", at: "" }) as never;
    expect(sentBadgeLabel(undefined)).toBeNull();
    expect(sentBadgeLabel([l("backlog-story")])).toBe("→ Backlog");
    expect(sentBadgeLabel([l("risk"), l("backlog-story")])).toBe("→ Backlog · Risk");
    expect(sentBadgeLabel([l("risk"), l("impediment"), l("retro-action")])).toBe(
      "→ Retro action · Impediment +1"
    );
  });

  it("says how many went in the toast, one the route's own words", () => {
    expect(sendDoneLabel("backlog-story", 1)).toBeUndefined();
    expect(sendDoneLabel("backlog-story", 3)).toBe("Added 3 stories to the backlog");
    expect(sendDoneLabel("retro-action", 2)).toBe("Added 2 retro actions");
  });

  it("maps the AI's suggested tool to a route, most suggested first", () => {
    expect(aiTargetRoute("backlog")).toBe("backlog-story");
    expect(aiTargetRoute("risk-register")).toBe("risk");
    expect(aiTargetRoute("decision-log")).toBe("decision");
    expect(aiTargetRoute("impediments")).toBe("impediment");
    expect(aiTargetRoute("okrs")).toBe("retro-action");
    expect(aiTargetRoute(undefined)).toBe("retro-action");
    expect(mostSuggestedRoute(["backlog", "none", "backlog"])).toBe("backlog-story");
    expect(mostSuggestedRoute([])).toBe("retro-action");
  });
});

describe("Send to… with a mouse", () => {
  it("is the object menu's row before Delete, and opens a dialog below the header", async () => {
    setBoard([{ ...s1, content: "Fix the flaky CI" }, s2, blank, rect], ["s1", "s2", "s3", "r1"]);
    renderBoard();
    const dialog = openFromMenu("s1", 150, 150);
    expect(dialog).toHaveAttribute("aria-modal", "true");
    // BoardDialogFrame: the backdrop starts under the site's header.
    const backdrop = dialog.parentElement as HTMLElement;
    expect(backdrop.style.top).toBe(HEADER_END);
    // In the portal host at <body> level, its backdrop is under Amr (z-50),
    // who stays in sight and in reach, not over him at z-modal.
    expect(backdrop.closest("[data-board-portal-host]")).not.toBeNull();
    expect(backdrop).toHaveClass(BOARD_Z.boardDialog);
    expect(backdrop).not.toHaveClass("z-modal");
    expect(Number(/\d+/.exec(BOARD_Z.boardDialog)?.[0])).toBeLessThan(50);
    // In on the route chosen, a retro action to begin with.
    const retro = within(dialog).getByRole("radio", { name: /Retro action/ });
    expect(retro).toBeChecked();
    await waitFor(() => expect(retro).toHaveFocus());
    // A closing menu's focus coming back to the board is pulled back in.
    act(() => board().focus());
    expect(retro).toHaveFocus();
    // The preview: the stickies, the blank one not going; the shape isn't listed.
    const rows = within(dialog).getAllByRole("listitem");
    expect(rows.map((r) => r.getAttribute("data-send-status"))).toEqual([
      "ready",
      "ready",
      "blank",
    ]);
    expect(within(dialog).getByText("2 to send · 1 with no text")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Send 2" })).toBeEnabled();
    // The routes and the preview scroll; Cancel and Send stay in view under
    // them, however long the preview.
    const body = dialog.querySelector<HTMLElement>("[data-dialog-body]")!;
    expect(body).toHaveClass("min-h-0", "flex-1", "overflow-y-auto");
    expect(dialog).toHaveClass("flex", "flex-col");
    expect(dialog).not.toHaveClass("overflow-y-auto");
    expect(body).toContainElement(within(dialog).getByRole("list"));
    for (const name of ["Send 2", "Cancel"]) {
      const button = within(dialog).getByRole("button", { name });
      expect(body).not.toContainElement(button);
    }
  });

  it("sends the lot with one toast and one Undo, and badges what went", () => {
    setBoard([{ ...s1, content: "Fix the flaky CI" }, s2, rect], ["s1", "s2"]);
    renderBoard();
    const dialog = openFromMenu("s1", 150, 150);
    fireEvent.click(within(dialog).getByRole("radio", { name: /Backlog story/ }));
    expect(within(dialog).getByRole("heading", { name: "To Backlog story" })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Send 2" }));
    expect(screen.queryByRole("dialog", { name: "Send to" })).toBeNull();
    expect(undo.last?.label).toBe("Added 2 stories to the backlog");
    expect(undo.last?.description).toBe("2 items");
    const stories = ws().stories as Story[];
    expect(stories.map((s) => [s.title, s.notes ?? "", s.status])).toEqual([
      ["Fix the flaky CI", "", "backlog"],
      ["Book the room", "Ask facilities", "backlog"],
    ]);
    expect(stories[0].sourceRef).toEqual({ tool: "canvas", id: "s1", doc: BOARD });
    // The selection stays; the board says where they went.
    expect(useCanvasStore.getState().selection).toEqual(["s1", "s2"]);
    expect(badge("s1")).toHaveTextContent("→ Backlog");
    expect(badge("s2")).toHaveTextContent("→ Backlog");
    expect(badge("s1")).toHaveAttribute("data-canvas-export-ignore", "true");
    expect(badge("s1")).toHaveClass("pointer-events-none");
    const pill = within(badge("s1")!).getByRole("img", { name: "Sent to Backlog" });
    // On the object's bottom edge, half below it: clear of a card's chips
    // along its foot, in the padding under them.
    expect(pill.style.bottom).toBe("0px");
    expect(pill.style.transform).toBe("translateY(50%)");
    // Undo takes both stories back, and the badges with them.
    act(() => undo.last!.revert());
    expect(ws().stories).toEqual([]);
    expect(badge("s1")).toBeNull();
  });

  it("sends a sticky's every line as a retro action, the route it opens on", () => {
    setBoard([s2], ["s2"]);
    renderBoard();
    const dialog = openFromMenu("s2", 350, 150);
    expect(within(dialog).getByRole("radio", { name: /Retro action/ })).toBeChecked();
    expect(within(dialog).getByRole("listitem")).toHaveTextContent(
      "Book the room — Ask facilities"
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Send 1" }));
    expect(ws().retroBoards?.[0]?.cards.map((c) => c.text)).toEqual([
      "Book the room — Ask facilities",
    ]);
  });

  it("doesn't send an object twice to one place, and links to where it went", () => {
    setBoard([{ ...s1, content: "Fix the flaky CI" }, s2], ["s1"]);
    renderBoard();
    let dialog = openFromMenu("s1", 150, 150);
    fireEvent.click(within(dialog).getByRole("radio", { name: /Impediment/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Send 1" }));
    expect(ws().impediments).toHaveLength(1);
    expect(undo.last?.label).toBe("Raised as an impediment");
    dialog = openFromMenu("s1", 150, 150);
    fireEvent.click(within(dialog).getByRole("radio", { name: /Impediment/ }));
    const row = within(dialog).getByRole("listitem");
    expect(row).toHaveAttribute("data-send-status", "sent");
    expect(within(row).getByRole("link", { name: /Sent\. Open/ })).toHaveAttribute(
      "href",
      "/impediments"
    );
    expect(within(dialog).getByRole("button", { name: "Send" })).toBeDisabled();
    // Elsewhere it can still go.
    fireEvent.click(within(dialog).getByRole("radio", { name: /Retro action/ }));
    expect(within(dialog).getByRole("button", { name: "Send 1" })).toBeEnabled();
  });

  const imported = stickyFixture({
    id: "s4",
    boardId: BOARD,
    x: 100,
    y: 300,
    w: 100,
    h: 100,
    z: 4,
    content: "Checkout v2",
    sourceRef: { tool: "story", entityId: "st-checkout" },
  });

  it("holds back imported stories from the backlog, and says so", () => {
    setBoard([{ ...s1, content: "Fix the flaky CI" }, s2, imported], ["s1", "s2", "s4"]);
    const story: Story = { id: "st-checkout", title: "Checkout v2", status: "backlog" };
    useWorkspaceStore.setState({ stories: [story] });
    renderBoard();
    const dialog = openFromMenu("s1", 150, 150);
    fireEvent.click(within(dialog).getByRole("radio", { name: /Backlog story/ }));
    const rows = within(dialog).getAllByRole("listitem");
    expect(rows.map((r) => r.getAttribute("data-send-status"))).toEqual([
      "ready",
      "ready",
      "blocked",
    ]);
    expect(within(rows[2]).getByText("Already a story")).toBeInTheDocument();
    expect(within(dialog).getByText("2 to send · 1 already a story")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Send 2" }));
    expect((ws().stories as Story[]).map((s) => s.title)).toEqual([
      "Checkout v2",
      "Fix the flaky CI",
      "Book the room",
    ]);
  });

  it("sends an imported story whose story is gone back to the backlog, once", () => {
    // Its link outlived the story (from before the removal cascade): no
    // story is there, so it goes like any other.
    setBoard([imported], ["s4"]);
    renderBoard();
    let dialog = openFromMenu("s4", 150, 350);
    fireEvent.click(within(dialog).getByRole("radio", { name: /Backlog story/ }));
    expect(within(dialog).getByRole("listitem")).toHaveAttribute("data-send-status", "ready");
    expect(within(dialog).getByText("1 to send")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Send 1" }));
    const stories = ws().stories as Story[];
    expect(stories.map((s) => [s.title, s.sourceRef])).toEqual([
      ["Checkout v2", { tool: "canvas", id: "s4", doc: BOARD }],
    ]);
    // Sent there now, so not again.
    dialog = openFromMenu("s4", 150, 350);
    fireEvent.click(within(dialog).getByRole("radio", { name: /Backlog story/ }));
    expect(within(dialog).getByRole("listitem")).toHaveAttribute("data-send-status", "sent");
    expect(within(dialog).getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("asks a risk's likelihood and impact before it goes", () => {
    setBoard([{ ...s1, content: "Vendor may slip" }], ["s1"]);
    renderBoard();
    const dialog = openFromMenu("s1", 150, 150);
    fireEvent.click(within(dialog).getByRole("radio", { name: /^Risk/ }));
    const send = within(dialog).getByRole("button", { name: "Send 1" });
    expect(send).toBeDisabled();
    fireEvent.click(
      within(within(dialog).getByRole("radiogroup", { name: "How likely" })).getByRole("radio", {
        name: /^4/,
      })
    );
    expect(send).toBeDisabled();
    fireEvent.click(
      within(within(dialog).getByRole("radiogroup", { name: "Impact" })).getByRole("radio", {
        name: /^3/,
      })
    );
    fireEvent.click(send);
    expect(ws().risks).toMatchObject([{ title: "Vendor may slip", probability: 4, impact: 3 }]);
  });

  it("closes on Escape and Cancel, the selection kept and focus on the board", async () => {
    setBoard([{ ...s1, content: "Fix the flaky CI" }], ["s1"]);
    renderBoard();
    let dialog = openFromMenu("s1", 150, 150);
    const retro = within(dialog).getByRole("radio", { name: /Retro action/ });
    await waitFor(() => expect(retro).toHaveFocus());
    fireEvent.keyDown(retro, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Send to" })).toBeNull();
    expect(useCanvasStore.getState().selection).toEqual(["s1"]);
    expect(board()).toHaveFocus();
    dialog = openFromMenu("s1", 150, 150);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "Send to" })).toBeNull();
    expect(ws().stories).toEqual([]);
    expect(undo.last).toBeNull();
  });

  it("lets Tab move on in Amr's panel, and brings it back in from the page under it", async () => {
    setBoard([{ ...s1, content: "Fix the flaky CI" }], ["s1"]);
    renderBoard();
    const amr = document.createElement("div");
    amr.setAttribute("data-agent-sheet-root", "");
    amr.innerHTML =
      '<button type="button">Ask Amr</button><button type="button">Close Amr</button>';
    document.body.appendChild(amr);
    try {
      const dialog = openFromMenu("s1", 150, 150);
      const retro = within(dialog).getByRole("radio", { name: /Retro action/ });
      await waitFor(() => expect(retro).toHaveFocus());
      // Ctrl+J opens Amr's panel and focus goes in: his, not pulled back.
      const ask = within(amr).getByRole("button", { name: "Ask Amr" });
      act(() => ask.focus());
      expect(ask).toHaveFocus();
      // Tab there is the browser's own, not the dialog's.
      expect(fireEvent.keyDown(ask, { key: "Tab" })).toBe(true);
      expect(ask).toHaveFocus();
      // From the page under the dialog, Tab comes back in.
      act(() => (document.activeElement as HTMLElement).blur());
      expect(fireEvent.keyDown(document.body, { key: "Tab" })).toBe(false);
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    } finally {
      amr.remove();
    }
  });

  it("is on the property bar's ⋯ too", () => {
    setBoard([{ ...s1, content: "Fix the flaky CI" }], ["s1"]);
    renderBoard();
    const bar = screen.getByRole("toolbar", { name: "Object properties" });
    const more = within(bar).getByRole("button", { name: "More options" });
    fireEvent.pointerDown(more, { button: 0, pointerType: "mouse" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Send to…" }));
    expect(screen.getByRole("dialog", { name: "Send to" })).toBeInTheDocument();
  });
});

describe("Send to… on a phone", () => {
  function Row() {
    const styleOpen = useBoardChromeStore((s) => s.sheet === "style");
    return (
      <BoardBottomRow hidden={styleOpen}>
        <BottomRowBar role="editor" />
      </BoardBottomRow>
    );
  }

  it("is in the selection's More sheet, and opens a half sheet with 44 px rows", () => {
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    setBoard([{ ...s1, content: "Fix the flaky CI" }, s2], ["s1"]);
    render(
      <BoardPortalHost>
        <WhiteboardCanvas boardId={BOARD} />
        <Row />
      </BoardPortalHost>
    );
    const bar = screen.getByRole("toolbar", { name: "Selection" });
    fireEvent.click(within(bar).getByRole("button", { name: "More" }));
    const more = screen.getByTestId("more-sheet");
    fireEvent.click(within(more).getByRole("button", { name: "Send to…" }));
    expect(screen.queryByTestId("more-sheet")).toBeNull();
    const sheet = screen.getByRole("dialog", { name: "Send to" });
    expect(sheet).toHaveAttribute("data-sheet-size", "half");
    // Every route and every preview row is a 44 px row.
    const routes = within(sheet).getAllByRole("radio");
    expect(routes).toHaveLength(5);
    for (const r of routes) expect(r.closest("label")).toHaveClass("min-h-11");
    for (const li of within(sheet).getAllByRole("listitem")) expect(li).toHaveClass("min-h-11");
    // Its buttons pinned under the list, in the sheet's footer.
    const send = within(sheet).getByRole("button", { name: "Send 1" });
    expect(send.closest("[data-sheet-footer]")).not.toBeNull();
    // The sheet's footer is bare: the buttons bring their padding, off the
    // screen's edge and Amr's band, and a rule above them.
    expect(send.parentElement).toHaveClass(
      "compact-board:px-4",
      "compact-board:py-3",
      "compact-board:border-t",
      "compact-board:border-border"
    );
    fireEvent.click(send);
    expect(ws().retroBoards?.[0]?.cards).toMatchObject([
      { text: "Fix the flaky CI", isActionItem: true, sourceRef: { tool: "canvas", id: "s1" } },
    ]);
  });
});

describe("guests and viewers", () => {
  const sentStory = {
    id: "st1",
    title: "Fix the flaky CI",
    status: "backlog",
    sourceRef: { tool: "canvas", id: "s1", doc: BOARD },
  } as Story;

  it("a guest has no Send to…, and no badges: the workspace isn't theirs", () => {
    setBoard([{ ...s1, content: "Fix the flaky CI" }], ["s1"]);
    useWorkspaceStore.setState({ stories: [sentStory] });
    renderBoard({ isGuest: true });
    expect(badge("s1")).toBeNull();
    rightClick(objectEl("s1"), 150, 150);
    const menu = screen.getByRole("menu", { name: "Object actions" });
    expect(within(menu).queryByRole("menuitem", { name: "Send to…" })).toBeNull();
  });

  it("a guest's phone More sheet has no Send", () => {
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    setBoard([{ ...s1, content: "Fix the flaky CI" }], ["s1"]);
    render(
      <BoardPortalHost>
        <WhiteboardCanvas boardId={BOARD} isGuest />
        <BoardBottomRow hidden={false}>
          <BottomRowBar role="editor" />
        </BoardBottomRow>
      </BoardPortalHost>
    );
    fireEvent.click(
      within(screen.getByRole("toolbar", { name: "Selection" })).getByRole("button", {
        name: "More",
      })
    );
    const more = screen.getByTestId("more-sheet");
    expect(within(more).queryByRole("button", { name: "Send to…" })).toBeNull();
    expect(within(more).queryByRole("region", { name: "Send" })).toBeNull();
  });

  it("a viewer sees the owner's badges but has no Send to…", () => {
    setBoard([{ ...s1, content: "Fix the flaky CI" }], ["s1"]);
    useWorkspaceStore.setState({ stories: [sentStory] });
    renderBoard({ readOnly: true });
    expect(badge("s1")).toHaveTextContent("→ Backlog");
    rightClick(objectEl("s1"), 150, 150);
    const menu = screen.getByRole("menu", { name: "Object actions" });
    expect(within(menu).queryByRole("menuitem", { name: "Send to…" })).toBeNull();
  });
});

describe("the AI's Extract action items", () => {
  it("reads this board's objects only when nothing is selected", () => {
    const elsewhere = stickyFixture({ id: "o1", boardId: "board-other", content: "Old retro" });
    setBoard([{ ...s1, content: "Fix the flaky CI" }, s2, elsewhere]);
    renderBoard();
    act(() => {
      useCanvasStore.getState().setShowAIPanel(true);
      useBoardChromeStore.getState().openSheet("ai");
    });
    fireEvent.click(screen.getByRole("button", { name: /Extract action items/ }));
    const call = vi.mocked(extractActionItemsPrompt).mock.calls.at(-1)!;
    expect(call[0].map((o) => o.id)).toEqual(["s1", "s2"]);
  });

  it("has the team for owners, and opens Send to… for its cards, the suggestion chosen", () => {
    setBoard([{ ...s1, content: "Fix the flaky CI" }, s2], ["s1"]);
    useWorkspaceStore.setState({ teamMembers: [{ id: "tm_1", name: "Alex Doe" }] });
    ai.answer = JSON.stringify([
      { title: "Fix CI", ownerId: "tm_1", ownerName: "Al", targetTool: "backlog" },
      { title: "Book a room", ownerName: "Sam", targetTool: "backlog" },
      { title: "Agree a rota", targetTool: "none" },
    ]);
    renderBoard();
    // The AI insights, as the board's AI button opens them on a wide screen.
    act(() => {
      useCanvasStore.getState().setShowAIPanel(true);
      useBoardChromeStore.getState().openSheet("ai");
    });
    fireEvent.click(screen.getByRole("button", { name: /Extract action items/ }));
    // The prompt was built with the workspace, so the team is in it.
    const call = vi.mocked(extractActionItemsPrompt).mock.calls.at(-1)!;
    expect(call[1]?.teamMembers).toEqual([{ id: "tm_1", name: "Alex Doe" }]);
    expect(call[0].map((o) => o.id)).toEqual(["s1"]);
    fireEvent.click(screen.getByRole("button", { name: "Fake AI answer" }));
    // Three cards, the owner the AI picked by id, no made-up link on them.
    const cards = (ws().whiteboardObjects ?? []).filter(
      (o): o is WhiteboardCard => o.type === "card"
    );
    expect(cards.map((c) => [c.title, c.assignee])).toEqual([
      ["Fix CI", "Alex Doe"],
      ["Book a room", "Sam"],
      ["Agree a rota", undefined],
    ]);
    expect(cards.every((c) => c.sourceRef === undefined)).toBe(true);
    // The same dialog, for them, the backlog chosen (two of three).
    const dialog = screen.getByRole("dialog", { name: "Send to" });
    expect(within(dialog).getByRole("radio", { name: /Backlog story/ })).toBeChecked();
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(3);
    expect(within(dialog).getByText("Alex Doe")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Send 3" }));
    expect((ws().stories as Story[]).map((s) => [s.title, s.owner])).toEqual([
      ["Fix CI", "Alex Doe"],
      ["Book a room", "Sam"],
      ["Agree a rota", undefined],
    ]);
  });
});
