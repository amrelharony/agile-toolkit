/**
 * The board's sheets and widgets as its SVG file draws them (lib/whiteboard/
 * export): a frame, a kanban, a timer, a vote and an embed, with the outlines
 * the board has (./object-ink) and every colour written out. What a file can't
 * do is left out: no buttons, no counts that change while it lies there.
 */

import { clockColor } from "@/components/ink/mini-dial";
import { cardLevel } from "@/components/ink/play-card";
import type { Rect } from "@/lib/geometry/bbox";
import { PIGMENT_PALETTE } from "@/lib/ink/palette";
import type {
  WhiteboardEmbed,
  WhiteboardFrame,
  WhiteboardKanbanFrame,
  WhiteboardTimer,
  WhiteboardVoting,
} from "@/lib/stores/workspace-types";
import { embedAddress, embedName } from "@/lib/whiteboard/embed-name";
import {
  SHEET_PEN,
  artSvg,
  atMost,
  centredSvg,
  escapeAttr,
  escapeXml,
  linesSvg,
  num,
  oneLine,
  outlineSvg,
  sheetSvg,
  widthOf,
  wrapLines,
  type BoxColors,
} from "@/lib/whiteboard/svg-boxes";
import { KANBAN_HEADER_PX, columnLabel } from "./kanban-columns";
import { embedArtSize, embedLook } from "./object-art";
import {
  CARD_CORNERS,
  DIAL,
  LANES,
  SHEET_CORNERS,
  SLIP_CORNERS,
  TAPE,
  VALUE_CORNERS,
  boxPath,
  cardColumns,
  folderPath,
  inkMixHex,
  tapePath,
  timeFontPx,
  timerCrown,
  timerDial,
} from "./object-ink";
import { voteKindOf } from "./vote-kinds";

/** The colours a widget is drawn in: a box's, and a clock's. */
export interface WidgetColors extends BoxColors {
  /** The groove a timer's time runs out in. */
  groove: string;
  /** A clock's last fifth, and one that has run out. */
  amber: string;
  danger: string;
}

const boxOf = (o: { w: number; h: number }, x: number, y: number): Rect => ({
  x,
  y,
  w: o.w,
  h: o.h,
});

/** One line of words on their baseline. */
const wordsSvg = (
  text: string,
  at: { x: number; y: number },
  look: { size: number; fill: string; weight?: number }
): string =>
  `<text x="${num(at.x)}" y="${num(at.y)}" font-size="${look.size}" font-weight="${look.weight ?? 400}" fill="${look.fill}">${escapeXml(text)}</text>`;

/** The middle of a line's small letters is about 0.35 em over its foot. */
const baseline = (middle: number, size: number) => middle + size * 0.35;

/**
 * `name` on a folder's tab over the sheet at (x, y), `w` px wide, `mark` px of
 * it left free for a drawing before the words. A sheet with no name has none.
 */
function tabSvg(
  name: string | undefined,
  { x, y, w }: { x: number; y: number; w: number },
  c: BoxColors,
  { size, h, fill, mark = 0 }: { size: number; h: number; fill: string; mark?: number }
): string {
  if (!name?.trim()) return "";
  const text = oneLine(name, Math.max(size * 2, w - 28 - mark), size);
  const wide = Math.max(40, Math.min(Math.max(60, w - 12), widthOf(text, size) + 16 + mark));
  const half = SHEET_PEN / 2;
  const [left, top] = [x + 6 + SHEET_PEN, y + SHEET_PEN - h];
  return (
    `<path fill="${fill}" stroke="${c.pen}" stroke-width="${SHEET_PEN}" d="${folderPath(left + half, top + half, wide - SHEET_PEN, h - half)}" />` +
    wordsSvg(
      text,
      { x: left + 8 + mark, y: baseline(top + h / 2, size) },
      { size, fill: c.ink, weight: 600 }
    )
  );
}

/** A frame: a sheet taped to the board by two corners, its name on a tab over it. */
export function frameSvg(o: WhiteboardFrame, x: number, y: number, c: BoxColors): string {
  const box = boxOf(o, x, y);
  const [in_, over] = [TAPE.w / 2 - TAPE.side + SHEET_PEN, TAPE.h / 2 - TAPE.over + SHEET_PEN];
  const tape = tapePath(x + in_, y + o.h - over) + tapePath(x + o.w - in_, y + over);
  // Its name over it, as on the board: inside, the notes there hid it.
  return (
    `<g><path fill="${escapeAttr(o.fill ?? c.ink)}"${o.fill ? "" : ` fill-opacity="0.04"`} d="${boxPath(x, y, o.w, o.h, SHEET_CORNERS)}" />` +
    outlineSvg(box, { fill: "none", stroke: c.pen }) +
    `<path fill="${PIGMENT_PALETTE.warning}" fill-opacity="0.46" d="${tape}" />` +
    `${tabSvg(o.label, { x, y, w: o.w }, c, { size: 14, h: 26, fill: c.card })}</g>`
  );
}

