/**
 * Cropping a picture (lib/whiteboard/image-crop, image-cropper): the part
 * of it shown is kept as fractions of the whole, so it can be cropped
 * again; nothing of it moves on the board as it's cropped, turned or not;
 * the crop is one undo step, and Esc leaves the picture as it was.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { CROP_UNREADABLE_NOTE } from "@/app/(tools)/canvas/components/image-cropper";
import { ImageObject } from "@/app/(tools)/canvas/components/objects/image-object";
import {
  canEditSelection,
  selectionBarSlots,
} from "@/app/(tools)/canvas/components/selection-action-bar";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import {
  objectMenuFacts,
  objectMenuGroups,
} from "@/app/(tools)/canvas/hooks/use-selection-actions";
import { getBoardNote, noteFits } from "@/app/(tools)/canvas/lib/board-note";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { rotateRect } from "@/lib/geometry/bbox";
import type { WhiteboardImage, WhiteboardObject } from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { exportSvg } from "@/lib/whiteboard/export";
import {
  cropFrameOf,
  cropPatch,
  cropWindow,
  isImageCrop,
  keepsAll,
  moveCropEdge,
  movePicture,
  wholePicture,
  type CropFrame,
} from "@/lib/whiteboard/image-crop";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import { imageFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

const BOARD = "board-crop";
/** A picture twice as wide as it's tall, in a box of its shape. */
const pic = (extra: Partial<WhiteboardImage> = {}): WhiteboardImage =>
  imageFixture({ id: "p", boardId: BOARD, x: 100, y: 200, w: 400, h: 200, ...extra });
const near = (r: { x: number; y: number; w: number; h: number }, digits = 6) => ({
  x: expect.closeTo(r.x, digits),
  y: expect.closeTo(r.y, digits),
  w: expect.closeTo(r.w, digits),
  h: expect.closeTo(r.h, digits),
});

describe("the whole picture and the part kept", () => {
  it("are the same for one that shows all of it, inside its box", () => {
    expect(cropFrameOf(pic({ h: 400 }), 2)).toEqual({
      picture: { x: 100, y: 300, w: 400, h: 200 },
      kept: { x: 100, y: 300, w: 400, h: 200 },
    });
  });

  it("are the picture past the box, and the box, for one that covers it", () => {
    expect(cropFrameOf(pic({ w: 200, fit: "cover" }), 2)).toEqual({
      picture: { x: 0, y: 200, w: 400, h: 200 },
      kept: { x: 100, y: 200, w: 200, h: 200 },
    });
  });

  it("come back from a crop as they were left", () => {
    const start = cropFrameOf(pic(), 2);
    const cut = moveCropEdge(start, "nw", { x: 100, y: 50 }, 24);
    const cropped = { ...pic(), ...cropPatch(pic(), cut, 2) } as WhiteboardImage;
    expect(cropped).toMatchObject({ x: 200, y: 250, w: 300, h: 150 });
    expect(cropped.crop).toEqual({ x: 0.25, y: 0.25, w: 0.75, h: 0.75, r: 2 });
    const again = cropFrameOf(cropped, 2);
    expect(again.picture).toEqual(near(start.picture));
    expect(again.kept).toEqual(near(cut.kept));
    // And Reset gives all of it back, with no crop left on it.
    const whole = { ...cropped, ...cropPatch(cropped, wholePicture(again), 2) };
    expect(whole).toMatchObject(near(pic()));
    expect(whole.crop).toBeUndefined();
  });

  it("keep the part on the picture, and never less than the least", () => {
    const start = cropFrameOf(pic(), 2);
    expect(moveCropEdge(start, "w", { x: -500, y: 0 }, 24)).toEqual(start);
    expect(moveCropEdge(start, "se", { x: -900, y: -900 }, 24).kept).toEqual({
      x: 100,
      y: 200,
      w: 24,
      h: 24,
    });
    expect(moveCropEdge(start, "n", { x: 80, y: 60 }, 24).kept).toEqual({
      x: 100,
      y: 260,
      w: 400,
      h: 140,
    });
  });

  it("move the picture no further than the part it fills", () => {
    const cut: CropFrame = {
      picture: { x: 0, y: 0, w: 400, h: 200 },
      kept: { x: 100, y: 50, w: 200, h: 100 },
    };
    expect(movePicture(cut, { x: 30, y: -20 }).picture).toMatchObject({ x: 30, y: -20 });
    expect(movePicture(cut, { x: 900, y: -900 }).picture).toMatchObject({ x: 100, y: -50 });
    expect(keepsAll(cut)).toBe(false);
    expect(keepsAll(wholePicture(cut))).toBe(true);
  });

  it("leave a turned picture where it is", () => {
    const turned = pic({ rotation: 90 });
    const cut = moveCropEdge(cropFrameOf(turned, 2), "e", { x: -100, y: 0 }, 24);
    const cropped = { ...turned, ...cropPatch(turned, cut, 2) } as WhiteboardImage;
    // Turned a quarter, its right edge is at the bottom: the top stays.
    const was = rotateRect(turned, 90);
    expect(rotateRect(cropped, 90)).toEqual(near({ ...was, h: was.h - 100 }));
  });
});

