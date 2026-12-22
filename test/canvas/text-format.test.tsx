/**
 * Formatting a sticky's or a text box's words (Canvas UX audit, Text's
 * row): a text's looks by name, the bar over the words being typed in
 * (marks, lists, a link), what Enter does in a list, opening a link in a
 * note, and an SVG export that carries the lines and not their tags.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { stickyFixture, textFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { ObjectRenderer } from "@/app/(tools)/canvas/components/object-renderer";
import { PropertyPanel } from "@/app/(tools)/canvas/components/property-panel";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { objectLink, typedLink } from "@/app/(tools)/canvas/lib/object-link";
import { makeForTool } from "@/app/(tools)/canvas/lib/create-object";
import { presetOf } from "@/app/(tools)/canvas/lib/text-presets";
import {
  DEFAULT_TOOL_STYLES,
  mergeStyle,
  rememberedStyle,
} from "@/app/(tools)/canvas/lib/tool-styles";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject, WhiteboardText } from "@/lib/stores/workspace-types";
import { exportSvg } from "@/lib/whiteboard/export";
import { plainLines } from "@/lib/whiteboard/plain-lines";

const BOARD = "board-text-format";
const LINKED = '<p>Read <a href="https://example.com/guide">the guide</a></p>';

afterEach(() => cleanup());

describe("a text's looks", () => {
  it("reads one from a size and a weight, bold by either of its weights", () => {
    expect(presetOf({ fontSize: 40, fontWeight: 700 })?.name).toBe("Title");
    expect(presetOf({ fontSize: 28, fontWeight: 600 })?.name).toBe("Heading");
    expect(presetOf({ fontSize: 20 })?.name).toBe("Body");
    expect(presetOf({ fontSize: 28 })).toBeNull();
    expect(presetOf({ fontSize: 17 })).toBeNull();
  });

  const bar = (selection: WhiteboardText[], onPatch: () => void) =>
    render(
      <BoardPortalHost>
        <PropertyPanel
          selection={selection}
          selectionBbox={{ x: 100, y: 200, w: 200, h: 60 }}
          camera={{ x: 0, y: 0, zoom: 1 }}
          viewportHeight={600}
          onPatch={onPatch}
        />
      </BoardPortalHost>
    );

  it("sets size and weight in one pick from the bar, and the width that fits", () => {
    const onPatch = vi.fn();
    bar([textFixture({ id: "t", fontSize: 20, autoWidth: true })], onPatch);
    fireEvent.click(screen.getByRole("button", { name: "Body: heading or body" }));
    const looks = within(screen.getByRole("group", { name: "Look" }));
    expect(looks.getByRole("button", { name: "Body" })).toHaveAttribute("aria-pressed", "true");
    const fits = screen.getByRole("button", { name: "Width fits the text" });
    expect(fits).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(fits);
    expect(onPatch).toHaveBeenLastCalledWith([{ id: "t", patch: { autoWidth: undefined } }]);
    fireEvent.click(looks.getByRole("button", { name: "Heading" }));
    expect(onPatch).toHaveBeenLastCalledWith([
      { id: "t", patch: { fontSize: 28, fontWeight: 700 } },
    ]);
    expect(screen.queryByRole("group", { name: "Look" })).toBeNull();
  });

  it("is the next text's look too", () => {
    const learned = rememberedStyle(
      [textFixture({ id: "t" })],
      [{ id: "t", patch: { fontSize: 28, fontWeight: 700 } as never }]
    )!;
    const text = mergeStyle("text", DEFAULT_TOOL_STYLES.text, learned.style);
    const made = makeForTool(
      { boardId: BOARD, z: 1 },
      "text",
      { x: 0, y: 0 },
      { ...DEFAULT_TOOL_STYLES, text }
    );
    expect(made).toMatchObject({ fontSize: 28, fontWeight: 700 });
    // A synced copy that says nonsense changes nothing.
    expect(mergeStyle("text", text, { fontWeight: "bold" }).fontWeight).toBe(700);
  });
});

describe("links", () => {
  it("takes an address as typed, and nothing that isn't one", () => {
    expect(typedLink("example.com")).toBe("https://example.com/");
    expect(typedLink(" http://example.com/a?b=1 ")).toBe("http://example.com/a?b=1");
    expect(typedLink("example.com:8080/x")).toBe("https://example.com:8080/x");
    expect(typedLink("me@example.com")).toBe("mailto:me@example.com");
    for (const bad of [
      "",
      "nonsense",
      "two words.com",
      "javascript:alert(1)",
      "data:text/html,x",
    ]) {
      expect(typedLink(bad)).toBeNull();
    }
  });

  it("finds the first in a note for the menu's Open link", () => {
    expect(objectLink(stickyFixture({ content: LINKED }))).toBe("https://example.com/guide");
    expect(objectLink(textFixture({ content: "https://example.com/plain" }))).toBe(
      "https://example.com/plain"
    );
    expect(
      objectLink(stickyFixture({ content: '<p><a href="javascript:alert(1)">x</a></p>' }))
    ).toBeNull();
    expect(objectLink(stickyFixture({ content: "Just words" }))).toBeNull();
  });

  it("opens on Ctrl+click, a plain press being the note's own", () => {
    const onPointerDown = vi.fn();
    render(
      <ObjectRenderer
        object={stickyFixture({ id: "s", content: LINKED })}
        selected={false}
        onPointerDown={onPointerDown}
      />
    );
    const link = screen.getByRole("link", { name: "the guide" });
    fireEvent.pointerOver(link);
    expect(link.title).toMatch(/click to open https:\/\/example\.com\/guide/);
    fireEvent(link, pointerAt("pointerdown", "mouse", 10, 10));
    expect(onPointerDown).toHaveBeenCalledOnce();
    fireEvent(link, pointerAt("pointerdown", "mouse", 10, 10, { ctrlKey: true }));
    expect(onPointerDown).toHaveBeenCalledOnce();
  });
});

describe("typing in a note", () => {
  let restoreLayout: () => void;
  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    localStorage.clear();
    useWorkspaceStore.setState({
      whiteboardObjects: [
        textFixture({ id: "t", boardId: BOARD, x: 100, y: 200, content: "<p>Read the guide</p>" }),
      ] as WhiteboardObject[],
    });
    useCanvasStore.setState({
      activeBoardId: BOARD,
      selection: [],
      tool: "select",
      editingObjectId: null,
      camera: { x: 0, y: 0, zoom: 1 },
      drawing: null,
      toolStyles: DEFAULT_TOOL_STYLES,
      tagFilter: [],
      presentationFrameIndex: null,
    });
  });
  afterEach(() => {
    cleanup();
    restoreLayout();
    useCanvasStore.setState({ editingObjectId: null, selection: [] });
  });

  /** The board with the text's editor and its bar up, as they are once it has mounted. */
  const open = async () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.setState({ selection: ["t"], editingObjectId: "t" }));
    const field = await screen.findByRole("textbox", { name: "Text" });
    const { editor } = field as HTMLElement & { editor?: Editor };
    // It selects all of its text a tick after it opens.
    await waitFor(() => expect(editor!.state.selection.empty).toBe(false));
    return {
      field,
      editor: editor!,
      bar: screen.getByRole("toolbar", { name: "Text formatting" }),
    };
  };
  const content = () =>
    (useWorkspaceStore.getState().whiteboardObjects![0] as WhiteboardText).content;

  it("has its marks and lists on the bar, pressed while they're on", async () => {
    const { editor, bar } = await open();
    fireEvent.click(within(bar).getByRole("button", { name: "Bold" }));
    expect(within(bar).getByRole("button", { name: "Bold" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    // The whole text is selected, as it opened: its line goes into the list.
    fireEvent.click(within(bar).getByRole("button", { name: "Numbered list" }));
    expect(editor.getHTML()).toBe("<ol><li><p><strong>Read the guide</strong></p></li></ol>");
    expect(within(bar).getByRole("button", { name: "Numbered list" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(within(bar).getByRole("button", { name: "Bulleted list" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    fireEvent.click(within(bar).getByRole("button", { name: "Numbered list" }));
    expect(editor.getHTML()).toBe("<p><strong>Read the guide</strong></p>");
  });

  it("adds a list's next item with Enter, which ends the edit anywhere else", async () => {
    const { editor, field } = await open();
    act(() => void editor.chain().selectAll().run());
    fireEvent.click(screen.getByRole("button", { name: "Bulleted list" }));
    act(() => void editor.commands.setTextSelection(editor.state.doc.content.size - 3));
    fireEvent.keyDown(field, { key: "Enter", keyCode: 13 });
    expect(editor.getHTML()).toBe("<ul><li><p>Read the guide</p></li><li><p></p></li></ul>");
    // On the empty item it ends the list, and past it the edit.
    fireEvent.keyDown(field, { key: "Enter", keyCode: 13 });
    expect(editor.getHTML()).toBe("<ul><li><p>Read the guide</p></li></ul><p></p>");
    expect(useCanvasStore.getState().editingObjectId).toBe("t");
    fireEvent.keyDown(field, { key: "Enter", keyCode: 13 });
    expect(useCanvasStore.getState().editingObjectId).toBeNull();
  });

  it("links what's selected from the bar's own field, the edit going on meanwhile", async () => {
    const { editor, field, bar } = await open();
    act(() => void editor.commands.setTextSelection({ from: 6, to: 15 }));
    fireEvent.keyDown(field, { key: "k", ctrlKey: true });
    const address = within(bar).getByRole("textbox", { name: "Link address" });
    expect(address).toHaveFocus();
    expect(useCanvasStore.getState().editingObjectId).toBe("t");
    fireEvent.change(address, { target: { value: "nonsense" } });
    fireEvent.keyDown(address, { key: "Enter" });
    expect(within(bar).getByRole("alert")).toHaveTextContent("Not a web address");
    fireEvent.change(address, { target: { value: "example.com" } });
    fireEvent.keyDown(address, { key: "Enter" });
    expect(editor.getHTML()).toContain('href="https://example.com/">the guide</a>');
    expect(within(bar).queryByRole("textbox", { name: "Link address" })).toBeNull();
    // The caret is after it, so the next letter doesn't replace it.
    expect(editor.state.selection.empty).toBe(true);
    // Again, to take it off.
    fireEvent.click(within(bar).getByRole("button", { name: "Link" }));
    expect(within(bar).getByRole("textbox", { name: "Link address" })).toHaveValue(
      "https://example.com/"
    );
    fireEvent.click(within(bar).getByRole("button", { name: "Remove link" }));
    expect(editor.getHTML()).toBe("<p>Read the guide</p>");
  });

  it("leaves the text as it was on Escape in the field, and keeps it when focus goes elsewhere", async () => {
    const { editor, field, bar } = await open();
    act(() => void editor.commands.insertContent("New words"));
    fireEvent.keyDown(field, { key: "k", ctrlKey: true });
    fireEvent.keyDown(within(bar).getByRole("textbox"), { key: "Escape" });
    expect(within(bar).queryByRole("textbox")).toBeNull();
    expect(useCanvasStore.getState()).toMatchObject({ editingObjectId: "t", selection: ["t"] });
    fireEvent.keyDown(field, { key: "k", ctrlKey: true });
    const address = within(bar).getByRole("textbox");
    act(() => address.blur());
    expect(useCanvasStore.getState().editingObjectId).toBeNull();
    expect(content()).toBe("<p>New words</p>");
  });
});

describe("a rich note as plain lines", () => {
  it("keeps its lines, bullets and numbers", () => {
    expect(plainLines("Plain\ntext")).toEqual(["Plain", "text"]);
    expect(plainLines("<p>One &amp; <b>two</b><br>three</p><p></p><p>four</p>")).toEqual([
      "One & two",
      "three",
      "",
      "four",
    ]);
    expect(
      plainLines(
        "<p>Do</p><ol><li><p>one</p><ul><li><p>a</p></li></ul></li><li><p>two</p></li></ol>"
      )
    ).toEqual(["Do", "1. one", "   • a", "2. two"]);
    expect(plainLines("")).toEqual([]);
  });

  it("goes into an SVG that way, each aligned to its own edge and wrapped in its box", () => {
    let href = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      href = this.href;
    });
    const box = { boardId: BOARD, x: 0, y: 0, fontSize: 20 };
    exportSvg({ id: BOARD, name: "Retro" } as never, [
      stickyFixture({
        id: "s",
        boardId: BOARD,
        content: "<ul><li><p>Note &lt;1&gt;</p></li></ul>",
      }),
      textFixture({ ...box, id: "a", w: 200, h: 30, align: "center", content: "<p>Middle</p>" }),
      textFixture({ ...box, id: "b", w: 104, h: 60, content: "Wrapped words here" }),
    ]);
    click.mockRestore();
    const svg = decodeURIComponent(href);
    expect(svg).toContain("• Note &lt;1&gt;");
    expect(svg).not.toContain("&lt;p&gt;");
    expect(svg).toMatch(/text-anchor="middle"[^>]*><tspan x="\d+(\.\d+)?" y="[^"]+">Middle</);
    expect(svg).toMatch(/>Wrapped<\/tspan><tspan [^>]*>words here</);
  });
});