/** A kanban: its lanes, their names on the rail along its top, and its own on a tab. */
export function kanbanSvg(o: WhiteboardKanbanFrame, x: number, y: number, c: BoxColors): string {
  const box = boxOf(o, x, y);
  const wide = o.w / Math.max(1, o.columns.length);
  const rail = inkMixHex(PIGMENT_PALETTE.info, c.card, 0.26);
  const foot = SHEET_PEN + KANBAN_HEADER_PX;
  const band = boxPath(x, y, o.w, foot, { ...SHEET_CORNERS, br: [0, 0], bl: [0, 0] });
  const lanes = o.columns
    .map((_, i) => (i > 0 ? `M${num(x + i * wide)} ${num(y)}v${num(o.h)}` : ""))
    .join("");
  const names = o.columns
    .map((_, i) =>
      wordsSvg(
        oneLine(columnLabel(o, i), wide - 14, 12),
        { x: x + i * wide + 6 + SHEET_PEN, y: baseline(y + foot / 2, 12) },
        { size: 12, fill: c.ink, weight: 600 }
      )
    )
    .join("");
  const mark = { x: x + 14, y: y - 16.5 };
  const lanesMark = o.label?.trim()
    ? `<g transform="translate(${num(mark.x)} ${num(mark.y)}) scale(0.94)"><path fill="${c.card}" d="${LANES.paper}" />` +
      `<path fill="${PIGMENT_PALETTE.info}" fill-opacity="0.6" d="${LANES.cards}" />` +
      `<path fill="none" stroke="${c.ink}" stroke-width="1.2" stroke-linejoin="round" d="${LANES.lines}" /></g>`
    : "";
  return (
    `<g><path fill="${PIGMENT_PALETTE.info}" fill-opacity="0.06" d="${boxPath(x, y, o.w, o.h, SHEET_CORNERS)}" />` +
    `<path fill="${rail}" d="${band}" />` +
    (lanes ? `<path fill="none" stroke="${c.line}" d="${lanes}" />` : "") +
    `<path fill="none" stroke="${c.pen}" stroke-width="${SHEET_PEN}" d="M${num(x + 1)} ${num(y + foot - SHEET_PEN / 2)}h${num(o.w - 2)}" />` +
    outlineSvg(box, { fill: "none", stroke: c.pen }) +
    tabSvg(o.label, { x, y, w: o.w }, c, { size: 12, h: 22, fill: rail, mark: 19 }) +
    `${lanesMark}${names}</g>`
  );
}

/**
 * A timer as it stands: a stopwatch's sheet, its dial filled for the share of
 * its length that is left. A file doesn't tick, and has no use for its buttons.
 */
