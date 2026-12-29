/**
 * Where everything stands in the matrix's drawings: the criteria's weights in
 * their box, the bar under a score, and the two best options on the scales. Pure,
 * in px, so the drawings and their tests read the same places.
 */

import { axisName, cutToWidth, textWidth } from "@/lib/charts/chart-text";
import { cellOf, tieMargin, type CriterionShare, type MatrixResult } from "@/lib/weighted/model";
import type { InkTone } from "@/lib/ink/types";
import type { WeightedOption } from "@/lib/stores/workspace-types";

/** Paints that name no state: a criterion keeps its own on every drawing of the page. */
const PAINTS: readonly InkTone[] = ["accent2", "wood", "moss", "plum", "accent", "accent3"];

export const paintAt = (index: number): InkTone => PAINTS[index % PAINTS.length];

/** A name over at most two lines of `room` px, or none where a word of it has no room. */
export function nameLines(name: string, room: number): string[] {
  const words = name.trim().split(/\s+/);
  if (words.some((w) => textWidth(w) > room)) return [];
  const [first, ...rest] = words;
  const lines = [first];
  for (const word of rest) {
    const joined = `${lines[lines.length - 1]} ${word}`;
    if (textWidth(joined) <= room) lines[lines.length - 1] = joined;
    else lines.push(word);
  }
  return lines.length <= 2 ? lines : [];
}

/** The side of a weight's picture beside `max`, the heaviest: its brass goes by its weight. */
export function weightSide(weight: number, max: number, full = 30): number {
  if (!(weight > 0) || !(max > 0)) return 0;
  return Math.max(7, full * Math.sqrt(Math.min(1, weight / max)));
}

export interface TraySlot {
  id: string;
  index: number;
  x: number;
  width: number;
  /** The share, where the weight is wide enough to have it written on. */
  percent?: string;
  lines: string[];
  /** The middle of its name, on which line it starts, and a stem up to the weight from a lower one. */
  name: { x: number; row: number; stem: boolean };
}

/** Names on one line each need at most this many lines, or the box is too crowded for any. */
const NAME_ROWS = 4;
const NAME_GAP = 8;

/**
 * The names of weights too narrow for them: each on the first line where it has
 * room, as near under its own weight as the box's ends allow. All of them or none:
 * a weight without a name beside ones that have it reads as one left out.
 */
function nameRows(slots: readonly TraySlot[], names: readonly string[], width: number): TraySlot[] {
  const rows: { from: number; to: number }[][] = [];
  const placed: TraySlot[] = [];
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const text = cutToWidth(names[i], width);
    const half = textWidth(text) / 2;
    const middle = slot.x + slot.width / 2;
    const x = Math.max(half, Math.min(width - half, middle));
    const free = (r: number) =>
      (rows[r] ?? []).every((n) => x - half >= n.to + NAME_GAP || x + half <= n.from - NAME_GAP);
    let row = 0;
    while (!free(row)) row++;
    if (row >= NAME_ROWS) return slots.map((s) => ({ ...s, lines: [] }));
    (rows[row] ??= []).push({ from: x - half, to: x + half });
    placed.push({ ...slot, lines: [text], name: { x, row, stem: false } });
  }
  return placed.map((s) => {
    const middle = s.x + s.width / 2;
    const clear = rows
      .slice(0, s.name.row)
      .every((row) => row.every((n) => middle < n.from - 2 || middle > n.to + 2));
    return { ...s, name: { ...s.name, stem: s.name.row > 0 && clear } };
  });
}

/**
 * The counted criteria side by side over `width` px, each as wide as its share.
 * Every name stands under its own weight, over two lines at most, where all of
 * them have the room; else they take turns on the lines (nameRows).
 */
export function traySlots(
  criteria: readonly CriterionShare[],
  percents: ReadonlyMap<string, number>,
  width: number
): TraySlot[] {
  let x = 0;
  const names: string[] = [];
  const slots = criteria.flatMap((c, index) => {
    if (!c.active) return [];
    names.push(c.name.trim());
    const slot: TraySlot = {
      id: c.id,
      index,
      x,
      width: c.share * width,
      percent: c.share * width >= 34 ? `${percents.get(c.id) ?? 0}%` : undefined,
      lines: nameLines(c.name, c.share * width - 8),
      name: { x: x + (c.share * width) / 2, row: 0, stem: false },
    };
    x += slot.width;
    return [slot];
  });
  return slots.every((s) => s.lines.length > 0) ? slots : nameRows(slots, names, width);
}

