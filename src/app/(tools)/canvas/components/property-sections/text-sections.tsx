"use client";

/**
 * Text controls: a text's look by name (Title to Small print), its colour,
 * the text size of stickies and texts
 * (Auto, S, M, L, XL and a custom size), font family, and a text's bold
 * and alignment. Which of them a selection gets is the registry's call
 * (index.tsx); each draws only its controls, never a divider.
 */

import { useEffect, useRef, useState } from "react";
import {
  ALargeSmall,
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Minus,
  Plus,
} from "lucide-react";
import {
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import { cn } from "@/lib/utils";
import { textSide } from "@/lib/whiteboard/text-side";
import type {
  WhiteboardObject,
  WhiteboardSticky,
  WhiteboardText,
} from "@/lib/stores/workspace-types";
import { useBoardPaper } from "../../hooks/use-board-paper";
import { stickyDrawnFontSize } from "../../lib/fit-text";
import { TEXT_PRESETS, presetOf } from "../../lib/text-presets";
import {
  FONT_FAMILIES,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  FONT_SIZE_STEPS,
  PAINT_COLORS,
  PaletteRow,
  clampFontSize,
  fontFamilyId,
  inksOn,
  nextFontSize,
  patchAll,
  sharedValue,
  useFieldKey,
  type FontFamilyId,
  type FontSizeStepId,
  type SectionProps,
} from "./shared";
import {
  BarPopover,
  ChipButton,
  IDLE,
  Segmented,
  ToggleButton,
  controlBox,
  useBarLayout,
  type SegmentedOption,
} from "./primitives";

/** A text object's colour: an "A" in it that opens the palette (the phone's sheet lays it out). */
export function TextColorSection({ sel, onPatch }: SectionProps) {
  const { texts } = sel;
  const [open, setOpen] = useState(false);
  const sheet = useBarLayout() === "sheet";
  const paper = useBoardPaper();
  const current = sharedValue(texts, (o) => o.color);
  const row = (
    <PaletteRow
      label="Color"
      ink
      colors={PAINT_COLORS}
      current={current}
      onPick={(c) => {
        if (c !== current) patchAll(onPatch, texts, { color: c } as Partial<WhiteboardText>);
        setOpen(false);
      }}
    />
  );
  if (sheet) return row;
  // Beside a sticky's own text colour, this one says whose it is.
  const name = sel.stickies.length > 0 ? "Text box colour" : "Text colour";
  const ink = inksOn(paper, [current ?? texts[0]?.color ?? PAINT_COLORS[0]])[0];
  return (
    <BarPopover
      label={name}
      open={open}
      onOpenChange={setOpen}
      trigger={
        <ChipButton label={`${name}: ${current === null ? "Mixed" : ink.name}`}>
          <span aria-hidden="true" className="flex flex-col items-center gap-px">
            <span className="font-serif text-sm font-bold leading-none">A</span>
            <span className="h-1 w-4 rounded-sm" style={{ background: ink.shown }} />
          </span>
        </ChipButton>
      }
    >
      {row}
    </BarPopover>
  );
}

const MENU_ROW =
  "flex w-full items-center justify-between gap-6 rounded px-2 py-1.5 text-left text-text transition-colors hover:bg-surface-deep pointer-coarse:min-h-11";

/**
 * A text's look by name: Title, Heading, Subheading, Body or Small print,
 * a size and a weight in one pick, each row set in its own look. Under
 * them, whether the box is as wide as its text (lib/text-width).
 */
export function TextPresetSection({ sel, onPatch }: SectionProps) {
  const { texts } = sel;
  const [open, setOpen] = useState(false);
  const current = sharedValue(texts, (t) => presetOf(t)?.id ?? "none");
  const shown = TEXT_PRESETS.find((p) => p.id === current)?.name ?? "Text";
  const fits = texts.every((t) => t.autoWidth);
  return (
    <BarPopover
      label="Heading or body"
      open={open}
      onOpenChange={setOpen}
      trigger={
        <ChipButton label={`${shown}: heading or body`} title="Heading or body">
          <span className="whitespace-nowrap">{shown}</span>
        </ChipButton>
      }
      className="p-1"
    >
      <div role="group" aria-label="Look" className="flex flex-col">
        {TEXT_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={p.id === current}
            onClick={() => {
              patchAll(onPatch, texts, {
                fontSize: p.fontSize,
                fontWeight: p.fontWeight,
              } as Partial<WhiteboardText>);
              setOpen(false);
            }}
            className={MENU_ROW}
          >
            <span
              style={{
                fontSize: Math.min(24, Math.max(12, Math.round(p.fontSize * 0.7))),
                fontWeight: p.fontWeight,
                lineHeight: 1.3,
              }}
            >
              {p.name}
            </span>
            {p.id === current && <Check className="h-4 w-4 text-accent" aria-hidden="true" />}
          </button>
        ))}
      </div>
      <div aria-hidden="true" className="mx-1 my-1 h-px bg-border" />
      <button
        type="button"
        aria-pressed={fits}
        title="Off: the text wraps in the width the box has"
        onClick={() =>
          patchAll(onPatch, texts, {
            autoWidth: fits ? undefined : true,
          } as Partial<WhiteboardText>)
        }
        className={cn(MENU_ROW, "text-sm")}
      >
        Width fits the text
        {fits && <Check className="h-4 w-4 text-accent" aria-hidden="true" />}
      </button>
    </BarPopover>
  );
}

