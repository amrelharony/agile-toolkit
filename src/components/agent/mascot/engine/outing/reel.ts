/**
 * A scene of the page sheets as it runs: each picture, how long it shows and how far the
 * site has carried it by then; and what it needs of the page (place.ts Shape). Made from the
 * film's line in acts.ts, whose places are read off the drawing, and the sheet's measures
 * (sheets.ts), once, when somebody wants to play it.
 */

import { beats } from "../album-script";
import type { Film, PageAct } from "./acts";
import type { Rect } from "./spots";
import type { Shape } from "./place";
import { PAGE_SHEETS, type Box, type PageSheet } from "./sheets";

export interface Shot {
  slot: number;
  ms: number;
  /** When it begins, in ms from the film's start. */
  from: number;
  /** Where the cell's top left goes, in units from the anchor. */
  x: number;
  y: number;
}

/** Where the figures are over some rounds, for a film that carries them along. */
export function shapeFor(reel: Reel, rounds: number): Shape {
  const { shape, step } = reel;
  if (rounds < 2 || !reel.film.loop || (Math.abs(step.x) < 1 && Math.abs(step.y) < 1)) return shape;
  const boxes = Array.from({ length: rounds }, (_, i) => i).flatMap((i) =>
    shape.boxes.map((b) => ({
      left: b.left + step.x * i,
      right: b.right + step.x * i,
      top: b.top + step.y * i,
      bottom: b.bottom + step.y * i,
    }))
  );
  const far = (rounds - 1) * (shape.use === "side" ? step.y : step.x);
  return { ...shape, boxes, on: [shape.on[0] + Math.min(0, far), shape.on[1] + Math.max(0, far)] };
}

export interface Reel {
  act: PageAct;
  film: Film;
  shots: readonly Shot[];
  /** One round of it, ms. */
  ms: number;
  /** How far a round has carried them. */
  step: { x: number; y: number };
  shape: Shape;
}

const slotsRow = (slot: number): 0 | 1 => (slot > 4 ? 1 : 0);

/** A place on the drawing (px of the slot), in units from the cell's top left. */
export const onCell = (sheet: PageSheet, x: number, y: number): [number, number] => [
  sheet.o[0] + x * sheet.u,
  sheet.o[1] + y * sheet.u,
];

/** Where the anchor is in a slot's cell: what of the drawing goes onto the part. */
function anchorIn(act: PageAct, film: Film, sheet: PageSheet, slot: number): [number, number] {
  const row = slotsRow(slot);
  const bar: Box | null = sheet.bar?.[row] ?? sheet.bar?.[row === 0 ? 1 : 0] ?? null;
  if (act.hold !== undefined) return [0, onCell(sheet, 0, act.hold)[1]];
  if (!bar) return act.use === "top" ? [0, sheet.floor ?? sheet.box[slot - 1][3]] : [0, 0];
  const { wall } = film;
  const [left, top, right, bottom] = bar;
  switch (act.use) {
    case "under":
      return [0, bottom];
    case "side":
      return [wall === "left" ? right : left, 0];
    case "beside":
      return [wall === "left" ? right : left, bottom];
    case "through":
      return [left, top];
    default:
      return [0, top];
  }
}

const reels = new Map<Film, Reel>();

