"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { Check, ImagePlus, Palette, Rows3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCanvasStore, type CanvasTool } from "../use-canvas-store";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useBoardPaper } from "../hooks/use-board-paper";
import { useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import { DIAGRAM_TOOL, PEN_KIT, TOOL_GROUPS, isPenKitTool, toolDef } from "../lib/tool-catalog";
import { DEFAULT_TOOL_STYLES } from "../lib/tool-styles";
import { CanvasSheet } from "./canvas-sheet";
import { MORE_SHAPES } from "../lib/more-shapes";
import { MoreShapeIcon } from "./diagram-shape-picker";
import { ImagePickerInput } from "./image-picker-input";
import { StickyShapePicker } from "./sticky-options";
import {
  HIGHLIGHTER_COLORS,
  HIGHLIGHTER_WIDTHS,
  PAINT_COLORS,
  inksOn,
  STICKY_COLORS,
  colorName,
  onColor,
} from "./property-sections/shared";

/**
 * A labelled 44 px tile: an icon over its name, which wraps rather than
 * being cut short (TILE_NAME): at a large text size the names, not their
 * ellipses, still tell the tools apart.
 */
export const TILE =
  "flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-center text-xs text-text hover:bg-surface-deep focus-visible:outline-2 focus-visible:outline-accent";
export const TILE_ON = "bg-accent/15 text-accent ring-1 ring-accent/50";
export const TILE_NAME = "w-full break-words leading-tight";
/**
 * The tiles' grid: as many 4.5rem columns as fit (four on a phone held
 * upright), so larger text reflows to fewer, wider tiles.
 */
export const TILE_GRID = "grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-1";

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-1">
      <h3 className="px-1 pt-3 text-xs font-semibold uppercase tracking-wider text-sub">{title}</h3>
      <div className={TILE_GRID}>{children}</div>
    </section>
  );
}

/**
 * A compact board's Tools sheet, opened from the thumb dock's Tools slot:
 * every tool as a labelled 44 px tile, in the tool catalog's groups (so it
 * names them as the desktop rail does), More shapes in place of the rail's
 * picker, "Keep tool selected", the Pen's colour and width, the
 * Sticky's colour, and a photo or image from the device (the Board menu's
 * picker, ImagePickerInput). A pick arms the tool and closes the sheet;
 * the dock and the status slot ("Rectangle on · Done") say what's armed.
 */
export function ToolsSheet() {
  const open = useBoardChromeStore((s) => s.sheet === "tools");
  const closeSheet = useBoardChromeStore((s) => s.closeSheet);
  const tool = useCanvasStore((s) => s.tool);
  const setTool = useCanvasStore((s) => s.setTool);
  const pickedDiagramShape = useCanvasStore((s) => s.pickedDiagramShape);
  const stickyColor = useCanvasStore((s) => s.stickyColor);
  const setPickedDiagramShape = useCanvasStore((s) => s.setPickedDiagramShape);
  const openSheet = useBoardChromeStore((s) => s.openSheet);
  const edit = useOpenCanvasActions();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const close = () => closeSheet("tools");
  const pick = (id: CanvasTool) => {
    setTool(id);
    close();
  };

  return (
    <CanvasSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      size="half"
      title="Tools"
      closeLabel="Close tools"
      data-testid="tools-sheet"
      bodyClassName="px-3 pb-4"
    >
      {TOOL_GROUPS.map((group) => (
        <Group key={group.id} title={group.label}>
          {group.tools.map((t) => {
            const Icon = t.icon;
            const on = tool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                onClick={() => pick(t.id)}
                className={cn(TILE, on && TILE_ON)}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className={TILE_NAME}>{t.label}</span>
              </button>
            );
          })}
        </Group>
      ))}
      <Group title={DIAGRAM_TOOL.label}>
        {MORE_SHAPES.flatMap((g) => g.items).map((shape) => {
          const on = tool === DIAGRAM_TOOL.id && pickedDiagramShape === shape.pick;
          return (
            <button
              key={shape.pick}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setPickedDiagramShape(shape.pick);
                pick(DIAGRAM_TOOL.id);
              }}
              className={cn(TILE, on && TILE_ON)}
            >
              <MoreShapeIcon shape={shape} className="h-5 w-5 shrink-0" />
              <span className={TILE_NAME}>{shape.label}</span>
            </button>
          );
        })}
      </Group>
      <div className="mt-4 space-y-1 border-t border-border pt-3">
        <KeepToolSwitch />
        {/* The dock's Pen slot opens this too, but at a large text size
            the dock has no room for Pen: this way in is always here. */}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            setTool("freehand");
            openSheet("pen");
          }}
          className="flex w-full min-h-11 items-center gap-3 rounded-lg px-2 text-left text-sm text-text hover:bg-surface-deep"
        >
          <Palette className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
          Pen colour and width
        </button>
        {/* The same for the Sticky's colours (its slot goes into Tools
            last, but it does go): the dot is the next sticky's colour. */}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            setTool("sticky");
            openSheet("sticky");
          }}
          className="flex w-full min-h-11 items-center gap-3 rounded-lg px-2 text-left text-sm text-text hover:bg-surface-deep"
        >
          <span
            aria-hidden="true"
            data-testid="tools-sheet-sticky-dot"
            className="h-4 w-4 shrink-0 rounded-full border border-black/20"
            style={{ background: stickyColor }}
          />
          Sticky colour
        </button>
        <button
          type="button"
          disabled={!edit}
          onClick={() => fileRef.current?.click()}
          className="flex w-full min-h-11 items-center gap-3 rounded-lg px-2 text-left text-sm text-text hover:bg-surface-deep disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <ImagePlus className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
          Photo or image
        </button>
        <ImagePickerInput ref={fileRef} onPicked={close} data-testid="tools-sheet-image-input" />
      </div>
    </CanvasSheet>
  );
}

