/**
 * One outing, from the first picture to the last: Amr leaves his corner by balloon, by
 * paper plane or in a cape, lands on a button, has his moment there and comes home; or a
 * friend comes up from behind a card, does what it does up there and goes down again.
 *
 * It's a clockwork with no page in it, like a visit (company/visit.ts): `frame(now)` says
 * which pictures are up and where, what Amr's own figure does meanwhile and how the page's
 * part gives under them; the layer (mascot-outing.tsx) draws it.
 *
 * Places are px of the layer, with the anchor of a scene on the part's edge (place.ts) and
 * a flight's point at the flyer's soles.
 */

import { footOf, shotAt, type Reel, type Shot } from "./reel";
import type { React as Reaction } from "./acts";
import { PAGE_SHEETS, type PageSheet, type PageSheetId } from "./sheets";
import type { Use } from "./place";

export interface Point {
  x: number;
  y: number;
}

/** Where a scene plays: its anchor, and px a unit. */
export interface Place extends Point {
  scale: number;
}

/** What of a picture is behind the page: all of it past this line. */
export interface Clip {
  side: "below" | "above" | "left" | "right";
  at: number;
}

/** One picture on the layer. */
export interface Picture {
  key: string;
  code: PageSheetId;
  slot: number;
  /** The cell's top left, px. */
  x: number;
  y: number;
  /** Px a unit. */
  k: number;
  clip?: Clip;
  /** Pressed flat as they land, or not yet full-grown: so wide, so tall, about a point of the layer. */
  squash?: { x: number; y: number; at: Point };
  opacity?: number;
}

/** How they come onto a part, and how they go: up from behind it and down again, out of
 *  nothing beside it, straight from a flight, or as the drawing has it. */
export type Enter = "rise" | "pop" | "land" | "own";
export type Leave = "sink" | "pop" | "take-off" | "gone";

export interface Stop {
  kind: "stop";
  reel: Reel;
  at: Place;
  /** Rounds of a loop. */
  rounds: number;
  enter: Enter;
  leave: Leave;
}

export type Course = "sway" | "line" | "dash" | "leap" | "sink";

export interface Trip {
  kind: "trip";
  reel: Reel;
  /** Null is his corner, wherever that is by then. */
  from: Point | null;
  to: Point | null;
  scale: readonly [from: number, to: number];
  course: Course;
  ms: number;
  /** The film runs once over the whole way, instead of round and round. */
  fit?: boolean;
  /** Pictures before he's off, standing where he is: how much of the film that is, ms. */
  ready?: number;
  /** He goes down behind an edge at the end of it, to come up as the next scene begins … */
  dive?: Hidden;
  /** … or comes up from behind one first. */
  emerge?: Hidden;
}

/** An edge to be behind, and how far behind it nothing is seen any more, px. */
export interface Hidden extends Clip {
  far: number;
}

export type Leg = Stop | Trip;

export interface OutingPlan {
  legs: readonly Leg[];
  /** Amr himself is away from his corner for it. */
  away: boolean;
  /** Motion reduced: the one picture of it, held, and nobody travels. */
  still?: { slot: number; ms: number };
}

export interface OutingHooks {
  /** His corner: his soles, px of the layer, and px a unit there. */
  home(): Place;
}

export interface OutingFrame {
  pictures: Picture[];
  /** Amr's own figure is away. */
  away: boolean;
  /** What the page's part does now; the same object as long as it does that. */
  part: Reaction | null;
  /** The leg being played. */
  leg: number;
  done: boolean;
}

export interface Outing {
  readonly plan: OutingPlan;
  frame(now: number): OutingFrame;
  /** Time to go: down behind the part (soon), out of sight where they are (fade), or gone (now). */
  leave(now: number, how: "soon" | "fade" | "now"): void;
  /** Whether anybody is still to be seen or to come. */
  over(): boolean;
}

const RISE_MS = 360;
const HOP_MS = 170;
const SINK_MS = 260;
const POP_MS = 240;
const LAND_MS = 190;
const FADE_MS = 160;
/** Behind an edge, or up from behind it, on the way. */
const DIVE_MS = 260;
/** With motion reduced, the one picture stays up so long. */
export const STILL_MS = 5000;
/** Feet, elbows and tails over the edge by no more than this don't have to be lifted over it. */
const OVERHANG = 7;

