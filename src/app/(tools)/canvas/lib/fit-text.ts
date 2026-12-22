"use client";

import { useMemo, useSyncExternalStore } from "react";
import { isRichHtml } from "./object-render-utils";
import { isBlankText } from "./fresh-edits";
import { cleanRichHtml } from "./rich-html";
import {
  STICKY_BRIEF_TEXT_PX,
  STICKY_FONT_FAMILY,
  STICKY_LINE_HEIGHT,
  STICKY_PADDING,
  stickyAutoFontSize,
  stickyFontSize,
  stickyTextTooSmall,
} from "./sticky-font";

/**
 * Text that fits its note.
 *
 * A sticky with no size of its own (Auto) sets its text at the size its
 * shorter side gives (lib/sticky-font), and a retro's long notes used to
 * run out of the bottom and over the next one. Now Auto steps the text
 * down until it fits, as far as FIT_TEXT_MIN; text that still doesn't fit
 * there, or that the user set a size for (S, M, L, XL, a custom one),
 * keeps its size and fades out at the foot of the note instead.
 *
 * The size is found by halving between the two, each try set in one
 * shared, hidden measuring box (the note's text width, its font and line
 * height), so a note costs one measure when its text fits at the auto
 * size, which most do, and about four when it doesn't. A note is measured
 * only when what it says or its box changes: its text, its width or
 * height, its size or its font, never its place, so a drag measures
 * nothing. Answers are kept per note shape and text, and measured again
 * once, when the page's fonts have loaded (`document.fonts.ready`), since
 * a fallback font sets text at another width.
 */

/** Auto never steps the text below this: smaller doesn't read. */
export const FIT_TEXT_MIN = 12;

/** What a note's text is set in. */
export interface FitBox {
  /** Its text: plain, or an editor's HTML. */
  content: string;
  /** The note's box, its padding included. */
  w: number;
  h: number;
  /** Padding on each side. */
  padding: number;
  /** The size it draws at when its text fits: the largest one tried. */
  base: number;
  /** Whether the text may go smaller to fit (Auto); a set size only fades. */
  shrink: boolean;
  fontFamily: string;
  lineHeight: number;
}

export interface FitResult {
  /** The size to draw the text at. */
  fontSize: number;
  /** Whether it still runs past the box at that size (fade the foot). */
  overflows: boolean;
}

/**
 * The largest whole size from `min` to `max` that `fits`, or null when
 * none does: `max` first (most text fits as it is), then by halving.
 * Assumes a size that fits means every smaller one does.
 */
export function largestFitting(
  min: number,
  max: number,
  fits: (size: number) => boolean
): number | null {
  if (fits(max)) return max;
  let lo = Math.ceil(min);
  let hi = Math.ceil(max) - 1;
  let best: number | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (fits(mid)) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

// ── The shared measuring box ────────────────────────────────────────────

const MEASURER_ATTR = "data-fit-text-measurer";
let measurer: HTMLDivElement | null = null;

/** The one hidden box every note's text is measured in; null without a DOM. */
function measuringBox(): HTMLDivElement | null {
  if (typeof document === "undefined" || !document.body) return null;
  if (measurer?.isConnected) return measurer;
  const el = document.createElement("div");
  el.setAttribute(MEASURER_ATTR, "");
  el.setAttribute("aria-hidden", "true");
  // Off the page and out of everyone's way: no pointer, no paint, and its
  // own layout, so a measure lays out only this box. Wraps as a note does.
  Object.assign(el.style, {
    position: "absolute",
    left: "-100000px",
    top: "0",
    visibility: "hidden",
    pointerEvents: "none",
    contain: "layout style",
    boxSizing: "content-box",
    padding: "0",
    margin: "0",
    border: "0",
    whiteSpace: "pre-wrap",
    wordWrap: "break-word",
  });
  document.body.appendChild(el);
  measurer = el;
  return el;
}

// ── Answers, kept ───────────────────────────────────────────────────────

const CACHE_MAX = 600;
/** Longer text is measured each time rather than held. */
const CACHE_MAX_CHARS = 20_000;
const answers = new Map<string, FitResult>();

const keyOf = (box: FitBox, fonts: number) =>
  [
    fonts,
    box.shrink ? 1 : 0,
    box.base,
    box.w,
    box.h,
    box.padding,
    box.lineHeight,
    box.fontFamily,
    box.content,
  ].join("\u0000");

function keep(key: string, result: FitResult) {
  answers.set(key, result);
  if (answers.size > CACHE_MAX) {
    const oldest = answers.keys().next().value;
    if (oldest !== undefined) answers.delete(oldest);
  }
}

// ── Fonts: measured again once they're in ──────────────────────────────

let fontsEpoch = 0;
const fontListeners = new Set<() => void>();
let watchingFonts = false;

function watchFonts() {
  if (watchingFonts || typeof document === "undefined") return;
  watchingFonts = true;
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!fonts || fonts.status === "loaded") return;
  void fonts.ready.then(() => {
    fontsEpoch += 1;
    answers.clear();
    fontListeners.forEach((listener) => listener());
  });
}

