/**
 * The keyboard shortcuts panel ("?"): a searchable list made from the
 * board's own keymap and tool catalog, so it can't name a key the board
 * doesn't have. A CanvasSheet: on a wider screen the side panel, on the
 * side away from Amr.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  ShortcutsSheet,
  filterShortcuts,
  shortcutSections,
} from "@/app/(tools)/canvas/components/shortcuts-sheet";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { altKeyName, canvasShortcutKeys, shortcutLabel } from "@/lib/whiteboard/keyboard";

beforeEach(() => {
  useMascotStore.setState({ corner: "bottomRight" });
  useBoardChromeStore.setState({ sheet: null });
});

afterEach(() => {
  cleanup();
  useBoardChromeStore.setState({ sheet: null });
});

const open = () => act(() => useBoardChromeStore.getState().openSheet("shortcuts"));

describe("shortcutSections", () => {
  it("lists the tools' letters and the keymap's actions, read from the keymap", () => {
    const sections = shortcutSections();
    expect(sections.map((s) => s.title)).toEqual([
      "Tools",
      "Edit",
      "Arrange",
      "View",
      "Keyboard",
      "Mouse and more",
    ]);
    const tools = sections[0].rows;
    expect(tools).toContainEqual({ label: "Sticky", keys: ["N"] });
    // A tool with no letter (Triangle) isn't listed.
    expect(tools.some((r) => r.label === "Triangle")).toBe(false);
    const all = sections.flatMap((s) => s.rows);
    expect(all).toContainEqual({ label: "Copy style", keys: [shortcutLabel("Mod+Alt+c")] });
    expect(all).toContainEqual({ label: "Zoom to selection", keys: ["Shift+2"] });
    // Alt-drag, the way a mouse moves a frame without what it holds.
    expect(all).toContainEqual({
      label: "Move a frame without its contents",
      keys: [`${altKeyName()} + drag its name tab`],
    });
    // "?" once: Shift+? is the same key.
    expect(all.find((r) => r.label === "This list")?.keys).toEqual(["?"]);
    // Every keymap row's keys are bound: none made up.
    const bound = new Set(
      Array.from(canvasShortcutKeys().values())
        .flat()
        .map((c) => shortcutLabel(c))
    );
    for (const s of sections.slice(0, 5)) {
      for (const row of s.rows) for (const k of row.keys) expect(bound.has(k)).toBe(true);
    }
  });

  it("filters by words or keys, dropping a section left empty", () => {
    const sections = shortcutSections();
    const zoom = filterShortcuts(sections, "zoom");
    expect(zoom.map((s) => s.title)).toEqual(["View", "Mouse and more"]);
    expect(filterShortcuts(sections, "shift+2").flatMap((s) => s.rows.map((r) => r.label))).toEqual(
      ["Zoom to selection"]
    );
    // A section's own name keeps all its rows.
    expect(filterShortcuts(sections, "arrange")[0].rows.length).toBeGreaterThan(3);
    expect(filterShortcuts(sections, "nothing like this")).toEqual([]);
    expect(filterShortcuts(sections, "  ")).toHaveLength(sections.length);
  });
});

describe("ShortcutsSheet", () => {
  it("opens as the board's sheet, searchable, and closes", () => {
    render(<ShortcutsSheet />);
    expect(screen.queryByRole("dialog", { name: "Keyboard shortcuts" })).toBeNull();
    open();
    const sheet = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
    expect(within(sheet).getByRole("region", { name: "Tools" })).toBeInTheDocument();
    const search = within(sheet).getByRole("searchbox", { name: "Search shortcuts" });
    fireEvent.change(search, { target: { value: "paste style" } });
    expect(within(sheet).queryByRole("region", { name: "Tools" })).toBeNull();
    expect(within(sheet).getByText("Paste style")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "qqqq" } });
    expect(within(sheet).getByRole("status")).toHaveTextContent("No shortcut matches");
    fireEvent.click(within(sheet).getByRole("button", { name: "Close keyboard shortcuts" }));
    expect(useBoardChromeStore.getState().sheet).toBeNull();
    // The search starts empty next time.
    open();
    expect(screen.getByRole("searchbox", { name: "Search shortcuts" })).toHaveValue("");
  });

  it("stands on the side away from Amr", () => {
    render(<ShortcutsSheet />);
    open();
    expect(screen.getByTestId("shortcuts-sheet")).toHaveClass("left-3", "right-auto");
    act(() => useMascotStore.setState({ corner: "topLeft" }));
    expect(screen.getByTestId("shortcuts-sheet")).not.toHaveClass("left-3");
  });

  it("on the left, stands inside the board's edge, clear of the site's sidebar", () => {
    const board = document.createElement("div");
    document.body.appendChild(board);
    let left = 142;
    board.getBoundingClientRect = () => ({ left, top: 0, right: 1356, bottom: 900 }) as DOMRect;
    render(<ShortcutsSheet viewportRef={{ current: board }} />);
    open();
    const sheet = screen.getByTestId("shortcuts-sheet");
    expect(sheet.style.left).toBe("154px");
    // (Its width, min(22rem, the rest of the window), is past jsdom's CSS.)
    // The sidebar opened wider: the board moved, and so does the panel.
    left = 272;
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(sheet.style.left).toBe("284px");
    // On the right, away from a left-hand Amr: no measured place.
    act(() => useMascotStore.setState({ corner: "topLeft" }));
    expect(screen.getByTestId("shortcuts-sheet").style.left).toBe("");
    board.remove();
  });
});
