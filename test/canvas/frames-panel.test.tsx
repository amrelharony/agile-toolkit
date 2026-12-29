import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  edit: null as { patchStyles: ReturnType<typeof vi.fn> } | null,
  view: { fitRect: vi.fn() },
  preload: vi.fn(),
}));
// Opening the panel starts fetching the image library (lib/whiteboard/export).
vi.mock("@/lib/whiteboard/export", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/whiteboard/export")>()),
  preloadImageExport: api.preload,
}));
vi.mock("@/app/(tools)/canvas/hooks/use-canvas-shortcuts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(tools)/canvas/hooks/use-canvas-shortcuts")>()),
  useOpenCanvasActions: () => api.edit,
  useBoardViewApi: () => api.view,
}));

import FramesPanel from "@/app/(tools)/canvas/components/frames-panel";
import { startingFrame } from "@/app/(tools)/canvas/lib/starting-frame";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { frameFixture, stickyFixture } from "./object-fixtures";

const BOARD = "board-frames";
const frame = (id: string, label: string, x: number) =>
  frameFixture({ id, boardId: BOARD, label, x, y: 0, w: 300, h: 200, z: 1 });
const intro = frame("f1", "Intro", 0);
const plan = frame("f2", "Plan", 400);
const close = frame("f3", "Close", 800);
const sticky = stickyFixture({ id: "s1", boardId: BOARD, x: 450, y: 50, w: 80, h: 80, z: 5 });
const objects: WhiteboardObject[] = [close, plan, intro, sticky];

const onClose = vi.fn();
const onExport = vi.fn();
const panel = (list = objects) =>
  render(<FramesPanel objects={list} onExport={onExport} onClose={onClose} />);
const names = () =>
  within(screen.getByRole("list", { name: /^Frames, in the order/ }))
    .getAllByRole("button", { name: /^Present from/ })
    .map((b) => b.getAttribute("aria-label")!.replace("Present from ", ""));
async function pick(row: string, item: string) {
  const button = screen.getByRole("button", { name: `More for ${row}` });
  button.focus();
  fireEvent.keyDown(button, { key: "Enter" });
  await act(async () => {
    fireEvent.click(await screen.findByRole("menuitem", { name: item }));
  });
  await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
}

beforeEach(() => {
  api.edit = { patchStyles: vi.fn() };
  api.view.fitRect.mockClear();
  api.preload.mockClear();
  onClose.mockClear();
  onExport.mockClear();
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    presentationFrameIndex: null,
    tool: "select",
  });
  useWorkspaceStore.setState({ whiteboardObjects: objects });
});
afterEach(cleanup);

