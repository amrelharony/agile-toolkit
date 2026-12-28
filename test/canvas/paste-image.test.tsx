/**
 * Cmd+V of an image (a screenshot, a picture copied from a page): with no
 * text that makes anything, it drops the clipboard's image where the pointer
 * is, as a dropped file lands. Text wins when it holds both, and nothing
 * pastes twice.
 *
 * What is pasted comes with the browser's own paste event, which holds it
 * without asking; Firefox and Safari ask first when a page reads the
 * clipboard by hand. That is done only where no such event follows the key.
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

describe("Cmd+V that the browser follows with its own paste", () => {
  /** The key, and the paste event it brings, holding `text` and `images`. */
  const paste = (text: string, images: string[] = [], from: Element = board()) => {
    const letThrough = fireEvent.keyDown(from, { key: "v", ctrlKey: true });
    if (!letThrough) return null;
    const files = images.map((type) => new File(["png"], "image.png", { type }));
    const e = Object.assign(new Event("paste", { bubbles: true, cancelable: true }), {
      clipboardData: {
        getData: (type: string) => (type === "text/plain" ? text : ""),
        items: [],
        files,
      },
    });
    from.dispatchEvent(e);
    return e;
  };
  const settle = () => new Promise((r) => setTimeout(r, 200));

  it("takes the text it brought, and never asks for the clipboard", async () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(board(), pointerAt("pointermove", "mouse", 300, 200));
    expect(paste("Ship it")?.defaultPrevented).toBe(true);
    await waitFor(() => expect(objects()).toHaveLength(1));
    expect(objects()[0]).toMatchObject({ type: "sticky", content: "Ship it" });
    await settle();
    expect(objects()).toHaveLength(1);
    expect(clip.readText).not.toHaveBeenCalled();
    expect(clip.read).not.toHaveBeenCalled();
  });

  it("takes the picture it brought, at the pointer", async () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(board(), pointerAt("pointermove", "mouse", 300, 200));
    paste("", ["image/png"]);
    await waitFor(() => expect(objects()).toHaveLength(1));
    const [image] = objects();
    expect(image.type).toBe("image");
    expect({ x: image.x + image.w / 2, y: image.y + image.h / 2 }).toEqual({ x: 300, y: 200 });
    await settle();
    expect(objects()).toHaveLength(1);
    expect(clip.read).not.toHaveBeenCalled();
  });

  it("pastes once when the browser's own comes late", async () => {
    clip.text = "Ship it";
    render(<WhiteboardCanvas boardId={BOARD} />);
    pasteAt(300, 200);
    await waitFor(() => expect(objects()).toHaveLength(1));
    const late = Object.assign(new Event("paste", { bubbles: true, cancelable: true }), {
      clipboardData: { getData: () => "Ship it", items: [], files: [] },
    });
    board().dispatchEvent(late);
    await settle();
    expect(objects()).toHaveLength(1);
    // The next one is its own paste.
    paste("Ship it");
    await waitFor(() => expect(objects()).toHaveLength(2));
  });

  it("leaves a paste into a field alone", async () => {
    render(
      <>
        <input aria-label="Name" />
        <WhiteboardCanvas boardId={BOARD} />
      </>
    );
    const field = screen.getByLabelText("Name");
    field.focus();
    expect(paste("Ship it", [], field)?.defaultPrevented).toBe(false);
    await settle();
    expect(objects()).toHaveLength(0);
    expect(clip.readText).not.toHaveBeenCalled();
  });

  it("makes nothing on a board its user can only view", async () => {
    render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    paste("Ship it");
    await settle();
    expect(objects()).toHaveLength(0);
  });
});
