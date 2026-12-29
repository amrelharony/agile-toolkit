"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Search } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { cn } from "@/lib/utils";
import { claimPanelEscape, escapeTakenAbove } from "@/lib/whiteboard/keyboard";
import { useCanvasStore } from "../use-canvas-store";
import { BOARD_Z } from "../lib/layers";
import { diagramArt } from "../lib/object-art";
import { findShapes, type MoreShape } from "../lib/more-shapes";
import { BAR_CORNERS, BOARD_PAPER, SWIPE } from "./bar-parts";
import { ShapeIcon } from "./shape-icon";

/** Viewport gap the picker keeps when it has to move up. */
const EDGE_GAP = 8;

/**
 * Top for a fixed menu that should start level with its anchor but end on
 * screen: a fixed box can't be scrolled into view, so lift it until its
 * bottom clears the viewport edge (never above the top gap).
 */
export function clampMenuTop(anchorTop: number, menuHeight: number, viewportHeight: number) {
  return Math.max(EDGE_GAP, Math.min(anchorTop, viewportHeight - menuHeight - EDGE_GAP));
}

/** A shape's picture: its own outline, or what's drawn in a diagram shape, painted in its colour. */
export function MoreShapeIcon({ shape, className }: { shape: MoreShape; className?: string }) {
  if (shape.kind) return <ShapeIcon kind={shape.kind} className={className} />;
  const art = diagramArt(shape.pick);
  if (art) {
    const tint = { "--accent": shape.tint, "--pigment-accent": shape.tint } as CSSProperties;
    return (
      <span aria-hidden="true" className={cn("block", className)} style={tint}>
        <InkArt drawing={art} still className="h-full w-full" />
      </span>
    );
  }
  const Icon = shape.icon;
  return Icon ? (
    <Icon className={className} style={{ color: shape.tint }} aria-hidden="true" />
  ) : null;
}

/**
 * "More shapes", beside the toolbar: the plain shapes with no tool of
 * their own and the diagram shapes (lib/more-shapes), with a search. A
 * pick arms the tool (`tool="diagramShape"` with `pickedDiagramShape`);
 * the next click on the board places it.
 *
 * Focus starts on the shape picked last, and typing anywhere in the
 * picker goes to the search. Closes on an outside press and Escape, so it
 * gets out of the way as soon as the user starts placing. Sized to fit on
 * a 1366×768 screen.
 */
export function DiagramShapePicker({
  anchorRect,
  onClose,
}: {
  anchorRect: DOMRect | null;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const setTool = useCanvasStore((s) => s.setTool);
  const setPickedDiagramShape = useCanvasStore((s) => s.setPickedDiagramShape);
  const picked = useCanvasStore((s) => s.pickedDiagramShape);
  const [query, setQuery] = useState("");
  const groups = useMemo(() => findShapes(query), [query]);
  const pick = (shape: MoreShape) => {
    setPickedDiagramShape(shape.pick);
    // The next click on the board places it; close, so the picker isn't
    // over the board.
    setTool("diagramShape");
    onClose();
  };

  // Outside-click closes. Pointer-down (not click) so the picker
  // also dismisses when the user starts dragging on the canvas.
  useEffect(() => {
    const onDocPointerDown = (e: PointerEvent) => {
      if (!ref.current) return;
      if (ref.current.contains(e.target as Node)) return;
      onClose();
    };
    document.addEventListener("pointerdown", onDocPointerDown);
    return () => document.removeEventListener("pointerdown", onDocPointerDown);
  }, [onClose]);

  // Esc closes, marked handled so the board's own Escape (clear the
  // selection) stands down. On document, not window: document's
  // listeners run before window's, where the board's shortcuts listen.
  // Typing goes to the search from any shape (Space still presses it).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typed = e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey;
      if (typed && e.target instanceof HTMLButtonElement && ref.current?.contains(e.target)) {
        searchRef.current?.focus();
        return;
      }
      if (e.key !== "Escape" || escapeTakenAbove(e)) return;
      claimPanelEscape(e);
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Default positioning when no anchor (component mounted without
  // a known target): float at top-left of the canvas region.
  const left = anchorRect ? anchorRect.right + 8 : 60;
  const anchorTop = anchorRect ? anchorRect.top : 80;
  // On a phone the button is the rail's last item, near the bottom of the
  // screen, so the picker moves up until it fits. Its height leaves out the
  // app's notices, which push the site header down: under the header, a press
  // on the search closed it.
  const [top, setTop] = useState(anchorTop);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setTop(clampMenuTop(anchorTop, el.getBoundingClientRect().height, window.innerHeight));
  }, [anchorTop]);

  // Focus goes to the picked shape (or the first) as it opens.
  const pickedRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const first = ref.current?.querySelector<HTMLButtonElement>("button");
    (pickedRef.current ?? first)?.focus({ preventScroll: true });
  }, []);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="More shapes"
      data-canvas-export-ignore="true"
      className={cn(
        "fixed w-[19rem] max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain p-2 text-text",
        BAR_CORNERS,
        BOARD_PAPER
      )}
      style={{
        left,
        top,
        maxHeight: "calc(100dvh - var(--shell-notice-h, 0px) - 6rem)",
        zIndex: BOARD_Z.diagramPicker,
      }}
    >
      <label className="mb-2 flex h-9 items-center gap-2 rounded-md border border-border bg-surface-deep px-2 focus-within:ring-2 focus-within:ring-accent">
        <Search className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            // Enter takes the first shape found.
            if (e.key === "Enter" && query.trim() && groups[0]) {
              e.preventDefault();
              pick(groups[0].items[0]);
            }
          }}
          placeholder="Search shapes"
          aria-label="Search shapes"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-sub [&::-webkit-search-cancel-button]:hidden"
        />
      </label>
      {groups.map((g) => (
        <div key={g.id} role="group" aria-label={g.label} className="mb-1 last:mb-0">
          <div aria-hidden="true" className="px-1 pb-1 text-xs text-sub">
            {g.label}
          </div>
          <div className="grid grid-cols-4 gap-1">
            {g.items.map((shape) => {
              const on = shape.pick === picked;
              return (
                <button
                  key={shape.pick}
                  ref={on ? pickedRef : undefined}
                  type="button"
                  title={shape.label}
                  aria-label={shape.label}
                  aria-pressed={on}
                  onClick={() => pick(shape)}
                  className={cn(
                    "flex h-[4.25rem] min-w-0 flex-col items-center justify-center gap-1 rounded-md border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                    on
                      ? cn("border-accent", SWIPE)
                      : "border-transparent text-text hover:bg-surface-deep"
                  )}
                >
                  <MoreShapeIcon shape={shape} className="h-7 w-7 shrink-0" />
                  <span className="line-clamp-2 w-full text-center text-xs leading-tight text-sub">
                    {shape.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <p role="status" className={groups.length > 0 ? "sr-only" : "px-1 py-2 text-sm text-sub"}>
        {groups.length === 0 ? "No shape by that name." : ""}
      </p>
    </div>
  );
}
