"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { flushSync } from "react-dom";
import {
  BetweenHorizontalEnd,
  Bold,
  Check,
  ChevronLeft,
  ChevronRight,
  CornerLeftUp,
  GitBranchPlus,
  Italic,
  List,
  ListPlus,
  Palette,
  SquarePlus,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ROVING_TOOLBAR_ATTR, rovingToolbarKeyDown } from "@/lib/whiteboard/keyboard";
import { SAFE_AREA_PROBE_STYLE, measureVisibleArea } from "@/lib/layout/use-visible-area";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { useEditSessionStore } from "../hooks/use-edit-session";
import { mindMapActionChangesTree, type MindMapAction } from "../hooks/use-mind-map-structural";
import { BOARD_Z } from "../lib/layers";
import { SAFE_RECT_AMR } from "../lib/board-safe-rect";
import { measureChromeInsets } from "../hooks/use-stage-chrome-insets";
import { BOTTOM_BAR, DOCK_SLOT_CLASSES as S } from "./thumb-dock";

/**
 * How far the edit bar's bottom edge stands above the board viewport's
 * bottom, px: just above the on-screen keyboard (readVisibleArea's
 * `bottom`, from the layout viewport's bottom), wherever the viewport
 * ends on the page. 0 or more.
 */
export function editBarLift(viewportBottom: number, clientHeight: number, areaBottom: number) {
  return Math.max(0, Math.round(viewportBottom - (clientHeight - areaBottom)));
}

/**
 * The most the bar can be lifted and still stand on the board, under its
 * top chrome (the top bar): a keyboard taller than the board's visible
 * part (a landscape phone's) would otherwise push it out of the board's
 * top, where the stage clips it away. `boardHeight` is the viewport's,
 * `topInset` the top chrome's reach into it, `barHeight` the bar's, px.
 */
export function editBarMaxLift(boardHeight: number, topInset: number, barHeight: number) {
  return Math.max(0, Math.floor(boardHeight - topInset - barHeight - 4));
}

/**
 * The bar's keys for what's being edited, in order: Done first, then the
 * keys a touch keyboard lacks for it (a mind-map node's, a table cell's,
 * rich text's bold, italic and bullets, a sticky's Next before them), then Style.
 * Text with no bold or italic (a shape's, a title) has neither key: two
 * that could never be used took room the others need.
 */
export type EditBarKeySet = "plain" | "rich" | "sticky" | "mindMap" | "table";
export const EDIT_BAR_KEYS: Readonly<Record<EditBarKeySet, readonly string[]>> = {
  plain: ["Done", "Style"],
  rich: ["Done", "Bold", "Italic", "List", "Style"],
  sticky: ["Done", "Next", "Bold", "Italic", "List", "Style"],
  mindMap: ["Done", "Child", "Sibling", "Promote", "Style"],
  table: ["Done", "Prev cell", "Next cell", "Add row", "Style"],
};

/**
 * The bar measured in rem, as the dock is (lib/thumb-dock-layout): a key
 * is 44 px wide, its icon over its name, and one whose name runs longer
 * (EDIT_BAR_WIDE_KEYS) 60 px while names show. Names show while the bar
 * has room for them all (EDIT_BAR_NAMES_FROM, the container queries that
 * do it); with less, each key is a 44 px icon named by its aria-label,
 * and with less than that (large text) the keys wrap onto a second row
 * rather than run out of sight.
 */
export const EDIT_BAR_WIDE_KEYS: ReadonlySet<string> = new Set([
  "Promote",
  "Prev cell",
  "Next cell",
  "Add row",
]);
const KEY_REM = 2.75;
const WIDE_KEY_REM = 3.75;
/** The gap between keys (gap-0.5). */
const KEY_GAP_REM = 0.125;
/** The bar's padding (p-1, both ends) and its 1 px border (both ends, as rem at 16 px). */
const BAR_FRAME_REM = 0.5 + 0.125;