const clamp = (t: number): number => Math.min(1, Math.max(0, t));
const easeOut = (t: number): number => 1 - (1 - t) ** 3;
const easeIn = (t: number): number => t * t * t;
const easeInOut = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const gentle = (t: number): number => (1 - Math.cos(Math.PI * t)) / 2;
/** A little further than there, and back. */
const back = (t: number): number => 1 + 2.1 * (t - 1) ** 3 + 1.1 * (t - 1) ** 2;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

const flat = (by: number, at: Point) => ({ x: 1 + by * 0.5, y: 1 - by, at });
const sized = (by: number, at: Point) => ({ x: by, y: by, at });

/** The curve he flies: up first and then across, so that he comes down onto an edge. */
export function along(course: Course, a: Point, b: Point, t: number): Point {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const far = Math.hypot(dx, dy);
  const curve = (c1: Point, c2: Point, u: number): Point => {
    const v = 1 - u;
    const f = (p: number, q: number, r: number, s: number) =>
      v ** 3 * p + 3 * v * v * u * q + 3 * v * u * u * r + u ** 3 * s;
    return { x: f(a.x, c1.x, c2.x, b.x), y: f(a.y, c1.y, c2.y, b.y) };
  };
  switch (course) {
    case "sway": {
      const lift = Math.min(90, far * 0.3);
      const p = curve(
        { x: a.x, y: Math.min(a.y, b.y) + Math.abs(dy) * 0.3 - lift },
        { x: b.x, y: b.y - lift },
        gentle(t)
      );
      return { x: p.x + Math.sin(t * Math.PI * 4) * 9 * Math.sin(t * Math.PI), y: p.y };
    }
    case "line": {
      const u = gentle(t);
      const p = curve(
        { x: a.x + dx * 0.25, y: a.y + dy * 0.7 - 30 },
        { x: a.x + dx * 0.7, y: b.y - 46 },
        u
      );
      return { x: p.x, y: p.y + Math.sin(t * Math.PI * 3) * 6 * Math.sin(t * Math.PI) };
    }
    case "dash": {
      const u = easeInOut(t);
      return curve({ x: a.x + dx * 0.2, y: a.y - 40 }, { x: a.x + dx * 0.8, y: b.y - 34 }, u);
    }
    case "leap": {
      const high = Math.min(a.y, b.y) - Math.max(50, far * 0.16);
      return curve({ x: a.x + dx * 0.2, y: high - 30 }, { x: a.x + dx * 0.85, y: high }, t);
    }
    case "sink": {
      const u = gentle(t);
      const p = curve(
        { x: a.x + dx * 0.15, y: a.y - 34 },
        { x: b.x - dx * 0.1, y: b.y - Math.abs(dy) * 0.45 - 20 },
        u
      );
      return { x: p.x + Math.sin(t * Math.PI * 5) * 13 * Math.sin(t * Math.PI), y: p.y };
    }
  }
}

/** How long a flight takes: a pace of its own for each kind, never an age. */
export function flightMs(course: Course, a: Point, b: Point): number {
  const far = Math.hypot(b.x - a.x, b.y - a.y);
  const [pace, least, most] = {
    sway: [0.2, 1800, 4600],
    line: [0.32, 1500, 3800],
    dash: [0.72, 900, 1700],
    leap: [0.55, 620, 1200],
    sink: [0.19, 1700, 4800],
  }[course];
  return Math.round(Math.min(most, Math.max(least, far / pace)));
}

/** Behind which side of the edge a scene's figures come from and go to. */
function hiddenBy(use: Use, wall: "left" | "right" | undefined): Clip["side"] | null {
  if (use === "top" || use === "behind") return "below";
  if (use === "under") return "above";
  if (use === "side") return wall === "left" ? "left" : "right";
  return null;
}

/** How far behind the edge nothing of them is to be seen, in units. */
function depth(stop: Stop, side: Clip["side"]): number {
  const all = stop.reel.shape.boxes;
  if (side === "below") return -Math.min(...all.map((b) => b.top)) + 4;
  if (side === "above") return Math.max(...all.map((b) => b.bottom)) + 4;
  if (side === "left") return Math.max(...all.map((b) => b.right)) + 4;
  return -Math.min(...all.map((b) => b.left)) + 4;
}

