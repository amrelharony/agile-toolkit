/**
 * Earlier versions, as a person meets them: kept without asking (as the
 * board opens, every ten minutes of work, before a lot is deleted), listed
 * by day, and put back as one undo step.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import type { BoardVersion } from "@/lib/whiteboard/board-versions";

const store = vi.hoisted(() => ({
  kept: [] as { why: string; ids: string[]; gone?: number }[],
  list: [] as BoardVersion[],
  held: null as WhiteboardObject[] | null,
}));
vi.mock("@/lib/whiteboard/board-versions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/whiteboard/board-versions")>();
  return {
    ...actual,
    keepVersion: vi.fn(
      async (
        _board: string,
        objects: WhiteboardObject[],
        why: string,
        opts: { gone?: number } = {}
      ) => {
        store.kept.push({
          why,
          ids: objects.map((o) => o.id),
          ...(opts.gone ? { gone: opts.gone } : {}),
        });
        return { at: Date.now(), sign: actual.signOf(objects) };
      }
    ),
    listVersions: vi.fn(async () => store.list),
    openVersion: vi.fn(async () => store.held),
    forgetMissingBoards: vi.fn(async () => {}),
  };
});
const actions = vi.hoisted(() => ({ putBack: vi.fn() }));
vi.mock("@/app/(tools)/canvas/hooks/use-canvas-shortcuts", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOpenCanvasActions: () => actions,
}));

import VersionsSheet, {
  dayName,
  reasonLine,
  sinceLine,
} from "@/app/(tools)/canvas/components/versions-sheet";
import {
  MANY_DELETED,
  WORK_EVERY_MS,
  useBoardVersions,
} from "@/app/(tools)/canvas/hooks/use-board-versions";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { signOf } from "@/lib/whiteboard/board-versions";
import { cssPx } from "../layout/css-px";
import { stickyFixture } from "./object-fixtures";

const BOARD = "b1";
const note = (id: string, version = 1, content = id) =>
  stickyFixture({ id, boardId: BOARD, version, content });
const flush = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 23, 15, 0));
  store.kept.length = 0;
  store.list = [];
  store.held = null;
  actions.putBack.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("keeping them", () => {
  const mount = (objects: WhiteboardObject[], enabled = true) =>
    renderHook(
      (p: { objects: WhiteboardObject[]; boardId: string }) =>
        useBoardVersions({ ...p, boardIds: [BOARD], enabled }),
      {
        initialProps: { objects, boardId: BOARD },
      }
    );

  it("keeps the board as it opens, once, and not when it's as the last one has it", async () => {
    mount([note("a")]);
    await flush(3_000);
    expect(store.kept).toEqual([{ why: "opened", ids: ["a"] }]);
    cleanup();
    store.kept.length = 0;
    store.list = [{ at: Date.now() - 1, sign: signOf([note("a")]) } as BoardVersion];
    mount([note("a")]);
    await flush(3_000);
    expect(store.kept).toEqual([]);
  });

  it("keeps one every ten minutes it changes", async () => {
    const { rerender } = mount([note("a")]);
    await flush(3_000);
    await flush(3 * WORK_EVERY_MS);
    expect(store.kept).toHaveLength(1);
    rerender({ objects: [note("a", 2)], boardId: BOARD });
    await flush(61_000);
    expect(store.kept.at(-1)).toEqual({ why: "work", ids: ["a"] });
    rerender({ objects: [note("a", 3)], boardId: BOARD });
    await flush(WORK_EVERY_MS / 2);
    expect(store.kept).toHaveLength(2);
    await flush(WORK_EVERY_MS / 2 + 61_000);
    expect(store.kept).toHaveLength(3);
  });

  it("keeps the board from before a lot was deleted, not from before another board", async () => {
    const all = Array.from({ length: MANY_DELETED + 1 }, (_, i) => note(`n${i}`));
    const { rerender } = mount(all);
    await flush(3_000);
    rerender({ objects: all.slice(1), boardId: BOARD });
    expect(store.kept).toHaveLength(1);
    rerender({ objects: [], boardId: BOARD });
    expect(store.kept.at(-1)).toEqual({
      why: "deleted",
      ids: all.slice(1).map((o) => o.id),
      gone: MANY_DELETED,
    });
    rerender({ objects: all, boardId: BOARD });
    rerender({ objects: [], boardId: "b2" });
    expect(store.kept.filter((k) => k.why === "deleted")).toHaveLength(1);
  });

  it("keeps nothing for a viewer", async () => {
    mount([note("a")], false);
    await flush(3 * WORK_EVERY_MS);
    expect(store.kept).toEqual([]);
  });
});

describe("the sheet", () => {
  const version = (id: string, at: number, extra: Partial<BoardVersion> = {}): BoardVersion => ({
    id,
    boardId: BOARD,
    at,
    why: "work",
    count: 2,
    sign: id,
    boxes: [],
    colors: [],
    pictures: [],
    ...extra,
  });
  const onClose = vi.fn();
  async function open(objects: WhiteboardObject[]) {
    onClose.mockClear();
    useWorkspaceStore.setState({
      whiteboards: [{ id: BOARD, name: "Retro", createdAt: "", updatedAt: "" }],
      whiteboardObjects: objects,
    });
    useCanvasStore.setState({ activeBoardId: BOARD });
    render(<VersionsSheet boardId={BOARD} objects={objects} onClose={onClose} />);
    await flush();
  }

  it("lists them by day with why each was kept", async () => {
    const now = Date.now();
    store.list = [
      version("v3", now - 60_000, { why: "deleted", gone: 12 }),
      version("v2", now - 3_600_000),
      version("v1", now - 86_400_000, { why: "opened", count: 1 }),
    ];
    await open([]);
    const today = screen.getByRole("region", { name: "Today" });
    expect(within(today).getAllByRole("button")).toHaveLength(2);
    expect(within(today).getByText("Before 12 were deleted")).toBeInTheDocument();
    const yesterday = screen.getByRole("region", { name: "Yesterday" });
    expect(within(yesterday).getByText("1 object")).toBeInTheDocument();
  });

  it("says what changed since, and goes back after keeping the board as it is", async () => {
    store.list = [version("v1", Date.now() - 60_000)];
    store.held = [note("a"), note("b", 1, "Ship on Friday")];
    await open([note("a", 2), note("c")]);
    fireEvent.click(screen.getByRole("button", { name: /2:59/ }));
    await flush();
    expect(screen.getByText("Since then: 1 added, 1 changed, 1 deleted.")).toBeInTheDocument();
    expect(within(screen.getByRole("list")).getByText("Ship on Friday")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go back to this" }));
    await flush();
    expect(store.kept).toEqual([{ why: "restored", ids: ["a", "c"] }]);
    expect(actions.putBack).toHaveBeenCalledWith(
      store.held,
      expect.stringMatching(/^Back to 2:59/)
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("opens one as a board of its own, the first left as it is", async () => {
    store.list = [version("v1", Date.now() - 60_000)];
    store.held = [note("a"), note("b")];
    await open([note("a", 2)]);
    fireEvent.click(screen.getByRole("button", { name: /2:59/ }));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Open as a new board" }));
    const { whiteboards, whiteboardObjects } = useWorkspaceStore.getState();
    expect(whiteboards).toHaveLength(2);
    const id = whiteboards![1].id;
    // The date itself: a board named "Today" is wrong the day after.
    expect(whiteboards![1].name).toMatch(/^Retro, (23 Dec|Dec 23), 2:59/);
    expect(useCanvasStore.getState().activeBoardId).toBe(id);
    expect(whiteboardObjects!.filter((o) => o.boardId === id)).toHaveLength(2);
    expect(whiteboardObjects!.filter((o) => o.boardId === BOARD)).toHaveLength(1);
  });

  it("sizes a version's picture to the room the app's notices leave", async () => {
    store.list = [version("v1", Date.now() - 60_000)];
    store.held = [note("a"), note("b")];
    await open([note("a", 2)]);
    fireEvent.click(screen.getByRole("button", { name: /2:59/ }));
    await flush();
    const picture = screen.getByTestId("versions-sheet").querySelector('[class*="h-[min("]')!;
    const height = /(?:^|\s)h-\[([^\]]+)\]/.exec(picture.getAttribute("class")!)![1];
    const tall = (vh: number, notices?: string) =>
      Math.round(cssPx(height, { vh, vars: notices ? { "--shell-notice-h": notices } : {} }));
    expect([tall(667), tall(768), tall(1080)]).toEqual([320, 369, 416]);
    // Two notices on a 375x667 phone leave the sheet 353, and 186 of it over
    // the two buttons: at 320 the lower half of the picture was under them.
    expect(tall(667, "314px")).toBe(169);
  });

  it("won't go back to what the board already is, and says when there are none", async () => {
    store.list = [version("v1", Date.now() - 60_000)];
    store.held = [note("a")];
    await open([note("a")]);
    fireEvent.click(screen.getByRole("button", { name: /2:59/ }));
    await flush();
    expect(screen.getByRole("button", { name: "Go back to this" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Back to all versions" }));
    expect(screen.getByRole("button", { name: /2:59/ })).toHaveFocus();
    cleanup();
    store.list = [];
    await open([note("a")]);
    expect(screen.getByText(/^Nothing here yet/)).toBeInTheDocument();
  });

  it("puts it in plain words", () => {
    const at = new Date(2026, 11, 21, 9, 5).getTime();
    expect(dayName(at, Date.now())).toMatch(/21/);
    expect(reasonLine({ why: "opened" })).toBe("As you opened it");
    expect(sinceLine({ added: 0, changed: 0, deleted: 0 })).toBe("The board is still like this.");
  });
});
