"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Lock, LockOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ROVING_TOOLBAR_ATTR,
  keepBoardFocus,
  rovingToolbarKeyDown,
} from "@/lib/whiteboard/keyboard";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { useCanvasStore, type CanvasTool } from "../use-canvas-store";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useBoardPaper } from "../hooks/use-board-paper";
import { useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import { useStylePatch } from "../hooks/use-style-patch";
import { isPenKitTool, toolDef } from "../lib/tool-catalog";
import { DEFAULT_TOOL_STYLES } from "../lib/tool-styles";
import { BOARD_PAPER, BarDivider, DAB, DOCK_CORNERS } from "./bar-parts";
import { BandSample, InkBlot, NoteSwatch, StrokeSample } from "./ink-swatches";
import {
  HIGHLIGHTER_COLORS,
  HIGHLIGHTER_WIDTHS,
  PAINT_COLORS,
  STICKY_COLORS,
  colorName,
  inkShown,
  inksOn,
  sharedValue,
} from "./property-sections/shared";
import { ToolIcon } from "./tool-icon";
import { PEN_WIDTHS } from "./tools-sheet";

/** The tools whose colours stand over the dock while they're armed. */
export function hasToolStrip(tool: CanvasTool): boolean {
  return tool === "sticky" || isPenKitTool(tool);
}

/** What the Eraser and the Laser do, where the Pen's colours would be. */
const HINTS: Partial<Record<CanvasTool, string>> = {
  eraser: "Drag across strokes to erase them",
  laser: "Point with a finger: nothing is saved",
};

const BUTTON =
  "flex h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-sub hover:bg-surface-deep hover:text-text focus-visible:outline-2 focus-visible:outline-accent";

/**
 * A strip over a phone's dock: what's picked most often for the tool in
 * hand or the note selected, one tap away, with the board in full view.
 * The rest stays in the peek a tap on the armed slot opens. A roving
 * toolbar, as the dock is. `away` (a stroke or a drag going on) takes it
 * out of sight and out of the finger's way, its room kept, so nothing
 * around it jumps.
 */
function Strip({
  label,
  away,
  children,
  testId,
}: {
  label: string;
  away: boolean;
  children: ReactNode;
  testId: string;
}) {
  return (
    <div
      role="toolbar"
      aria-label={label}
      {...{ [ROVING_TOOLBAR_ATTR]: "" }}
      onKeyDown={(e) => {
        rovingToolbarKeyDown(e);
      }}
      data-testid={testId}
      data-board-chrome="bottom"
      data-canvas-export-ignore="true"
      className={cn(
        "flex w-full max-w-[28rem] items-center gap-0.5 p-[3.5px] transition-opacity",
        DOCK_CORNERS,
        BOARD_PAPER,
        away ? "pointer-events-none opacity-0" : "pointer-events-auto"
      )}
    >
      {children}
    </div>
  );
}

/**
 * The strip's colours: one line, scrolled sideways where they don't all
 * fit, fading out at an end with more past it. The one in use is in view
 * as the strip comes up.
 */
function Colours({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ before: false, after: false });
  const read = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const before = el.scrollLeft > 4;
    const after = el.scrollWidth - el.clientWidth - el.scrollLeft > 4;
    setMore((m) => (m.before === before && m.after === after ? m : { before, after }));
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const picked = el.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (picked) {
      el.scrollLeft = picked.offsetLeft - el.offsetLeft - (el.clientWidth - picked.offsetWidth) / 2;
    }
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [label, read]);
  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      onScroll={read}
      className={cn(
        "flex min-w-0 flex-1 items-center overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        more.before && more.after
          ? "[mask-image:linear-gradient(to_right,transparent,black_2rem,black_calc(100%-2rem),transparent)]"
          : more.after
            ? "[mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)]"
            : more.before && "[mask-image:linear-gradient(to_right,transparent,black_2rem)]"
      )}
    >
      {children}
    </div>
  );
}

/** A colour: a 44 px target round a note of it, or a blot of its ink (`ink`), ringed and ticked when it's the one in use. */
function Dot({
  color,
  label,
  on,
  onPick,
  ink,
}: {
  color: string;
  label: string;
  on: boolean;
  onPick: () => void;
  /** A colour to draw with: its place in the row. Unset: a note's. */
  ink?: number;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      onMouseDown={keepBoardFocus}
      onClick={onPick}
      className="flex h-11 w-11 shrink-0 grow items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
    >
      {ink === undefined ? (
        <NoteSwatch color={color} on={on} className="h-8 w-8" />
      ) : (
        <InkBlot color={color} on={on} i={ink} className="h-7 w-7" tick="h-4 w-4" />
      )}
    </button>
  );
}