export function timerSvg(o: WhiteboardTimer, x: number, y: number, c: WidgetColors): string {
  const remaining =
    o.running && o.startedAt
      ? Math.max(0, o.durationSec - (Date.now() - o.startedAt) / 1000)
      : (o.remainingSec ?? o.durationSec);
  const m = Math.floor(remaining / 60);
  const s = Math.floor(remaining % 60);
  const time = `${m}:${s.toString().padStart(2, "0")}`;

  const up = remaining <= 0;
  const left = up ? 0 : Math.min(1, remaining / o.durationSec);
  const { track, ticks, length } = timerDial(o.w, o.h, o.durationSec);
  const crown = timerCrown(o.w);
  const amber = clockColor(left, false) !== clockColor(1, false);
  // Its length in px, as few apps know a path measured in shares of itself.
  const hand =
    left > 0
      ? `<path stroke="${amber ? c.amber : c.accent}" stroke-width="${DIAL.width}" stroke-linecap="butt" stroke-dasharray="${num(left * length)} ${num(length * 2)}" d="${track}" />`
      : "";
  const pen = `stroke="${c.pen}"`;
  const dial =
    `<g transform="translate(${num(x)} ${num(y)})" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    `<path fill="${c.card}" ${pen} stroke-width="1.5" d="${crown.neck}" />` +
    `<path fill="${inkMixHex(PIGMENT_PALETTE.warning, c.card, 0.6)}" ${pen} stroke-width="1.5" d="${crown.cap}" />` +
    `<path ${pen} stroke-width="3.6" d="${crown.button}" />` +
    (up ? `<path stroke="${c.danger}" stroke-width="2" d="${crown.ringing}" />` : "") +
    `<path stroke="${up ? c.danger : c.groove}" stroke-width="${DIAL.width}" d="${track}" />` +
    `${hand}<path ${pen} stroke-width="1.3" d="${ticks}" /></g>`;

  const size = timeFontPx(o);
  const named = o.label ? 23 : 0;
  const top = y + (o.h - named - size * 1.1) / 2;
  const middle = x + o.w / 2;
  const label = o.label
    ? `<text x="${num(middle)}" y="${num(baseline(top + 10.4, 13))}" font-size="13" fill="${c.soft}" text-anchor="middle">${escapeXml(oneLine(o.label, o.w - 24, 13))}</text>`
    : "";
  return (
    `<g>${sheetSvg(boxOf(o, x, y), c, {
      fill: up ? inkMixHex(c.danger, c.card, 0.14) : c.card,
      stroke: up ? c.danger : c.pen,
      pen: 2,
    })}${dial}${label}` +
    `<text x="${num(middle)}" y="${num(baseline(top + named + size * 0.55, size))}" font-size="${num(size)}" fill="${up ? c.danger : c.ink}" text-anchor="middle" font-family="ui-monospace, monospace" font-weight="700">${time}</text></g>`
  );
}

/** The gap between a vote's options, px. */
const OPTION_GAP = 4;

/** How high the paint stands on a card of the scale, waved along its top: the bigger the number, the higher. */
function washPath({ x, y, w, h }: Rect, level: number): string {
  const top = y + h * (0.9 - level * 0.66);
  return (
    `M${num(x)} ${num(top + 1)}Q${num(x + w * 0.22)} ${num(top - 1.6)} ${num(x + w * 0.48)} ${num(top + 0.3)}` +
    `T${num(x + w)} ${num(top - 0.6)}L${num(x + w)} ${num(y + h - 5)}A5 5 0 0 1 ${num(x + w - 5)} ${num(y + h)}` +
    `L${num(x + 5)} ${num(y + h)}A5 5 0 0 1 ${num(x)} ${num(y + h - 5)}Z`
  );
}

/** An estimate's values on small playing cards, in the board's own grid. */
function cardsSvg(o: WhiteboardVoting, room: Rect, c: BoxColors): string | null {
  const across = Math.max(1, Math.floor((room.w + OPTION_GAP) / (36 + OPTION_GAP)));
  const wide = (room.w - OPTION_GAP * (across - 1)) / across;
  let [col, row] = [0, 0];
  const places = o.options.map((value) => {
    const span = Math.min(across, cardColumns(value, o.w));
    if (col + span > across) [col, row] = [0, row + 1];
    const place = { value, col, row, span };
    col += span;
    return place;
  });
  const h = Math.min(52, (room.h - OPTION_GAP * row) / (row + 1));
  if (h < 36) return null;
  return places
    .map(({ value, col, row, span }) => {
      const length = Array.from(value).length;
      const cell = wide * span + OPTION_GAP * (span - 1);
      // A longer value's card lies on its side, as wide as its columns.
      const w = length > 3 ? cell : Math.min(cell, Math.max(30, h * 0.75));
      const card = {
        x: room.x + col * (wide + OPTION_GAP) + (cell - w) / 2,
        y: room.y + row * (h + OPTION_GAP),
        w,
        h,
      };
      const level = cardLevel(value);
      const face = { x: card.x + 1, y: card.y + 1, w: w - 2, h: h - 2 };
      const wash =
        level === null
          ? ""
          : `<path fill="${PIGMENT_PALETTE.accent2}" fill-opacity="0.3" d="${washPath(face, level)}" />`;
      return (
        sheetSvg(card, c, {
          corners: VALUE_CORNERS,
          fill: c.card,
          stroke: c.pen,
          drop: [1.5, 1.5],
        }) +
        wash +
        centredSvg(
          value,
          { ...card, x: card.x + 3, w: w - 6 },
          { size: length > 2 ? 14 : 17, lineHeight: 1.15, fill: c.ink, weight: 700 }
        )
      );
    })
    .join("");
}

/** A yes and a no side by side, or a list's lines one under the other, each on a slip. */
function slipsSvg(o: WhiteboardVoting, room: Rect, c: BoxColors): string | null {
  const slip = (box: Rect) =>
    outlineSvg(box, { corners: SLIP_CORNERS, fill: c.card, stroke: c.pen });
  if (voteKindOf(o.options) === "yesNo") {
    const n = o.options.length;
    const w = (room.w - OPTION_GAP * (n - 1)) / n;
    if (w < 36 || room.h < 48) return null;
    return o.options
      .map((option, i) => {
        const box = { x: room.x + i * (w + OPTION_GAP), y: room.y, w, h: 48 };
        const words = { size: w < 96 ? 12 : 14, lineHeight: 1.2, fill: c.ink, weight: 700 };
        return slip(box) + centredSvg(option, { ...box, x: box.x + 4, w: w - 8 }, words);
      })
      .join("");
  }
  const words = { size: 14, lineHeight: 1.2, fill: c.ink, weight: 500 };
  const column = { x: room.x + 10, w: Math.max(1, room.w - 20) };
  let top = room.y;
  const rows = o.options.map((option) => {
    const lines = wrapLines(option, column.w, words.size);
    const tall = lines.length * words.size * words.lineHeight;
    const box = { ...room, y: top, h: Math.max(36, tall + 8) };
    top += box.h + OPTION_GAP;
    return slip(box) + linesSvg(lines, column, box.y + (box.h - tall) / 2, words);
  });
  return top - OPTION_GAP > room.y + room.h ? null : rows.join("");
}

/**
 * A vote: its question, its options laid out for what it is, and at its foot
 * how many have voted. In a box too small for that the options are one line of
 * words after another, as many as fit.
 */
export function votingSvg(o: WhiteboardVoting, x: number, y: number, c: BoxColors): string {
  const total = Object.keys(o.votes).length;
  const column = { x: x + 12, w: Math.max(1, o.w - 24) };
  const asked = { size: 13, lineHeight: 1.3, fill: c.ink, weight: 600 };
  const question = wrapLines(o.question || "Untitled vote", column.w, 13);
  const under = y + 16 + question.length * 17;
  const room = { ...column, y: under, h: y + o.h - 28 - under };
  const options =
    room.h > 0 && (voteKindOf(o.options) === "estimate" ? cardsSvg : slipsSvg)(o, room, c);
  let words: string;
  if (options) {
    words = linesSvg(question, column, y + 10, asked) + options;
  } else {
    // What fits over the count at its foot.
    const most = o.h - 38;
    const lines = atMost(question, Math.max(1, Math.floor(most / 17)));
    const offered = atMost(
      wrapLines(o.options.join(" · "), column.w, 11),
      Math.max(0, Math.floor((most - lines.length * 17) / 15))
    );
    words =
      linesSvg(lines, column, y + 10, asked) +
      linesSvg(offered, column, y + 14 + lines.length * 17, {
        size: 11,
        lineHeight: 1.35,
        fill: c.soft,
      });
  }
  const count = `${total} vote${total === 1 ? "" : "s"}${o.revealed ? "" : " (hidden)"}`;
  return (
    `<g>${sheetSvg(boxOf(o, x, y), c, { fill: c.card, stroke: c.pen, pen: 2 })}${words}` +
    `${wordsSvg(count, { x: x + 12, y: y + o.h - 10 }, { size: 12, fill: c.soft })}</g>`
  );
}

/**
 * An embed: what it leads to, drawn, over its name and its address, as on the
 * board, but the address on as many lines as fit: a drawing has no link to
 * open, so it is all there is.
 */
export function embedSvg(o: WhiteboardEmbed, x: number, y: number, c: BoxColors): string {
  const column = { x: x + 8, w: Math.max(1, o.w - 16) };
  // A box too flat for both has the address alone.
  const name = o.h < 42 ? [] : atMost(wrapLines(embedName(o.kind), column.w, 14), 1);
  const under = name.length * 24;
  const whole = wrapLines(embedAddress(o.src), column.w, 12);
  const size = embedArtSize(o.h);
  const over = size > 0 && size + 4 + under + whole.length * 18 <= o.h - 16 ? size + 4 : 0;
  const address = atMost(whole, Math.max(1, Math.floor((o.h - under - 16) / 18)));
  const top = y + (o.h - over - under - address.length * 18) / 2 + over;
  const { drawing, tone } = embedLook(o.kind);
  return (
    `<g>${sheetSvg(boxOf(o, x, y), c, { corners: CARD_CORNERS, fill: c.card, stroke: c.pen })}` +
    (over
      ? artSvg(drawing, { x: x + (o.w - size) / 2, y: top - over, size }, c, PIGMENT_PALETTE[tone])
      : "") +
    linesSvg(name, column, top, { size: 14, lineHeight: 1.4, fill: c.ink, weight: 500 }, true) +
    linesSvg(address, column, top + under, { size: 12, lineHeight: 1.5, fill: c.soft }, true) +
    `</g>`
  );
}
