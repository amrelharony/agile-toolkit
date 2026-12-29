import type {
  WhiteboardCard,
  WhiteboardDiagramShape,
  WhiteboardMindMapNode,
  WhiteboardShape,
  WhiteboardSticky,
  WhiteboardTable,
} from "@/lib/stores/workspace-types";
import { diagramArt } from "@/app/(tools)/canvas/lib/object-art";
import {
  BUBBLE_CORNERS,
  CARD_CORNERS,
  NOTE_BACK,
  NOTE_INK,
  PUFFS,
  SHEET_CORNERS,
  boxPath,
  foldSize,
  inkMixHex,
  noteCorners,
  type Corners,
} from "@/app/(tools)/canvas/lib/object-ink";
import {
  STICKY_LINE_HEIGHT,
  STICKY_PADDING,
  stickyFontSize,
} from "@/app/(tools)/canvas/lib/sticky-font";
import type { Rect } from "@/lib/geometry/bbox";
import { PIGMENT_PALETTE } from "@/lib/ink/palette";
import { ring } from "@/lib/ink/pen";
import { SPOT_PEN, type InkDrawing } from "@/lib/ink/types";
import { diagramKind } from "./diagram-kinds";
import { SHAPE_TEXT_DEFAULT } from "./paper-ink";
import { plainLines } from "./plain-lines";
import { shapeFontSize, shapeKindOf, shapeTextInset } from "./shape-kinds";
import { cellColor, readableInk, tableFractions } from "./table-look";
import { textSide } from "./text-side";

/**
 * The boxes with words in them, drawn as SVG for an export (./export): a
 * note, a shape's words, a table, a mind map's topics, a diagram's shapes,
 * a card. Their outlines are the board's own (canvas/lib/object-ink). SVG
 * wraps nothing itself, so a line is broken about where the board breaks it,
 * by how wide its letters usually are. The words are SVG text rather than
 * HTML inside the SVG, which only a browser draws: PowerPoint and the design
 * apps show nothing there.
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

/** The colours a box is drawn in: the board's own on each paper, as hex (globals.css, `.board-stage`). */
export interface BoxColors {
  /** A sheet of paper lying on the board. */
  card: string;
  ink: string;
  soft: string;
  /** The edge of what has no colour of its own. */
  line: string;
  accent: string;
  /** The pen's line round a sheet: the ink, some of the paper showing through it. */
  pen: string;
  /** A sheet's flat shadow, and how strong it is. */
  shade: string;
  shadeOpacity: number;
}

/** The pen's line round a sheet, px. */
export const SHEET_PEN = 1.5;