/**
 * The switch that keeps the armed tool on after each use (the chrome
 * store's keepToolLocked): in the Tools sheet, and in the Sticky peek for
 * a run of stickies. One setting for every tool, so it has one name in
 * both: called "Keep Sticky selected" in the peek, it read as Sticky's
 * alone, and a Rectangle picked later stayed on with nothing saying why.
 * The dock's tool shows a lock while it's on.
 */
function KeepToolSwitch() {
  const keepToolLocked = useBoardChromeStore((s) => s.keepToolLocked);
  const setKeepToolLocked = useBoardChromeStore((s) => s.setKeepToolLocked);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={keepToolLocked}
      onClick={() => setKeepToolLocked(!keepToolLocked)}
      className="flex w-full min-h-11 items-center gap-3 rounded-lg px-2 text-left text-sm text-text hover:bg-surface-deep"
    >
      <span className="min-w-0 flex-1">
        Keep tool selected
        <span className="block text-xs text-sub">
          A tool stays on after each use, until you pick Select.
        </span>
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "relative h-6 w-10 shrink-0 rounded-full border transition-colors",
          keepToolLocked ? "border-accent bg-accent/40" : "border-border bg-surface-deep"
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-4 w-4 rounded-full bg-text transition-[left]",
            keepToolLocked ? "left-5" : "left-0.5"
          )}
        />
      </span>
    </button>
  );
}

/**
 * A peek's colour: a 44 px target round a swatch, ringed and ticked when
 * it's the one in use.
 */
export function PeekSwatch({
  color,
  label,
  on,
  onPick,
  disabled = false,
}: {
  color: string;
  label: string;
  on: boolean;
  onPick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      disabled={disabled}
      onClick={onPick}
      className={cn(
        "flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-40",
        on && "ring-2 ring-accent"
      )}
    >
      <span
        aria-hidden="true"
        className="flex h-6 w-6 items-center justify-center rounded-full border border-black/20"
        style={{ background: color }}
      >
        {/* The ring is a shadow, gone in high contrast; the mark stays. */}
        {on && <Check className={cn("h-3.5 w-3.5", onColor(color))} strokeWidth={3.5} />}
      </span>
    </button>
  );
}

/**
 * The Sticky's peek: a tap on the dock's Sticky while it's armed, or the
 * Tools sheet's "Sticky colour" (which arms it). Its six colours, kept as the Sticky's own (lib/tool-styles) for every sticky
 * after, its size, many of them at once (many-stickies-dialog), and Keep tool selected (the Tools sheet's), for a run of them.
 * The board stays in use under it, so a colour picked, the next tap
 * places one.
 */
