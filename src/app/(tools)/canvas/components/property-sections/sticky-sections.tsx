"use client";

/**
 * A sticky's colour and its text colour ("A"). On the bar each is one
 * chip that opens a popover of swatches; in the phone's Style sheet the
 * swatches show in place, under their heading.
 *
 * A sticky is offered only the six pastels (shapes keep the saturated
 * colours). A note in any other colour, picked before the palette was
 * pastels only, shows a pressed Custom swatch, so the bar never says a
 * note is a colour it isn't. Text colours are only the inks that read on
 * every selected note (4.5:1, lib/whiteboard/color-contrast), after Auto: no colour
 * of its own, the note's default ink.
 */

import { useState, type CSSProperties } from "react";
import type { WhiteboardSticky } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { readableOnAll } from "@/lib/whiteboard/color-contrast";
import {
  AUTO_STICKY_INK,
  STICKY_COLORS,
  STICKY_INKS,
  Swatch,
  SwatchGroup,
  colorName,
  patchAll,
  sharedValue,
  type SectionProps,
} from "./shared";
import { BarPopover, ChipButton, ToggleButton, useBarLayout } from "./primitives";
import { rememberStylePick } from "../../hooks/use-style-patch";
import { NOTE_DOT } from "../ink-swatches";

/** The colour every one of `stickies` has (lower case), or null when they
 * differ. One that came without a colour (the validator lets it by) has none. */
function sharedColor(stickies: readonly WhiteboardSticky[]): string | null {
  return sharedValue(stickies, (o) => (o.color as string | undefined)?.toLowerCase() || undefined);
}

/** A dot's fill: the one colour, or a split of up to four for a mix. */
function dotBackground(colors: readonly string[]): string {
  const distinct = Array.from(new Set(colors)).slice(0, 4);
  if (distinct.length <= 1) return distinct[0] ?? "transparent";
  const step = 100 / distinct.length;
  const stops = distinct.map((c, i) => `${c} ${i * step}% ${(i + 1) * step}%`).join(", ");
  return `conic-gradient(${stops})`;
}

/** The pastels, then a pressed Custom swatch for a colour off the palette. */
function StickyColorSwatches({
  stickies,
  onPick,
}: {
  stickies: readonly WhiteboardSticky[];
  onPick: (color: string) => void;
}) {
  const current = sharedColor(stickies);
  const custom = current !== null && !STICKY_COLORS.includes(current) ? current : null;
  return (
    <SwatchGroup label="Sticky colour">
      {STICKY_COLORS.map((c) => (
        <Swatch
          key={c}
          label={`Sticky colour ${colorName(c)}`}
          title={`Sticky colour: ${colorName(c)}`}
          color={c}
          note
          pressed={current === c}
          onClick={() => onPick(c)}
        />
      ))}
      {custom && (
        <Swatch
          label="Sticky colour Custom"
          title={`Custom: ${colorName(custom)}`}
          color={custom}
          note
          pressed
          onClick={() => onPick(custom)}
        />
      )}
    </SwatchGroup>
  );
}

/** A sticky's colour: a chip on the bar, the swatches in the sheet. */
export function StickyColorSection({ sel, onPatch }: SectionProps) {
  const { stickies } = sel;
  const [open, setOpen] = useState(false);
  const sheet = useBarLayout() === "sheet";
  const current = sharedColor(stickies);
  const pick = (c: string) => {
    const patch = { color: c } as Partial<WhiteboardSticky>;
    if (c !== current) patchAll(onPatch, stickies, patch);
    // The colour they have already: nothing to patch (no undo step), but
    // picked, it's still the next sticky's ("make mine like this one"),
    // as any pick is (use-style-patch). Only a pastel: a new sticky is
    // only ever offered those.
    else if (STICKY_COLORS.includes(c)) {
      rememberStylePick(
        sel.all,
        stickies.map((o) => ({ id: o.id, patch }))
      );
    }
    setOpen(false);
  };
  if (sheet) return <StickyColorSwatches stickies={stickies} onPick={pick} />;
  const name =
    current === null
      ? stickies.some((o) => o.color)
        ? "Mixed"
        : "None"
      : STICKY_COLORS.includes(current)
        ? colorName(current)
        : "Custom";
  return (
    <BarPopover
      label="Sticky colour"
      open={open}
      onOpenChange={setOpen}
      data-testid="sticky-colour-popover"
      trigger={
        <ChipButton label={`Sticky colour: ${name}`}>
          <span
            aria-hidden="true"
            data-swatch-dot=""
            className={cn("h-4 w-4 border border-text/60", NOTE_DOT)}
            style={{ background: dotBackground(stickies.map((o) => o.color || "transparent")) }}
          />
        </ChipButton>
      }
    >
      <StickyColorSwatches stickies={stickies} onPick={pick} />
    </BarPopover>
  );
}

