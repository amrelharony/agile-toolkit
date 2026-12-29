"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useCanvasStore, type CanvasTool } from "../use-canvas-store";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useBoardPaper } from "../hooks/use-board-paper";
import { useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import { DIAGRAM_TOOL, PEN_KIT, TOOL_GROUPS, isPenKitTool, toolDef } from "../lib/tool-catalog";
import { DEFAULT_TOOL_STYLES } from "../lib/tool-styles";
import { SWIPE } from "./bar-parts";
import { CanvasSheet } from "./canvas-sheet";
import { MORE_SHAPES } from "../lib/more-shapes";
import { MoreShapeIcon } from "./diagram-shape-picker";
import { ImagePickerInput } from "./image-picker-input";
import { BandSample, InkBlot, NoteSwatch, StrokeSample } from "./ink-swatches";
import { StickyShapePicker } from "./sticky-options";
import { ToolIcon } from "./tool-icon";
import { ImageMark, ManyMark } from "./tool-marks";
import {
  HIGHLIGHTER_COLORS,
  HIGHLIGHTER_WIDTHS,
  PAINT_COLORS,
  inkShown,
  inksOn,
  STICKY_COLORS,
  colorName,
} from "./property-sections/shared";

/**
 * A labelled 44 px tile: an icon over its name, which wraps rather than
 * being cut short (TILE_NAME): at a large text size the names, not their
 * ellipses, still tell the tools apart.
 */
export const TILE =
  "flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-center text-xs text-text hover:bg-surface-deep focus-visible:outline-2 focus-visible:outline-accent";
export const TILE_ON = SWIPE;
/** A tool's picture on its tile. */
const TILE_ICON = "h-7 w-7 shrink-0";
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
            const on = tool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                onClick={() => pick(t.id)}
                className={cn(TILE, on && TILE_ON)}
              >
                <ToolIcon tool={t} className={TILE_ICON} />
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
              <MoreShapeIcon shape={shape} className={TILE_ICON} />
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
          <ToolIcon tool={toolDef("freehand")} className="h-6 w-6 shrink-0" />
          Pen colour and width
        </button>
        {/* The same for the Sticky's colours (its slot goes into Tools
            last, but it does go): the note is the next sticky's colour. */}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            setTool("sticky");
            openSheet("sticky");
          }}
          className="flex w-full min-h-11 items-center gap-3 rounded-lg px-2 text-left text-sm text-text hover:bg-surface-deep"
        >
          <ToolIcon tool={toolDef("sticky")} className="h-6 w-6 shrink-0" />
          Sticky colour
        </button>
        <button
          type="button"
          disabled={!edit}
          onClick={() => fileRef.current?.click()}
          className="flex w-full min-h-11 items-center gap-3 rounded-lg px-2 text-left text-sm text-text hover:bg-surface-deep disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <ImageMark className="h-6 w-6 shrink-0" aria-hidden="true" />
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
 * A peek's colour: a 44 px target round a note of it, or a blot of its ink
 * (`ink`), ringed and ticked when it's the one in use.
 */
export function PeekSwatch({
  color,
  label,
  on,
  onPick,
  disabled = false,
  ink,
}: {
  color: string;
  label: string;
  on: boolean;
  onPick: () => void;
  disabled?: boolean;
  /** A colour to draw with: its place in the row. Unset: a note's. */
  ink?: number;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      disabled={disabled}
      onClick={onPick}
      className="flex h-11 w-11 items-center justify-center rounded-lg disabled:opacity-40"
    >
      {ink === undefined ? (
        <NoteSwatch color={color} on={on} className="h-8 w-8" />
      ) : (
        <InkBlot color={color} on={on} i={ink} className="h-7 w-7" tick="h-4 w-4" />
      )}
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
      bodyClassName="px-3 pb-3 pt-2"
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
        <ManyMark className="h-6 w-6 shrink-0" aria-hidden="true" />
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

/** A highlighter's band in its button, px: a third of what it draws, up to what the button holds. */
const bandLine = (w: number) => Math.min(Math.round(w / 3), 12);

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
              <ToolIcon tool={def} className={TILE_ICON} />
              <span className={TILE_NAME}>{def.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * A pen's widths as 44 px buttons, a stroke of its drawn in each, and a pressed
 * Custom after them for a width off the list (a stroke restyled on the bar,
 * or another device): the peek never says the next stroke is a width it isn't.
 */
function WidthRow({
  label,
  widths,
  width,
  sample,
  onPick,
}: {
  label: string;
  widths: readonly number[];
  width: number;
  /** A width's stroke, as its button shows it. */
  sample: (w: number) => ReactNode;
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
            width === w && SWIPE
          )}
        >
          {sample(w)}
        </button>
      ))}
      {custom !== null && (
        <button
          type="button"
          aria-label={`${label} ${custom} px`}
          aria-pressed
          title="Custom"
          className={cn(
            "flex h-11 min-w-11 flex-1 items-center justify-center hover:bg-surface-deep",
            SWIPE
          )}
        >
          {sample(custom)}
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
  const inks = inksOn(paper, PAINT_COLORS);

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
      bodyClassName="px-3 pb-3 pt-2"
    >
      <PenKitRow value={mode} onPick={setTool} />
      {mode === "freehand" && (
        <>
          <div role="group" aria-label="Pen colour" className="mt-2 flex flex-wrap gap-1">
            {inks.map(({ color, shown, name }, i) => (
              <PeekSwatch
                key={color}
                ink={i}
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
            sample={(w) => (
              <StrokeSample color={inkShown(paper, penColor)} width={Math.min(w, 12)} />
            )}
            onPick={setPenWidth}
          />
        </>
      )}
      {mode === "highlighter" && (
        <>
          <div role="group" aria-label="Highlighter colour" className="mt-2 flex flex-wrap gap-1">
            {HIGHLIGHTER_COLORS.map((c, i) => (
              <PeekSwatch
                key={c}
                ink={i}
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
            sample={(w) => <BandSample color={highlighter.color} band={bandLine(w)} />}
            onPick={(w) => rememberStyle("highlighter", { width: w })}
          />
        </>
      )}
      {note && <p className="mt-3 px-1 text-sm text-sub">{note}</p>}
    </CanvasSheet>
  );
}
