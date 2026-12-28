/**
 * The property bar's sections (Canvas round 2, PR 1): a sticky's compact
 * bar (one colour chip of the six pastels, Auto/S/M/L/XL, the "A" text
 * colour and ⋯), controls that show what the selection has (pressed
 * states, Auto for a note with no size of its own, Custom for a size off
 * the steps), one separator between groups and none at an end, nothing
 * that patches for a viewer, the lock said out loud, and a ratchet on how
 * many tab stops each bar has.
 */
import { useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { WhiteboardConnector, WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  cardFixture,
  embedFixture,
  frameFixture,
  freehandFixture,
  imageFixture,
  kanbanFixture,
  lineFixture,
  shapeFixture,
  stickyFixture,
  textFixture,
  timerFixture,
  votingFixture,
} from "./object-fixtures";
import { setScroll } from "./scroll-metrics";

import { PropertyPanel } from "@/app/(tools)/canvas/components/property-panel";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import {
  BAR_BUDGET,
  PropertySections,
  planSections,
} from "@/app/(tools)/canvas/components/property-sections";
import {
  STICKY_COLORS,
  STICKY_INKS,
  colorName,
} from "@/app/(tools)/canvas/components/property-sections/shared";
import { NO_SELECTION_ACTIONS } from "@/app/(tools)/canvas/hooks/use-selection-actions";
import type { CanvasObjectActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { stickyAutoFontSize } from "@/app/(tools)/canvas/lib/sticky-font";
import { contrastRatio } from "@/lib/whiteboard/color-contrast";
import { BOARD_Z } from "@/app/(tools)/canvas/lib/layers";

afterEach(() => cleanup());

const connectorFixture = (extra: Partial<WhiteboardConnector> = {}): WhiteboardConnector => ({
  ...lineFixture("line"),
  type: "connector",
  fromId: "a",
  toId: "b",
  routing: "straight",
  stroke: "#94a3b8",
  strokeWidth: 2,
  ...extra,
});

function actionsMock(): CanvasObjectActions {
  return {
    ...NO_SELECTION_ACTIONS,
    deleteSelected: vi.fn(),
    duplicate: vi.fn(),
    bringToFront: vi.fn(),
    sendToBack: vi.fn(),
    toggleLock: vi.fn(),
  };
}

function renderBar(
  selection: WhiteboardObject[],
  opts: {
    mode?: "edit" | "readOnly";
    actions?: CanvasObjectActions;
    lockedIds?: ReadonlySet<string>;
    liveIds?: ReadonlySet<string>;
    onPickRandomSticky?: () => void;
    onOpenCardDetail?: (id: string) => void;
    onReconnect?: (end: "from" | "to") => void;
  } = {}
) {
  const onPatch = vi.fn();
  render(
    <BoardPortalHost>
      <PropertyPanel
        selection={selection}
        selectionBbox={{ x: 100, y: 200, w: 200, h: 160 }}
        camera={{ x: 0, y: 0, zoom: 1 }}
        viewportHeight={600}
        onPatch={onPatch}
        objectActions={opts.actions}
        mode={opts.mode}
        lockedIds={opts.lockedIds}
        liveIds={opts.liveIds}
        onPickRandomSticky={opts.onPickRandomSticky}
        onOpenCardDetail={opts.onOpenCardDetail}
        onReconnect={opts.onReconnect}
      />
    </BoardPortalHost>
  );
  return onPatch;
}

const bar = () => screen.getByRole("toolbar", { name: "Object properties" });
const strip = () => bar().querySelector<HTMLElement>("[data-bar-strip]")!;

/** Opens the ⋯ menu (Radix opens it on a primary pointer press). */
function openMore() {
  fireEvent.pointerDown(screen.getByRole("button", { name: "More options" }), {
    button: 0,
    ctrlKey: false,
    pointerType: "mouse",
  });
  return screen.getByRole("menu");
}

/** Tab stops in the bar: what Tab lands on, a radiogroup counted once. */
function tabStops(root: HTMLElement): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>("button, input, select, textarea, [tabindex]")
  ).filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled);
}

describe("separators", () => {
  const cases: [string, WhiteboardObject[], number][] = [
    // colour | size | A | ⋯
    ["a sticky", [stickyFixture()], 3],
    // shape | fill | stroke | width + dashed + opacity | A | tags
    ["a shape", [shapeFixture()], 5],
    // look | colour | size | font | bold + align | tags
    ["a text", [textFixture()], 5],
    // stroke | width + dashed | routing + arrows | tags
    ["a connector", [connectorFixture()], 3],
    // sticky colour | shape | fill | stroke | width + dashed + opacity | size | A | ⋯
    ["a sticky and a shape", [stickyFixture(), shapeFixture()], 7],
    // timer | tags
    ["a timer", [timerFixture()], 1],
    // opacity | ⋯ (its Tags… in there)
    ["an image", [imageFixture()], 1],
    // the note only
    ["an embed", [embedFixture()], 0],
  ];

  it.each(cases)("go between the groups %s gets, never at an end or two together", (_, sel, n) => {
    renderBar(sel, { actions: actionsMock() });
    const kids = Array.from(strip().children);
    const isSep = (el: Element | undefined) => !!el?.hasAttribute("data-bar-separator");
    expect(kids.filter(isSep)).toHaveLength(n);
    expect(isSep(kids[0])).toBe(false);
    expect(isSep(kids[kids.length - 1])).toBe(false);
    kids.forEach((k, i) => {
      if (isSep(k)) expect(isSep(kids[i + 1])).toBe(false);
    });
    // A section draws none of its own: every one is the bar's.
    for (const s of Array.from(strip().querySelectorAll("[data-bar-separator]"))) {
      expect(s.parentElement).toBe(strip());
      expect(s).toHaveAttribute("role", "separator");
    }
  });

  it("puts one before the touch Duplicate and Delete, outside the strip", () => {
    renderBar([shapeFixture()], { actions: actionsMock() });
    const group = screen.getByRole("group", { name: "Object actions" });
    expect(group.firstElementChild).toHaveAttribute("data-bar-separator");
  });
});