export function StickyPeekSheet() {
  const open = useBoardChromeStore((s) => s.sheet === "sticky");
  const openSheet = useBoardChromeStore((s) => s.openSheet);
  const closeSheet = useBoardChromeStore((s) => s.closeSheet);
  const stickyColor = useCanvasStore((s) => s.stickyColor);
  const setStickyColor = useCanvasStore((s) => s.setStickyColor);

  return (
    <CanvasSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) closeSheet("sticky");
      }}
      size="peek"
      title="Sticky"
      closeLabel="Close sticky"
      data-testid="sticky-peek-sheet"
      bodyClassName="px-3 pb-3"
    >
      <div role="group" aria-label="Sticky colour" className="flex flex-wrap gap-1">
        {STICKY_COLORS.map((c) => (
          <PeekSwatch
            key={c}
            color={c}
            label={`Sticky colour ${colorName(c)}`}
            on={stickyColor.toLowerCase() === c}
            onPick={() => setStickyColor(c)}
          />
        ))}
      </div>
      <StickyShapePicker touch className="mt-2" />
      <button
        type="button"
        onClick={() => openSheet("manyStickies")}
        className="mt-2 flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left text-sm text-text hover:bg-surface-deep"
      >
        <Rows3 className="h-5 w-5 shrink-0 text-sub" aria-hidden="true" />
        Many at once…
      </button>
      <div className="mt-2">
        <KeepToolSwitch />
      </div>
    </CanvasSheet>
  );
}

/** The Pen's widths, px: fine to marker. */
export const PEN_WIDTHS = [2, 3, 5, 8] as const;

/** A width's line in its button, px: as drawn, up to what the button holds. */
const widthLine = (w: number) => Math.min(w, 12);

/**
 * The Pen's kit row's grid: four across where its box has 20rem (a phone
 * held upright), two by two where it hasn't (the side sheet on a phone held
 * sideways, at most 18rem; or a large text size). Four in a narrower box
 * would break "Highlighter" mid-word.
 */
export const PEN_KIT_GRID = "grid grid-cols-2 gap-1 @[20rem]:grid-cols-4";

/**
 * The Pen's kit, as a row of four 44 px segments (a radiogroup: one Tab
 * stop, the arrows pick): Pen, Highlighter, Eraser, Laser. A pick arms
 * that tool, and the peek stays open on its settings.
 */
