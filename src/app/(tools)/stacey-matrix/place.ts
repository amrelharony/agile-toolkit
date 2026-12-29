/**
 * Where things stand on the matrix. A value's place is exact: 0 to 1 runs from
 * edge to edge less a margin, so a pin on 0 or 1 is still whole. Pins that would
 * cover each other stand aside, near their place and in their own region.
 * Everything here is in percent of the map, from its top left. Pure.
 */

import type { StaceyItem } from "@/lib/stores/workspace-types";
import { HIGH, LOW, listedIn, regionOf, type Region } from "./regions";

const MARGIN = 5;
const SPAN = 100 - 2 * MARGIN;

/** Where a value from 0 to 1 lies along its axis. */
export const along = (value: number) => MARGIN + Math.max(0, Math.min(1, value)) * SPAN;

interface Spot {
  x: number;
  y: number;
}
interface Box extends Spot {
  w: number;
  h: number;
}

const placeOf = (agreement: number, certainty: number): Spot => ({
  x: along(certainty),
  y: 100 - along(agreement),
});
const landAt = ({ x, y }: Spot) => regionOf((100 - y - MARGIN) / SPAN, (x - MARGIN) / SPAN);

/** The least distance between the middles of two pins: a pin's own width on a phone. */
const APART = 8.4;
const EDGE = 4.2;
const AWAY = [0, 0.5, 1, 1.5];
const WAYS = 12;

/** The free spot nearest to a place, in the same region; null when it is full around there. */
function freeSpot(place: Spot, taken: readonly Spot[]): Spot | null {
  const land = landAt(place);
  for (const away of AWAY) {
    for (let k = 0; k < (away ? WAYS : 1); k++) {
      const turn = (k / WAYS) * 2 * Math.PI;
      const spot = {
        x: place.x + Math.cos(turn) * away * APART,
        y: place.y + Math.sin(turn) * away * APART,
      };
      const inside = [spot.x, spot.y].every((v) => v >= EDGE && v <= 100 - EDGE);
      if (!inside || (away > 0 && landAt(spot) !== land)) continue;
      if (taken.every((t) => Math.hypot(t.x - spot.x, t.y - spot.y) > APART - 0.01)) return spot;
    }
  }
  return null;
}

export interface Pin {
  id: string;
  title: string;
  /** Its number, on the map and in its list. */
  n: number;
  region: Region;
  /** The exact place of its two values. */
  place: Spot;
  /** Where its head stands: there, or beside it. */
  head: Spot;
  /** Items there was no room for around here; it then counts them, with itself. */
  more: number;
}

export function placePins(items: readonly StaceyItem[]): Pin[] {
  const pins: Pin[] = [];
  items.forEach((it, i) => {
    const place = placeOf(it.agreement, it.certainty);
    const head = freeSpot(
      place,
      pins.map((p) => p.head)
    );
    if (head) {
      const { id, title } = it;
      pins.push({ id, title, n: i + 1, region: listedIn(it), place, head, more: 0 });
      return;
    }
    const far = (p: Pin) => Math.hypot(p.place.x - place.x, p.place.y - place.y);
    // The nearest; of those on the same place, the last.
    pins.reduce((best, p) => (far(p) <= far(best) ? p : best)).more++;
  });
  return pins;
}

/** Where the next pin would land, were it added now; null where there is no more room. */
export function nextPin(pins: readonly Pin[], agreement: number, certainty: number) {
  const place = placeOf(agreement, certainty);
  const head = freeSpot(
    place,
    pins.map((p) => p.head)
  );
  return head && { place, head };
}

/** Whether a pin had to stand aside: it then has a line back to its place. */
export const isAside = (p: { place: Spot; head: Spot }) =>
  Math.hypot(p.place.x - p.head.x, p.place.y - p.head.y) > 1;

const [LEFT, RIGHT] = [along(LOW), along(HIGH)];
const [TOP, BOTTOM] = [100 - RIGHT, 100 - LEFT];

/** The lines between the regions, for the map's paint. */
export const BORDERS = { left: LEFT, right: RIGHT, top: TOP, bottom: BOTTOM };

const land = (x1: number, y1: number, x2: number, y2: number, right = false) => ({
  x: x1,
  y: y1,
  w: x2 - x1,
  h: y2 - y1,
  right,
});
type Land = ReturnType<typeof land>;

