import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { InlineEditor } from "@/app/(tools)/canvas/components/objects/object-render-primitives";
import { TiptapInlineEditor } from "@/app/(tools)/canvas/components/tiptap-inline-editor";
import { TOUCH_INPUT_FONT_FLOOR } from "@/app/(tools)/canvas/components/board-portal-host";
import { editorFontFit } from "@/app/(tools)/canvas/lib/touch-text";
import { MindMapNode } from "@/app/(tools)/canvas/components/objects/mind-map-node";
import { TableObject } from "@/app/(tools)/canvas/components/objects/table-object";
import { mindMapNodeFixture, tableFixture } from "./object-fixtures";

/** The page on a touch screen: (pointer: coarse) matches, nothing else does. */
const touchScreen = () =>
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: query.includes("pointer: coarse"),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
      }) as unknown as MediaQueryList
  );

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// On touch screens globals.css forces form fields to 16px so iOS doesn't zoom
// on focus. A canvas label that is already 16px or more opts out and keeps its
// own size while it is edited; smaller text stays guarded.
describe("canvas InlineEditor font size on touch screens", () => {
  it("opts a 16px+ editor out of the 16px guard", () => {
    render(<InlineEditor initialText="Big" onCommit={() => {}} fontSize={60} />);
    const box = screen.getByRole("textbox", { name: "Edit text" });
    expect(box).toHaveAttribute("data-own-font");
    expect(box.style.fontSize).toBe("60px");
  });

  it("leaves smaller or unset sizes under the guard", () => {
    const { unmount } = render(
      <InlineEditor initialText="Frame" onCommit={() => {}} fontSize={14} />
    );
    expect(screen.getByRole("textbox", { name: "Edit text" })).not.toHaveAttribute("data-own-font");
    unmount();
    render(<InlineEditor initialText="Plain" onCommit={() => {}} />);
    expect(screen.getByRole("textbox", { name: "Edit text" })).not.toHaveAttribute("data-own-font");
  });

  it("sets small text at 16px on a touch screen, scaled back down to its own size", () => {
    touchScreen();
    render(<InlineEditor initialText="Frame" onCommit={() => {}} fontSize={14} padding={8} />);
    const box = screen.getByRole("textbox", { name: "Edit text" });
    // iOS reads the computed size: 16px, so the page doesn't zoom in.
    expect(box.style.fontSize).toBe("16px");
    expect(box).toHaveAttribute("data-own-font");
    // Drawn at 14/16, a box 16/14 as large, so it covers the object as it did.
    expect(box.style.transform).toBe("scale(0.875)");
    expect(box.style.transformOrigin).toBe("0 0");
    expect(parseFloat(box.style.width)).toBeCloseTo(100 / 0.875, 3);
    expect(parseFloat(box.style.height)).toBeCloseTo(100 / 0.875, 3);
    // Its padding lands where 8px would.
    expect(parseFloat(box.style.padding)).toBeCloseTo(8 / 0.875, 3);
  });

  it("leaves 16px+ text as it is on a touch screen, and small text as it is with a mouse", () => {
    touchScreen();
    const { unmount } = render(
      <InlineEditor initialText="Big" onCommit={() => {}} fontSize={24} />
    );
    let box = screen.getByRole("textbox", { name: "Edit text" });
    expect(box.style.fontSize).toBe("24px");
    expect(box.style.transform).toBe("");
    unmount();
    vi.restoreAllMocks();
    render(<InlineEditor initialText="Frame" onCommit={() => {}} fontSize={14} />);
    box = screen.getByRole("textbox", { name: "Edit text" });
    expect(box.style.fontSize).toBe("14px");
    expect(box.style.transform).toBe("");
    expect(box.style.width).toBe("100%");
  });

  it("fits the font without touching the object's own size", () => {
    expect(editorFontFit(14, false)).toEqual({ fontSize: 14, scale: 1 });
    expect(editorFontFit(14, true)).toEqual({ fontSize: 16, scale: 0.875 });
    expect(editorFontFit(16, true)).toEqual({ fontSize: 16, scale: 1 });
    expect(editorFontFit(40, true)).toEqual({ fontSize: 40, scale: 1 });
    expect(editorFontFit(0, true)).toEqual({ fontSize: 0, scale: 1 });
  });
});

