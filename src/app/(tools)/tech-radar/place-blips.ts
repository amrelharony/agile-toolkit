/**
 * Where each blip's dot goes on the radar: a spot of its own in its ring and
 * quadrant, taken from its id so it stays put, then moved apart from its
 * neighbours until every number can be read. Dots used to stay where the id
 * put them, so two in one wedge could print over each other.
 */

export const RADAR_SIZE = 300;
export const RADAR_CENTER = RADAR_SIZE / 2;
export const RADAR_RADIUS = RADAR_CENTER - 6;
export const DOT_RADIUS = 8;
/** The slips with the rings' names lie on the axis to the right of the middle. */
export const NAME_HEIGHT = 14;

/** Degrees kept free on each side of a quadrant. */
const SIDE_ROOM = 6;
const ROUNDS = 80;
/** How far a push between two dots turns, in radians. */
const TURN = 0.2;
/** About how many dots of 8 one wedge of each ring holds side by side. A fuller one sets them closer. */
const WEDGE_HOLDS = [4, 9, 15, 21];

export interface BlipPlace {
  id: string;
  /** 0 (Adopt, in the middle) to 3 (Hold). */
  ring: number;
  /** The quadrant, clockwise from the top right, 0 to 3. */
  sector: number;
}

/** Cheap djb2 string hash, returns a non-negative integer in [0, 2^31). */
function djb2(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

const between = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
/** How near its ring's two edges a dot may come: it doesn't sit on the divider. */
const ringEdges = (ring: number, dot: number) => ({
  inner: (ring / 4) * RADAR_RADIUS + dot + 1,
  outer: ((ring + 1) / 4) * RADAR_RADIUS - dot - 1,
});

/** Offsets from the middle of the radar. */
interface Spot {
  x: number;
  y: number;
}

/**
 * The spot a blip's id gives it. Two independent hashes (one for the angle,
 * one for the distance), so dots within a wedge spread across both axes.
 */
function ownSpot({ id, ring, sector }: BlipPlace, dot: number): Spot {
  const r1 = (djb2(id) % 1000) / 1000;
  const r2 = (djb2(id + "_y") % 1000) / 1000;
  const { inner, outer } = ringEdges(ring, dot);
  const radius = inner + (outer - inner) * r2;
  const degrees = -90 + sector * 90 + SIDE_ROOM + r1 * (90 - 2 * SIDE_ROOM);
  const angle = (degrees * Math.PI) / 180;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

/** `spot`, or the nearest one inside the blip's own ring and quadrant. */
function inWedge(spot: Spot, { ring, sector }: BlipPlace, dot: number): Spot {
  const { inner, outer } = ringEdges(ring, dot);
  const middle = -45 + sector * 90;
  // How far round it is from the middle of its quadrant, -180 to 180.
  const turn = ((Math.atan2(spot.y, spot.x) * 180) / Math.PI - middle + 540) % 360;
  const side = 45 - SIDE_ROOM;
  const angle = ((middle + between(turn - 180, -side, side)) * Math.PI) / 180;
  const radius = between(Math.hypot(spot.x, spot.y), inner, outer);
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

/** The place of every blip's dot on the drawing, in the order given; `dot` is a dot's radius. */
export function placeBlips(
  blips: readonly BlipPlace[],
  dot = DOT_RADIUS
): { x: number; y: number }[] {
  const spots = blips.map((b) => ownSpot(b, dot));
  const count = blips.map(
    (b) => blips.filter((x) => x.ring === b.ring && x.sector === b.sector).length
  );
  // Two dots side by side, with their outlines, while the wedge has the room.
  const side = dot * 2 + 1;
  const holds = WEDGE_HOLDS.map((n) => n * (DOT_RADIUS / dot) ** 2);
  const apart = blips.map((b, i) => side * Math.min(1, Math.sqrt(holds[b.ring] / count[i])));
  // Above the names in the top right quadrant, below them in the bottom right one.
  const namesRoom = NAME_HEIGHT / 2 + dot + 4;
  // Adopt, in the middle, has room beside its name for two.
  const awayFromNames = blips.map((b, i) =>
    b.sector < 2 && (b.ring > 0 || count[i] <= 2) ? (b.sector === 0 ? -1 : 1) : 0
  );
  for (let round = 0; round < ROUNDS; round++) {
    let moved = false;
    for (let i = 0; i < spots.length; i++) {
      const way = awayFromNames[i];
      if (way === 0 || spots[i].y * way >= namesRoom) continue;
      spots[i] = inWedge({ x: spots[i].x, y: namesRoom * way }, blips[i], dot);
    }
    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        const [a, b] = [spots[i], spots[j]];
        const distance = Math.hypot(b.x - a.x, b.y - a.y);
        const wanted = Math.min(apart[i], apart[j]);
        if (distance >= wanted - 0.1) continue;
        moved = true;
        // Straight apart, turned a little: three in a row between the ring's two edges
        // would push each other back for ever. Two on one spot part any way they can.
        const angle = distance < 0.01 ? i + j * 2 : Math.atan2(b.y - a.y, b.x - a.x) + TURN;
        const push = (wanted - distance) / 2;
        const dx = Math.cos(angle) * push;
        const dy = Math.sin(angle) * push;
        spots[i] = inWedge({ x: a.x - dx, y: a.y - dy }, blips[i], dot);
        spots[j] = inWedge({ x: b.x + dx, y: b.y + dy }, blips[j], dot);
      }
    }
    if (!moved) break;
  }
  return spots.map((s) => ({ x: RADAR_CENTER + s.x, y: RADAR_CENTER + s.y }));
}
