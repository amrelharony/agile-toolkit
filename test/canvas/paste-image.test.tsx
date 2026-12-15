/**
 * Cmd+V of an image (a screenshot, a picture copied from a page). The
 * board's keymap takes Cmd+V to read the clipboard's text, which cancels
 * the browser's own paste, where an image used to arrive: so with no text
 * that makes anything, the paste reads the clipboard's image and drops it
 * where the pointer is, as a dropped file lands. Text wins when it holds
 * both, and nothing pastes twice.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));
// jsdom decodes no images: the file reads as a small PNG.
vi.mock("@/lib/whiteboard/image-import", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/whiteboard/image-import")>()),
  fileToImage: vi.fn(async (_file: Blob, name = "image") => ({
    ok: true,
    image: { src: "data:image/png;base64,AAAA", w: 40, h: 30, alt: name, bytes: 3 },
  })),
}));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const BOARD = "board-paste-image";
const realClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
let restoreLayout: () => void;
let clip: {
  text: string;
  images: string[];
  readText: ReturnType<typeof vi.fn>;
  read: ReturnType<typeof vi.fn>;
};

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  const system = {
    text: "",
    images: [] as string[],
    readText: vi.fn(async () => system.text),
    read: vi.fn(async () =>
      system.images.map((type) => ({
        types: [type],
        getType: async (t: string) => new Blob(["png"], { type: t }),
      }))
    ),
    writeText: vi.fn(async () => {}),
  };
  clip = system;
  Object.defineProperty(navigator, "clipboard", { value: system, configurable: true });
  useBoardChromeStore.setState({ sheet: null });
  useWorkspaceStore.setState({ whiteboardObjects: [] });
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
  if (realClipboard) Object.defineProperty(navigator, "clipboard", realClipboard);
  else Reflect.deleteProperty(navigator, "clipboard");
});

const board = () => screen.getByRole("application");
const objects = () => useWorkspaceStore.getState().whiteboardObjects ?? [];
const pasteAt = (x: number, y: number) => {
  fireEvent(board(), pointerAt("pointermove", "mouse", x, y));
  fireEvent.keyDown(board(), { key: "v", ctrlKey: true });
};

describe("Cmd+V of an image", () => {
  it("drops it at the pointer, selected", async () => {
    clip.images = ["image/png"];
    render(<WhiteboardCanvas boardId={BOARD} />);
    pasteAt(300, 200);
    await waitFor(() => expect(objects()).toHaveLength(1));
    const [image] = objects();
    expect(image).toMatchObject({ type: "image", boardId: BOARD });
    // Centred on the pointer, as a dropped file is.
    expect({ x: image.x + image.w / 2, y: image.y + image.h / 2 }).toEqual({ x: 300, y: 200 });
    expect(useCanvasStore.getState().selection).toEqual([image.id]);
  });

  it("pastes the text when the clipboard holds both, and no image with it", async () => {
    clip.text = "Ship it";
    clip.images = ["image/png"];
    render(<WhiteboardCanvas boardId={BOARD} />);
    pasteAt(300, 200);
    await waitFor(() => expect(objects()).toHaveLength(1));
    expect(objects()[0].type).toBe("sticky");
    expect(clip.read).not.toHaveBeenCalled();
  });

  it("makes nothing of a clipboard with neither", async () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    pasteAt(300, 200);
    await waitFor(() => expect(clip.read).toHaveBeenCalled());
    expect(objects()).toHaveLength(0);
  });

  it("not on a board its user can only view", async () => {
    clip.images = ["image/png"];
    render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    pasteAt(300, 200);
    await new Promise((r) => setTimeout(r, 20));
    expect(objects()).toHaveLength(0);
  });
});