const OUT: Record<Clip["side"], Point> = {
  below: { x: 0, y: 1 },
  above: { x: 0, y: -1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/** How far a picture hangs over the edge it comes up from, in units: legs, a tail. */
function overhang(reel: Reel, slot: number, side: Clip["side"]): number {
  const shot = reel.shots.find((s) => s.slot === slot) ?? reel.shots[0];
  const sheet = PAGE_SHEETS[reel.act.code] as PageSheet;
  const [left, top, right, bottom] = sheet.box[slot - 1];
  const over = {
    below: bottom + shot.y,
    above: -(top + shot.y),
    left: -(left + shot.x),
    right: right + shot.x,
  }[side];
  // What comes down on a thread starts behind the edge as it is.
  if (reel.act.use === "behind" || (reel.act.use === "under" && reel.film.lands)) return 0;
  return over <= OVERHANG ? 0 : over;
}

/** One scene on its part. */
function standing(stop: Stop, slot: number, at: Point, more: Partial<Picture>): Picture {
  return {
    key: "act",
    code: stop.reel.act.code,
    slot,
    x: at.x,
    y: at.y,
    k: stop.at.scale,
    ...more,
  };
}

/** Up from behind the edge; with legs that hang over it, up over it first and then down onto it. */
function comingUp(
  s: Stop,
  slot: number,
  base: Point,
  side: Clip["side"],
  edge: number,
  over: number,
  t: number
): Picture {
  const d = OUT[side];
  const deep = depth(s, side) * s.at.scale;
  const clip = { side, at: edge };
  if (!over) {
    const far = deep * (1 - back(clamp(t / RISE_MS)));
    return standing(s, slot, { x: base.x + d.x * far, y: base.y + d.y * far }, { clip });
  }
  if (t < RISE_MS) {
    const far = mix(deep, -over, easeOut(t / RISE_MS));
    return standing(s, slot, { x: base.x + d.x * far, y: base.y + d.y * far }, { clip });
  }
  const far = -over * (1 - easeIn(clamp((t - RISE_MS) / HOP_MS)));
  return standing(s, slot, { x: base.x + d.x * far, y: base.y + d.y * far }, {});
}

/** The same the other way: the legs up over the edge, and down behind it. */
function goingDown(
  s: Stop,
  slot: number,
  base: Point,
  side: Clip["side"],
  edge: number,
  over: number,
  t: number
): Picture {
  const d = OUT[side];
  const deep = depth(s, side) * s.at.scale;
  if (over && t < HOP_MS) {
    const far = -over * easeOut(t / HOP_MS);
    return standing(s, slot, { x: base.x + d.x * far, y: base.y + d.y * far }, {});
  }
  const far = mix(-over, deep, easeIn(clamp((t - (over ? HOP_MS : 0)) / SINK_MS)));
  return standing(
    s,
    slot,
    { x: base.x + d.x * far, y: base.y + d.y * far },
    { clip: { side, at: edge } }
  );
}

export function stopMs(stop: Stop): number {
  return stop.reel.ms * (stop.reel.film.loop ? stop.rounds : 1);
}

export function createOuting(plan: OutingPlan, hooks: OutingHooks, start: number): Outing {
  let leg = 0;
  /** When this leg began, and where within it: coming, playing or going. */
  let began = start;
  let phase: "enter" | "play" | "leave" = "enter";
  let ended = false;
  let hurry = false;
  let away = plan.away;
  /** Called off in mid-air: the last picture of it, going. */
  let fading: { pictures: Picture[]; from: number } | null = null;

  const enterMs = (s: Stop): number =>
    ({ rise: RISE_MS + hop(s, "first"), pop: POP_MS, land: LAND_MS, own: 0 })[s.enter];
  /** The time it takes to get the legs over the edge, where they hang in front of it. */
  const hop = (s: Stop, at: "first" | "last"): number => {
    const side = hiddenBy(s.reel.act.use, s.reel.film.wall);
    const slot = at === "first" ? s.reel.shots[0].slot : lastShot(s).slot;
    return side && overhang(s.reel, slot, side) > 0 ? HOP_MS : 0;
  };

  const next = (now: number): void => {
    leg += 1;
    began = now;
    phase = "enter";
    if (leg >= plan.legs.length) ended = true;
  };

  /** Where in its scene a stop is, stepping on through its phases. */
  function onStop(s: Stop, now: number): Picture[] | null {
    const k = s.at.scale;
    const { act, film } = s.reel;
    const side = hiddenBy(act.use, film.wall);
    const edge = side === "left" || side === "right" ? s.at.x : s.at.y;
    let t = now - began;
    if (phase === "enter") {
      const ms = enterMs(s);
      const { shot } = shotAt(s.reel, 0);
      const base = { x: s.at.x + shot.x * k, y: s.at.y + shot.y * k };
      if (t < ms) {
        const u = clamp(t / ms);
        if (s.enter === "rise" && side) {
          const over = overhang(s.reel, shot.slot, side) * k;
          return [comingUp(s, shot.slot, base, side, edge, over, t)];
        }
        if (s.enter === "land")
          return [
            standing(s, shot.slot, base, {
              squash: flat(0.11 * Math.sin(Math.PI * easeOut(u)), soles(s, "first")),
            }),
          ];
        return [
          standing(s, shot.slot, base, {
            opacity: easeOut(u),
            squash: sized(mix(0.55, 1, back(u)), floorOf(s)),
          }),
        ];
      }
      phase = "play";
      began += ms;
      t = now - began;
    }
    if (phase === "play") {
      if (t < stopMs(s) && !hurry) {
        const { shot, round } = shotAt(s.reel, t);
        const at = {
          x: s.at.x + (shot.x + s.reel.step.x * round) * k,
          y: s.at.y + (shot.y + s.reel.step.y * round) * k,
        };
        // Down on a thread from behind the part: what's above its edge isn't there yet.
        const clip =
          act.use === "under" && film.lands ? { clip: { side: "above" as const, at: edge } } : {};
        return [standing(s, shot.slot, at, clip)];
      }
      phase = "leave";
      began = hurry ? now : began + stopMs(s);
      t = now - began;
    }
    // Going: from wherever the film has got them.
    const last = lastShot(s);
    const base = { x: s.at.x + last.x * k, y: s.at.y + last.y * k };
    const how: Leave = hurry ? (side ? "sink" : "pop") : s.leave;
    const ms = how === "sink" ? SINK_MS + hop(s, "last") : how === "pop" ? POP_MS : 0;
    if (t < ms) {
      const u = clamp(t / ms);
      if (how === "sink" && side) {
        const over = overhang(s.reel, last.slot, side) * k;
        return [goingDown(s, last.slot, base, side, edge, over, t)];
      }
      return [
        standing(s, last.slot, base, {
          opacity: 1 - easeIn(u),
          squash: sized(mix(1, 0.7, u), floorOf(s)),
        }),
      ];
    }
    next(began + ms);
    return null;
  }

  /** The last picture of a stop: of the round it was in when it was called off. */
  let called: { slot: number; x: number; y: number } | null = null;
  function lastShot(s: Stop): { slot: number; x: number; y: number } {
    if (called) return called;
    const { shots, step, film } = s.reel;
    const shot = shots[shots.length - 1];
    const rounds = film.loop ? s.rounds - 1 : 0;
    return { slot: shot.slot, x: shot.x + step.x * rounds, y: shot.y + step.y * rounds };
  }
  function floorOf(s: Stop): Point {
    const foot = footOf(s.reel, "first");
    return { x: s.at.x + foot.x * s.at.scale, y: s.at.y + foot.y * s.at.scale };
  }

  function onTrip(trip: Trip, now: number): Picture[] | null {
    const [ready, up, down] = [trip.ready ?? 0, trip.emerge ? DIVE_MS : 0, trip.dive ? DIVE_MS : 0];
    const t = now - began;
    const all = up + ready + trip.ms + down;
    if (t >= all) {
      next(began + all);
      return null;
    }
    const home = hooks.home();
    const from = trip.from ?? home;
    const to = trip.to ?? home;
    const u = clamp((t - up - ready) / trip.ms);
    const { shot } = shotAt(trip.reel, trip.fit ? (t / all) * trip.reel.ms * 0.999 : t);
    const k = mix(trip.scale[0], trip.scale[1], gentle(u));
    let p = u <= 0 ? from : along(trip.course, from, to, u);
    let clip: Clip | undefined;
    if (trip.emerge && t < up) {
      const { side, at, far } = trip.emerge;
      const deep = far * (1 - easeOut(t / up));
      p = { x: p.x + OUT[side].x * deep, y: p.y + OUT[side].y * deep };
      clip = { side, at };
    } else if (trip.dive && u >= 1) {
      const { side, at, far } = trip.dive;
      const deep = far * easeIn((t - up - ready - trip.ms) / down);
      p = { x: p.x + OUT[side].x * deep, y: p.y + OUT[side].y * deep };
      clip = { side, at };
    }
    return [flying(trip, shot, p, k, clip)];
  }

  /** The flyer with his soles, as he set off, at a point: what the drawing does about them since
   *  is its own, except where the site has to keep him steady (the film's `dx`). */
  function flying(trip: Trip, shot: Shot, p: Point, k: number, clip?: Clip): Picture {
    const { act, shots } = trip.reel;
    const sheet = PAGE_SHEETS[act.code] as PageSheet;
    const first = shots[0];
    const x0 = footOf(trip.reel, "first").x - first.x;
    return {
      key: "act",
      code: act.code,
      slot: shot.slot,
      x: p.x + (shot.x - first.x - x0) * k,
      y: p.y - sheet.box[first.slot - 1][3] * k,
      k,
      ...(clip ? { clip } : {}),
    };
  }

  function frame(now: number): OutingFrame {
    if (plan.still) {
      const stop = plan.legs.find((l): l is Stop => l.kind === "stop");
      const done = !stop || now - start >= plan.still.ms;
      if (done || !stop) return { pictures: [], away: false, part: null, leg: 0, done: true };
      const { slot } = plan.still;
      const shot = stop.reel.shots.find((s) => s.slot === slot) ?? stop.reel.shots[0];
      const k = stop.at.scale;
      const picture = standing(
        stop,
        shot.slot,
        { x: stop.at.x + shot.x * k, y: stop.at.y + shot.y * k },
        {}
      );
      return { pictures: [picture], away, part: null, leg: 0, done: false };
    }
    let pictures: Picture[] | null = null;
    for (let guard = 0; guard < 8 && !ended && !pictures; guard++) {
      const now_ = plan.legs[leg];
      pictures = now_.kind === "stop" ? onStop(now_, now) : onTrip(now_, now);
    }
    if (ended) return { pictures: [], away: false, part: null, leg, done: true };
    return { pictures: pictures ?? [], away, part: partNow(now), leg, done: false };
  }

  /** What the page's part does under them in this picture. */
  function partNow(now: number): Reaction | null {
    const s = plan.legs[leg];
    if (!s || s.kind !== "stop" || phase !== "play" || !s.reel.act.react?.length) return null;
    const { shot } = shotAt(s.reel, now - began);
    return s.reel.act.react.find((r) => r[0] === shot.slot) ?? null;
  }

  function leave(now: number, how: "soon" | "fade" | "now"): void {
    if (ended || (hurry && how === "soon")) {
      if (how === "now") fading = null;
      return;
    }
    const stop = plan.legs[leg];
    if (plan.still || how !== "soon" || stop.kind === "trip" || phase === "enter") {
      const { pictures } = frame(now);
      ended = true;
      away = false;
      if (how !== "now" && pictures.length) fading = { pictures, from: now };
      return;
    }
    if (phase === "play") {
      // Down they go from wherever the film has got them.
      const { shot, round } = shotAt(stop.reel, now - began);
      const { step } = stop.reel;
      called = { slot: shot.slot, x: shot.x + step.x * round, y: shot.y + step.y * round };
    }
    hurry = true;
  }

  // Called off, what was to come after this scene is dropped with it.
  const guarded = (now: number): OutingFrame => {
    const gone = { pictures: [], away: false, part: null, leg, done: true };
    if (fading) {
      const u = (now - fading.from) / FADE_MS;
      if (u >= 1) fading = null;
      else
        return {
          ...gone,
          pictures: fading.pictures.map((p) => ({ ...p, opacity: 1 - u, y: p.y + 14 * u })),
          done: false,
        };
    }
    if (ended) return gone;
    const before = leg;
    const f = frame(now);
    if (!hurry || leg === before) return f;
    ended = true;
    return gone;
  };

  return { plan, frame: guarded, leave, over: () => ended && !fading };
}

/** Where a scene's Amr has his soles as it begins or ends, on the layer. */
export function soles(stop: Pick<Stop, "reel" | "at" | "rounds">, at: "first" | "last"): Point {
  const foot = footOf(stop.reel, at);
  const rounds = at === "last" && stop.reel.film.loop ? stop.rounds - 1 : 0;
  return {
    x: stop.at.x + (foot.x + stop.reel.step.x * rounds) * stop.at.scale,
    y: stop.at.y + (foot.y + stop.reel.step.y * rounds) * stop.at.scale,
  };
}
