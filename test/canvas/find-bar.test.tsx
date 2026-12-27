/**
 * Find on board, typed and stepped through: every match can be gone to,
 * whatever it is and wherever it hides, and the words shown are a person's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { FindBar } from "@/app/(tools)/canvas/components/find-bar";
import type { WhiteboardConnector, WhiteboardObject } from "@/lib/stores/workspace-types";
import { lineFixture, mindMapNodeFixture, stickyFixture } from "./object-fixtures";

const NOW = "2026-12-20T09:00:00.000Z";
const connector = (extra: Partial<WhiteboardConnector>): WhiteboardConnector => ({
  id: "wb_1ab2",
  boardId: "b1",
  type: "connector",
  x: 0,
  y: 0,
  w: 0,
  h: 0,
  z: 1,
  version: 1,
  createdAt: NOW,
  updatedAt: NOW,
  fromId: "from",
  toId: "to",
  routing: "straight",
  stroke: "#fff",
  strokeWidth: 2,
  ...extra,
});
const objects: WhiteboardObject[] = [
  stickyFixture({ id: "from", x: 2000, y: 2000, w: 100, h: 100, content: "Alpha" }),
  stickyFixture({ id: "to", x: 2300, y: 2000, w: 100, h: 100, content: "Alpine" }),
  connector({ label: "blocks" }),
  lineFixture("arrow", { id: "up", x: 900, y: 900, w: -200, h: -100, label: "goes up" }),
  mindMapNodeFixture({ id: "root", x: 500, y: 0, text: "Root", collapsed: true }),
  mindMapNodeFixture({ id: "leaf", x: 800, y: 0, text: "Tucked", parentNodeId: "root" }),
];

const onPan = vi.fn();
const onSelect = vi.fn();
const bar = (list: ReactNode = null) =>
  render(
    <>
      {list}
      <FindBar
        objects={objects}
        viewportSize={{ w: 800, h: 600 }}
        onPanToRect={onPan}
        onSelect={onSelect}
        onClose={() => {}}
      />
    </>
  );
const field = () => screen.getByRole("combobox", { name: "Find on board query" });
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const enter = () => fireEvent.keyDown(field(), { key: "Enter" });
const settle = () => act(() => void vi.advanceTimersByTime(200));
/** Where the last jump's camera has world point (x, y), px in the 800 x 600 view. */
const seen = (x: number, y: number) => {
  const cam = onPan.mock.lastCall![0] as { x: number; y: number; zoom: number };
  return { x: (x - cam.x) * cam.zoom, y: (y - cam.y) * cam.zoom };
};

beforeEach(() => {
  vi.useFakeTimers();
  onPan.mockClear();
  onSelect.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Find on board", () => {
  it("goes to a connector and to an arrow drawn up and to the left", () => {
    bar();
    type("blocks");
    settle();
    enter();
    expect(onSelect).toHaveBeenLastCalledWith(["wb_1ab2"]);
    expect(seen(2200, 2050)).toEqual({ x: expect.closeTo(400), y: expect.closeTo(300) });
    type("goes up");
    settle();
    enter();
    expect(onSelect).toHaveBeenLastCalledWith(["up"]);
    expect(seen(800, 850)).toEqual({ x: expect.closeTo(400), y: expect.closeTo(300) });
  });

  it("names a connector by its label, never by the ids it joins", () => {
    bar();
    type("blocks");
    settle();
    expect(screen.getByRole("option")).toHaveTextContent("Connector[Connector: blocks]");
    type("wb_1");
    settle();
    expect(screen.queryByRole("option")).toBeNull();
  });

  it("goes to the topic that hides a folded one", () => {
    bar();
    type("tucked");
    settle();
    expect(screen.getByRole("option")).toHaveTextContent("Mind-map node");
    enter();
    expect(onSelect).toHaveBeenLastCalledWith(["root"]);
  });

  it("looks for what's typed when Enter comes before the search, from its first match", () => {
    bar();
    type("al");
    settle();
    enter();
    enter();
    expect(onSelect).toHaveBeenLastCalledWith(["to"]);
    type("alp");
    enter();
    expect(onSelect).toHaveBeenLastCalledWith(["from"]);
    type("tucked");
    enter();
    expect(onSelect).toHaveBeenLastCalledWith(["root"]);
  });

  it("gives focus to the board as it closes", () => {
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the board, as it is
    const board = <div data-canvas-board="" data-testid="board" tabIndex={0} />;
    const { rerender } = bar(board);
    expect(field()).toHaveFocus();
    rerender(<>{board}</>);
    act(() => void vi.runAllTimers());
    expect(screen.getByTestId("board")).toHaveFocus();
  });
});