type SizeValue = "auto" | FontSizeStepId;

/** The size a sticky or a text draws its text at (a sticky's long text fit: lib/fit-text). */
function drawnFontSize(o: WhiteboardSticky | WhiteboardText): number {
  return o.type === "sticky" ? stickyDrawnFontSize(o) : o.fontSize;
}

/** What the size control shows for a selection of stickies and texts. */
export function readTextSize(targets: readonly (WhiteboardSticky | WhiteboardText)[]): {
  /** The segment to mark: Auto, a named step, or none. */
  value: SizeValue | null;
  /** A size off the steps that every target has ("Custom 16"), or null. */
  custom: number | null;
  /** The size every target draws at, or null when they differ. */
  drawn: number | null;
} {
  // "auto" for a sticky with no size of its own: it fits the note.
  const shared = sharedValue(targets, (o) =>
    o.fontSize === undefined ? "auto" : String(o.fontSize)
  );
  const step = FONT_SIZE_STEPS.find((s) => String(s.px) === shared);
  const drawn = sharedValue(targets, (o) => String(drawnFontSize(o)));
  return {
    value: shared === "auto" ? "auto" : step ? step.id : null,
    custom: shared !== null && shared !== "auto" && !step ? Number(shared) : null,
    drawn: drawn === null ? null : Number(drawn),
  };
}

/**
 * Text size: Auto, S, M, L and XL, then a custom size. Auto (stickies only:
 * a text's size is required) clears `fontSize`, so the note scales its
 * text again, and is marked whenever a sticky has no size of its own; its
 * tooltip says what that draws at (lib/sticky-font), long text's smaller
 * size to fit included (lib/fit-text). A size off the steps shows as
 * "Custom n" on the stepper, which reaches 10 to 96 px.
 */
export function SizeSection({ sel, onPatch }: SectionProps) {
  const { stickies, texts } = sel;
  const targets = [...stickies, ...texts];
  const { value, custom, drawn } = readTextSize(targets);
  const fieldKey = useFieldKey(targets);
  const autos = stickies.map((o) => stickyDrawnFontSize(o, true));
  const lo = Math.min(...autos);
  const hi = Math.max(...autos);
  const options: SegmentedOption<SizeValue>[] = FONT_SIZE_STEPS.map((s) => ({
    value: s.id,
    // Named from what it shows (WCAG 2.5.3), so "tap XL" finds it:
    // "Small" for S, "XL, extra large" for XL.
    name: s.name.startsWith(s.id) ? s.name : `${s.id}, ${s.name.toLowerCase()}`,
    title: `${s.name} · ${s.px} px`,
    label: s.id,
  }));
  if (texts.length === 0) {
    options.unshift({
      value: "auto",
      name: "Auto",
      title: lo === hi ? `Auto · ${lo} px` : `Auto · ${lo}–${hi} px`,
      label: "Auto",
    });
  }
  const sheet = useBarLayout() === "sheet";
  return (
    <div className={cn("flex items-center", sheet ? "flex-wrap gap-1" : "shrink-0 gap-0.5")}>
      <Segmented
        label="Font size"
        options={options}
        value={value}
        onChange={(v) => {
          if (v === "auto") {
            patchAll(onPatch, stickies, { fontSize: undefined });
            return;
          }
          const px = FONT_SIZE_STEPS.find((s) => s.id === v)?.px;
          if (px !== undefined) patchAll(onPatch, targets, { fontSize: px });
        }}
        className="font-mono"
      />
      <SizeStepper
        key={fieldKey}
        custom={custom}
        drawn={drawn}
        sizes={targets.map(drawnFontSize)}
        onSize={(px) => patchAll(onPatch, targets, { fontSize: px })}
        onStep={(dir) => stepEach(onPatch, targets, dir)}
      />
    </div>
  );
}