describe("the Frames panel", () => {
  it("lists the frames in Present's order, with what each holds", () => {
    panel();
    expect(names()).toEqual(["Intro", "Plan", "Close"]);
    expect(screen.getByTitle("Go to Plan")).toHaveTextContent("1 object");
    expect(screen.getByTitle("Go to Intro")).toHaveTextContent("Empty");
  });

  it("shows a slide where a row has room for it and the name, or the name alone", () => {
    panel();
    const row = screen.getByTitle("Go to Plan").closest("li")!;
    // On a phone held upright the sheet at the board's side is 17.5rem: beside
    // a slide and the row's buttons, 27 px were left for the name.
    expect(row).toHaveClass("@container");
    // What holds the slide and the arrow to the next one: they go together.
    const slide = row.querySelector("[data-frame-thumbnail]")!.parentElement;
    expect(slide).toHaveClass("[@container_(max-width:16.99rem)]:hidden");
    // And a browser that knows no container queries shows it.
    expect(slide).not.toHaveClass("hidden");
  });

  it("goes to a frame, and stays open", () => {
    panel();
    fireEvent.click(screen.getByTitle("Go to Plan"));
    expect(api.view.fitRect).toHaveBeenCalledWith({ x: 400, y: 0, w: 300, h: 200 }, 0.1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("presents from a row, or from the start", () => {
    panel();
    fireEvent.click(screen.getByRole("button", { name: "Present from Close" }));
    expect(useCanvasStore.getState().presentationFrameIndex).toBe(2);
    expect(onClose).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Present from the start" }));
    expect(useCanvasStore.getState().presentationFrameIndex).toBe(0);
  });

  it("moves a frame with the arrow keys on its grip, saying where it went", () => {
    panel();
    const grip = screen.getByRole("button", { name: "Move Close, 3 of 3" });
    fireEvent.keyDown(grip, { key: "ArrowUp" });
    expect(api.edit!.patchStyles).toHaveBeenCalledWith([
      { id: "f1", patch: { order: 0 } },
      { id: "f3", patch: { order: 1 } },
      { id: "f2", patch: { order: 2 } },
    ]);
    expect(screen.getByText("Close is now 2 of 3.")).toHaveAttribute("role", "status");
    fireEvent.keyDown(grip, { key: "ArrowDown" });
    expect(api.edit!.patchStyles).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Close is already last.")).toHaveAttribute("role", "status");
  });

  it("moves, renames and annotates a frame from its menu", async () => {
    panel();
    await pick("Intro", "Move down");
    expect(api.edit!.patchStyles).toHaveBeenLastCalledWith([
      { id: "f2", patch: { order: 0 } },
      { id: "f1", patch: { order: 1 } },
      { id: "f3", patch: { order: 2 } },
    ]);

    await pick("Plan", "Rename");
    const name = screen.getByRole("textbox", { name: "Frame name" });
    fireEvent.change(name, { target: { value: "  Next steps " } });
    fireEvent.keyDown(name, { key: "Enter" });
    expect(api.edit!.patchStyles).toHaveBeenLastCalledWith([
      { id: "f2", patch: { label: "Next steps" } },
    ]);

    await pick("Plan", "Add speaker notes");
    const notes = screen.getByRole("textbox", { name: "Speaker notes for Plan" });
    fireEvent.change(notes, { target: { value: "Ask for owners" } });
    fireEvent.blur(notes);
    expect(api.edit!.patchStyles).toHaveBeenLastCalledWith([
      { id: "f2", patch: { presenterNotes: "Ask for owners" } },
    ]);
  });

  it("exports a frame, or all of them as one PDF", async () => {
    panel();
    await pick("Plan", "Export as PNG");
    expect(onExport).toHaveBeenLastCalledWith("png", { kind: "frame", id: "f2" });
    fireEvent.click(screen.getByRole("button", { name: "PDF" }));
    expect(onExport).toHaveBeenLastCalledWith("frames");
  });

  it("starts fetching the image library as it opens with frames to export", () => {
    panel([sticky]);
    expect(api.preload).not.toHaveBeenCalled();
    cleanup();
    panel();
    expect(api.preload).toHaveBeenCalledTimes(1);
  });

  it("Escape in the name keeps the old one, and the panel open", async () => {
    panel();
    await pick("Plan", "Rename");
    const name = screen.getByRole("textbox", { name: "Frame name" });
    fireEvent.change(name, { target: { value: "Other" } });
    fireEvent.keyDown(name, { key: "Escape" });
    expect(api.edit!.patchStyles).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(names()).toEqual(["Intro", "Plan", "Close"]);
  });

  it("gives focus back to the row as its name or notes close", async () => {
    panel();
    const grip = () => screen.getByRole("button", { name: /^Move Intro/ });
    const frameAfter = () => act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
    for (const [item, field, key] of [
      ["Rename", "Frame name", { key: "Enter" }],
      ["Rename", "Frame name", { key: "Escape" }],
      ["Add speaker notes", "Speaker notes for Intro", { key: "Enter", ctrlKey: true }],
    ] as const) {
      await pick("Intro", item);
      const box = screen.getByRole("textbox", { name: field });
      box.focus();
      fireEvent.keyDown(box, key);
      await frameAfter();
      expect(grip()).toHaveFocus();
    }
  });

  it("leaves a name and notes changed elsewhere alone when its fields close as they opened", async () => {
    const { rerender } = panel();
    const changed = { ...intro, label: "Welcome", presenterNotes: "From the other tab" };
    const others = objects.filter((o) => o !== intro);
    await pick("Intro", "Rename");
    rerender(<FramesPanel objects={[...others, changed]} onExport={onExport} onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Frame name" }), { key: "Enter" });
    rerender(<FramesPanel objects={objects} onExport={onExport} onClose={onClose} />);
    await pick("Intro", "Add speaker notes");
    rerender(<FramesPanel objects={[...others, changed]} onExport={onExport} onClose={onClose} />);
    fireEvent.blur(screen.getByRole("textbox", { name: "Speaker notes for Welcome" }));
    expect(api.edit!.patchStyles).not.toHaveBeenCalled();
  });

  it("gives a viewer the list, the slides and the files, not the order or the words", async () => {
    api.edit = null;
    panel();
    expect(names()).toHaveLength(3);
    expect(screen.queryByRole("button", { name: /^Move / })).toBeNull();
    const more = screen.getByRole("button", { name: "More for Plan" });
    more.focus();
    fireEvent.keyDown(more, { key: "Enter" });
    expect((await screen.findAllByRole("menuitem")).map((r) => r.textContent)).toEqual([
      "Export as PNG",
      "Export as PDF",
    ]);
  });

  it("with no frames, says what one is for and arms the tool", () => {
    panel([sticky]);
    fireEvent.click(screen.getByRole("button", { name: "Draw a frame" }));
    expect(useCanvasStore.getState().tool).toBe("frame");
    expect(onClose).toHaveBeenCalled();
  });
});

describe("where Present starts", () => {
  it("is the frame selected, or the one holding the selection, or the first", () => {
    expect(startingFrame()).toBe(0);
    useCanvasStore.setState({ selection: ["f3"] });
    expect(startingFrame()).toBe(2);
    useCanvasStore.setState({ selection: ["s1"] });
    expect(startingFrame()).toBe(1);
    useCanvasStore.setState({ selection: ["gone"] });
    expect(startingFrame()).toBe(0);
  });
});