/** The bar's width with `keys`, their names shown or not, rem. */
export function editBarWidthRem(keys: readonly string[], named: boolean): number {
  const width = keys.reduce(
    (sum, key) => sum + (named && EDIT_BAR_WIDE_KEYS.has(key) ? WIDE_KEY_REM : KEY_REM),
    0
  );
  return width + (keys.length - 1) * KEY_GAP_REM + BAR_FRAME_REM;
}

/**
 * From what container width (the bar's box) each set's names show, and
 * its longer keys widen for them: editBarWidthRem(keys, true), written out
 * so the content scan sees the classes (test/canvas/touch-text-editing
 * checks them against it). A short landscape board (a phone on its side,
 * the stage's `board-short:` query) never shows names, as the dock's
 * column doesn't.
 */
export const EDIT_BAR_NAMES_FROM: Readonly<Record<EditBarKeySet, { name: string; wide: string }>> =
  {
    plain: { name: "hidden @[6.25rem]:block", wide: "" },
    rich: { name: "hidden @[14.875rem]:block", wide: "" },
    sticky: { name: "hidden @[17.75rem]:block", wide: "" },
    mindMap: { name: "hidden @[15.875rem]:block", wide: "@[15.875rem]:w-[3.75rem]" },
    table: { name: "hidden @[17.875rem]:block", wide: "@[17.875rem]:w-[3.75rem]" },
  };

/**
 * Amr stands wholly under the on-screen keyboard: he's fixed to the
 * bottom of the layout viewport, which the keyboard covers (iOS, and
 * Chrome on Android by default), so the room kept for him beside the
 * bottom row is free above it. Not while he's in a top corner, or the
 * keyboard is a short one that leaves part of him in view.
 */
export function amrUnderKeyboard(
  amr: { top: number; height: number } | null | undefined,
  keyboardTop: number,
  keyboardUp: boolean
): boolean {
  return keyboardUp && !!amr && amr.height > 0 && amr.top >= keyboardTop - 1;
}

/**
 * A compact board's bar while an object's text is being edited: in the
 * bottom row's place (the dock or the selection bar, the utility pill and
 * the status slot step aside), standing just above the on-screen
 * keyboard and moving with it (the visual viewport's resize and scroll),
 * never out past the board's top bar (editBarMaxLift), clear of Amr as the row is (or the full width while he's under the
 * keyboard). A touch keyboard has no Shift+Return, no Tab and no Esc:
 * [Done] finishes the edit and [Style] opens the selection's style peek;
 * between them, rich text has [B] [I] [List] (bold, italic, bullets), a sticky [Next]
 * before them (its Tab: a new sticky below, typed into at once), a mind-map node
 * [Child] [Sibling] [Promote] (Sibling and Promote off where its tree
 * can't take them, as in More: a root has no siblings, and neither it
 * nor a first-level node goes higher), a table's cell [Prev cell]
 * [Next cell] [Add row] (EDIT_BAR_KEYS).
 *
 * Its buttons never take focus from the editor (their press's default is
 * prevented), so the keyboard stays up through them and what's typed goes
 * on where it was. Style is the exception: the peek takes focus, so the
 * edit finishes first and the peek opens on the object.
 *
 * `onPlaced` is called each time it has moved, once it stands in its new
 * place: what keeps clear of it (the edited object's reveal) reads it
 * there, not where it was a keyboard ago.
 */
