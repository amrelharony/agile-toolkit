/**
 * Where everything on a personal map stands: the name in the middle, its
 * branches out to both sides, each with its label and the lines on it as
 * leaves. A phone has no room for the lines (the cards right under the map
 * hold them), so there the branches go down one side, a bare leaf for each
 * line. In CSS px, for the width the page has, so the words keep their size.
 * Pure: no React.
 */

import { cutToWidth, textWidth } from "@/lib/charts/chart-text";
import { seedFrom } from "@/lib/ink/rng";
import type { InkTone } from "@/lib/ink/types";
import { MAP_BRANCHES } from "@/lib/know-each-other/prompts";

/** Narrower than this, the branches hang under the name on one side. */
export const MAP_TWO_SIDES = 560;
/** Drawn this wide until the page has been measured. */
export const MAP_DEFAULT_WIDTH = 672;

const TAG_H = 27;
const LEAF_H = 21;
const LEAVES_UNDER = 5;
const GAP = 17;
const PHONE_GAP = 9;
/** On a phone: from the label to its first leaf, and from leaf to leaf. */
const FIRST_LEAF = 13;
const NEXT_LEAF = 12;
const EDGE = 6;
/** From a branch's inner edge to its stem, to its leaves and to their words. */
const STEM = 13;
const LEAF_AT = 23;
const WORDS_AT = 41;
/** The name is set larger than the 12 px the widths are worked out for. */
export const NAME_SIZE = 15;

const TONES: readonly InkTone[] = [
  "wood",
  "accent2",
  "moss",
  "accent3",
  "accent",
  "warning",
  "plum",
  "info",
];

/** The paint a branch always has: on the map, and on the notes of its card. */
export function branchTone(id: string): InkTone {
  const at = MAP_BRANCHES.findIndex((b) => b.id === id);
  return TONES[(at >= 0 ? at : seedFrom(id)) % TONES.length];
}

export interface MapBranch {
  id: string;
  label: string;
  items: readonly string[];
}

export interface PlacedBranch {
  id: string;
  tone: InkTone;
  /** 1 grows to the right, -1 to the left. */
  dir: 1 | -1;
  /** Where the branch meets its label. */
  x: number;
  y: number;
  /** The label's box and its words. */
  tag: { x: number; y: number; w: number; h: number; text: string };
  /** The stem under the label, or null where the twig runs on from it. */
  stemX: number | null;
  /** One for each line; `words` is where the line is written, if it is. */
  leaves: { x: number; y: number; words: { x: number; text: string } | null }[];
}

export interface PlacedMap {
  width: number;
  height: number;
  name: { x: number; y: number; rx: number; ry: number; text: string };
  branches: PlacedBranch[];
  /** The trunk the branches leave on a phone: from the name down to the last of them. */
  trunk: { x: number; from: number; to: number } | null;
}

const blockHeight = (b: MapBranch) =>
  TAG_H + (b.items.length > 0 ? LEAVES_UNDER + b.items.length * LEAF_H : 0);

const stack = (list: readonly MapBranch[]) =>
  list.reduce((sum, b) => sum + blockHeight(b), 0) + GAP * Math.max(0, list.length - 1);

/** How many of the branches, in their order, go right so the two sides are as even as they can be. */
function rightHand(list: readonly MapBranch[]): number {
  let best = Math.ceil(list.length / 2);
  let least = Infinity;
  for (let k = 0; k <= list.length; k++) {
    const off = Math.abs(stack(list.slice(0, k)) - stack(list.slice(k)));
    if (off <= least) {
      best = k;
      least = off;
    }
  }
  return best;
}

function tagOf(b: MapBranch, x: number, y: number, dir: 1 | -1, room: number) {
  const text = cutToWidth(b.label, room - 20);
  const w = Math.min(room, Math.round(textWidth(text)) + 20);
  return { x: dir === 1 ? x : x - w, y, w, h: TAG_H, text };
}

/** A branch with its lines written under the label. */
function place(b: MapBranch, x: number, top: number, dir: 1 | -1, room: number): PlacedBranch {
  const under = top + TAG_H + LEAVES_UNDER;
  return {
    id: b.id,
    tone: branchTone(b.id),
    dir,
    x,
    y: top + TAG_H / 2,
    tag: tagOf(b, x, top, dir, room),
    stemX: x + dir * STEM,
    leaves: b.items.map((t, i) => ({
      x: x + dir * LEAF_AT,
      y: under + LEAF_H * (i + 0.5),
      words: { x: x + dir * WORDS_AT, text: cutToWidth(t, room - WORDS_AT) },
    })),
  };
}

/** A branch on a phone: its label, and a twig of leaves running on from it. */
function placeRow(b: MapBranch, x: number, top: number, room: number): PlacedBranch {
  const twig = b.items.length > 0 ? FIRST_LEAF + b.items.length * NEXT_LEAF : 0;
  const tag = tagOf(b, x, top, 1, room - twig);
  const y = top + TAG_H / 2;
  return {
    id: b.id,
    tone: branchTone(b.id),
    dir: 1,
    x,
    y,
    tag,
    stemX: null,
    leaves: b.items.map((_, i) => ({
      x: tag.x + tag.w + FIRST_LEAF + i * NEXT_LEAF,
      y,
      words: null,
    })),
  };
}

export function layoutMap(
  name: string,
  branches: readonly MapBranch[],
  boxWidth: number
): PlacedMap {
  const width = boxWidth > 0 ? boxWidth : MAP_DEFAULT_WIDTH;
  const twoSides = width >= MAP_TWO_SIDES;
  const k = NAME_SIZE / 12;
  const text = cutToWidth(name, (twoSides ? 118 : Math.min(200, width - 60)) / k);
  const rx = Math.max(40, Math.round((textWidth(text) * k) / 2) + 17);
  const ry = 25;

  if (!twoSides) {
    const cy = ry + EDGE;
    const trunkX = EDGE + 16;
    const x = trunkX + 28;
    const top = cy + ry + PHONE_GAP;
    const placed = branches.map((b, i) =>
      placeRow(b, x, top + i * (TAG_H + PHONE_GAP), width - x - EDGE)
    );
    const last = placed[placed.length - 1];
    return {
      width,
      height: Math.ceil(last ? last.tag.y + TAG_H + EDGE : cy + ry + EDGE),
      name: { x: EDGE + rx, y: cy, rx, ry, text },
      branches: placed,
      trunk: last ? { x: trunkX, from: cy, to: last.y } : null,
    };
  }

  const cx = width / 2;
  const reach = Math.min(84, Math.max(46, (width / 2 - rx) * 0.24));
  const room = width / 2 - rx - reach - EDGE;
  const right = rightHand(branches);
  const sides = [branches.slice(0, right), branches.slice(right)] as const;
  const height = Math.ceil(Math.max(stack(sides[0]), stack(sides[1]), ry * 2 + 8) + EDGE * 2);
  const cy = height / 2;
  return {
    width,
    height,
    name: { x: cx, y: cy, rx, ry, text },
    branches: sides.flatMap((side, s) => {
      const dir = s === 0 ? 1 : -1;
      let top = cy - stack(side) / 2;
      return side.map((b) => {
        const p = place(b, cx + dir * (rx + reach), top, dir, room);
        top += blockHeight(b) + GAP;
        return p;
      });
    }),
    trunk: null,
  };
}
