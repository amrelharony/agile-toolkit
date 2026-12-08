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
  ListPlus,
  Palette,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ROVING_TOOLBAR_ATTR, rovingToolbarKeyDown } from "@/lib/whiteboard/keyboard";
import { SAFE_AREA_PROBE_STYLE, measureVisibleArea } from "@/lib/layout/use-visible-area";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { useEditSessionStore } from "../hooks/use-edit-session";
import { mindMapActionChangesTree, type MindMapAction } from "../hooks/use-mind-map-structural";
import { BOARD_Z } from "../lib/layers";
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
 * A compact board's bar while an object's text is being edited: in the
 * bottom row's place (the dock or the selection bar, the utility pill and
 * the status slot step aside), standing just above the on-screen
 * keyboard and moving with it (the visual viewport's resize and scroll),
 * clear of Amr as the row is. A touch keyboard has no Shift+Return, no
 * Tab and no Esc: [Done] finishes the edit, [B] [I] set rich text's bold
 * and italic (off where the text has none), [Style] opens the selection's
 * style peek; a mind-map node adds [Child] [Sibling] [Promote] (Sibling
 * and Promote off where its tree can't take them, as in More: a root has
 * no siblings, and neither it nor a first-level node goes higher), a
 * table's cell [Prev cell] [Next cell] [Add row].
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
  const [lift, setLift] = useState<number | null>(null);

  // Placed before it paints, and again a frame after the keyboard moves:
  // then in the page at once (flushSync), not a render later, so what reads
  // it in that frame (the edited object's reveal) finds it where it is.
  useLayoutEffect(() => {
    const measure = (now: boolean) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      const area = measureVisibleArea(probeRef.current);
      const clientHeight = document.documentElement.clientHeight || window.innerHeight;
      const next = editBarLift(viewport.getBoundingClientRect().bottom, clientHeight, area.bottom);
      const place = () => setLift((prev) => (prev === next ? prev : next));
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
    left: "var(--board-row-left, 0.5rem)",
    right: "var(--board-row-right, 0.5rem)",
    bottom:
      lift === null
        ? "var(--board-row-bottom, 0.5rem)"
        : `max(var(--board-row-bottom, 0.5rem), ${lift}px)`,
  };
  const rich = session?.rich;
  const mindMap = session?.mindMap;
  const table = session?.table;
  // Whether a mind-map move changes the tree: one that can't would only
  // commit the text and end the edit, the keyboard going down with it.
  const node = editing?.type === "mindMapNode" ? editing : null;
  const moves = (action: MindMapAction) =>
    !node || !objectsById || mindMapActionChangesTree(node, action, objectsById);

  return (
    <div
      data-canvas-export-ignore="true"
      className={cn("pointer-events-none absolute flex", BOARD_Z.editAccessoryBar)}
      style={box}
    >
      <span
        ref={probeRef}
        aria-hidden="true"
        className="invisible fixed"
        style={SAFE_AREA_PROBE_STYLE}
      />
      <div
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
        className={cn(BOTTOM_BAR, "max-w-full overflow-x-auto")}
      >
        <BarButton label="Done" icon={Check} onPress={onDone} />
        <BarButton
          label="Bold"
          icon={Bold}
          pressed={!!rich && marks.bold}
          disabled={!rich}
          title={rich ? "Bold" : "No bold in this text"}
          onPress={() => rich?.toggle("bold")}
        />
        <BarButton
          label="Italic"
          icon={Italic}
          pressed={!!rich && marks.italic}
          disabled={!rich}
          title={rich ? "Italic" : "No italic in this text"}
          onPress={() => rich?.toggle("italic")}
        />
        <BarButton label="Style" icon={Palette} onPress={onStyle} />
        {mindMap && (
          <>
            <BarButton label="Child" icon={GitBranchPlus} onPress={() => mindMap.run("child")} />
            <BarButton
              label="Sibling"
              icon={ListPlus}
              disabled={!moves("sibling")}
              title={moves("sibling") ? undefined : "The central topic has no siblings"}
              onPress={() => mindMap.run("sibling")}
            />
            <BarButton
              label="Promote"
              icon={CornerLeftUp}
              disabled={!moves("promote")}
              title={moves("promote") ? undefined : "Already at the top level"}
              onPress={() => mindMap.run("promote")}
            />
          </>
        )}
        {table && (
          <>
            <BarButton label="Prev cell" icon={ChevronLeft} onPress={() => table.move("prev")} />
            <BarButton label="Next cell" icon={ChevronRight} onPress={() => table.move("next")} />
            <BarButton label="Add row" icon={BetweenHorizontalEnd} onPress={table.addRow} />
          </>
        )}
      </div>
    </div>
  );
}

/** Keeps focus where it is (the editor): the press's default would move it. */
const keepFocus = (e: { preventDefault(): void }) => e.preventDefault();

function BarButton({
  label,
  icon: Icon,
  title,
  pressed,
  disabled = false,
  onPress,
}: {
  /** Its name: shown under the icon, and its aria-label. */
  label: string;
  icon: LucideIcon;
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
        "min-w-11 px-1.5",
        pressed ? S.on : S.off,
        "disabled:opacity-40 disabled:hover:bg-transparent"
      )}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
      <span aria-hidden="true" className={S.name}>
        {label}
      </span>
    </button>
  );
}