/** The next of `widths` after `width`, round to the first; a width off the list goes to it too. */
export function nextWidth(widths: readonly number[], width: number): number {
  return widths[(widths.indexOf(width) + 1) % widths.length];
}

/** A pen's width: a stroke of it, and a tap for the next one. */
function WidthButton({
  label,
  widths,
  width,
  sample,
  onPick,
}: {
  label: string;
  widths: readonly number[];
  width: number;
  /** The width's stroke, as the button shows it. */
  sample: ReactNode;
  onPick: (w: number) => void;
}) {
  const next = nextWidth(widths, width);
  return (
    <button
      type="button"
      aria-label={`${label} ${width} px, change to ${next}`}
      title={`${label}: ${width} px`}
      onMouseDown={keepBoardFocus}
      onClick={() => onPick(next)}
      className={BUTTON}
    >
      {sample}
    </button>
  );
}

/**
 * Over the dock while a tool with a colour is armed: the Pen's or the
 * Highlighter's colours, its width and the Eraser; what the Eraser or the
 * Laser does and the way back to the pen; the Sticky's six and the lock
 * that keeps it on for a run of notes. It says what's armed, so the
 * status slot doesn't ("Pen on · Done": hasToolStrip).
 */
export function ToolStrip() {
  const tool = useCanvasStore((s) => s.tool);
  const setTool = useCanvasStore((s) => s.setTool);
  const away = useCanvasStore((s) => s.drawing !== null);
  const sheet = useBoardChromeStore((s) => s.sheet);
  const kept = useBoardChromeStore((s) => s.keepToolLocked);
  const setKept = useBoardChromeStore((s) => s.setKeepToolLocked);
  const stickyColor = useCanvasStore((s) => s.stickyColor);
  const setStickyColor = useCanvasStore((s) => s.setStickyColor);
  const penColor = useCanvasStore((s) => s.penColor);
  const setPenColor = useCanvasStore((s) => s.setPenColor);
  const penWidth = useCanvasStore((s) => s.penWidth);
  const setPenWidth = useCanvasStore((s) => s.setPenWidth);
  const highlighter = useCanvasStore(
    (s) => s.toolStyles.highlighter ?? DEFAULT_TOOL_STYLES.highlighter
  );
  const rememberStyle = useCanvasStore((s) => s.rememberStyle);
  const paper = useBoardPaper();
  // The pen the Eraser goes back to.
  const ink = useRef<CanvasTool>("freehand");
  if (tool === "freehand" || tool === "highlighter") ink.current = tool;

  // Its peek, or Tools, stands in its place.
  if (sheet !== null || !hasToolStrip(tool)) return null;

  if (tool === "sticky") {
    const Keep = kept ? Lock : LockOpen;
    return (
      <Strip label="Sticky options" away={away} testId="tool-strip">
        <Colours label="Sticky colour">
          {STICKY_COLORS.map((c) => (
            <Dot
              key={c}
              color={c}
              label={`Sticky colour ${colorName(c)}`}
              on={stickyColor.toLowerCase() === c}
              onPick={() => setStickyColor(c)}
            />
          ))}
        </Colours>
        <BarDivider />
        <button
          type="button"
          aria-label="Keep Sticky on"
          aria-pressed={kept}
          title={kept ? "Sticky stays on after each note" : "Keep Sticky on, for a run of notes"}
          onMouseDown={keepBoardFocus}
          onClick={() => setKept(!kept)}
          className={cn(BUTTON, kept && [DAB, "hover:text-accent"])}
        >
          <Keep className="h-5 w-5" aria-hidden="true" />
        </button>
      </Strip>
    );
  }

  const hint = HINTS[tool];
  if (hint) {
    const back = toolDef(ink.current);
    return (
      <Strip label={`${toolDef(tool).label} options`} away={away} testId="tool-strip">
        <p className="min-w-0 flex-1 px-2 text-sm text-sub">{hint}</p>
        <button
          type="button"
          onMouseDown={keepBoardFocus}
          onClick={() => setTool(ink.current)}
          className={cn(BUTTON, "gap-2 px-3 text-sm text-text")}
        >
          <ToolIcon tool={back} className="h-6 w-6" />
          {back.label}
        </button>
      </Strip>
    );
  }

  const pen = tool === "freehand";
  return (
    <Strip label={pen ? "Pen options" : "Highlighter options"} away={away} testId="tool-strip">
      <Colours label={pen ? "Pen colour" : "Highlighter colour"}>
        {pen
          ? inksOn(paper, PAINT_COLORS).map(({ color, shown, name }, i) => (
              <Dot
                key={color}
                ink={i}
                color={shown}
                label={`Pen colour ${name}`}
                on={penColor === color}
                onPick={() => setPenColor(color)}
              />
            ))
          : HIGHLIGHTER_COLORS.map((c, i) => (
              <Dot
                key={c}
                ink={i}
                color={c}
                label={`Highlighter colour ${colorName(c)}`}
                on={highlighter.color === c}
                onPick={() => rememberStyle("highlighter", { color: c })}
              />
            ))}
      </Colours>
      <BarDivider />
      {pen ? (
        <WidthButton
          label="Pen width"
          widths={PEN_WIDTHS}
          width={penWidth}
          sample={<StrokeSample color={inkShown(paper, penColor)} width={Math.min(penWidth, 12)} />}
          onPick={setPenWidth}
        />
      ) : (
        <WidthButton
          label="Highlighter width"
          widths={HIGHLIGHTER_WIDTHS}
          width={highlighter.width}
          sample={
            <BandSample
              color={highlighter.color}
              band={Math.min(Math.round(highlighter.width / 3), 12)}
            />
          }
          onPick={(w) => rememberStyle("highlighter", { width: w })}
        />
      )}
      <button
        type="button"
        aria-label="Eraser"
        title="Eraser"
        onMouseDown={keepBoardFocus}
        onClick={() => setTool("eraser")}
        className={BUTTON}
      >
        <ToolIcon tool={toolDef("eraser")} className="h-6 w-6" />
      </button>
    </Strip>
  );
}