function PenKitRow({ value, onPick }: { value: CanvasTool; onPick: (id: CanvasTool) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const picked = Math.max(0, PEN_KIT.indexOf(value));
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = PEN_KIT.length;
    let next: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (i + 1) % n;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (i - 1 + n) % n;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    if (next === null) return;
    e.preventDefault();
    refs.current[next]?.focus();
    onPick(PEN_KIT[next]);
  };
  return (
    <div className="@container">
      <div role="radiogroup" aria-label="Pen tool" className={PEN_KIT_GRID}>
        {PEN_KIT.map((id, i) => {
          const def = toolDef(id);
          const Icon = def.icon;
          const on = i === picked;
          return (
            <button
              key={id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              onClick={() => onPick(id)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={cn(TILE, on && TILE_ON)}
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className={TILE_NAME}>{def.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * A pen's widths as 44 px buttons, its line drawn in each, and a pressed
 * Custom after them for a width off the list (a stroke restyled on the bar,
 * or another device): the peek never says the next stroke is a width it isn't.
 */
function WidthRow({
  label,
  widths,
  width,
  line,
  onPick,
}: {
  label: string;
  widths: readonly number[];
  width: number;
  /** How thick each width's line is drawn in its button. */
  line: (w: number) => number;
  onPick: (w: number) => void;
}) {
  const custom = widths.includes(width) ? null : width;
  return (
    // Wraps: in the narrow sheet at a board's side, the widest was out of sight.
    <div role="group" aria-label={label} className="mt-2 flex flex-wrap gap-1">
      {widths.map((w) => (
        <button
          key={w}
          type="button"
          aria-label={`${label} ${w} px`}
          aria-pressed={width === w}
          onClick={() => onPick(w)}
          className={cn(
            "flex h-11 min-w-11 flex-1 items-center justify-center rounded-lg hover:bg-surface-deep",
            width === w && "bg-accent/15 ring-1 ring-accent/50"
          )}
        >
          <span
            aria-hidden="true"
            className="block w-6 rounded-full bg-text"
            style={{ height: line(w) }}
          />
        </button>
      ))}
      {custom !== null && (
        <button
          type="button"
          aria-label={`${label} ${custom} px`}
          aria-pressed
          title="Custom"
          className="flex h-11 min-w-11 flex-1 items-center justify-center rounded-lg bg-accent/15 ring-1 ring-accent/50 hover:bg-surface-deep"
        >
          <span
            aria-hidden="true"
            className="block w-6 rounded-full bg-text"
            style={{ height: line(custom) }}
          />
        </button>
      )}
    </div>
  );
}

/** What the Eraser and the Laser do, in the peek where their settings would be. */
const KIT_NOTES: Partial<Record<CanvasTool, string>> = {
  eraser:
    "Drag across pen and highlighter strokes to erase them. Stickies, shapes and text stay. Undo brings them back.",
  laser:
    "Point with one finger: everyone sees a fading trail in your colour, and nothing is saved. Two fingers move the board.",
};

/**
 * The Pen's peek: a tap on the dock's Pen while it's armed (or the
 * Highlighter, the Eraser or the Laser, which share its slot), or the Tools
 * sheet's "Pen colour and width" (which arms the Pen). The kit's row
 * switches between them; under it, the armed one's settings: the Pen's
 * colour and width, or the Highlighter's, kept as each tool's own
 * (lib/tool-styles; the Pen's mirrored as the canvas store's penColor and
 * penWidth) for every stroke after, or a line on what the Eraser and the
 * Laser do. A peek leaves the board in use under it, so a colour picked,
 * the next stroke goes straight on.
 */
export function PenPeekSheet() {
  const open = useBoardChromeStore((s) => s.sheet === "pen");
  const closeSheet = useBoardChromeStore((s) => s.closeSheet);
  const tool = useCanvasStore((s) => s.tool);
  const setTool = useCanvasStore((s) => s.setTool);
  const paper = useBoardPaper();
  const penColor = useCanvasStore((s) => s.penColor);
  const penWidth = useCanvasStore((s) => s.penWidth);
  const setPenColor = useCanvasStore((s) => s.setPenColor);
  const setPenWidth = useCanvasStore((s) => s.setPenWidth);
  const highlighter = useCanvasStore(
    (s) => s.toolStyles.highlighter ?? DEFAULT_TOOL_STYLES.highlighter
  );
  const rememberStyle = useCanvasStore((s) => s.rememberStyle);
  // Opened with another tool on (it can't be, but a sync could change it
  // under the open peek): the Pen's settings.
  const mode: CanvasTool = isPenKitTool(tool) ? tool : "freehand";
  const note = KIT_NOTES[mode];

  return (
    <CanvasSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) closeSheet("pen");
      }}
      size="peek"
      title="Pen"
      closeLabel="Close pen"
      data-testid="pen-peek-sheet"
      bodyClassName="px-3 pb-3"
    >
      <PenKitRow value={mode} onPick={setTool} />
      {mode === "freehand" && (
        <>
          <div role="group" aria-label="Pen colour" className="mt-2 flex flex-wrap gap-1">
            {inksOn(paper, PAINT_COLORS).map(({ color, shown, name }) => (
              <PeekSwatch
                key={color}
                color={shown}
                label={`Pen colour ${name}`}
                on={penColor === color}
                onPick={() => setPenColor(color)}
              />
            ))}
          </div>
          <WidthRow
            label="Pen width"
            widths={PEN_WIDTHS}
            width={penWidth}
            line={widthLine}
            onPick={setPenWidth}
          />
        </>
      )}
      {mode === "highlighter" && (
        <>
          <div role="group" aria-label="Highlighter colour" className="mt-2 flex flex-wrap gap-1">
            {HIGHLIGHTER_COLORS.map((c) => (
              <PeekSwatch
                key={c}
                color={c}
                label={`Highlighter colour ${colorName(c)}`}
                on={highlighter.color === c}
                onPick={() => rememberStyle("highlighter", { color: c })}
              />
            ))}
          </div>
          <WidthRow
            label="Highlighter width"
            widths={HIGHLIGHTER_WIDTHS}
            width={highlighter.width}
            line={(w) => Math.min(Math.round(w / 3), 12)}
            onPick={(w) => rememberStyle("highlighter", { width: w })}
          />
        </>
      )}
      {note && <p className="mt-3 px-1 text-sm text-sub">{note}</p>}
    </CanvasSheet>
  );
}
