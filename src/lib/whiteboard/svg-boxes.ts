import type {
  WhiteboardCard,
  WhiteboardDiagramShape,
  WhiteboardMindMapNode,
  WhiteboardShape,
  WhiteboardSticky,
  WhiteboardTable,
} from "@/lib/stores/workspace-types";
import type { Rect } from "@/lib/geometry/bbox";
import { diagramKind } from "./diagram-kinds";
import { SHAPE_TEXT_DEFAULT } from "./paper-ink";
import { plainLines } from "./plain-lines";
import { shapeFontSize, shapeKindOf, shapeTextInset } from "./shape-kinds";
import { cellColor, readableInk, tableFractions } from "./table-look";
import { textSide } from "./text-side";

/**
 * The boxes with words in them, drawn as SVG for an export (./export): a
 * note's words and a shape's, a table, a mind map's topics, a diagram's
 * shapes, a card's title. SVG wraps nothing itself, so a line is broken
 * about where the board breaks it, by how wide its letters usually are.
 * The words are SVG text rather than HTML inside the SVG, which only a
 * browser draws: PowerPoint and the design apps show nothing there.
 */

/**
 * Characters a file may not hold at all, escaped or not: one of them, such
 * as the line break inside a paragraph pasted from PowerPoint, and nothing
 * opens it. Half an emoji, left where a long text was cut, is one too.
 */
const NOT_IN_XML = new RegExp(
  "[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\uD800-\\uDFFF\\uFFFE\\uFFFF]",
  "gu"
);