export function reelOf(act: PageAct, film: Film = act.films[0]): Reel {
  const known = reels.get(film);
  if (known) return known;
  const sheet = PAGE_SHEETS[act.code] as PageSheet;
  const line = beats(film.line);
  const shots: Shot[] = [];
  let [t, x, y] = [0, 0, 0];
  const move = (slot: number) => {
    x += (film.dx?.[slot - 1] ?? 0) * sheet.u;
    y -= (film.dy?.[slot - 1] ?? 0) * sheet.u;
  };
  line.forEach(([slot, ms], i) => {
    // The first picture is where it is; a held one hasn't gone anywhere either.
    if (i > 0 && line[i - 1][0] !== slot) move(slot);
    const [ax, ay] = anchorIn(act, film, sheet, slot);
    shots.push({ slot, ms, from: t, x: x - ax, y: y - ay });
    t += ms;
  });
  // What comes down to its place ends on it, and starts that much higher.
  if (film.lands) for (const s of shots) [s.x, s.y] = [s.x - x, s.y - y];
  const before = film.lands ? { x: 0, y: 0 } : { x, y };
  // Back to its first picture: what a round has come to.
  move(line[0][0]);
  const step = film.loop ? { x, y } : before;
  const reel: Reel = { act, film, shots, ms: t, step, shape: shapeOf(act, film, sheet, shots) };
  reels.set(film, reel);
  return reel;
}

function shapeOf(act: PageAct, film: Film, sheet: PageSheet, shots: readonly Shot[]): Shape {
  const boxes = new Map<string, Rect>();
  let [a, b] = [Infinity, -Infinity];
  for (const s of shots) {
    const [left, top, right, bottom] = sheet.box[s.slot - 1];
    boxes.set(`${s.slot},${Math.round(s.x)},${Math.round(s.y)}`, {
      left: left + s.x,
      top: top + s.y,
      right: right + s.x,
      bottom: bottom + s.y,
    });
    const on = (sheet.bar ? sheet.on : sheet.feet)?.[s.slot - 1];
    if (!on) continue;
    const off = act.use === "side" ? s.y : s.x;
    a = Math.min(a, on[0] + off);
    b = Math.max(b, on[1] + off);
  }
  // It hangs from a rope of the site's own: that's what has to end on the part.
  if (act.thread && a > b) {
    const [mid] = onCell(sheet, act.thread[2], 0);
    a = Math.min(...shots.map((s) => mid + s.x)) - 4;
    b = Math.max(...shots.map((s) => mid + s.x)) + 4;
  }
  // What comes down on a thread is behind the part until it's below it.
  if (act.use === "under" && film.lands)
    boxes.forEach((b, key) => boxes.set(key, { ...b, top: Math.max(0, b.top) }));
  const bar = sheet.bar?.[0] ?? sheet.bar?.[1];
  // A small seat is meant to be small: what hangs over its ends is the joke.
  if (bar && act.use === "top" && bar[2] - bar[0] < 330 * sheet.u) {
    a = Math.max(a, bar[0]);
    b = Math.min(b, bar[2]);
  }
  return {
    use: act.use,
    boxes: Array.from(boxes.values()),
    on: a < b ? [a, b] : [0, 0],
    wall: film.wall,
    ...(act.use === "beside" && bar ? { block: { w: bar[2] - bar[0], h: bar[3] - bar[1] } } : {}),
  };
}

/** The shot showing `ms` into a film; round again for a loop, else the last one held. */
export function shotAt(reel: Reel, ms: number): { shot: Shot; round: number } {
  const { shots } = reel;
  let round = 0;
  let t = Math.max(0, ms);
  if (reel.film.loop && reel.ms > 0) {
    round = Math.floor(t / reel.ms);
    t -= round * reel.ms;
  }
  for (let i = shots.length - 1; i > 0; i--)
    if (t >= shots[i].from) return { shot: shots[i], round };
  return { shot: shots[0], round };
}

/** The point of Amr that a flight carries: the middle of him, at his soles, in the cell. */
export function footOf(reel: Reel, at: "first" | "last"): { x: number; y: number } {
  const sheet = PAGE_SHEETS[reel.act.code] as PageSheet;
  const shot = at === "first" ? reel.shots[0] : reel.shots[reel.shots.length - 1];
  const mid = reel.film.mid?.[at === "first" ? 0 : 1] ?? 192;
  return {
    x: shot.x + onCell(sheet, mid, 0)[0],
    y: shot.y + sheet.box[shot.slot - 1][3],
  };
}