describe("canvas rich-text editor font size on touch screens", () => {
  it("sets a sticky's small text at 16px on a touch screen, scaled back down", async () => {
    touchScreen();
    render(<TiptapInlineEditor initialText="Note" onCommit={() => {}} fontSize={12} />);
    const editable = await waitFor(() => screen.getByRole("textbox", { name: "Edit text" }));
    expect(editable).toHaveAttribute("contenteditable", "true");
    expect(editable).toHaveAttribute("data-own-font");
    const wrapper = editable.closest<HTMLElement>("[role=presentation]")!;
    expect(wrapper.style.fontSize).toBe("16px");
    expect(wrapper.style.transform).toBe("scale(0.75)");
  });

  it("keeps the text's own size with a mouse", async () => {
    render(<TiptapInlineEditor initialText="Note" onCommit={() => {}} fontSize={12} />);
    const editable = await waitFor(() => screen.getByRole("textbox", { name: "Edit text" }));
    expect(editable).not.toHaveAttribute("data-own-font");
    const wrapper = editable.closest<HTMLElement>("[role=presentation]")!;
    expect(wrapper.style.fontSize).toBe("12px");
    expect(wrapper.style.transform).toBe("");
  });

  it("puts a contenteditable under the board's touch floor", () => {
    // The floor's selector takes in an object's text editor, a
    // contenteditable, as it does a textarea; data-own-font still opts out.
    expect(TOUCH_INPUT_FONT_FLOOR).toContain("[contenteditable]:not([contenteditable=false])");
    expect(TOUCH_INPUT_FONT_FLOOR).toContain(":not([data-own-font])");
  });
});

describe("a mind-map node's and a table cell's editors on touch screens", () => {
  const node = (parentNodeId?: string) => (
    <MindMapNode
      object={mindMapNodeFixture({ id: "n1", w: 120, h: 40, parentNodeId })}
      selected
      editing
      hasChildren={false}
    />
  );
  const cellEditor = () => {
    render(
      <TableObject
        object={tableFixture({ id: "t1" })}
        selected
        readOnly={false}
        editing
        onMutate={() => {}}
      />
    );
    return screen.getByRole("textbox", { name: "Header, column 1" });
  };

  it("sets a node's 12 or 14 px text at 16 px, scaled back into its bubble", () => {
    touchScreen();
    const { unmount } = render(node("root"));
    let box = screen.getByRole("textbox", { name: "Mind-map node text" });
    expect(box.style.fontSize).toBe("16px");
    expect(box).toHaveAttribute("data-own-font");
    // 16/12 as large and centred, then drawn at 12/16 about its middle:
    // the bubble's box, as it was.
    expect(box.style.transform).toBe("scale(0.75)");
    expect(box.style.transformOrigin).toBe("");
    expect(parseFloat(box.style.width)).toBeCloseTo(100 / 0.75, 3);
    expect(parseFloat(box.style.height)).toBeCloseTo(100 / 0.75, 3);
    expect(box.style.flexShrink).toBe("0");
    expect(parseFloat(box.style.padding)).toBeCloseTo(4 / 0.75, 3);
    unmount();
    // A root's 14 px.
    render(node());
    box = screen.getByRole("textbox", { name: "Mind-map node text" });
    expect(box.style.fontSize).toBe("16px");
    expect(box.style.transform).toBe("scale(0.875)");
  });

  it("sets a cell's 12 px text at 16 px, a line high, scaled back into the cell", () => {
    touchScreen();
    const input = cellEditor();
    expect(input.style.fontSize).toBe("16px");
    expect(input).toHaveAttribute("data-own-font");
    expect(input.style.transform).toBe("scale(0.75)");
    expect(input.style.transformOrigin).toBe("0 0");
    expect(parseFloat(input.style.width)).toBeCloseTo(100 / 0.75, 3);
    // 1.25em at 16 px (20 px), less a quarter of it: 15 px in the row.
    expect(input.style.height).toBe("1.25em");
    expect(input.style.marginBottom).toBe("-0.3125em");
  });

  it("leaves both at the object's own size with a mouse", () => {
    const { unmount } = render(node("root"));
    const box = screen.getByRole("textbox", { name: "Mind-map node text" });
    expect(box.style.fontSize).toBe("inherit");
    expect(box.style.transform).toBe("");
    expect(box.style.width).toBe("100%");
    expect(box).not.toHaveAttribute("data-own-font");
    unmount();
    const input = cellEditor();
    expect(input.style.fontSize).toBe("inherit");
    expect(input.style.transform).toBe("");
    expect(input.style.width).toBe("100%");
    expect(input).not.toHaveAttribute("data-own-font");
  });
});