/**
 * Each of `targets` one rung up (1) or down (-1) the ladder from the size
 * it draws at, as one undo step: a mix of sizes keeps its spread rather
 * than all jumping to an end of the range. One already at that end (or
 * past it, from before the range) is left as it is.
 */
function stepEach(
  onPatch: SectionProps["onPatch"],
  targets: readonly (WhiteboardSticky | WhiteboardText)[],
  dir: 1 | -1
): void {
  const updates = targets.flatMap((o) => {
    const from = drawnFontSize(o);
    const next = clampFontSize(nextFontSize(from, dir));
    if (dir > 0 ? next <= from : next >= from) return [];
    return [{ id: o.id, patch: { fontSize: next } as Partial<WhiteboardObject> }];
  });
  if (updates.length > 0) onPatch(updates);
}

/**
 * The custom size: a chip that reads "Custom n" when the size is off the
 * steps, opening a − / field / + stepper. The buttons go up and down the
 * ladder of usual sizes (shared FONT_SIZE_LADDER), each object from its
 * own size when they differ (the field then says "Mixed"); the field
 * takes any whole size from 10 to 96 px for them all, set on Enter or as
 * focus leaves it, and left as it was on Escape.
 */
function SizeStepper({
  custom,
  drawn,
  sizes,
  onSize,
  onStep,
}: {
  custom: number | null;
  /** The size the selection draws at, or null when it differs. */
  drawn: number | null;
  /** The size each object draws at. */
  sizes: readonly number[];
  onSize: (px: number) => void;
  /** Every object a rung up or down from its own size. */
  onStep: (dir: 1 | -1) => void;
}) {
  const [open, setOpen] = useState(false);
  const shown = drawn === null ? "" : String(drawn);
  const [draft, setDraft] = useTypedDraft(shown);
  const cancelledRef = useRef(false);
  const layout = useBarLayout();
  useEffect(() => {
    if (!open) return;
    // An Escape with focus off the field (on − or +) leaves no blur to clear it.
    cancelledRef.current = false;
    // Nor does one in it take back what was typed: it opens on the size there is.
    setDraft(shown);
    // As it opens only: a size set elsewhere meanwhile is the draft's to follow.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (px: number) => {
    const next = clampFontSize(px);
    setDraft(String(next));
    if (next !== drawn) onSize(next);
  };
  const commitDraft = () => {
    const n = Number(draft);
    if (draft.trim() !== "" && Number.isFinite(n)) set(n);
  };
  // One size: the field shows where it went. A mix steps each its own way.
  const step = (dir: 1 | -1) => {
    if (drawn !== null) set(nextFontSize(drawn, dir));
    else onStep(dir);
  };
  const smallest = Math.min(...sizes);
  const largest = Math.max(...sizes);
  const stepButton = cn(
    controlBox(layout),
    "flex items-center justify-center rounded transition-colors disabled:opacity-40",
    IDLE
  );
  return (
    <BarPopover
      label="Custom size"
      open={open}
      onOpenChange={setOpen}
      initialFocus={(root) => root?.querySelector("input") ?? null}
      onEscape={() => {
        cancelledRef.current = true;
      }}
      trigger={
        <ChipButton
          // Its name starts with what it shows ("Custom 16").
          label={custom !== null ? `Custom ${custom} px` : "Custom size"}
          title={custom !== null ? `Custom size · ${custom} px` : "Custom size (10–96 px)"}
          pressed={custom !== null}
          chevron={false}
        >
          {custom !== null ? (
            <span className="whitespace-nowrap font-mono">Custom {custom}</span>
          ) : (
            <ALargeSmall className="h-4 w-4" aria-hidden="true" />
          )}
        </ChipButton>
      }
    >
      <div role="group" aria-label="Custom size" className="flex items-center gap-1">
        <button
          type="button"
          aria-label="Smaller"
          title="Smaller"
          disabled={largest <= FONT_SIZE_MIN}
          onClick={() => step(-1)}
          className={stepButton}
        >
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <input
          type="number"
          inputMode="numeric"
          min={FONT_SIZE_MIN}
          max={FONT_SIZE_MAX}
          step={1}
          aria-label="Font size in px"
          placeholder={drawn === null ? "Mixed" : undefined}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            commitDraft();
          }}
          onBlur={() => {
            if (cancelledRef.current) cancelledRef.current = false;
            else commitDraft();
          }}
          className="w-14 rounded border border-border bg-surface-deep px-1.5 py-1 text-center text-xs text-text focus:border-accent focus:outline-none"
        />
        <span className="text-xs text-sub">px</span>
        <button
          type="button"
          aria-label="Larger"
          title="Larger"
          disabled={smallest >= FONT_SIZE_MAX}
          onClick={() => step(1)}
          className={stepButton}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </BarPopover>
  );
}

