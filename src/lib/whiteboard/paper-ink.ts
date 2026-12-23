/**
 * The board's ink on light paper.
 *
 * Boards are made on dark paper, and what's written straight on it (text,
 * lines, pen strokes, outlines) is saved in light colours. Each person picks
 * their own paper, so on a light board that ink is drawn dark, and nothing
 * that's saved changes: a grey turns to its opposite (near white to near
 * black), and a colour keeps its hue and goes darker until it reads.
 *
 * What stands on a filled shape, a sticky or a picture keeps its colours:
 * that is what they were picked to be read on.
 */

import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { contrastRatio, MIN_TEXT_CONTRAST, parseHexColor } from "./color-contrast";
import { opacityOf } from "./shape-kinds";

export type BoardPaper = "dark" | "light";

/** The light paper's colour: the light theme's `--bg` (globals.css). */
export const LIGHT_PAPER = "#faf9f5";

/** A shape's text and outline with no colour of their own, on dark paper. */
export const SHAPE_TEXT_DEFAULT = "#e5e7eb";
export const SHAPE_STROKE_DEFAULT = "#94a3b8";

type Rgb = [number, number, number];

const hex = (rgb: Rgb) =>
  `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** The same hue at another lightness (0 to 1), as HSL has it. */
function atLightness([r, g, b]: Rgb, lightness: number): Rgb {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 510;
  const chroma = (max - min) / 255;
  const saturation = chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * l - 1));
  const next = saturation * (1 - Math.abs(2 * lightness - 1));
  const low = lightness - next / 2;
  const share = (v: number) => (chroma === 0 ? 0 : (v - min) / (max - min));
  return [r, g, b].map((v) => (low + share(v) * next) * 255) as Rgb;
}

/** Less spread between its channels than this (0 to 1), and a colour is a grey. */
const GREY_CHROMA = 0.2;

const known = new Map<string, string>();

/** A colour as ink on light paper. One that reads there, or can't be measured, stays. */
export function inkOnLight(color: string): string {
  const had = known.get(color);
  if (had) return had;
  const drawn = darkened(color);
  if (known.size > 500) known.clear();
  known.set(color, drawn);
  return drawn;
}

function darkened(color: string): string {
  const rgb = parseHexColor(color);
  const reads = (c: string) => (contrastRatio(c, LIGHT_PAPER) ?? 21) >= MIN_TEXT_CONTRAST;
  if (!rgb || reads(color)) return color;
  const max = Math.max(...rgb);
  const min = Math.min(...rgb);
  const l = (max + min) / 510;
  let at = (max - min) / 255 < GREY_CHROMA ? Math.min(l, 1 - l) : l;
  let ink = hex(atLightness(rgb, at));
  while (!reads(ink) && at > 0) {
    at = Math.max(0, at - 0.02);
    ink = hex(atLightness(rgb, at));
  }
  // A see-through colour stays as see-through.
  const alpha = /^#[0-9a-f]{6}([0-9a-f]{2})$/i.exec(color.trim())?.[1] ?? "";
  return ink + alpha;
}

/** Whether a fill hides the paper: a colour of its own, not a tint over it. */
function hidesPaper(fill: string | undefined): boolean {
  if (!fill || fill === "transparent" || fill === "none") return false;
  const alphaHex = /^#(?:[0-9a-f]{3}([0-9a-f])|[0-9a-f]{6}([0-9a-f]{2}))$/i.exec(fill.trim());
  if (alphaHex) {
    const a = alphaHex[1] ? alphaHex[1] + alphaHex[1] : alphaHex[2];
    return parseInt(a, 16) / 255 >= 0.6;
  }
  const alpha = /^(?:rgba|hsla)\(.*[,/]\s*([\d.]+)(%?)\s*\)$/i.exec(fill.trim());
  if (alpha) return Number(alpha[1]) / (alpha[2] ? 100 : 1) >= 0.6;
  return true;
}

/** What `o` is to the ink on top of it: a fill of its own, paper (a widget follows it), or nothing. */
function groundOf(o: WhiteboardObject): "fill" | "paper" | null {
  switch (o.type) {
    case "sticky":
      return "fill";
    case "image":
      return opacityOf(o) >= 0.6 ? "fill" : null;
    case "rect":
    case "ellipse":
    case "diamond":
    case "triangle":
      return hidesPaper(o.fill) && opacityOf(o) >= 0.6 ? "fill" : null;
    case "frame":
      return hidesPaper(o.fill) ? "fill" : null;
    case "card":
    case "table":
    case "timer":
    case "voting":
    case "embed":
      return "paper";
    default:
      return null;
  }
}

/** Whether what's right under `o`'s middle is a fill. */
function standsOnFill(o: WhiteboardObject, board: readonly WhiteboardObject[]): boolean {
  const x = o.x + o.w / 2;
  const y = o.y + o.h / 2;
  let top: WhiteboardObject | null = null;
  for (const under of board) {
    if (under.z >= o.z || (top && under.z < top.z) || under.id === o.id) continue;
    if (x < under.x || x > under.x + under.w || y < under.y || y > under.y + under.h) continue;
    if (groundOf(under)) top = under;
  }
  return top !== null && groundOf(top) === "fill";
}

/** The colours `o` puts straight on the paper, darkened, or null when it has none to change. */
function inkPatch(o: WhiteboardObject): Partial<WhiteboardObject> | null {
  switch (o.type) {
    case "text": {
      const color = inkOnLight(o.color);
      return color === o.color ? null : { color };
    }
    case "freehand":
      // A highlighter's see-through ink is a colour laid over things, not a line to read.
      if (typeof o.opacity === "number" && o.opacity < 1) return null;
    // falls through
    case "line":
    case "arrow":
    case "connector": {
      const stroke = inkOnLight(o.stroke);
      return stroke === o.stroke ? null : { stroke };
    }
    case "rect":
    case "ellipse":
    case "diamond":
    case "triangle": {
      const stroke = inkOnLight(o.stroke ?? SHAPE_STROKE_DEFAULT);
      if (groundOf(o) === "fill") return stroke === o.stroke ? null : { stroke };
      return { stroke, contentColor: inkOnLight(o.contentColor || SHAPE_TEXT_DEFAULT) };
    }
    default:
      return null;
  }
}

const inked = new WeakMap<WhiteboardObject, WhiteboardObject>();

/**
 * `o` as it's drawn on light paper, with the board it stands on: itself, or
 * a copy with its ink darkened (the same copy each time, so what draws it
 * doesn't draw it again).
 */
export function onLightPaper<T extends WhiteboardObject>(
  o: T,
  board: readonly WhiteboardObject[]
): T {
  let copy = inked.get(o);
  if (!copy) {
    const patch = inkPatch(o);
    copy = patch ? ({ ...o, ...patch } as WhiteboardObject) : o;
    inked.set(o, copy);
  }
  if (copy === o || (o.type !== "connector" && standsOnFill(o, board))) return o;
  return copy as T;
}

/** Every object as it's drawn on `paper`. */
export function onPaper(
  objects: readonly WhiteboardObject[],
  paper: BoardPaper
): readonly WhiteboardObject[] {
  return paper === "light" ? objects.map((o) => onLightPaper(o, objects)) : objects;
}