function subscribeFonts(listener: () => void) {
  watchFonts();
  fontListeners.add(listener);
  return () => {
    fontListeners.delete(listener);
  };
}
const readFontsEpoch = () => fontsEpoch;
const serverFontsEpoch = () => 0;

// ── Fitting ─────────────────────────────────────────────────────────────

/**
 * The size `box`'s text draws at, and whether it still overflows there.
 * Without a DOM (the server) it's the base size, as before. `fonts` is
 * the fonts' load count the answer is for (the current one).
 */
export function fitText(box: FitBox, fonts = fontsEpoch): FitResult {
  const asIs: FitResult = { fontSize: box.base, overflows: false };
  // The placeholder fits; nothing to measure.
  if (isBlankText(box.content)) return asIs;
  const key = keyOf(box, fonts);
  const held = answers.get(key);
  if (held) {
    answers.delete(key);
    answers.set(key, held);
    return held;
  }
  const el = measuringBox();
  if (!el) return asIs;
  // From the first measure, not only once a note subscribes: one taken
  // in a fallback font before the page's fonts load is then taken again.
  watchFonts();
  const room = Math.max(0, box.h - box.padding * 2);
  el.style.width = `${Math.max(0, box.w - box.padding * 2)}px`;
  el.style.fontFamily = box.fontFamily;
  el.style.lineHeight = String(box.lineHeight);
  // Lists and the rest take the room they do on the note.
  el.className = "wb-rich";
  if (isRichHtml(box.content)) el.innerHTML = cleanRichHtml(box.content);
  else el.textContent = box.content;
  // Half a pixel's grace for rounding: the note's padding takes it.
  const fits = (size: number) => {
    el.style.fontSize = `${size}px`;
    return el.scrollHeight <= room + 0.5;
  };
  let result: FitResult;
  if (!box.shrink || box.base <= FIT_TEXT_MIN) {
    result = { fontSize: box.base, overflows: !fits(box.base) };
  } else {
    const best = largestFitting(FIT_TEXT_MIN, box.base, fits);
    result =
      best === null
        ? { fontSize: FIT_TEXT_MIN, overflows: true }
        : { fontSize: best, overflows: false };
  }
  // Nothing of a note's text stays in the page.
  el.textContent = "";
  if (box.content.length <= CACHE_MAX_CHARS) keep(key, result);
  return result;
}

/**
 * `fitText`, for a component: measured only when the box or its text
 * changes (each field below; a note's place is none of them), and once
 * more when the fonts load. `enabled` false skips it (a note drawn at low
 * detail shows no text to fit).
 */
export function useFitText(box: FitBox, enabled = true): FitResult {
  const fonts = useSyncExternalStore(subscribeFonts, readFontsEpoch, serverFontsEpoch);
  const { content, w, h, padding, base, shrink, fontFamily, lineHeight } = box;
  return useMemo(
    () =>
      enabled
        ? fitText({ content, w, h, padding, base, shrink, fontFamily, lineHeight }, fonts)
        : { fontSize: base, overflows: false },
    [enabled, fonts, content, w, h, padding, base, shrink, fontFamily, lineHeight]
  );
}

/**
 * How tall `text` stands, wrapped to `width`: what a box that grows with
 * its words needs. 0 without a page to measure in.
 */
