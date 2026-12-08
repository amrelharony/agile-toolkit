"use client";

/**
 * Text controls: text colour, a sticky's text colour, font size, font
 * family, and a text's bold and alignment. Each renders nothing when the
 * selection has nothing it edits.
 */

import { Bold, AlignLeft, AlignCenter, AlignRight } from "lucide-react";
import type {
  WhiteboardObject,
  WhiteboardSticky,
  WhiteboardText,
} from "@/lib/stores/workspace-types";
import {
  FONT_FAMILIES,
  FONT_SIZES,
  PAINT_COLORS,
  TOUCH,
  PaletteRow,
  SectionDivider,
  patchAll,
  sharedValue,
  type SectionProps,
} from "./shared";

/** A text object's colour. */
export function TextColorSection({ sel, onPatch }: SectionProps) {
  const { texts } = sel;
  if (texts.length === 0) return null;
  return (
    <PaletteRow
      label="Color"
      colors={PAINT_COLORS}
      current={sharedValue(texts, (o) => o.color)}
      onPick={(c) => patchAll(onPatch, texts, { color: c } as Partial<WhiteboardText>)}
    />
  );
}

/** The text colour on a sticky. */
export function StickyTextColorSection({ sel, onPatch }: SectionProps) {
  const { stickies } = sel;
  if (stickies.length === 0) return null;
  return (
    <PaletteRow
      label="Text"
      colors={PAINT_COLORS}
      current={sharedValue(stickies, (o) => o.textColor)}
      onPick={(c) => patchAll(onPatch, stickies, { textColor: c } as Partial<WhiteboardSticky>)}
    />
  );
}

/** Font size — tighter button rhythm. Each size compares to the current
 * selected fontSize: active size gets the accent pill, others stay sub.
 * Without the active indicator, the previous 7 plain numbers looked like
 * decoration rather than a state picker. */
export function FontSizeSection({ sel, onPatch }: SectionProps) {
  const { stickies, texts } = sel;
  if (stickies.length === 0 && texts.length === 0) return null;
  return (
    <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="Font size">
      {FONT_SIZES.map((s) => {
        const activeSticky = stickies.length > 0 && stickies.every((o) => (o.fontSize ?? 16) === s);
        const activeText = texts.length > 0 && texts.every((o) => o.fontSize === s);
        const active = activeSticky || activeText;
        return (
          <button
            key={s}
            type="button"
            aria-label={`Font size ${s}`}
            aria-pressed={active}
            title={`${s}px`}
            onClick={() => {
              if (stickies.length > 0)
                patchAll(onPatch, stickies, { fontSize: s } as Partial<WhiteboardSticky>);
              if (texts.length > 0)
                patchAll(onPatch, texts, { fontSize: s } as Partial<WhiteboardText>);
            }}
            className={`${TOUCH} min-w-[22px] h-6 px-1 rounded text-xs font-mono transition-colors ${
              active ? "bg-accent/20 text-accent" : "text-sub hover:text-text hover:bg-surface-deep"
            }`}
          >
            {s}
          </button>
        );
      })}
      <SectionDivider />
    </div>
  );
}

/** Font family — same active-pill treatment for consistency. */
export function FontFamilySection({ sel, onPatch }: SectionProps) {
  const { stickies, texts } = sel;
  if (stickies.length === 0 && texts.length === 0) return null;
  return (
    <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="Font family">
      {FONT_FAMILIES.map((f) => {
        const activeSticky =
          stickies.length > 0 && stickies.every((o) => (o.fontFamily ?? undefined) === f.value);
        const activeText =
          texts.length > 0 && texts.every((o) => (o.fontFamily ?? undefined) === f.value);
        const active = activeSticky || activeText;
        return (
          <button
            key={f.label}
            type="button"
            aria-label={`Font ${f.label}`}
            aria-pressed={active}
            title={f.label}
            onClick={() => {
              if (stickies.length > 0)
                patchAll(onPatch, stickies, { fontFamily: f.value } as Partial<WhiteboardSticky>);
              if (texts.length > 0)
                patchAll(onPatch, texts, { fontFamily: f.value } as Partial<WhiteboardText>);
            }}
            className={`${TOUCH} h-6 px-1.5 rounded text-xs transition-colors ${
              active ? "bg-accent/20 text-accent" : "text-sub hover:text-text hover:bg-surface-deep"
            }`}
            style={{ fontFamily: f.value }}
          >
            {f.label}
          </button>
        );
      })}
      <SectionDivider />
    </div>
  );
}

/** Text bold + alignment. */
export function TextStyleSection({ sel, onPatch }: SectionProps) {
  const { texts } = sel;
  if (texts.length === 0) return null;
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label="Text style">
      <button
        type="button"
        aria-label="Bold"
        aria-pressed={texts.every((t) => (t.fontWeight ?? 400) >= 600)}
        title="Bold"
        onClick={() => {
          // Per-text toggle so mixed bold/regular selections flip
          // each independently rather than homogenising.
          onPatch(
            texts.map((t) => ({
              id: t.id,
              patch: {
                fontWeight: (t.fontWeight ?? 400) >= 600 ? 400 : 700,
              } as Partial<WhiteboardObject>,
            }))
          );
        }}
        className={`${TOUCH} w-6 h-6 rounded flex items-center justify-center shrink-0 text-sub hover:text-text hover:bg-surface-deep transition-colors`}
      >
        <Bold className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Align left"
        aria-pressed={texts.every((t) => (t.align ?? "left") === "left")}
        title="Align left"
        onClick={() => patchAll(onPatch, texts, { align: "left" } as Partial<WhiteboardText>)}
        className={`${TOUCH} w-6 h-6 rounded flex items-center justify-center shrink-0 text-sub hover:text-text hover:bg-surface-deep transition-colors`}
      >
        <AlignLeft className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Align center"
        aria-pressed={texts.every((t) => (t.align ?? "left") === "center")}
        title="Align center"
        onClick={() => patchAll(onPatch, texts, { align: "center" } as Partial<WhiteboardText>)}
        className={`${TOUCH} w-6 h-6 rounded flex items-center justify-center shrink-0 text-sub hover:text-text hover:bg-surface-deep transition-colors`}
      >
        <AlignCenter className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Align right"
        aria-pressed={texts.every((t) => (t.align ?? "left") === "right")}
        title="Align right"
        onClick={() => patchAll(onPatch, texts, { align: "right" } as Partial<WhiteboardText>)}
        className={`${TOUCH} w-6 h-6 rounded flex items-center justify-center shrink-0 text-sub hover:text-text hover:bg-surface-deep transition-colors`}
      >
        <AlignRight className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