export function escapeXml(s: string): string {
  return s
    .replace(NOT_IN_XML, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Same escaping rules as escapeXml — safe for attribute values too — but
 * tolerates non-string inputs (legacy data may have a number where we
 * expect a string). Anything non-string is coerced via String().
 */
export function escapeAttr(s: string | number | undefined | null): string {
  if (s === undefined || s === null) return "";
  return escapeXml(typeof s === "string" ? s : String(s));
}

/** The paper's colours a box is drawn in. */
export interface BoxColors {
  panel: string;
  head: string;
  line: string;
  ink: string;
  soft: string;
}

/** Chinese, Japanese and Korean, about as wide as they're tall, as an emoji is. */
const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60]/;

/** About how wide a letter is, in ems. A little over, so a line stays in its box. */
function letterEm(letter: string): number {
  if (letter.length > 1 || WIDE.test(letter)) return 1.1;
  if (/[MWmw@%]/.test(letter)) return 0.88;
  if (/[A-Z&]/.test(letter)) return 0.7;
  return /[\sfijlrtI.,:;'!|()[\]/-]/.test(letter) ? 0.36 : 0.57;
}

const widthOf = (text: string, size: number) =>
  Array.from(text).reduce((sum, letter) => sum + letterEm(letter), 0) * size;

/** `text` as lines no wider than `width`: broken at a space, or inside a word wider than that. */
export function wrapWords(text: string | undefined, width: number, size: number): string[] {
  return String(text ?? "")
    .split(/\r\n|\r|\n/)
    .flatMap((line) => {
      const out: string[] = [];
      let last = "";
      for (const word of line.split(" ")) {
        const joined = out.length === 0 && last === "" ? word : `${last} ${word}`;
        if (widthOf(joined, size) <= width) {
          last = joined;
          continue;
        }
        if (last !== "") out.push(last);
        last = "";
        for (const letter of Array.from(word)) {
          if (last !== "" && widthOf(last + letter, size) > width) {
            out.push(last);
            last = "";
          }
          last += letter;
        }
      }
      return [...out, last];
    });
}

/** A line of words, and whether it reads from the right, as every line of an Arabic paragraph does. */
interface Line {
  text: string;
  fromRight: boolean;
}

/** `text` on one line no wider than `width`, one too long for it ending in "…": a name, as the board cuts it. */
export function oneLine(text: string | undefined, width: number, size: number): string {
  const line = String(text ?? "").replace(/\s+/g, " ");
  if (widthOf(line, size) <= width) return line;
  let kept = "";
  let used = letterEm("M") * size;
  for (const letter of Array.from(line)) {
    used += letterEm(letter) * size;
    if (used > width) break;
    kept += letter;
  }
  return `${kept.trimEnd()}…`;
}

const startsRight = (text: string) => textSide(text) === "right";

/** wrapWords' lines, each reading the way its own paragraph starts. */
export function wrapLines(text: string | undefined, width: number, size: number): Line[] {
  return String(text ?? "")
    .split(/\r\n|\r|\n/)
    .flatMap((paragraph) => {
      const fromRight = startsRight(paragraph);
      return wrapWords(paragraph, width, size).map((line) => ({ text: line, fromRight }));
    });
}

/** The first `most` of `lines`, the last ending in "…" when there are more. */
export function atMost(lines: readonly Line[], most: number): Line[] {
  const kept = lines.slice(0, most);
  const cut = kept[most - 1];
  if (cut && lines.length > most) kept[most - 1] = { ...cut, text: `${cut.text}…` };
  return kept;
}

/** Words that read from the left whatever they start with: a list of names, say. */
const fromLeft = (text: string): Line => ({ text, fromRight: false });

interface WordsStyle {
  size: number;
  lineHeight: number;
  fill: string;
  weight?: number;
}

/**
 * `lines` down from `top` in the column `x` to `x + w`: each from its own
 * side of it, or all in the middle. SVG takes text as reading from the left
 * unless told, which puts the words of an Arabic line with an English one
 * in it in the wrong order.
 */
export function linesSvg(
  lines: readonly Line[],
  { x, w }: { x: number; w: number },
  top: number,
  { size, lineHeight, fill, weight = 400 }: WordsStyle,
  middle = false
): string {
  if (!lines.some((line) => line.text.trim())) return "";
  const step = size * lineHeight;
  let out = "";
  lines.forEach(({ text, fromRight }, i) => {
    if (i === 0 || lines[i - 1].fromRight !== fromRight) {
      // Where its text starts, which for one from the right is its right end.
      const from = `text-anchor="${middle ? "middle" : "start"}"${fromRight ? ` direction="rtl"` : ""}`;
      out += `${i ? "</text>" : ""}<text font-size="${num(size)}" font-weight="${weight}" fill="${escapeAttr(fill)}" ${from} xml:space="preserve">`;
    }
    const at = middle ? x + w / 2 : fromRight ? x + w : x;
    // The middle of a line's small letters is about 0.35 em over its foot.
    const y = top + (i + 0.5) * step + size * 0.35;
    // One broken off its paragraph at a word of the other kind still reads as the paragraph does.
    const kept = startsRight(text) !== fromRight ? ` style="unicode-bidi:isolate"` : "";
    out += `<tspan x="${num(at)}" y="${num(y)}"${kept}>${escapeXml(text)}</tspan>`;
  });
  return `${out}</text>`;
}

const num = (v: number) => String(Math.round(v * 100) / 100);

/** `text` in the middle of `box`, wrapped to it; one too long for it runs over top and bottom, as on the board. */
function centredSvg(text: string, box: Rect, style: WordsStyle): string {
  const lines = wrapLines(text, box.w, style.size);
  const top = box.y + (box.h - lines.length * style.size * style.lineHeight) / 2;
  return linesSvg(lines, box, top, style, true);
}

const inside = (o: Rect, x: number, y: number, by: number): Rect => ({
  x: x + by,
  y: y + by,
  w: Math.max(1, o.w - by * 2),
  h: Math.max(1, o.h - by * 2),
});

/** A note's words from its top, in smaller letters when it holds more of them than that. */
export function noteWordsSvg(o: WhiteboardSticky, x: number, y: number): string {
  const lineHeight = 1.25;
  const text = plainLines(o.content).join("\n");
  const lay = (size: number) => wrapLines(text, Math.max(1, o.w - 20), size);
  let size = 14;
  let lines = lay(size);
  while (size > 4 && lines.length * size * lineHeight > o.h - 20) lines = lay(--size);
  return linesSvg(lines, { x: x + 10, w: o.w - 20 }, y + 10, {
    size,
    lineHeight,
    fill: o.textColor ?? "#0b0f17",
  });
}

/** A shape's own words, inside its outline. They're plain text, whatever they start with. */
export function shapeWordsSvg(o: WhiteboardShape, x: number, y: number): string {
  if (!o.content) return "";
  const inset = shapeTextInset(shapeKindOf(o), o.w, o.h);
  const box = {
    x: x + inset.left + 8,
    y: y + inset.top + 8,
    w: Math.max(1, o.w - inset.left - inset.right - 16),
    h: Math.max(1, o.h - inset.top - inset.bottom - 16),
  };
  return centredSvg(o.content, box, {
    size: shapeFontSize(o.w, o.h),
    lineHeight: 1.2,
    fill: o.contentColor || SHAPE_TEXT_DEFAULT,
  });
}

/** A cell's padding, and its text's size and line, px, as the board draws them. */
const CELL_PAD = 6;
const CELL_FONT = 12;
const CELL_LINE = 1.5;

/**
 * A table: its rows as tall as their words, and what's left of its height
 * shared among them. The board scrolls one whose rows are too many for it;
 * a drawing can't, so there everything in it gets smaller until it fits.
 */
export function tableSvg(o: WhiteboardTable, x: number, y: number, c: BoxColors): string {
  const rows = o.rows ?? [];
  const line = escapeAttr(o.borderColor ?? c.line);
  const outline = `<rect x="${x}" y="${y}" width="${o.w}" height="${o.h}" fill="none" stroke="${line}" rx="4" />`;
  const panel = `<rect x="${x}" y="${y}" width="${o.w}" height="${o.h}" fill="${c.panel}" rx="4" />`;
  if (rows.length === 0) return `<g>${panel}${outline}</g>`;
  const widths = tableFractions(o).map((f) => f * o.w);
  const layOut = (scale: number) => {
    const cells = rows.map((row) =>
      row.map((cell, col) =>
        wrapLines(cell, (widths[col] ?? 0) - CELL_PAD * 2 * scale, CELL_FONT * scale)
      )
    );
    const heights = cells.map(
      (row) =>
        (Math.max(1, ...row.map((lines) => lines.length)) * CELL_FONT * CELL_LINE + CELL_PAD * 2) *
        scale
    );
    return { scale, cells, heights, total: heights.reduce((sum, h) => sum + h, 0) };
  };
  let laid = layOut(1);
  // Smaller letters need fewer lines too, so it's laid out again each time,
  // by less than the whole way: it would end smaller than it has to be.
  for (let i = 0; laid.total > o.h && i < 40; i++) {
    laid = layOut(laid.scale * Math.min(0.97, Math.sqrt(o.h / laid.total)));
  }
  const spare = Math.max(1, o.h / laid.total);
  const header = o.headerRow !== false;
  const out = [panel];
  const grid: string[] = [];
  let top = y;
  laid.cells.forEach((row, r) => {
    const h = laid.heights[r] * spare;
    let left = x;
    row.forEach((lines, col) => {
      const w = widths[col] ?? 0;
      const own = cellColor(o, { row: r, col });
      const fill = own ?? (header && r === 0 ? c.head : null);
      if (fill) {
        out.push(
          `<rect x="${num(left)}" y="${num(top)}" width="${num(w)}" height="${num(h)}" fill="${escapeAttr(fill)}" />`
        );
      }
      const pad = CELL_PAD * laid.scale;
      out.push(
        linesSvg(lines, { x: left + pad, w: w - pad * 2 }, top + pad, {
          size: CELL_FONT * laid.scale,
          lineHeight: CELL_LINE,
          fill: own ? readableInk(own) : c.ink,
          weight: header && r === 0 ? 600 : 400,
        })
      );
      left += w;
      if (r === 0 && col < row.length - 1) grid.push(`M${num(left)} ${num(y)}v${num(o.h)}`);
    });
    top += h;
    if (r < rows.length - 1) grid.push(`M${num(x)} ${num(top)}h${num(o.w)}`);
  });
  if (grid.length > 0) out.push(`<path d="${grid.join("")}" fill="none" stroke="${line}" />`);
  return `<g>${out.join("")}${outline}</g>`;
}

/** A mind map's topic, in `color`, its branch's; `folded`: how many topics it hides while collapsed. */
export function topicSvg(
  o: WhiteboardMindMapNode,
  x: number,
  y: number,
  c: BoxColors,
  color: string | undefined,
  folded: number | undefined
): string {
  const root = !o.parentNodeId;
  const accent = o.color ?? "#00f0ff";
  const tint = root ? accent : color;
  const border = root ? accent : (color ?? c.line);
  const box = `x="${x}" y="${y}" width="${o.w}" height="${o.h}" rx="10"`;
  let s = root ? "" : `<rect ${box} fill="${c.panel}" />`;
  if (tint) s += `<rect ${box} fill="${escapeAttr(tint)}" fill-opacity="${root ? 0.12 : 0.16}" />`;
  s += `<rect ${box} fill="none" stroke="${escapeAttr(border)}" stroke-width="${root ? 2 : 1}" />`;
  s += centredSvg(o.text, inside(o, x, y, 8), {
    size: root ? 14 : 12,
    lineHeight: 1.4,
    fill: c.ink,
    weight: root ? 600 : 400,
  });
  if (folded) {
    const [cx, cy] = [x + o.w - 3, y + 3];
    s += `<circle cx="${num(cx)}" cy="${num(cy)}" r="11" fill="${c.panel}" stroke="${escapeAttr(border)}" />`;
    const count = { size: 12, lineHeight: 1.4, fill: c.ink, weight: 600 };
    s += linesSvg([fromLeft(String(folded))], { x: cx, w: 0 }, cy - 8.4, count, true);
  }
  return `<g>${s}</g>`;
}

/** A named diagram shape: its label under its kind's name, which stands where the board has its icon. */
export function diagramShapeSvg(
  o: WhiteboardDiagramShape,
  x: number,
  y: number,
  c: BoxColors,
  tint: string
): string {
  const kind = diagramKind(o.kind)?.label ?? o.kind;
  const box = inside(o, x, y, 6);
  const label = o.label ? wrapLines(o.label, box.w, 11) : [];
  const step = 11 * 1.2;
  const gap = label.length > 0 ? 4 : 0;
  const top = box.y + (box.h - step - gap - label.length * step) / 2;
  const name = { size: 10, lineHeight: 1.32, fill: tint, weight: 600 };
  return (
    `<g><rect x="${x}" y="${y}" width="${o.w}" height="${o.h}" fill="${escapeAttr(o.fill ?? c.panel)}" stroke="${escapeAttr(tint)}" stroke-width="1.5" rx="8" />` +
    linesSvg([fromLeft(kind)], box, top, name, true) +
    linesSvg(label, box, top + step + gap, { size: 11, lineHeight: 1.2, fill: c.ink }, true) +
    `</g>`
  );
}

/**
 * A card's title, all of it, up to three lines of what it says, as the
 * board shows them, and `chips` (who has it, its points) along its foot,
 * the first on the left: all in smaller letters when they'd run out of the
 * box. A mark after an Arabic one keeps the next one's number out of it.
 */
export function cardWordsSvg(
  o: WhiteboardCard,
  x: number,
  y: number,
  c: BoxColors,
  chips: readonly string[]
): string {
  const width = Math.max(1, o.w - 20);
  const said = chips
    .map((chip, i) => (i < chips.length - 1 && startsRight(chip) ? `${chip}\u200e` : chip))
    .join(" · ");
  const lay = (k: number) => {
    const title = wrapLines(o.title || "Card", width, 13 * k);
    const foot = said ? wrapWords(said, width, 10 * k).map(fromLeft) : [];
    const aboutTop = y + 5 + (4 + title.length * 13 * 1.3) * k;
    const footTop = y + o.h - 6 - foot.length * 13 * k;
    return { k, title, foot, aboutTop, footTop };
  };
  let at = lay(1);
  for (let size = 95; size >= 30 && at.aboutTop > at.footTop; size -= 5) at = lay(size / 100);
  const { k, title, foot, aboutTop, footTop } = at;
  const room = Math.floor((footTop - aboutTop) / (11 * 1.3 * k));
  const most = Math.max(0, Math.min(3, room));
  const about = o.description ? atMost(wrapLines(o.description, width, 11 * k), most) : [];
  const column = { x: x + 10, w: width };
  return (
    linesSvg(title, column, y + 5, { size: 13 * k, lineHeight: 1.3, fill: c.ink, weight: 600 }) +
    linesSvg(about, column, aboutTop, { size: 11 * k, lineHeight: 1.3, fill: c.soft }) +
    linesSvg(foot, column, footTop, { size: 10 * k, lineHeight: 1.3, fill: c.soft })
  );
}