/** A colour something shows through: a shadow under it would. */
const SEE_THROUGH = /^\s*(?:$|none|transparent|rgba|hsla|#[0-9a-f]{4}$|#[0-9a-f]{8}$)/i;

interface SheetLook {
  corners?: Corners;
  fill: string;
  stroke: string;
  pen?: number;
  /** Where its shadow falls, px. */
  drop?: readonly [number, number];
}

/** A line round `box`, inside it as a border is. */
export function outlineSvg(
  { x, y, w, h }: Rect,
  { corners = SHEET_CORNERS, fill, stroke, pen = SHEET_PEN }: SheetLook
): string {
  const path = boxPath(
    x + pen / 2,
    y + pen / 2,
    Math.max(0, w - pen),
    Math.max(0, h - pen),
    corners
  );
  return `<path fill="${escapeAttr(fill)}" stroke="${escapeAttr(stroke)}" stroke-width="${pen}" d="${path}" />`;
}

/** A sheet of paper as the board draws one: its flat shadow, then the paper in its pen line. */
export function sheetSvg(box: Rect, c: BoxColors, look: SheetLook): string {
  const { corners = SHEET_CORNERS, fill, drop = [2, 2] } = look;
  const shadow = SEE_THROUGH.test(fill)
    ? ""
    : `<path fill="${c.shade}" fill-opacity="${c.shadeOpacity}" d="${boxPath(box.x + drop[0], box.y + drop[1], box.w, box.h, corners)}" />`;
  return shadow + outlineSvg(box, look);
}

/** A drawing `size` px square with its top left at (x, y), its painted parts in `paint`. */
export function artSvg(
  art: InkDrawing,
  { x, y, size }: { x: number; y: number; size: number },
  c: BoxColors,
  paint: string
): string {
  const strokes = art.strokes.map((s) => {
    const area = s.fillD ?? s.d;
    const under =
      s.fill === "paper"
        ? `<path fill="${c.card}" stroke="none" d="${area}" />`
        : s.fill
          ? `<path fill="${escapeAttr(paint)}" fill-opacity="0.6" stroke="none" d="${area}" />`
          : "";
    const line = s.tone && s.tone !== "ink" ? ` stroke="${escapeAttr(paint)}"` : "";
    return `${under}<path fill="none"${line} stroke-width="${s.w ?? art.pen ?? SPOT_PEN}" d="${s.d}" />`;
  });
  const scale = Math.round((size / Number(art.viewBox.split(" ")[2])) * 1000) / 1000;
  return `<g transform="translate(${num(x)} ${num(y)}) scale(${scale})" stroke="${c.ink}" stroke-linecap="round" stroke-linejoin="round">${strokes.join("")}</g>`;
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

/** About how wide `text` is on one line, px. */
export const widthOf = (text: string, size: number): number =>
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

export interface WordsStyle {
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

export const num = (v: number) => String(Math.round(v * 100) / 100);

/** `text` in the middle of `box`, wrapped to it; one too long for it runs over top and bottom, as on the board. */
export function centredSvg(text: string, box: Rect, style: WordsStyle): string {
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

/** What a note's words are written in when it doesn't say. */
const NOTE_WORDS = "#0b0f17";

/** A sticky note: its paper in a line of its own darker ink, one corner turned up, and its words. */
export function noteSvg(o: WhiteboardSticky, x: number, y: number, c: BoxColors): string {
  // One that came without a colour is see-through, as on the board: an empty fill draws black.
  const fill = o.color || "none";
  const stroke = inkMixHex(o.textColor ?? NOTE_WORDS, fill, NOTE_INK);
  const fold = foldSize(o.w, o.h);
  const corners = noteCorners(fold);
  const turned = { x, y: y + o.h - fold, w: fold, h: fold };
  return (
    sheetSvg({ x, y, w: o.w, h: o.h }, c, { corners, fill, stroke }) +
    outlineSvg(turned, {
      corners: { tl: [0, 0], tr: [4, 3], br: [0, 0], bl: corners.bl },
      fill: inkMixHex(stroke, fill, NOTE_BACK, "none"),
      stroke,
    }) +
    noteWordsSvg(o, x, y)
  );
}

/**
 * A note's words from its top, as large as on the board, or as large as they
 * all fit: a board's note fades out at its foot, and is read by opening it.
 */
function noteWordsSvg(o: WhiteboardSticky, x: number, y: number): string {
  const [pad, lineHeight] = [STICKY_PADDING, STICKY_LINE_HEIGHT];
  const text = plainLines(o.content).join("\n");
  const lay = (size: number) => wrapLines(text, Math.max(1, o.w - pad * 2), size);
  const fits = (size: number) => lay(size).length * size * lineHeight <= o.h - pad * 2;
  let size = stickyFontSize(o);
  if (!fits(size)) {
    // By halves: a long note is wrapped a few times over, not once for every size.
    let [least, most] = [4, Math.max(4, Math.ceil(size) - 1)];
    while (least < most) {
      const between = Math.ceil((least + most) / 2);
      if (fits(between)) least = between;
      else most = between - 1;
    }
    size = least;
  }
  return linesSvg(lay(size), { x: x + pad, w: o.w - pad * 2 }, y + pad, {
    size,
    lineHeight,
    fill: o.textColor ?? NOTE_WORDS,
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
/** Its outline, px: the pen's, a little broader than a sheet's. */
const TABLE_PEN = 1.75;

/**
 * A table: its rows as tall as their words, and what's left of its height
 * shared among them. The board scrolls one whose rows are too many for it;
 * a drawing can't, so there everything in it gets smaller until it fits.
 */
export function tableSvg(o: WhiteboardTable, x: number, y: number, c: BoxColors): string {
  const rows = o.rows ?? [];
  const box = { x, y, w: o.w, h: o.h };
  // The colour someone gave its lines is every line's; without one the
  // outline is the pen's and the lines inside are ruled more lightly.
  const stroke = o.borderColor ?? c.pen;
  const ruled = o.borderColor ?? inkMixHex(c.line, c.card, 0.6);
  const look = { corners: CARD_CORNERS, stroke, pen: TABLE_PEN };
  const panel = sheetSvg(box, c, { ...look, fill: c.card });
  if (rows.length === 0) return `<g>${panel}</g>`;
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
  const headed = laid.heights[0] * spare;
  // One that is nothing but its names fills the sheet, with nothing under it to rule off.
  const alone = rows.length === 1;
  if (header) {
    const cut: Corners = alone ? CARD_CORNERS : { ...CARD_CORNERS, br: [0, 0], bl: [0, 0] };
    const band = boxPath(x, y, o.w, headed, cut);
    out.push(`<path fill="${inkMixHex(PIGMENT_PALETTE.accent, c.card, 0.2)}" d="${band}" />`);
  }
  let top = y;
  laid.cells.forEach((row, r) => {
    const h = laid.heights[r] * spare;
    let left = x;
    row.forEach((lines, col) => {
      const w = widths[col] ?? 0;
      const own = cellColor(o, { row: r, col });
      if (own) {
        out.push(
          `<rect x="${num(left)}" y="${num(top)}" width="${num(w)}" height="${num(h)}" fill="${escapeAttr(own)}" />`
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
    if (r < rows.length - 1 && !(header && r === 0))
      grid.push(`M${num(x)} ${num(top)}h${num(o.w)}`);
  });
  if (grid.length > 0) {
    out.push(`<path fill="none" stroke="${escapeAttr(ruled)}" d="${grid.join("")}" />`);
  }
  if (header && !alone) {
    // Two lines under the names, the lower one the heavier.
    const foot = (over: number, thick: number) =>
      `M${num(x)} ${num(y + headed - over * laid.scale)}h${num(o.w)}v${num(thick * laid.scale)}h${num(-o.w)}z`;
    out.push(`<path fill="${escapeAttr(stroke)}" d="${foot(4, 1)}${foot(1, 2)}" />`);
  }
  return `<g>${out.join("")}${outlineSvg(box, { ...look, fill: "none" })}</g>`;
}

/** The ring a collapsed topic's count stands in, 22 px across. */
const COUNT_RING: Corners = { tl: [11.4, 10.8], tr: [10.6, 11.4], br: [11, 10.6], bl: [11, 11.2] };

/**
 * A mind map's topic, in its own colour or its branch's (`own`, and `ink`, the
 * same on this paper): the root a thought bubble, the others slips of paper.
 * `folded`: how many topics it hides while collapsed.
 */
export function topicSvg(
  o: WhiteboardMindMapNode,
  x: number,
  y: number,
  c: BoxColors,
  { own, ink = own }: { own: string | undefined; ink?: string },
  folded: number | undefined
): string {
  const root = !o.parentNodeId;
  const stroke = ink ?? (root ? c.accent : c.line);
  const tint = own ?? (root ? c.accent : undefined);
  const fill = tint ? inkMixHex(tint, c.card, 0.16, c.card) : c.card;
  const box = { x, y, w: o.w, h: o.h };
  // Its shadow falls straight down, clear of the limb that leaves its side.
  const drop = [0, 2.5] as const;
  let s = root
    ? sheetSvg(box, c, { corners: BUBBLE_CORNERS, fill, stroke, pen: 2, drop }) +
      outlineSvg(inside(o, x, y, 4), { corners: BUBBLE_CORNERS, fill: "none", stroke, pen: 1.2 }) +
      PUFFS.map((p, i) => {
        const puff = ring(x + p.x, y + o.h + p.y, p.rx, p.ry, -2 + i, 0.3);
        return `<path fill="${fill}" stroke="${escapeAttr(stroke)}" stroke-width="1.6" d="${puff}" />`;
      }).join("")
    : sheetSvg(box, c, { fill, stroke, pen: 1.6, drop });
  s += centredSvg(o.text, inside(o, x, y, 8), {
    size: root ? 14 : 12,
    lineHeight: 1.4,
    fill: c.ink,
    weight: root ? 600 : 400,
  });
  if (folded) {
    const [cx, cy] = [x + o.w - 3, y + 3];
    s += outlineSvg(
      { x: cx - 11, y: cy - 11, w: 22, h: 22 },
      { corners: COUNT_RING, fill: c.card, stroke: c.ink }
    );
    const count = { size: 12, lineHeight: 1.4, fill: c.ink, weight: 600 };
    s += linesSvg([fromLeft(String(folded))], { x: cx, w: 0 }, cy - 8.4, count, true);
  }
  return `<g>${s}</g>`;
}

/** A named diagram shape: its drawing, its kind's name under it, then its own label. */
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
  const gap = label.length > 0 ? 2 : 0;
  const words = step + gap + label.length * step;
  // As large as on the board, or as what its words leave; none in a box too low for one.
  const art = diagramArt(o.kind);
  const most = Math.max(20, Math.min(48, Math.floor(o.h * 0.4)));
  const size = art ? Math.min(most, Math.floor(o.h - 6 - words)) : 0;
  const drawn = size >= 16 ? size + 2 : 0;
  const top = box.y + (box.h - drawn - words) / 2 + drawn;
  const name = { size: 10, lineHeight: 1.32, fill: tint, weight: 600 };
  return (
    `<g>${sheetSvg({ x, y, w: o.w, h: o.h }, c, { fill: o.fill ?? c.card, stroke: tint })}` +
    (art && drawn ? artSvg(art, { x: x + (o.w - size) / 2, y: top - drawn, size }, c, tint) : "") +
    linesSvg([fromLeft(kind)], box, top, name, true) +
    linesSvg(label, box, top + step + gap, { size: 11, lineHeight: 1.2, fill: c.ink }, true) +
    `</g>`
  );
}

/**
 * An index card: a strip in its `color` along the top, all of its title over
 * a ruled line, up to three lines of what it says, as the board shows them,
 * and `chips` (who has it, its points) along its foot, the first on the left.
 * A mark after an Arabic one keeps the next one's number out of it.
 */
export function cardSvg(
  o: WhiteboardCard,
  x: number,
  y: number,
  c: BoxColors,
  color: string,
  chips: readonly string[]
): string {
  const box = { x, y, w: o.w, h: o.h };
  const column = { x: x + 11, w: Math.max(1, o.w - 21) };
  const width = column.w;
  const said = chips
    .map((chip, i) => (i < chips.length - 1 && startsRight(chip) ? `${chip}\u200e` : chip))
    .join(" · ");
  const lay = (k: number) => {
    const title = wrapLines(o.title || "Card", width, 13 * k);
    const foot = said ? wrapWords(said, width, 10 * k).map(fromLeft) : [];
    const footTop = y + o.h - 6 - foot.length * 13 * k;
    const tall = title.length * 13 * 1.3 * k;
    const titleTop = Math.max(y + 6, Math.min(y + 9, footTop - tall - 3));
    const rule = titleTop + tall + 0.5;
    return { k, title, foot, titleTop, rule, aboutTop: rule + 2.5, footTop };
  };
  let at = lay(1);
  for (let size = 95; size >= 30 && at.aboutTop > at.footTop; size -= 5) at = lay(size / 100);
  const { k, title, foot, titleTop, rule, aboutTop, footTop } = at;
  const room = Math.floor((footTop - aboutTop) / (11 * 1.3 * k));
  const most = Math.max(0, Math.min(3, room));
  const about = o.description ? atMost(wrapLines(o.description, width, 11 * k), most) : [];
  const strip = boxPath(x + 1.25, y + 1.25, o.w - 2.5, 4.5, {
    tl: [3, 4],
    tr: [4, 3],
    br: [0, 0],
    bl: [0, 0],
  });
  // Ruled from edge to edge, where the card is tall enough to have a line under its title.
  const ruled =
    rule < y + o.h - 4
      ? `<path fill="none" stroke="${escapeAttr(inkMixHex(color, c.card, 0.5))}" d="M${num(x + 1.5)} ${num(rule)}h${num(o.w - 3)}" />`
      : "";
  return (
    `<g>${sheetSvg(box, c, { corners: CARD_CORNERS, fill: c.card, stroke: c.pen })}` +
    `<path fill="${escapeAttr(color)}" d="${strip}" />` +
    `<path fill="none" stroke="${c.pen}" d="M${num(x + 1.5)} ${num(y + 6)}h${num(o.w - 3)}" />${ruled}` +
    linesSvg(title, column, titleTop, { size: 13 * k, lineHeight: 1.3, fill: c.ink, weight: 600 }) +
    linesSvg(about, column, aboutTop, { size: 11 * k, lineHeight: 1.3, fill: c.soft }) +
    linesSvg(foot, column, footTop, { size: 10 * k, lineHeight: 1.3, fill: c.soft }) +
    `</g>`
  );
}