/** What the selection's strip colours: all stickies, or all pen strokes; else nothing. */
export function stripKind(objects: readonly WhiteboardObject[]): "sticky" | "ink" | null {
  if (objects.length === 0 || objects.some((o) => o.locked)) return null;
  if (objects.every((o) => o.type === "sticky")) return "sticky";
  if (objects.every((o) => o.type === "freehand" && (o.opacity ?? 1) === 1)) return "ink";
  return null;
}

/**
 * Over the selection's bar while only stickies (or only pen strokes) are
 * selected: their colours, for sorting notes by colour a tap each. Style
 * has the same and everything else.
 */
export function SelectionStrip({ objects }: { objects: readonly WhiteboardObject[] }) {
  const edit = useOpenCanvasActions();
  const sheet = useBoardChromeStore((s) => s.sheet);
  const away = useCanvasStore((s) => s.drag !== null || s.resize !== null || s.rotation !== null);
  const paper = useBoardPaper();
  const noop = useMemo(() => () => {}, []);
  const patch = useStylePatch(objects, edit?.patchStyles ?? noop);
  const kind = stripKind(objects);
  if (!edit || sheet !== null || !kind) return null;
  const current = sharedValue(objects, (o) =>
    (o.type === "sticky" ? o.color : o.type === "freehand" ? o.stroke : undefined)?.toLowerCase()
  );
  const pick = (color: string) =>
    patch(
      objects.map((o) => ({
        id: o.id,
        patch: (kind === "sticky" ? { color } : { stroke: color }) as Partial<WhiteboardObject>,
      }))
    );
  const colours =
    kind === "sticky"
      ? STICKY_COLORS.map((c) => ({ color: c, shown: c, name: colorName(c) }))
      : inksOn(paper, PAINT_COLORS);
  const label = kind === "sticky" ? "Sticky colour" : "Stroke colour";
  return (
    <Strip label={`${label}s`} away={away} testId="selection-strip">
      <Colours label={label}>
        {colours.map(({ color, shown, name }, i) => (
          <Dot
            key={color}
            ink={kind === "ink" ? i : undefined}
            color={shown}
            label={`${label} ${name}`}
            on={current === color}
            onPick={() => pick(color)}
          />
        ))}
      </Colours>
    </Strip>
  );
}