const FONT_OPTIONS: readonly SegmentedOption<FontFamilyId>[] = FONT_FAMILIES.map((f) => ({
  value: f.id,
  name: `Font ${f.label}`,
  title: f.label,
  label: f.label,
  style: { fontFamily: f.value },
}));

/** The font every sticky and text shares, or null when they differ. */
function readFont(sel: SectionProps["sel"]): FontFamilyId | null {
  const id = sharedValue([...sel.stickies, ...sel.texts], (o) => fontFamilyId(o.fontFamily));
  return id === null || id === "other" ? null : (id as FontFamilyId);
}

function setFont(sel: SectionProps["sel"], onPatch: SectionProps["onPatch"], id: string) {
  const f = FONT_FAMILIES.find((x) => x.id === id);
  if (!f) return;
  patchAll(onPatch, [...sel.stickies, ...sel.texts], {
    fontFamily: f.value,
  } as Partial<WhiteboardObject>);
}

/** Font family: Sans, Serif or Mono, each shown in its own face. */
export function FontFamilySection({ sel, onPatch }: SectionProps) {
  return (
    <Segmented
      label="Font family"
      options={FONT_OPTIONS}
      value={readFont(sel)}
      onChange={(id) => setFont(sel, onPatch, id)}
    />
  );
}

/** Font family as the ⋯ menu's rows, for a sticky's compact bar. */
export function FontMenuRows({ sel, onPatch }: SectionProps) {
  const current = readFont(sel);
  return (
    <>
      <DropdownMenuLabel className="text-xs font-semibold uppercase tracking-wider text-sub">
        Font
      </DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={current ?? ""}
        onValueChange={(id) => {
          if (id !== current) setFont(sel, onPatch, id);
        }}
      >
        {FONT_FAMILIES.map((f) => (
          <DropdownMenuRadioItem key={f.id} value={f.id} style={{ fontFamily: f.value }}>
            {f.label}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </>
  );
}

const ALIGN_OPTIONS: readonly SegmentedOption<"left" | "center" | "right">[] = [
  {
    value: "left",
    name: "Align left",
    label: <AlignLeft className="w-3.5 h-3.5" aria-hidden="true" />,
  },
  {
    value: "center",
    name: "Align center",
    label: <AlignCenter className="w-3.5 h-3.5" aria-hidden="true" />,
  },
  {
    value: "right",
    name: "Align right",
    label: <AlignRight className="w-3.5 h-3.5" aria-hidden="true" />,
  },
];

/** Text bold + alignment. */
export function TextStyleSection({ sel, onPatch }: SectionProps) {
  const { texts } = sel;
  const sheet = useBarLayout() === "sheet";
  const align = sharedValue(texts, (t) => t.align ?? textSide(t.content)) as
    | "left"
    | "center"
    | "right"
    | null;
  return (
    <div
      className={sheet ? "flex flex-wrap items-center gap-1" : "flex shrink-0 items-center gap-0.5"}
      role="group"
      aria-label="Text style"
    >
      <ToggleButton
        label="Bold"
        pressed={texts.every((t) => (t.fontWeight ?? 400) >= 600)}
        onClick={() =>
          // Per-text toggle so mixed bold/regular selections flip
          // each independently rather than homogenising.
          onPatch(
            texts.map((t) => ({
              id: t.id,
              patch: {
                fontWeight: (t.fontWeight ?? 400) >= 600 ? 400 : 700,
              } as Partial<WhiteboardObject>,
            }))
          )
        }
      >
        <Bold className="w-3.5 h-3.5" aria-hidden="true" />
      </ToggleButton>
      <Segmented
        label="Text align"
        options={ALIGN_OPTIONS}
        value={align}
        onChange={(a) => patchAll(onPatch, texts, { align: a } as Partial<WhiteboardText>)}
      />
    </div>
  );
}