describe("a sticky's compact bar", () => {
  it("is colour, size, text colour and ⋯, with Font and Tags in the menu", () => {
    renderBar([stickyFixture({ color: "#fde68a" })], { actions: actionsMock() });
    expect(screen.getByRole("button", { name: "Sticky colour: Yellow" })).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Font size" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Text colour: Auto" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More options" })).toBeInTheDocument();
    // No row of swatches on the bar, no font buttons, no Tags button.
    expect(within(bar()).queryByRole("group", { name: "Sticky colour" })).toBeNull();
    expect(within(bar()).queryByRole("radiogroup", { name: "Font family" })).toBeNull();
    expect(within(bar()).queryByRole("button", { name: "Tags" })).toBeNull();
  });

  it("draws the bar of a sticky that came without a colour", () => {
    renderBar([stickyFixture({ color: undefined })], { actions: actionsMock() });
    expect(screen.getAllByRole("button").length).toBeGreaterThan(0);
  });

  // The validator takes an empty colour for none, too.
  it.each([undefined, ""])("says None for one note without a colour (%j), not Mixed", (color) => {
    renderBar([stickyFixture({ color })]);
    fireEvent.click(screen.getByRole("button", { name: "Sticky colour: None" }));
    const pressed = within(screen.getByRole("group", { name: "Sticky colour" }))
      .getAllByRole("button")
      .filter((b) => b.getAttribute("aria-pressed") === "true");
    expect(pressed).toEqual([]);
  });

  it("says Mixed for a note without a colour beside one that has one, and splits its dot", () => {
    const notes = [
      stickyFixture({ id: "a", color: undefined }),
      stickyFixture({ id: "b", color: "#fde68a" }),
    ];
    renderBar(notes);
    expect(screen.getByRole("button", { name: "Sticky colour: Mixed" })).toBeInTheDocument();
    // As markup: jsdom drops a gradient from a style.
    expect(
      renderToStaticMarkup(<PropertySections selection={notes} onPatch={vi.fn()} />)
    ).toContain("conic-gradient(transparent 0% 50%, #fde68a 50% 100%)");
  });

  it("offers a sticky only the six pastels, and a saturated one as a pressed Custom", () => {
    const onPatch = renderBar([stickyFixture({ color: "#f59e0b" })]);
    fireEvent.click(screen.getByRole("button", { name: "Sticky colour: Custom" }));
    const group = screen.getByRole("group", { name: "Sticky colour" });
    const names = within(group)
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual([
      ...STICKY_COLORS.map((c) => `Sticky colour ${colorName(c)}`),
      "Sticky colour Custom",
    ]);
    expect(within(group).getByRole("button", { name: "Sticky colour Custom" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    // Its popover is the bar's, in the board's host over the chrome.
    expect(screen.getByRole("dialog", { name: "Sticky colour" }).style.zIndex).toBe(
      String(BOARD_Z.barPopover)
    );
    // Picking the colour it has already adds no undo step.
    fireEvent.click(within(group).getByRole("button", { name: "Sticky colour Custom" }));
    expect(onPatch).not.toHaveBeenCalled();
  });

  it("marks Auto on a note with no size of its own, with what that draws at", () => {
    const note = stickyFixture({ w: 200, h: 160 });
    const onPatch = renderBar([note]);
    const auto = screen.getByRole("radio", { name: "Auto" });
    expect(auto).toHaveAttribute("aria-checked", "true");
    expect(auto).toHaveAttribute("title", `Auto · ${stickyAutoFontSize(200, 160)} px`);
    // One tab stop: the picked segment.
    expect(auto).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("radio", { name: "Large" })).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("radio", { name: "Large" })).toHaveAttribute("title", "Large · 28 px");
    fireEvent.click(screen.getByRole("radio", { name: "Large" }));
    expect(onPatch).toHaveBeenLastCalledWith([{ id: note.id, patch: { fontSize: 28 } }]);
    // Re-picking Auto does nothing.
    fireEvent.click(auto);
    expect(onPatch).toHaveBeenCalledTimes(1);
  });

  it("puts Auto back by clearing the size", () => {
    const note = stickyFixture({ fontSize: 20 });
    const onPatch = renderBar([note]);
    expect(screen.getByRole("radio", { name: "Medium" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Auto" }));
    expect(onPatch).toHaveBeenCalledWith([{ id: note.id, patch: { fontSize: undefined } }]);
  });

  it("shows an old size off the steps as Custom, marking no step", () => {
    renderBar([stickyFixture({ fontSize: 16 })]);
    for (const r of screen.getAllByRole("radio")) {
      expect(r).toHaveAttribute("aria-checked", "false");
    }
    const custom = screen.getByRole("button", { name: "Custom 16 px" });
    expect(custom).toHaveTextContent("Custom 16");
    expect(custom.getAttribute("aria-label")!.startsWith(custom.textContent!)).toBe(true);
    // Shown as set, as a pressed control is (it opens a popover: no aria-pressed).
    expect(custom).toHaveClass("bg-accent/20", "text-accent");
  });

  it("sets a custom size from 10 to 96 px with the stepper", () => {
    const note = stickyFixture({ fontSize: 16 });
    const onPatch = renderBar([note]);
    fireEvent.click(screen.getByRole("button", { name: "Custom 16 px" }));
    const input = screen.getByRole("spinbutton", { name: "Font size in px" });
    expect(document.activeElement).toBe(input);
    expect(input).toHaveValue(16);
    fireEvent.click(screen.getByRole("button", { name: "Larger" }));
    expect(onPatch).toHaveBeenLastCalledWith([{ id: note.id, patch: { fontSize: 18 } }]);
    fireEvent.change(input, { target: { value: "200" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onPatch).toHaveBeenLastCalledWith([{ id: note.id, patch: { fontSize: 96 } }]);
  });

  it("steps each note of a mix from its own size, in one patch", () => {
    // Auto on both, drawn at 22 and 28 px: no one size to step from.
    const a = stickyFixture({ w: 200, h: 160 });
    const b = stickyFixture({ w: 240, h: 200 });
    expect([stickyAutoFontSize(200, 160), stickyAutoFontSize(240, 200)]).toEqual([22, 28]);
    const onPatch = renderBar([a, b]);
    fireEvent.click(screen.getByRole("button", { name: "Custom size" }));
    expect(screen.getByRole("spinbutton", { name: "Font size in px" })).toHaveAttribute(
      "placeholder",
      "Mixed"
    );
    fireEvent.click(screen.getByRole("button", { name: "Larger" }));
    expect(onPatch).toHaveBeenLastCalledWith([
      { id: a.id, patch: { fontSize: 24 } },
      { id: b.id, patch: { fontSize: 32 } },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Smaller" }));
    expect(onPatch).toHaveBeenLastCalledWith([
      { id: a.id, patch: { fontSize: 20 } },
      { id: b.id, patch: { fontSize: 24 } },
    ]);
    expect(onPatch).toHaveBeenCalledTimes(2);
  });

  it("leaves a note of a mix that's already at the end of the range as it is", () => {
    const small = textFixture({ fontSize: 10 });
    const other = textFixture({ fontSize: 12 });
    const onPatch = renderBar([small, other]);
    fireEvent.click(screen.getByRole("button", { name: "Custom size" }));
    fireEvent.click(screen.getByRole("button", { name: "Smaller" }));
    expect(onPatch).toHaveBeenLastCalledWith([{ id: other.id, patch: { fontSize: 10 } }]);
    // Larger goes up from each, never down to the top of the range.
    cleanup();
    const huge = textFixture({ fontSize: 120 });
    const mid = textFixture({ fontSize: 40 });
    const onPatch2 = renderBar([huge, mid]);
    fireEvent.click(screen.getByRole("button", { name: "Custom size" }));
    fireEvent.click(screen.getByRole("button", { name: "Larger" }));
    expect(onPatch2).toHaveBeenLastCalledWith([{ id: mid.id, patch: { fontSize: 48 } }]);
  });

  it("leaves the size as it was when the stepper is closed with Escape", () => {
    const note = stickyFixture({ fontSize: 16 });
    const onPatch = renderBar([note]);
    const chip = screen.getByRole("button", { name: "Custom 16 px" });
    fireEvent.click(chip);
    const input = screen.getByRole("spinbutton", { name: "Font size in px" });
    fireEvent.change(input, { target: { value: "50" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("spinbutton", { name: "Font size in px" })).toBeNull();
    expect(document.activeElement).toBe(chip);
    expect(onPatch).not.toHaveBeenCalled();
  });

  it("moves through the sizes with the arrow keys, picking as it goes", () => {
    const note = stickyFixture();
    const onPatch = renderBar([note]);
    const auto = screen.getByRole("radio", { name: "Auto" });
    auto.focus();
    fireEvent.keyDown(auto, { key: "ArrowRight" });
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Small" }));
    expect(onPatch).toHaveBeenLastCalledWith([{ id: note.id, patch: { fontSize: 14 } }]);
  });

  it("gives a text S to XL, never Auto (its size is its own)", () => {
    renderBar([textFixture({ fontSize: 28 })]);
    const sizes = within(screen.getByRole("radiogroup", { name: "Font size" })).getAllByRole(
      "radio"
    );
    expect(sizes.map((r) => r.getAttribute("aria-label"))).toEqual([
      "Small",
      "Medium",
      "Large",
      "XL, extra large",
    ]);
    // Each is named from what it shows (WCAG 2.5.3): "tap XL" finds it.
    for (const r of sizes) {
      expect(r.getAttribute("aria-label")!.startsWith(r.textContent!)).toBe(true);
    }
    expect(screen.getByRole("radio", { name: "Large" })).toHaveAttribute("aria-checked", "true");
  });
});

describe("the text colour (A)", () => {
  const inkNames = () =>
    within(screen.getByRole("group", { name: "Text colour" }))
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"));
  const EVERY_INK = ["Auto", ...STICKY_INKS.map(colorName)].map((n) => `Text colour ${n}`);

  it.each([undefined, ""])("offers every ink on a note without a colour (%j)", (color) => {
    renderBar([stickyFixture({ color })]);
    fireEvent.click(screen.getByRole("button", { name: "Text colour: Auto" }));
    expect(inkNames()).toEqual(EVERY_INK);
  });

  it("measures the notes that have a colour when one beside them has none", () => {
    renderBar([
      stickyFixture({ id: "a", color: undefined }),
      stickyFixture({ id: "b", color: "#111827" }),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Text colour: Auto" }));
    expect(inkNames()).toEqual(["Text colour Auto", "Text colour White"]);
  });

  it("opens in the phone's Style sheet for a note without a colour", () => {
    render(
      <PropertySections
        selection={[stickyFixture({ color: undefined })]}
        onPatch={vi.fn()}
        layout="sheet"
      />
    );
    expect(inkNames()).toEqual(EVERY_INK);
  });

  it("offers on a pastel only inks that read on it, Auto marked when unset", () => {
    renderBar([stickyFixture({ color: "#fca5a5" })]);
    fireEvent.click(screen.getByRole("button", { name: "Text colour: Auto" }));
    expect(screen.getByRole("button", { name: "Text colour Auto" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    const offered = inkNames().slice(1);
    expect(offered).not.toContain("Text colour White");
    expect(offered.length).toBe(6);
  });

  it("offers White and no dark ink on a black note", () => {
    renderBar([stickyFixture({ color: "#0b0f17" })]);
    fireEvent.click(screen.getByRole("button", { name: "Text colour: Auto" }));
    expect(inkNames()).toEqual(["Text colour Auto", "Text colour White"]);
  });

  it("offers only what reads on every selected note", () => {
    renderBar([stickyFixture({ color: "#f59e0b" }), stickyFixture({ color: "#fde68a" })]);
    fireEvent.click(screen.getByRole("button", { name: "Text colour: Auto" }));
    expect(inkNames()).toEqual(["Text colour Auto", "Text colour Slate", "Text colour Maroon"]);
    for (const ink of ["#334155", "#7f1d1d"]) {
      expect(contrastRatio(ink, "#f59e0b")!).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("sets an ink, and Auto clears it", () => {
    const note = stickyFixture({ color: "#fde68a", textColor: "#1e40af" });
    const onPatch = renderBar([note]);
    fireEvent.click(screen.getByRole("button", { name: "Text colour: Navy" }));
    expect(screen.getByRole("button", { name: "Text colour Navy" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    fireEvent.click(screen.getByRole("button", { name: "Text colour Auto" }));
    expect(onPatch).toHaveBeenCalledWith([{ id: note.id, patch: { textColor: undefined } }]);
  });

  it("wraps its swatches in the popover", () => {
    // On a touch screen with the bar (a tablet) each swatch is 44 px:
    // Auto and six inks are 320 px, wider than the popover's 302 px inside.
    renderBar([stickyFixture({ color: "#fde68a" })]);
    fireEvent.click(screen.getByRole("button", { name: "Text colour: Auto" }));
    const inks = within(screen.getByRole("dialog", { name: "Text colour" })).getByRole("group", {
      name: "Text colour",
    });
    expect(inks).toHaveClass("flex-wrap");
    expect(inks).not.toHaveClass("shrink-0");
    fireEvent.click(screen.getByRole("button", { name: "Sticky colour: Yellow" }));
    expect(screen.getByRole("group", { name: "Sticky colour" })).toHaveClass("flex-wrap");
    cleanup();
    // A frame's background opens the same way.
    renderBar([frameFixture()]);
    fireEvent.click(screen.getByRole("button", { name: /^Background: / }));
    expect(screen.getByRole("group", { name: "Background" })).toHaveClass("flex-wrap");
    cleanup();
    // A text's colour too, named apart from a sticky's when both are selected.
    renderBar([textFixture({ color: "#e5e7eb" })]);
    expect(within(strip()).queryByRole("group", { name: "Color" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Text colour: / }));
    expect(screen.getByRole("group", { name: "Color" })).toHaveClass("flex-wrap");
    cleanup();
    renderBar([textFixture(), stickyFixture()]);
    expect(screen.getAllByRole("button", { name: /^Text colour: / })).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^Text box colour: / })).toBeInTheDocument();
  });

  it("shows an ink that no longer reads as a pressed Custom", () => {
    renderBar([stickyFixture({ color: "#fde68a", textColor: "#e5e7eb" })]);
    fireEvent.click(screen.getByRole("button", { name: "Text colour: Custom" }));
    expect(screen.getByRole("button", { name: "Text colour Custom" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });
});

describe("the ⋯ menu", () => {
  it("has Font, Tags…, the object menu's actions and Delete last", () => {
    const actions = actionsMock();
    renderBar([stickyFixture()], { actions });
    const menu = openMore();
    expect(
      within(menu)
        .getAllByRole("menuitemradio")
        .map((i) => i.textContent)
    ).toEqual(["Sans", "Serif", "Mono"]);
    // The rows the board has handlers for, as the right-click menu lists
    // them, each with its key; the moves under Arrange.
    const ownWords = (el: Element) =>
      Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent)
        .join("");
    expect(within(menu).getAllByRole("menuitem").map(ownWords)).toEqual([
      "Tags…",
      "Copy",
      "Duplicate",
      "Arrange",
      "Lock",
      "Delete",
    ]);
    expect(within(menu).getByRole("menuitem", { name: "Duplicate" })).toHaveTextContent("Ctrl+D");
    expect(menu.style.zIndex === "" ? menu.parentElement!.style.zIndex : menu.style.zIndex).toBe(
      String(BOARD_Z.barPopover)
    );
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Delete" }));
    expect(actions.deleteSelected).toHaveBeenCalledTimes(1);
  });

  it("sets the font from its rows", () => {
    const note = stickyFixture();
    const onPatch = renderBar([note], { actions: actionsMock() });
    const menu = openMore();
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Serif" }));
    expect(onPatch).toHaveBeenCalledWith([
      { id: note.id, patch: { fontFamily: "ui-serif, Georgia, serif" } },
    ]);
  });

  it("opens Tags beside ⋯ once the menu has closed", async () => {
    const onPatch = renderBar([stickyFixture({ tags: ["alpha"] })], { actions: actionsMock() });
    const menu = openMore();
    fireEvent.click(within(menu).getByRole("menuitem", { name: /Tags/ }));
    const popover = await screen.findByRole("dialog", { name: "Tags" });
    expect(popover.style.zIndex).toBe(String(BOARD_Z.barPopover));
    const input = within(popover).getByRole("textbox", { name: "Add tag" });
    await waitFor(() => expect(document.activeElement).toBe(input));
    fireEvent.change(input, { target: { value: "beta" } });
    fireEvent.submit(input.closest("form")!);
    expect(onPatch).toHaveBeenCalledWith([
      expect.objectContaining({ patch: { tags: ["alpha", "beta"] } }),
    ]);
    // A comma adds the tag too, the Arabic keyboard's as well.
    fireEvent.change(input, { target: { value: "سرعة" } });
    fireEvent.keyDown(input, { key: "،" });
    expect(onPatch).toHaveBeenLastCalledWith([
      expect.objectContaining({ patch: { tags: ["alpha", "سرعة"] } }),
    ]);
    // Escape closes it, focus back on ⋯.
    fireEvent.keyDown(input, { key: "Escape" });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "More options" }))
    );
  });

  it("says when a tag typed is too long, and keeps it to be cut", async () => {
    const onPatch = renderBar([stickyFixture({ tags: undefined })], { actions: actionsMock() });
    fireEvent.click(within(openMore()).getByRole("menuitem", { name: /Tags/ }));
    const popover = await screen.findByRole("dialog", { name: "Tags" });
    const input = within(popover).getByRole("textbox", { name: "Add tag" });
    expect(input).not.toHaveAttribute("maxlength");
    fireEvent.change(input, { target: { value: "t".repeat(25) } });
    expect(within(popover).queryByRole("alert")).toBeNull();
    fireEvent.submit(input.closest("form")!);
    expect(within(popover).getByRole("alert")).toHaveTextContent("Keep a tag to 24 characters.");
    expect(input).toHaveValue("t".repeat(25));
    expect(onPatch).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "t".repeat(24) } });
    expect(within(popover).queryByRole("alert")).toBeNull();
    fireEvent.submit(input.closest("form")!);
    expect(onPatch).toHaveBeenCalledWith([
      expect.objectContaining({ patch: { tags: ["t".repeat(24)] } }),
    ]);
  });

  /**
   * The bar in a stand-in board (role="application", where the board's
   * unmodified shortcuts listen), whose selection the actions change.
   */
  function LiveBar({ initial }: { initial: WhiteboardObject[] }) {
    const [selection, setSelection] = useState(initial);
    const actions: CanvasObjectActions = {
      ...actionsMock(),
      deleteSelected: () => setSelection([]),
      toggleLock: () => setSelection((sel) => sel.map((o) => ({ ...o, locked: !o.locked }))),
    };
    return (
      <div role="application" aria-label="Board" tabIndex={0}>
        <PropertyPanel
          selection={selection}
          selectionBbox={{ x: 100, y: 200, w: 200, h: 160 }}
          camera={{ x: 0, y: 0, zoom: 1 }}
          viewportHeight={600}
          onPatch={vi.fn()}
          objectActions={actions}
        />
      </div>
    );
  }

  it.each(["Delete", "Lock"])(
    "puts focus on the board after %s takes ⋯ away, so its keys still work",
    async (row) => {
      render(
        <BoardPortalHost>
          <LiveBar initial={[stickyFixture()]} />
        </BoardPortalHost>
      );
      const menu = openMore();
      fireEvent.click(within(menu).getByRole("menuitem", { name: row }));
      expect(screen.queryByRole("button", { name: "More options" })).toBeNull();
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole("application", { name: "Board" }))
      );
    }
  );

  it("puts focus on the board after Unlock takes itself away", async () => {
    render(
      <BoardPortalHost>
        <LiveBar initial={[stickyFixture({ locked: true })]} />
      </BoardPortalHost>
    );
    const unlock = screen.getByRole("button", { name: "Unlock" });
    unlock.focus();
    fireEvent.click(unlock);
    expect(screen.getByRole("button", { name: "More options" })).toBeInTheDocument();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("application", { name: "Board" }))
    );
  });

  it("isn't there for a sticky that's all locked: Unlock stands in", () => {
    renderBar([stickyFixture({ locked: true })], { actions: actionsMock() });
    expect(screen.queryByRole("button", { name: "More options" })).toBeNull();
    expect(
      within(screen.getByRole("group", { name: "Locked" })).getByRole("button", { name: "Unlock" })
    ).toBeInTheDocument();
  });
});

describe("pressed states", () => {
  it("shows a text's Bold and alignment", () => {
    renderBar([textFixture({ fontWeight: 700, align: "center" })]);
    expect(screen.getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("radio", { name: "Align center" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    expect(screen.getByRole("radio", { name: "Align left" })).toHaveAttribute(
      "aria-checked",
      "false"
    );
  });

  it("shows a connector's routing as an icon, and its arrowheads", () => {
    const onPatch = renderBar([
      connectorFixture({ routing: "orthogonal", arrowEnd: true, arrowStart: false }),
    ]);
    const routing = screen.getByRole("radiogroup", { name: "Routing" });
    expect(
      within(routing)
        .getAllByRole("radio")
        .map((r) => r.getAttribute("aria-label"))
    ).toEqual(["Straight", "Elbow", "Curved"]);
    expect(within(routing).getByRole("radio", { name: "Elbow" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    // Icons, not the first letter of a word.
    expect(
      within(routing).getByRole("radio", { name: "Elbow" }).querySelector("svg")
    ).not.toBeNull();
    expect(screen.getByRole("button", { name: "Arrow at end" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: "Arrow at start" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    fireEvent.click(within(routing).getByRole("radio", { name: "Curved" }));
    expect(onPatch).toHaveBeenCalledWith([
      expect.objectContaining({ patch: { routing: "curved" } }),
    ]);
  });

  it("shows the stroke width and dashed", () => {
    renderBar([lineFixture("line", { strokeWidth: 4, dashed: true })]);
    expect(screen.getByRole("radio", { name: "Stroke width 4" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Stroke width 2" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Toggle dashed stroke" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("shows the timer, voting and kanban presets a widget has", async () => {
    renderBar([timerFixture({ durationSec: 300 })]);
    // A timer's lengths are one choice, a radiogroup: the one it has is picked.
    const lengths = screen.getByRole("radiogroup", { name: "Timer length" });
    expect(within(lengths).getByRole("radio", { name: "5 minutes" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    expect(within(lengths).getByRole("radio", { name: "1 minute" })).toHaveAttribute(
      "aria-checked",
      "false"
    );
    expect(screen.getByRole("textbox", { name: /^Timer length/ })).toHaveValue("5:00");
    cleanup();
    // A length of its own matches no preset: none is picked, and the field shows it.
    renderBar([timerFixture({ durationSec: 450 })]);
    expect(
      within(screen.getByRole("radiogroup", { name: "Timer length" }))
        .getAllByRole("radio")
        .filter((b) => b.getAttribute("aria-checked") === "true")
    ).toHaveLength(0);
    expect(screen.getByRole("textbox", { name: /^Timer length/ })).toHaveValue("7:30");
    cleanup();
    // A vote's scale is one chip on the bar (PR 11), naming the preset it
    // has; its popover shows that preset picked.
    renderBar([votingFixture({ options: ["1", "2", "3", "5", "8", "13", "?", "☕"] })]);
    fireEvent.click(screen.getByRole("button", { name: "Voting scale: Fib" }));
    const voting = await screen.findByRole("group", { name: "Voting scale" });
    expect(within(voting).getByRole("button", { name: "Fibonacci scale" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(within(voting).getByRole("button", { name: "T-shirt sizes" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    // Its Dot vote went with the board's own dot vote on the stickies (PR 15).
    expect(within(voting).queryByRole("button", { name: "Dot vote" })).toBeNull();
    cleanup();
    // A scale of its own matches no preset: the chip says Custom, and none shows pressed.
    renderBar([votingFixture({ options: ["1", "2", "3", "5", "8", "13", "?"] })]);
    fireEvent.click(screen.getByRole("button", { name: "Voting scale: Custom" }));
    expect(
      within(await screen.findByRole("group", { name: "Voting scale" }))
        .getAllByRole("button")
        .filter((b) => b.getAttribute("aria-pressed") === "true")
    ).toHaveLength(0);
    cleanup();
    renderBar([kanbanFixture({ columns: ["todo", "in_progress", "done"] })]);
    const columns = screen.getByRole("radiogroup", { name: "Kanban columns" });
    expect(within(columns).getByRole("radio", { name: "3 columns" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    expect(within(columns).getByRole("radio", { name: "4 columns" })).toHaveAttribute(
      "aria-checked",
      "false"
    );
  });

  it("gives shapes, lines, connectors and pen strokes one Stroke row", () => {
    const onPatch = renderBar([
      shapeFixture(),
      lineFixture(),
      connectorFixture(),
      freehandFixture(),
    ]);
    // One ring chip, its swatches in a popover.
    fireEvent.click(screen.getByRole("button", { name: /^Stroke: / }));
    expect(screen.getAllByRole("group", { name: "Stroke" })).toHaveLength(1);
    // No None for a line, a connector or a pen stroke: they'd vanish.
    expect(screen.queryByRole("button", { name: "Stroke None" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Stroke Red" }));
    expect(onPatch).toHaveBeenCalledTimes(1);
    expect(onPatch.mock.calls[0][0]).toHaveLength(4);
  });
});

describe("a shape's stroke and text colour", () => {
  it("offers None for a shape's outline, and shows the stroke as a ring chip", () => {
    const onPatch = renderBar([shapeFixture("rect", { stroke: "#f87171" })]);
    const chip = screen.getByRole("button", { name: "Stroke: Red" });
    expect(chip.querySelector("[data-stroke-ring]")).not.toBeNull();
    // The nine swatches aren't nine tab stops on the bar any more.
    expect(within(strip()).queryByRole("button", { name: "Stroke Red" })).toBeNull();
    fireEvent.click(chip);
    fireEvent.click(screen.getByRole("button", { name: "Stroke None" }));
    expect(onPatch).toHaveBeenCalledWith([
      { id: expect.any(String), patch: { stroke: "transparent" } },
    ]);
  });

  it("presses None for a shape with no outline", () => {
    renderBar([shapeFixture("rect", { stroke: "transparent" })]);
    fireEvent.click(screen.getByRole("button", { name: "Stroke: None" }));
    expect(screen.getByRole("button", { name: "Stroke None" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("sets a shape's text colour with its A, and Auto takes it off", () => {
    const shape = shapeFixture("rect", { content: "Decide", contentColor: "#0b0f17" });
    const onPatch = renderBar([shape]);
    fireEvent.click(screen.getByRole("button", { name: "Text colour: Black" }));
    const swatches = screen.getByRole("group", { name: "Text colour" });
    expect(within(swatches).getByRole("button", { name: "Text colour Black" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    fireEvent.click(within(swatches).getByRole("button", { name: "Text colour White" }));
    expect(onPatch).toHaveBeenLastCalledWith([
      { id: shape.id, patch: { contentColor: "#ffffff" } },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Text colour: Black" }));
    fireEvent.click(screen.getByRole("button", { name: "Text colour Auto" }));
    expect(onPatch).toHaveBeenLastCalledWith([
      { id: shape.id, patch: { contentColor: undefined } },
    ]);
  });

  it("names a shape's A apart from a sticky's beside it", () => {
    renderBar([stickyFixture(), shapeFixture()], { actions: actionsMock() });
    expect(screen.getByRole("button", { name: "Text colour: Auto" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Shape text colour: Auto" })).toBeInTheDocument();
  });
});

describe("a viewer or a commenter", () => {
  it("gets no swatches and nothing that patches, only a card's Details", () => {
    const open = vi.fn();
    const card = cardFixture();
    renderBar([card], { mode: "readOnly", onOpenCardDetail: open });
    expect(bar().querySelector("[data-swatch-dot]")).toBeNull();
    expect(
      within(bar())
        .getAllByRole("button")
        .map((b) => b.textContent)
    ).toEqual(["Details"]);
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    expect(open).toHaveBeenCalledWith(card.id);
  });

  it("gets the random pick on two stickies, and no bar for one", () => {
    renderBar([stickyFixture(), stickyFixture()], {
      mode: "readOnly",
      onPickRandomSticky: vi.fn(),
    });
    expect(
      within(bar())
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label"))
    ).toEqual(["Pick a random sticky"]);
    cleanup();
    renderBar([stickyFixture()], { mode: "readOnly" });
    expect(screen.queryByRole("toolbar", { name: "Object properties" })).toBeNull();
  });
});

describe("locked objects", () => {
  it("says a selection that's all locked is, with Unlock (the board's toggleLock)", () => {
    const actions = actionsMock();
    renderBar([shapeFixture("rect", { locked: true })], { actions });
    const group = screen.getByRole("group", { name: "Locked" });
    expect(screen.queryByRole("button", { name: /^Fill/ })).toBeNull();
    // Its key as every board tooltip writes one: Ctrl here, ⌘ on a Mac.
    expect(within(group).getByRole("button", { name: "Unlock" })).toHaveAttribute(
      "title",
      "Unlock (Ctrl+L)"
    );
    fireEvent.click(within(group).getByRole("button", { name: "Unlock" }));
    expect(actions.toggleLock).toHaveBeenCalledTimes(1);
  });

  it("changes the rest and says how many it skips", () => {
    const a = shapeFixture("rect", { locked: true });
    const b = shapeFixture("rect");
    const onPatch = renderBar([a, b], { lockedIds: new Set([a.id]), actions: actionsMock() });
    expect(bar()).toHaveTextContent("1 locked skipped");
    fireEvent.click(screen.getByRole("button", { name: /^Fill: / }));
    fireEvent.click(screen.getByRole("button", { name: "Fill Red" }));
    expect(onPatch).toHaveBeenCalledWith([{ id: b.id, patch: { fill: "#f87171" } }]);
  });

  it("offers no Unlock for a live board's card: the board sets its lock", () => {
    // A story map's card (or a closed sprint's) is stored locked, and
    // toggleLock leaves it to its board.
    const card = cardFixture({ id: "map__card-1", locked: true });
    const actions = actionsMock();
    renderBar([card], {
      actions,
      lockedIds: new Set([card.id]),
      liveIds: new Set([card.id]),
      onOpenCardDetail: vi.fn(),
    });
    const group = screen.getByRole("group", { name: "Locked" });
    expect(group).toHaveTextContent("Live board");
    expect(within(group).queryByRole("button", { name: "Unlock" })).toBeNull();
    // Its Details still open.
    expect(within(bar()).getByRole("button", { name: "Details" })).toBeInTheDocument();
  });

  it("keeps Unlock while some of a locked selection is the user's own", () => {
    const card = cardFixture({ id: "map__card-1", locked: true });
    const note = stickyFixture({ locked: true });
    renderBar([card, note], {
      actions: actionsMock(),
      lockedIds: new Set([card.id, note.id]),
      liveIds: new Set([card.id]),
    });
    expect(
      within(screen.getByRole("group", { name: "Locked" })).getByRole("button", { name: "Unlock" })
    ).toBeInTheDocument();
  });

  it("doesn't advise unlocking a live board's card it skips", () => {
    const card = cardFixture({ id: "map__card-1", locked: true });
    const note = stickyFixture();
    renderBar([card, note], {
      actions: actionsMock(),
      lockedIds: new Set([card.id]),
      liveIds: new Set([card.id]),
    });
    const skipped = within(bar()).getByText("1 locked skipped");
    expect(skipped.getAttribute("title")).not.toMatch(/Unlock/);
    cleanup();
    const shape = shapeFixture("rect", { locked: true });
    renderBar([shape, shapeFixture()], { actions: actionsMock(), lockedIds: new Set([shape.id]) });
    expect(within(bar()).getByText("1 locked skipped")).toHaveAttribute(
      "title",
      "Locked objects keep their style. Unlock them to change it."
    );
  });

  it("reads the lock from the objects when no ids are given", () => {
    const plan = planSections([shapeFixture("rect", { locked: true }), shapeFixture()]);
    expect(plan.lockedCount).toBe(1);
    expect(plan.sel.shapes).toHaveLength(1);
    expect(plan.allLocked).toBe(false);
  });
});

describe("the mouse wheel over the bar", () => {
  it("scrolls it sideways, and the page doesn't get the wheel", () => {
    renderBar([shapeFixture(), textFixture()]);
    const s = strip();
    setScroll(s, { scrollLeft: 0, clientWidth: 300, scrollWidth: 900 });
    const wheel = new WheelEvent("wheel", { deltaY: 120, bubbles: true, cancelable: true });
    act(() => {
      s.firstElementChild!.dispatchEvent(wheel);
    });
    expect(s.scrollLeft).toBe(120);
    expect(wheel.defaultPrevented).toBe(true);
    // A line-mode wheel (Firefox): 3 lines.
    act(() => {
      s.dispatchEvent(
        new WheelEvent("wheel", { deltaY: 3, deltaMode: 1, bubbles: true, cancelable: true })
      );
    });
    expect(s.scrollLeft).toBe(120 + 48);
  });

  it("fades an end that hides controls", () => {
    renderBar([shapeFixture(), textFixture()]);
    const s = strip();
    setScroll(s, { scrollLeft: 0, clientWidth: 300, scrollWidth: 900 });
    act(() => {
      s.dispatchEvent(new Event("scroll"));
    });
    expect(s).toHaveClass("[mask-image:var(--scroll-fade)]");
    const fade = () => s.style.getPropertyValue("--scroll-fade");
    // The far end fades; the near one, with nothing before it, doesn't.
    expect(fade()).toMatch(/transparent 100%/);
    expect(fade()).not.toMatch(/to right, transparent 0/);
    setScroll(s, { scrollLeft: 600 });
    act(() => {
      s.dispatchEvent(new Event("scroll"));
    });
    expect(fade()).toMatch(/to right, transparent 0/);
    expect(fade()).not.toMatch(/transparent 100%/);
  });

  it("marks the bar for the board's wheel zoom to leave alone", () => {
    renderBar([shapeFixture()]);
    expect(bar()).toHaveAttribute("data-board-bar");
  });
});

describe("BAR_BUDGET", () => {
  const cases: [keyof typeof BAR_BUDGET, WhiteboardObject[]][] = [
    ["sticky", [stickyFixture()]],
    ["shape", [shapeFixture()]],
    ["text", [textFixture()]],
    ["line", [lineFixture()]],
    ["connector", [connectorFixture()]],
    ["freehand", [freehandFixture()]],
    ["frame", [frameFixture()]],
    ["card", [cardFixture()]],
    ["timer", [timerFixture()]],
    ["voting", [votingFixture()]],
    ["kanban", [kanbanFixture()]],
    ["embed", [embedFixture()]],
    ["image", [imageFixture()]],
  ];

  it.each(cases)("holds a %s's bar to its tab stops", (kind, selection) => {
    renderBar(selection, {
      actions: actionsMock(),
      onPickRandomSticky: kind === "sticky" ? vi.fn() : undefined,
      onOpenCardDetail: vi.fn(),
      onReconnect: kind === "connector" ? vi.fn() : undefined,
    });
    expect(tabStops(bar()).length).toBeLessThanOrEqual(BAR_BUDGET[kind]);
  });

  it("keeps a sticky's bar to 6, whatever its size and colours", () => {
    expect(BAR_BUDGET.sticky).toBeLessThanOrEqual(6);
    for (const selection of [
      [stickyFixture({ fontSize: 16, color: "#f59e0b", textColor: "#ff00aa" })],
      [stickyFixture(), stickyFixture({ color: "#bef264", fontSize: 40 })],
    ]) {
      renderBar(selection, { actions: actionsMock(), onPickRandomSticky: vi.fn() });
      expect(tabStops(bar()).length).toBeLessThanOrEqual(BAR_BUDGET.sticky);
      cleanup();
    }
  });
});