export function EditAccessoryBar({
  viewportRef,
  editing,
  objectsById,
  onDone,
  onStyle,
  onPlaced,
}: {
  /** The board viewport, which the bar is placed in. */
  viewportRef: RefObject<HTMLElement | null>;
  /** The object being edited, and the board's objects (a mind-map node's tree). */
  editing?: WhiteboardObject;
  objectsById?: ReadonlyMap<string, WhiteboardObject>;
  /** Finishes the edit, keeping what was typed. */
  onDone: () => void;
  /** Finishes the edit and opens the selection's Style peek. */
  onStyle: () => void;
  /** It stands in a new place (above a keyboard that moved), laid out. */
  onPlaced?: () => void;
}) {
  const session = useEditSessionStore((s) => s.session);
  const marks = useEditSessionStore((s) => s.marks);
  const probeRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [lift, setLift] = useState<number | null>(null);
  const [overAmr, setOverAmr] = useState(false);

  // Placed before it paints, and again a frame after the keyboard moves:
  // then in the page at once (flushSync), not a render later, so what reads
  // it in that frame (the edited object's reveal) finds it where it is.
  useLayoutEffect(() => {
    const measure = (now: boolean) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      const area = measureVisibleArea(probeRef.current);
      const clientHeight = document.documentElement.clientHeight || window.innerHeight;
      const lifted = editBarLift(
        viewport.getBoundingClientRect().bottom,
        clientHeight,
        area.bottom
      );
      // Its laid-out height (0 before it's laid out: no clamp yet).
      const bar = barRef.current?.offsetHeight ?? 0;
      const next =
        bar > 0
          ? Math.min(
              lifted,
              editBarMaxLift(viewport.clientHeight, measureChromeInsets(viewport).top, bar)
            )
          : lifted;
      const amr = document.querySelector(SAFE_RECT_AMR)?.getBoundingClientRect();
      const wide = amrUnderKeyboard(amr, clientHeight - area.kb, area.keyboardUp);
      const place = () => {
        setLift((prev) => (prev === next ? prev : next));
        setOverAmr(wide);
      };
      if (now) flushSync(place);
      else place();
    };
    measure(false);
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => measure(true));
    };
    const vv = window.visualViewport;
    vv?.addEventListener("resize", later);
    vv?.addEventListener("scroll", later);
    window.addEventListener("resize", later);
    return () => {
      cancelAnimationFrame(frame);
      vv?.removeEventListener("resize", later);
      vv?.removeEventListener("scroll", later);
      window.removeEventListener("resize", later);
    };
  }, [viewportRef]);
  const onPlacedRef = useRef(onPlaced);
  onPlacedRef.current = onPlaced;
  useLayoutEffect(() => {
    if (lift !== null) onPlacedRef.current?.();
  }, [lift]);

  const box: CSSProperties = {
    left: overAmr ? "0.5rem" : "var(--board-row-left, 0.5rem)",
    right: overAmr ? "0.5rem" : "var(--board-row-right, 0.5rem)",
    bottom:
      lift === null
        ? "var(--board-row-bottom, 0.5rem)"
        : `max(var(--board-row-bottom, 0.5rem), ${lift}px)`,
  };
  const rich = session?.rich;
  const mindMap = session?.mindMap;
  const table = session?.table;
  // A sticky's and a text box's text is rich from the start: B and I are
  // there (off) while its editor is still coming up, so nothing shifts.
  const richText = !!rich || editing?.type === "sticky" || editing?.type === "text";
  // A sticky's Next is there from the start too, on once its editor is up
  // (and, a new sticky, once something is typed: a blank one has no next).
  const next = session?.next;
  const sticky = !!next || editing?.type === "sticky";
  const set: EditBarKeySet = mindMap
    ? "mindMap"
    : table
      ? "table"
      : sticky
        ? "sticky"
        : richText
          ? "rich"
          : "plain";
  const fit = EDIT_BAR_NAMES_FROM[set];
  // Whether a mind-map move changes the tree: one that can't would only
  // commit the text and end the edit, the keyboard going down with it.
  const node = editing?.type === "mindMapNode" ? editing : null;
  const moves = (action: MindMapAction) =>
    !node || !objectsById || mindMapActionChangesTree(node, action, objectsById);

  return (
    <div
      data-canvas-export-ignore="true"
      // The container its keys' names show by (EDIT_BAR_NAMES_FROM).
      className={cn("@container pointer-events-none absolute flex", BOARD_Z.editAccessoryBar)}
      style={box}
    >
      <span
        ref={probeRef}
        aria-hidden="true"
        className="invisible fixed"
        style={SAFE_AREA_PROBE_STYLE}
      />
      <div
        ref={barRef}
        role="toolbar"
        aria-label="Editing"
        {...{ [ROVING_TOOLBAR_ATTR]: "" }}
        onKeyDown={(e) => {
          rovingToolbarKeyDown(e);
        }}
        // A press between its buttons, or on a disabled one, keeps the
        // editor's focus too.
        onPointerDown={keepFocus}
        onMouseDown={keepFocus}
        data-testid="edit-accessory-bar"
        // Fits and the edit's own reveal keep above it (board-safe-rect).
        data-board-chrome="bottom"
        className={cn(BOTTOM_BAR, "max-w-full flex-wrap")}
      >
        <BarButton label="Done" icon={Check} fit={fit} onPress={onDone} />
        {mindMap ? (
          <>
            <BarButton
              label="Child"
              icon={GitBranchPlus}
              fit={fit}
              onPress={() => mindMap.run("child")}
            />
            <BarButton
              label="Sibling"
              icon={ListPlus}
              fit={fit}
              disabled={!moves("sibling")}
              title={moves("sibling") ? undefined : "The central topic has no siblings"}
              onPress={() => mindMap.run("sibling")}
            />
            <BarButton
              label="Promote"
              icon={CornerLeftUp}
              fit={fit}
              disabled={!moves("promote")}
              title={moves("promote") ? undefined : "Already at the top level"}
              onPress={() => mindMap.run("promote")}
            />
          </>
        ) : table ? (
          <>
            <BarButton
              label="Prev cell"
              icon={ChevronLeft}
              fit={fit}
              onPress={() => table.move("prev")}
            />
            <BarButton
              label="Next cell"
              icon={ChevronRight}
              fit={fit}
              onPress={() => table.move("next")}
            />
            <BarButton
              label="Add row"
              icon={BetweenHorizontalEnd}
              fit={fit}
              onPress={table.addRow}
            />
          </>
        ) : (
          richText && (
            <>
              {sticky && (
                <BarButton
                  label="Next"
                  icon={SquarePlus}
                  fit={fit}
                  title={next ? "Next sticky, below this one" : "Type something first"}
                  disabled={!next}
                  onPress={() => next?.()}
                />
              )}
              <BarButton
                label="Bold"
                icon={Bold}
                fit={fit}
                pressed={!!rich && marks.bold}
                disabled={!rich}
                onPress={() => rich?.toggle("bold")}
              />
              <BarButton
                label="Italic"
                icon={Italic}
                fit={fit}
                pressed={!!rich && marks.italic}
                disabled={!rich}
                onPress={() => rich?.toggle("italic")}
              />
              <BarButton
                label="List"
                icon={List}
                fit={fit}
                title="Bulleted list"
                pressed={!!rich && marks.list === "bullet"}
                disabled={!rich}
                onPress={() => rich?.list("bullet")}
              />
            </>
          )
        )}
        <BarButton label="Style" icon={Palette} fit={fit} onPress={onStyle} />
      </div>
    </div>
  );
}

/** Keeps focus where it is (the editor): the press's default would move it. */
const keepFocus = (e: { preventDefault(): void }) => e.preventDefault();

function BarButton({
  label,
  icon: Icon,
  fit,
  title,
  pressed,
  disabled = false,
  onPress,
}: {
  /** Its name: shown under the icon while there's room, and its aria-label. */
  label: string;
  icon: LucideIcon;
  /** When its name shows, and (a longer name) it widens for it. */
  fit: { name: string; wide: string };
  title?: string;
  /** A mark that's on (Bold, Italic); undefined for a plain button. */
  pressed?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={title ?? label}
      disabled={disabled}
      data-edit-bar-button={label}
      onPointerDown={keepFocus}
      onMouseDown={keepFocus}
      onClick={onPress}
      className={cn(
        "flex",
        S.slot,
        S.width,
        EDIT_BAR_WIDE_KEYS.has(label) && fit.wide,
        pressed ? S.on : S.off,
        "disabled:opacity-40 disabled:hover:bg-transparent"
      )}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
      <span
        aria-hidden="true"
        className={cn("text-xs leading-none whitespace-nowrap", fit.name, "board-short:!hidden")}
      >
        {label}
      </span>
    </button>
  );
}