describe("a crop off the network or a file", () => {
  it("is a part inside the picture, or the picture is refused", () => {
    const crop = { x: 0.1, y: 0.2, w: 0.5, h: 0.5, r: 1.5 };
    expect(isValidObject(pic({ crop }))).toBe(true);
    for (const bad of [
      { ...crop, x: -0.1 },
      { ...crop, w: 0 },
      { ...crop, x: 0.6 },
      { ...crop, r: 0 },
      { ...crop, r: Number.NaN },
      { ...crop, h: "1" },
      [0, 0, 1, 1, 1],
      null,
    ]) {
      expect(isImageCrop(bad)).toBe(false);
      expect(isValidObject({ ...pic(), crop: bad })).toBe(false);
    }
  });
});

describe("a cropped picture", () => {
  const crop = { x: 0.25, y: 0.5, w: 0.5, h: 0.5, r: 2 };

  it("shows its part, in its own shape, whatever its box is", () => {
    // Half of 2:1's width by half its height is 2:1 too.
    expect(cropWindow(crop, 400, 400)).toEqual({ x: 0, y: 100, w: 400, h: 200 });
    const { container } = render(
      <ImageObject object={pic({ h: 400, crop })} selected={false} onPointerDown={vi.fn()} />
    );
    const img = container.querySelector("img")!;
    expect(img.style).toMatchObject({ width: "200%", height: "200%", left: "-50%", top: "-100%" });
    expect(img.parentElement!.style).toMatchObject({
      overflow: "hidden",
      top: "100px",
      height: "200px",
    });
  });

  it("exports as an SVG window on the whole picture", () => {
    const hrefs: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      hrefs.push(decodeURIComponent(this.href));
    });
    exportSvg({ id: BOARD, name: "Retro" } as never, [pic({ crop })]);
    exportSvg({ id: BOARD, name: "Retro" } as never, [pic()]);
    click.mockRestore();
    const [svg, whole] = hrefs;
    expect(svg).toMatch(
      /<svg [^>]*width="400" height="200" viewBox="0\.5 0\.5 1 0\.5"[^>]*><image [^>]*width="2" height="1"/
    );
    expect(whole).not.toMatch(/viewBox="0\.5/);
  });
});

describe("where Crop is offered", () => {
  const rows = (o: WhiteboardObject, readOnly = false) =>
    objectMenuGroups(objectMenuFacts([o], readOnly)).flatMap((g) => g.ids);

  it("is an unlocked picture's menu, for who can edit", () => {
    expect(rows(pic())).toContain("crop");
    expect(rows(pic({ locked: true }))).not.toContain("crop");
    expect(rows(pic(), true)).not.toContain("crop");
    expect(objectMenuFacts([pic(), pic({ id: "q" })], false).crop).toBe(false);
    // The phone's bar has it in the Edit slot, which has no text to open.
    expect(selectionBarSlots([pic()])).toContain("edit");
    expect(canEditSelection([pic()])).toBe(false);
  });
});