/** The thickest a score's bar gets, in px. */
export const BAR_THICK = 12;

/**
 * A score's bar: as long as the score and as thick as its criterion's weight, so
 * the ink in it is what the score adds to the Total.
 */
export function scoreBar(
  score: number,
  weight: number,
  maxWeight: number,
  top: number
): { length: number; thick: number } {
  if (!(weight > 0) || !(maxWeight > 0)) return { length: 0, thick: 0 };
  return {
    length: Math.max(0, Math.min(100, (score / top) * 100)),
    // Thinner than this and the bar can't be seen at all.
    thick: Math.max(1.5, (BAR_THICK * weight) / maxWeight),
  };
}

export interface Slab {
  id: string;
  index: number;
  name: string;
  /** Score × weight. */
  points: number;
}

export interface Pan {
  name: string;
  total: number;
  /** From the plate up, the heaviest criterion first. */
  slabs: Slab[];
}

export interface Weighing {
  /** The leader, then the option closest behind it. */
  pans: [Pan, Pan];
  /** How far the beam goes down on the leader's side: 0 level, 1 as far as it can. */
  lean: number;
}

/** The dial's needle passes out of "a tie" at a quarter of its way. */
export const TIE_SHARE = 0.25;

/**
 * The two best options, weighed. None while fewer than two have every score, or
 * while an unfinished one is sure to overtake them: those two aren't the contest.
 */
export function weighing(
  result: MatrixResult,
  options: readonly WeightedOption[]
): Weighing | null {
  const best = result.options.filter((o) => o.total !== null).slice(0, 2);
  if (best.length < 2 || result.overtakers.length > 0) return null;
  const active = result.criteria
    .map((c, index) => ({ ...c, index }))
    .filter((c) => c.active)
    .sort((a, b) => b.weight - a.weight || a.index - b.index);
  const pans = best.map((o): Pan => {
    const row = options.find((x) => x.id === o.id);
    return {
      name: o.name,
      total: o.total ?? 0,
      slabs: active.map((c) => {
        const cell = row ? cellOf(row, c.id) : null;
        const score = cell?.kind === "scored" ? cell.value : 0;
        return { id: c.id, index: c.index, name: c.name, points: score * c.weight };
      }),
    };
  });
  const margin = tieMargin(active);
  const gap = pans[0].total - pans[1].total;
  return {
    pans: [pans[0], pans[1]],
    lean: margin > 0 ? Math.min(1, (gap / margin) * TIE_SHARE) : 0,
  };
}

/** The scales' own measures, in px. */
export const SCALES = { height: 238, plate: 150, stack: 118, drop: 15 };

export interface PanPlace {
  pan: Pan;
  /** The middle of the plate, and its top. */
  x: number;
  plate: number;
  half: number;
  slabs: (Slab & { y: number; height: number })[];
  /** Where the stack ends. */
  top: number;
  lines: string[];
}

/** Both pans at `width` px: the slabs' heights are their points on one scale. */
export function scalesLayout(w: Weighing, width: number): PanPlace[] {
  const half = Math.min(78, (width - 24) / 4);
  const perPoint = SCALES.stack / Math.max(...w.pans.map((p) => p.total), 1e-9);
  return w.pans.map((pan, i) => {
    const plate = SCALES.plate + (i === 0 ? 1 : -1) * w.lean * SCALES.drop;
    let y = plate;
    const slabs = pan.slabs.map((s) => {
      const height = s.points * perPoint;
      y -= height;
      return { ...s, y, height };
    });
    const room = (width - housingWidth(width)) / 2 - 8;
    return {
      pan,
      x: i === 0 ? half + 5 : width - half - 5,
      plate,
      half,
      slabs,
      top: y,
      lines: splitLines(axisName(pan.name, room), room),
    };
  });
}

/** The scales' body, between the two names. */
export const housingWidth = (width: number) => Math.min(108, Math.max(78, width * 0.27));

/** `axisName` joins its lines with spaces: put them back apart. */
function splitLines(text: string, room: number): string[] {
  const out: string[] = [];
  for (const word of text.split(" ")) {
    const joined = `${out[out.length - 1]} ${word}`;
    if (out.length > 0 && textWidth(joined) <= room) out[out.length - 1] = joined;
    else out.push(word);
  }
  return out;
}