export function textHeight(
  text: string,
  style: {
    width: number;
    fontSize: number;
    fontWeight: number;
    fontFamily: string;
    lineHeight: number;
  }
): number {
  const el = measuringBox();
  if (!el) return 0;
  el.style.width = `${Math.max(0, style.width)}px`;
  el.style.fontFamily = style.fontFamily;
  el.style.fontSize = `${style.fontSize}px`;
  el.style.fontWeight = String(style.fontWeight);
  el.style.lineHeight = String(style.lineHeight);
  el.textContent = text;
  const height = el.scrollHeight;
  el.textContent = "";
  // The notes measured here set no weight of their own.
  el.style.fontWeight = "";
  return height;
}

// ── Stickies ────────────────────────────────────────────────────────────

type StickyText = {
  /** The note's id, when it has one: its drawn size is kept by it. */
  id?: string;
  content: string;
  w: number;
  h: number;
  fontSize?: number;
  fontFamily?: string;
};

/** A sticky's text box: Auto (no size of its own) shrinks to fit, a set size only fades. */
export function stickyFitBox(o: StickyText, auto = o.fontSize === undefined): FitBox {
  return {
    content: o.content,
    w: o.w,
    h: o.h,
    padding: STICKY_PADDING,
    base: auto ? stickyAutoFontSize(o.w, o.h) : stickyFontSize(o),
    shrink: auto,
    fontFamily: o.fontFamily ?? STICKY_FONT_FAMILY,
    lineHeight: STICKY_LINE_HEIGHT,
  };
}

/**
 * The size a sticky's text is drawn at, the fit included (the property
 * bar's Size reads it, so it marks what the note shows). `auto` asks what
 * Auto would draw it at, whatever size it has now.
 */
export function stickyDrawnFontSize(o: StickyText, auto = o.fontSize === undefined): number {
  if (auto !== (o.fontSize === undefined)) return fitText(stickyFitBox(o, auto)).fontSize;
  // No page to measure in (the server): the base size, and nothing kept
  // in a module that outlives the request.
  if (typeof document === "undefined") return fitText(stickyFitBox(o, auto)).fontSize;
  const key = typeof o.id === "string" ? o.id : o;
  const held = drawnSizes.get(key);
  if (
    held &&
    held.fonts === fontsEpoch &&
    held.content === o.content &&
    held.w === o.w &&
    held.h === o.h &&
    held.fontSize === o.fontSize &&
    held.fontFamily === o.fontFamily
  ) {
    return held.size;
  }
  const size = fitText(stickyFitBox(o, auto)).fontSize;
  drawnSizes.delete(key);
  drawnSizes.set(key, {
    fonts: fontsEpoch,
    content: o.content,
    w: o.w,
    h: o.h,
    fontSize: o.fontSize,
    fontFamily: o.fontFamily,
    size,
  });
  if (drawnSizes.size > DRAWN_SIZES_MAX) {
    const oldest = drawnSizes.keys().next().value;
    if (oldest !== undefined) drawnSizes.delete(oldest);
  }
  return size;
}

/**
 * Each note's drawn size, kept by its id with what it was worked out
 * from (its text, box, size and font, and the fonts' load count), so a
 * change to any of those measures it again and nothing else does: low
 * detail asks for every visible note on every frame of a pan, a zoom or
 * a drag (a note dragged is a new object each frame, its text and box
 * the same), and the answers above hold no long text and only so many
 * notes, so a note past either would be measured again each frame. Held
 * here it is measured once per text and box, its length whatever it is.
 */
const DRAWN_SIZES_MAX = 4000;
let drawnSizes = new Map<string | object, StickyText & { fonts: number; size: number }>();

/**
 * Whether sticky `o`'s text, as drawn, is under STICKY_BRIEF_TEXT_PX on
 * screen at `zoom` (low detail: lib/sticky-font). Its own or Auto's size
 * answers first; an Auto note big enough to pass that may still draw its
 * long text far smaller to fit, so that note is fitted and its fitted
 * size decides. The fit is kept: a note drawn in full uses the same one.
 */
export function stickyDrawnTextTooSmall(o: StickyText, zoom: number): boolean {
  if (stickyTextTooSmall(o, zoom)) return true;
  return o.fontSize === undefined && stickyDrawnFontSize(o) * zoom < STICKY_BRIEF_TEXT_PX;
}

/** Forget every answer and the measuring box (tests). */
export function resetFitTextForTest() {
  answers.clear();
  drawnSizes = new Map();
  measurer?.remove();
  measurer = null;
  watchingFonts = false;
  fontsEpoch = 0;
  fontListeners.clear();
}