/** The parts of the map that get a name and a picture, each in the first of its places with room. */
const LANDS: { key: string; region: Region; at: Land[] }[] = [
  { key: "simple", region: "simple", at: [land(RIGHT, 0, 100, TOP, true)] },
  { key: "agreed", region: "complicated", at: [land(0, 0, LEFT, TOP)] },
  { key: "certain", region: "complicated", at: [land(RIGHT, BOTTOM, 100, 100, true)] },
  {
    key: "complex",
    region: "complex",
    at: [
      land(0, TOP, LEFT, BOTTOM),
      land(RIGHT, TOP, 100, BOTTOM, true),
      land(LEFT, 0, RIGHT, TOP),
      land(LEFT, BOTTOM, RIGHT, 100),
    ],
  },
  { key: "chaotic", region: "chaotic", at: [land(0, BOTTOM, LEFT, 100)] },
];

/** How much of a phone's map a name takes across (at 12 px), and a line of it down. */
const NAME_W: Record<Region, number> = { simple: 19, complicated: 30, complex: 23, chaotic: 21 };
const NAME_H = 7;
/** A picture's side, and the smaller one it takes where pins leave no room for that. */
const PICTURES = [17, 12.5];

const meet = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Where a name may stand in its land: at the outer side or the inner one, at the top, the foot or half-way. */
function nameSpots(l: Land, w: number): Box[] {
  const outer = l.right ? l.x + l.w - 2 - w : l.x + 2;
  const inner = l.right ? l.x + 2 : l.x + l.w - 2 - w;
  const top = 1.5;
  const foot = l.h - NAME_H - 1.5;
  return [0, 1, 0.5, 0.25, 0.75].flatMap((share) =>
    [outer, inner].map((x) => ({ x, y: l.y + top + share * (foot - top), w, h: NAME_H }))
  );
}

/** Where its picture may: under the name's own place first, then ever further from there. */
function pictureSpots(l: Land, side: number): Box[] {
  const room = { w: l.w - side - 2, h: l.h - side - 2 };
  const first = { x: l.right ? room.w - 1 : 1, y: NAME_H + 1 };
  const spots: Box[] = [];
  for (let dx = 0; dx <= room.w; dx += room.w / 8)
    for (let dy = 0; dy <= room.h; dy += room.h / 8)
      spots.push({ x: l.x + 1 + dx, y: l.y + 1 + dy, w: side, h: side });
  const far = (b: Box) => Math.hypot(b.x - l.x - 1 - first.x, b.y - l.y - 1 - first.y);
  return spots.sort((a, b) => far(a) - far(b));
}
/** A drawing leaves its own edge white. */
const inked = ({ x, y, w, h }: Box): Box => ({ x: x + 1, y: y + 1, w: w - 2, h: h - 2 });

const PICTURE_SPOTS = new Map(
  LANDS.flatMap(({ at }) => at.map((l) => [l, PICTURES.flatMap((side) => pictureSpots(l, side))]))
);

export interface Label {
  key: string;
  region: Region;
  name: Box;
  right: boolean;
  /** Left out where pins stand all over the land. */
  picture?: Box;
}

/** The regions' names and pictures, clear of the pins wherever there is room for them. */
export function placeLabels(pins: readonly Pin[]): Label[] {
  const heads = pins.map(({ head }) => ({
    x: head.x - EDGE,
    y: head.y - EDGE,
    w: 2 * EDGE,
    h: 2 * EDGE,
  }));
  const clear = (b: Box) => !heads.some((p) => meet(b, p));
  return LANDS.map(({ key, region, at }) => {
    const label = (l: Land): Label & { shown: boolean } => {
      const spots = nameSpots(l, NAME_W[region]);
      const free = spots.find(clear);
      const name = free ?? spots[0];
      const picture = PICTURE_SPOTS.get(l)?.find((b) => clear(inked(b)) && !meet(inked(b), name));
      return { key, region, name, right: l.right, picture, shown: free !== undefined };
    };
    const labels = at.map(label);
    return labels.find((l) => l.shown && l.picture) ?? labels.find((l) => l.shown) ?? labels[0];
  });
}