/** "auto" when every sticky has no text colour of its own, else the shared colour. */
function sharedInk(stickies: readonly WhiteboardSticky[]): string | null {
  return sharedValue(stickies, (o) => o.textColor?.toLowerCase() ?? "auto");
}

/** The inks that read on each of `stickies` that has a colour (lib/whiteboard/color-contrast). */
export function readableInks(stickies: readonly WhiteboardSticky[]): string[] {
  const fills = stickies.map((o) => o.color).filter(Boolean);
  return STICKY_INKS.filter((ink) => readableOnAll(ink, fills));
}

/** Auto, the readable inks, then a pressed Custom swatch for any other ink. */
function StickyInkSwatches({
  stickies,
  onPick,
}: {
  stickies: readonly WhiteboardSticky[];
  /** A colour, or undefined for Auto. */
  onPick: (ink: string | undefined) => void;
}) {
  const current = sharedInk(stickies);
  const inks = readableInks(stickies);
  const custom = current !== null && current !== "auto" && !inks.includes(current) ? current : null;
  return (
    <SwatchGroup label="Text colour">
      <ToggleButton
        label="Text colour Auto"
        title="Auto: the note's own ink"
        pressed={current === "auto"}
        onClick={() => onPick(undefined)}
        className="rounded-full"
      >
        Auto
      </ToggleButton>
      {inks.map((c) => (
        <Swatch
          key={c}
          label={`Text colour ${colorName(c)}`}
          title={`Text colour: ${colorName(c)}`}
          color={c}
          pressed={current === c}
          onClick={() => onPick(c)}
        />
      ))}
      {custom && (
        <Swatch
          label="Text colour Custom"
          title={`Custom: ${colorName(custom)}`}
          color={custom}
          pressed
          onClick={() => onPick(custom)}
        />
      )}
    </SwatchGroup>
  );
}

/**
 * A sticky's text colour: the "A" chip on the bar, drawn in the ink on the
 * note's colour (a preview, readable on the dark bar), or the swatches in
 * the sheet. It replaces a row of nine unlabelled colours that read as a
 * second fill palette, two of them unreadable on a pastel note.
 */
export function StickyInkSection({ sel, onPatch }: SectionProps) {
  const { stickies } = sel;
  const [open, setOpen] = useState(false);
  const sheet = useBarLayout() === "sheet";
  const current = sharedInk(stickies);
  const pick = (ink: string | undefined) => {
    if ((ink ?? "auto") !== current)
      patchAll(onPatch, stickies, { textColor: ink } as Partial<WhiteboardSticky>);
    setOpen(false);
  };
  if (sheet) return <StickyInkSwatches stickies={stickies} onPick={pick} />;
  const name =
    current === null
      ? "Mixed"
      : current === "auto"
        ? "Auto"
        : STICKY_INKS.includes(current)
          ? colorName(current)
          : "Custom";
  const first = stickies[0];
  const preview: CSSProperties = {
    background: first?.color,
    color: current === null ? AUTO_STICKY_INK : (first?.textColor ?? AUTO_STICKY_INK),
  };
  return (
    <BarPopover
      label="Text colour"
      open={open}
      onOpenChange={setOpen}
      data-testid="sticky-ink-popover"
      trigger={
        <ChipButton label={`Text colour: ${name}`}>
          <span
            aria-hidden="true"
            className={cn(
              "flex h-4 w-4 items-center justify-center rounded-sm border border-black/20 font-serif text-xs font-bold leading-none"
            )}
            style={preview}
          >
            A
          </span>
        </ChipButton>
      }
    >
      <StickyInkSwatches stickies={stickies} onPick={pick} />
    </BarPopover>
  );
}
