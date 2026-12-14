"use client";

import { useRef, type ReactNode } from "react";
import { Check, ImagePlus, Palette } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCanvasStore, type CanvasTool } from "../use-canvas-store";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import { DIAGRAM_TOOL, TOOL_GROUPS } from "../lib/tool-catalog";
import { CanvasSheet } from "./canvas-sheet";
import { DIAGRAM_SHAPE_KINDS } from "./objects/diagram-shape";
import { ImagePickerInput } from "./image-picker-input";
import { PAINT_COLORS, STICKY_COLORS, colorName, onColor } from "./property-sections/shared";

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
 * names them as the desktop rail does), the diagram shapes in place of the
 * rail's picker, "Keep tool selected", the Pen's colour and width, the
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
        {Object.entries(DIAGRAM_SHAPE_KINDS).map(([kind, def]) => {
          const Icon = def.icon;
          const on = tool === DIAGRAM_TOOL.id && pickedDiagramShape === kind;
          return (
            <button
              key={kind}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setPickedDiagramShape(kind);
                pick(DIAGRAM_TOOL.id);
              }}
              className={cn(TILE, on && TILE_ON)}
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className={TILE_NAME}>{def.label}</span>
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
 * after, and Keep tool selected (the Tools sheet's), for a run of them.
 * The board stays in use under it, so a colour picked, the next tap
 * places one.
 */
export function StickyPeekSheet() {
  const open = useBoardChromeStore((s) => s.sheet === "sticky");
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
 * The Pen's peek: a tap on the dock's Pen while it's armed, or the Tools
 * sheet's "Pen colour and width" (which arms it). Its colour and width,
 * kept as the Pen's own (lib/tool-styles, mirrored as the canvas store's
 * penColor and penWidth) for every stroke after. A peek leaves the board in use under it, so a
 * colour picked, the next stroke goes straight on.
 */
export function PenPeekSheet() {
  const open = useBoardChromeStore((s) => s.sheet === "pen");
  const closeSheet = useBoardChromeStore((s) => s.closeSheet);
  const penColor = useCanvasStore((s) => s.penColor);
  const penWidth = useCanvasStore((s) => s.penWidth);
  const setPenColor = useCanvasStore((s) => s.setPenColor);
  const setPenWidth = useCanvasStore((s) => s.setPenWidth);
  // A width off the four, from a stroke restyled on the bar (its widths
  // are the property bar's) or another device: shown pressed after them,
  // as a Custom, so the peek never says the next stroke is a width it isn't.
  const widths: readonly number[] = PEN_WIDTHS;
  const custom = widths.includes(penWidth) ? null : penWidth;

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
      <div role="group" aria-label="Pen colour" className="flex flex-wrap gap-1">
        {PAINT_COLORS.map((c) => (
          <PeekSwatch
            key={c}
            color={c}
            label={`Pen colour ${colorName(c)}`}
            on={penColor === c}
            onPick={() => setPenColor(c)}
          />
        ))}
      </div>
      <div role="group" aria-label="Pen width" className="mt-2 flex gap-1">
        {PEN_WIDTHS.map((w) => (
          <button
            key={w}
            type="button"
            aria-label={`Pen width ${w} px`}
            aria-pressed={penWidth === w}
            onClick={() => setPenWidth(w)}
            className={cn(
              "flex h-11 min-w-11 flex-1 items-center justify-center rounded-lg hover:bg-surface-deep",
              penWidth === w && "bg-accent/15 ring-1 ring-accent/50"
            )}
          >
            <span
              aria-hidden="true"
              className="block w-6 rounded-full bg-text"
              style={{ height: widthLine(w) }}
            />
          </button>
        ))}
        {custom !== null && (
          <button
            type="button"
            aria-label={`Pen width ${custom} px`}
            aria-pressed
            title="Custom"
            className="flex h-11 min-w-11 flex-1 items-center justify-center rounded-lg bg-accent/15 ring-1 ring-accent/50 hover:bg-surface-deep"
          >
            <span
              aria-hidden="true"
              className="block w-6 rounded-full bg-text"
              style={{ height: widthLine(custom) }}
            />
          </button>
        )}
      </div>
    </CanvasSheet>
  );
}