describe("on the board", () => {
  let restoreLayout: () => void;

  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    localStorage.clear();
    useWorkspaceStore.setState({ whiteboardObjects: [pic({ crop: undefined })] });
    useCanvasStore.setState({
      activeBoardId: BOARD,
      selection: [],
      tool: "select",
      editingObjectId: null,
      camera: { x: 0, y: 0, zoom: 1 },
      drag: null,
      resize: null,
      rotation: null,
      drawing: null,
      marquee: null,
      presentationFrameIndex: null,
    });
  });
  afterEach(() => {
    cleanup();
    restoreLayout();
    localStorage.clear();
  });

  const board = () => screen.getByRole("application");
  const picture = () =>
    (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
      (o) => o.id === "p"
    ) as WhiteboardImage;
  const cropper = () => screen.queryByRole("group", { name: /^Crop the picture/ });
  /** jsdom loads no pictures: its size, as the browser would give it. */
  const load = (w = 800, h = 400) => {
    const img = cropper()!.querySelector("img")!;
    Object.defineProperties(img, { naturalWidth: { value: w }, naturalHeight: { value: h } });
    fireEvent.load(img);
  };
  const open = () => {
    fireEvent.doubleClick(document.querySelector('[data-canvas-object-id="p"]')!);
    load();
  };
  const drag = (el: Element, from: [number, number], to: [number, number]) => {
    fireEvent(el, pointerAt("pointerdown", "mouse", ...from));
    fireEvent(el, pointerAt("pointermove", "mouse", ...to));
    fireEvent(el, pointerAt("pointerup", "mouse", ...to));
  };
  const edge = (name: string) => screen.getByRole("button", { name: `Crop: ${name}` });
  const button = (name: string) => within(cropper()!).getByRole("button", { name });
  const setup = (readOnly = false) =>
    render(<WhiteboardCanvas boardId={BOARD} {...(readOnly ? { readOnly } : {})} />);

  it("crops by dragging an edge after a double-click, as one undo step", () => {
    setup();
    open();
    expect(screen.queryByRole("toolbar", { name: "Object properties" })).toBeNull();
    expect(document.activeElement).toBe(cropper());
    drag(edge("left edge"), [100, 300], [200, 320]);
    // Nothing is written until it's kept.
    expect(picture().crop).toBeUndefined();
    fireEvent.click(button("Done"));
    expect(cropper()).toBeNull();
    expect(picture()).toMatchObject({ x: 200, y: 200, w: 300, h: 200, fit: "contain" });
    expect(picture().crop).toEqual({ x: 0.25, y: 0, w: 0.75, h: 1, r: 2 });

    act(() => board().focus());
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(picture()).toMatchObject({ x: 100, w: 400 });
    expect(picture().crop).toBeUndefined();
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true, shiftKey: true });
    expect(picture().crop).toEqual({ x: 0.25, y: 0, w: 0.75, h: 1, r: 2 });
  });

  it("leaves the picture as it was on Esc, and writes nothing when nothing changed", () => {
    setup();
    const was = picture();
    open();
    drag(edge("bottom right corner"), [500, 400], [300, 300]);
    fireEvent.keyDown(cropper()!, { key: "Escape" });
    expect(cropper()).toBeNull();
    expect(picture()).toBe(was);
    expect(useCanvasStore.getState().selection).toEqual(["p"]);

    open();
    fireEvent.keyDown(cropper()!, { key: "Enter" });
    expect(cropper()).toBeNull();
    expect(picture()).toBe(was);
  });

  it("is all there from the keyboard, and keeps the board's keys out", () => {
    setup();
    act(() => useCanvasStore.setState({ selection: ["p"] }));
    act(() => board().focus());
    fireEvent.keyDown(board(), { key: "Enter" });
    load();
    // A picture framed whole has nowhere to go; Delete isn't the board's here.
    fireEvent.keyDown(cropper()!, { key: "Delete" });
    fireEvent.keyDown(cropper()!, { key: "s" });
    expect(picture()).toBeTruthy();
    expect(useCanvasStore.getState().tool).toBe("select");
    fireEvent.keyDown(edge("top edge"), { key: "ArrowDown", shiftKey: true });
    fireEvent.keyDown(edge("top edge"), { key: "ArrowDown" });
    fireEvent.keyDown(cropper()!, { key: "ArrowDown" });
    fireEvent.keyDown(edge("top edge"), { key: "Enter" });
    expect(cropper()).toBeNull();
    // 11 px off the top, and the picture 1 px down behind what's kept.
    expect(picture()).toMatchObject({ y: 211, h: 189 });
    expect(picture().crop!.y).toBeCloseTo(10 / 200, 6);
  });

  it("keeps the crop on a press beside the picture, or as another tool is picked", () => {
    setup();
    open();
    drag(edge("right edge"), [500, 300], [400, 300]);
    fireEvent(cropper()!, pointerAt("pointerdown", "mouse", 700, 500));
    expect(cropper()).toBeNull();
    expect(picture()).toMatchObject({ x: 100, w: 300 });
    // The press was the crop's: the picture is still selected.
    expect(useCanvasStore.getState().selection).toEqual(["p"]);

    open();
    drag(edge("right edge"), [400, 300], [300, 300]);
    act(() => useCanvasStore.getState().setTool("sticky"));
    expect(cropper()).toBeNull();
    expect(picture()).toMatchObject({ x: 100, w: 200 });
  });

  it("moves the picture behind the part kept, and gives all of it back on Reset", () => {
    act(() =>
      useWorkspaceStore.setState({
        whiteboardObjects: [pic({ w: 200, crop: { x: 0, y: 0, w: 0.5, h: 1, r: 2 } })],
      })
    );
    setup();
    fireEvent.doubleClick(document.querySelector('[data-canvas-object-id="p"]')!);
    // A cropped one knows its shape: no waiting for the picture.
    drag(cropper()!.querySelector("[data-crop-picture]")!, [200, 300], [150, 300]);
    fireEvent.click(button("Done"));
    expect(picture()).toMatchObject({ x: 100, w: 200 });
    expect(picture().crop!.x).toBeCloseTo(50 / 400, 6);

    fireEvent.doubleClick(document.querySelector('[data-canvas-object-id="p"]')!);
    fireEvent.click(button("Reset"));
    expect(button("Reset")).toBeDisabled();
    fireEvent.click(button("Done"));
    expect(picture().crop).toBeUndefined();
    expect(picture()).toMatchObject({ x: 50, w: 400 });
  });

  it("closes, saying so, when the picture doesn't load", async () => {
    setup();
    fireEvent.doubleClick(document.querySelector('[data-canvas-object-id="p"]')!);
    fireEvent.error(cropper()!.querySelector("img")!);
    expect(cropper()).toBeNull();
    expect(useCanvasStore.getState().editingObjectId).toBeNull();
    await waitFor(() => expect(getBoardNote()?.text).toBe(CROP_UNREADABLE_NOTE));
    expect(noteFits(CROP_UNREADABLE_NOTE)).toBe(true);
  });

  it("closes as a teammate locks it or takes it away", () => {
    setup();
    open();
    act(() => useWorkspaceStore.setState({ whiteboardObjects: [{ ...picture(), locked: true }] }));
    expect(cropper()).toBeNull();
    expect(useCanvasStore.getState().editingObjectId).toBeNull();
    act(() => useWorkspaceStore.setState({ whiteboardObjects: [pic()] }));
    open();
    act(() => useWorkspaceStore.setState({ whiteboardObjects: [] }));
    expect(cropper()).toBeNull();
    expect(useCanvasStore.getState().editingObjectId).toBeNull();
  });

  it("doesn't open for a viewer, or on a locked picture", () => {
    setup(true);
    fireEvent.doubleClick(document.querySelector('[data-canvas-object-id="p"]')!);
    expect(cropper()).toBeNull();
    cleanup();
    act(() => useWorkspaceStore.setState({ whiteboardObjects: [pic({ locked: true })] }));
    setup();
    fireEvent.doubleClick(document.querySelector('[data-canvas-object-id="p"]')!);
    expect(cropper()).toBeNull();
  });
});
