/**
 * A scene made into an outing for the page as it is now: where it can play, how Amr gets
 * there and home again, or where a friend comes up. Boxes and a die in, a plan out
 * (outing.ts plays it); null when there's no room for it.
 *
 * Amr leaves his corner for everything he's in himself. How he travels is a scene too:
 * six balloons, a paper plane, a propeller cap, a cape. Where the scene begins behind an
 * edge, or brings a friend along, he goes down behind it first and they come up together.
 */

import { ACT_BY_CODE, amrIn, type Film, type PageAct, type Wants } from "./acts";
import {
  flightMs,
  soles,
  STILL_MS,
  type Course,
  type Hidden,
  type Leg,
  type OutingPlan,
  type Place,
  type Point,
  type Stop,
  type Trip,
} from "./outing";
import { placesFor, whole, type Shape, type Spot } from "./place";
import { reelOf, shapeFor, type Reel } from "./reel";
import { PAGE_SHEETS, type PageSheet, type PageSheetId } from "./sheets";
import { heightOf, widthOf, type PageView, type Part, type PartKind, type Rect } from "./spots";

export interface PlanContext {
  view: PageView;
  /** His corner: his soles, px of the screen, and px a unit there. */
  home: Place;
  random: () => number;
  /** What has to stay free besides what the page has: the cursor, his corner. */
  avoid?: readonly Rect[];
  /** Only on this part of the page: the button that was pressed. */
  only?: Part;
  /** As near to here as it goes. */
  near?: Point;
  /** The visitor asked for it: it plays, if need be with a part of its own beside it. */
  asked?: boolean;
  /** An answer to something the visitor did: no detours. */
  quick?: boolean;
  /** Motion reduced: one picture. */
  still?: boolean;
  /** Out of time for looking: nothing is as good as something late. */
  late?: () => boolean;
  /** Ways he has just come by. */
  recent?: readonly string[];
}

/** A part the page doesn't have, put there for the scene: drawn by the layer, like the site's. */
export interface Prop {
  look: "card" | "button" | "field" | "slider" | "progress" | "check" | "dot";
  rect: Rect;
}

export interface Planned {
  act: PageAct;
  plan: OutingPlan;
  /** What of the page it plays on: with it, it moves and goes. */
  part: Part | null;
  prop?: Prop;
  sheets: PageSheetId[];
}

interface Way {
  code: PageSheetId;
  film?: number;
  course: Course;
  /** Drawn flying that way only. */
  to?: "left" | "right";
  /** Only up, or only down. */
  only?: "up" | "down";
  /** The film runs once over the way; else round and round. */
  fit?: boolean;
  /** The first pictures of it, ms, before he's off. */
  ready?: number;
  /** Small enough to go down behind an edge with. */
  slim?: boolean;
  weight: number;
}

const OUT: readonly Way[] = [
  { code: "b043", course: "sway", only: "up", weight: 4 },
  { code: "b045", film: 0, course: "line", to: "right", weight: 3 },
  { code: "b045", film: 1, course: "line", to: "left", weight: 3 },
  { code: "b047", course: "line", slim: true, weight: 3 },
  { code: "b048", film: 0, course: "dash", to: "right", fit: true, slim: true, weight: 3 },
  { code: "b048", film: 1, course: "dash", to: "left", fit: true, slim: true, weight: 3 },
  { code: "b049", course: "line", to: "left", weight: 2 },
  { code: "b050", course: "leap", only: "up", ready: 2860, slim: true, weight: 1.5 },
  { code: "b134", course: "sway", weight: 1.5 },
  { code: "b205", course: "line", to: "right", weight: 2 },
];
const HOME: readonly Way[] = [
  { code: "b051", course: "sink", only: "down", weight: 4 },
  ...OUT.filter((w) => !["b043", "b050"].includes(w.code)),
];
/** How a friend arrives by itself, and what it does then. */
const ARRIVALS: Partial<
  Record<
    PageSheetId,
    { course: Course; from: "left" | "right" | "above"; then: readonly PageSheetId[] }
  >
> = {
  b035: { course: "sway", from: "left", then: ["b037", "b036"] },
  b056: { course: "sink", from: "above", then: ["b057", "b058"] },
  b088: { course: "line", from: "left", then: ["b089"] },
  b179: { course: "line", from: "left", then: ["b180"] },
  b201: { course: "line", from: "left", then: ["b199", "b200"] },
};
const isWay = (code: PageSheetId): boolean => OUT.some((w) => w.code === code) || code === "b051";
/** The end of the balloon ride: he lets go of them, one after the other, and comes down. */
const LANDING: PageSheetId = "b044";
/** Where a flight that was asked for by its name may end. */
const PERCHES: readonly PageSheetId[] = ["b020", "b001", "b077", "b002", "b017", "b083", "b012"];

/** So long a scene plays, ms: a loop goes round till then. */
const STAY_MS = 6500;
const ROUNDS_MAX = 4;
/** This much nearer than that to his corner, there's no way to fly. */
const NEAR_PX = 90;

/** What of the page a word in an act's `parts` means. */
const MEANS: Partial<Record<Wants, readonly PartKind[]>> = {
  button: ["button", "primary"],
  card: ["card", "dialog", "table"],
  list: ["table", "card"],
  empty: ["card"],
  badge: ["badge", "round"],
  chips: ["chips", "tabs", "button"],
  search: ["search", "field"],
  any: [
    ...(["card", "header", "dialog", "toast", "button", "primary", "field", "textarea"] as const),
    ...(["search", "select", "tabs", "foldout", "chart", "table", "image", "progress"] as const),
    "bottom",
  ],
  air: ["bottom", "card", "header"],
};
/** Acts about one small thing: nothing else will do. */
const ONLY_ITS_OWN = new Set(["beside"]);
/**
 * What's behind something narrower than itself, and shows on both sides of it. No part of a
 * page is that narrow, so it brings a blank card along, to where there's nothing at all.
 */
export const bringsItsOwn = (act: PageAct): boolean => act.use === "through";

/** The parts an act can play on, each with how much it's the one it was drawn for (0 is best). */
export function partsFor(act: PageAct, view: PageView): Map<Part, number> {
  const out = new Map<Part, number>();
  act.parts.forEach((want, rank) => {
    if (want === "any" && ONLY_ITS_OWN.has(act.use)) return;
    const kinds = MEANS[want] ?? [want as PartKind];
    for (const part of view.parts) {
      if (out.has(part) || !kinds.includes(part.kind)) continue;
      // The bottom of the screen is a floor and nothing else.
      if (part.kind === "bottom" && act.use !== "top") continue;
      out.set(part, rank);
    }
  });
  return out;
}

/** So tall he is with whatever he goes behind an edge with, in units: a propeller cap, a slingshot. */
const FLYER = 212;
const tallOf = (reel: Reel): number => {
  const { box } = PAGE_SHEETS[reel.act.code] as PageSheet;
  const soles = box[reel.shots[0].slot - 1][3];
  return soles - Math.min(...reel.shots.map((s) => box[s.slot - 1][1])) + 4;
};

/** How they come onto the part, and go: Amr by air, unless there's a friend with him. */
function comings(act: PageAct, film: Film): Pick<Stop, "enter" | "leave"> {
  const alone = act.who.length === 1 && amrIn(act);
  const enter = film.enter ?? act.enter;
  const leave = film.leave ?? act.leave;
  const hidden =
    act.use === "top" || act.use === "behind" || act.use === "under" || act.use === "side";
  const down = film.lands && act.use === "under";
  const come: Stop["enter"] =
    enter === "own" || down
      ? "own"
      : alone && act.use !== "behind"
        ? act.use === "top"
          ? "land"
          : "own"
        : hidden
          ? "rise"
          : // He's standing there by then: only who's with him is new.
            amrIn(act)
            ? "own"
            : "pop";
  const go: Stop["leave"] =
    leave === "gone"
      ? "gone"
      : alone && act.use !== "behind"
        ? "take-off"
        : hidden && leave !== "air"
          ? "sink"
          : amrIn(act)
            ? "take-off"
            : "pop";
  return { enter: come, leave: go };
}

const roundsOf = (reel: Reel): number =>
  reel.film.loop ? Math.min(ROUNDS_MAX, Math.max(1, Math.round(STAY_MS / reel.ms))) : 1;

interface Found {
  stop: Stop;
  part: Part | null;
  prop?: Prop;
  /** How much of what's on the page it would stand in front of, with a part of its own. */
  covers?: number;
}

/** The best place for a scene on the page, with a film that fits there. */
export function findStop(act: PageAct, ctx: PlanContext): Found | null {
  const wanted = partsFor(act, ctx.view);
  const parts = ctx.only ? [ctx.only].filter((p) => wanted.has(p)) : Array.from(wanted.keys());
  let late = false;
  if (parts.length) {
    let best: { spot: Spot; reel: Reel; rounds: number; score: number } | null = null;
    const films = act.films.length > 1 && ctx.random() < 0.5 ? [...act.films].reverse() : act.films;
    for (const film of films) {
      const reel = reelOf(act, film);
      for (let rounds = roundsOf(reel); rounds > 0 && !late; rounds--) {
        const spots = placesFor(shapeFor(reel, rounds), ctx.view, {
          scale: ctx.home.scale,
          parts,
          avoid: ctx.avoid,
          near: ctx.near,
          random: ctx.random,
          late: () => (late ||= !!ctx.late?.()),
        });
        for (const spot of spots) {
          const small = 1 - spot.scale / ctx.home.scale;
          const score = (wanted.get(spot.part) ?? 9) * 0.5 + ctx.random() * 2.2 + small * 4;
          if (!best || score < best.score) best = { spot, reel, rounds, score };
        }
        // Nothing gained with fewer rounds unless the film carries them along.
        if (spots.length || (Math.abs(reel.step.x) < 1 && Math.abs(reel.step.y) < 1)) break;
      }
      if (best) break;
    }
    if (best) {
      const { spot, reel, rounds } = best;
      const at = { x: spot.x, y: spot.y, scale: spot.scale };
      return {
        stop: { kind: "stop", reel, at, rounds, ...comings(act, reel.film) },
        part: spot.part,
      };
    }
  }
  if (ctx.asked) return withProp(act, ctx);
  if (late || !bringsItsOwn(act) || ctx.view.parts.some((p) => p.kind === "dialog")) return null;
  const own = withProp(act, ctx);
  return own.covers ? null : own;
}

const LOOKS: Partial<Record<Wants, Prop["look"]>> = {
  button: "button",
  primary: "button",
  disabled: "button",
  chips: "button",
  tabs: "button",
  toast: "card",
  slider: "slider",
  progress: "progress",
  field: "field",
  search: "field",
  select: "field",
  textarea: "field",
  checkbox: "check",
  toggle: "check",
  round: "dot",
  plus: "dot",
  badge: "dot",
  star: "dot",
};

const PROP_SIZES = [1, 0.88, 0.76, 0.66, 0.56, 0.48];

/** Nothing of the page's will do, and the visitor wants to see it: a part of its own, where there's most room. */
function withProp(act: PageAct, ctx: PlanContext): Found {
  const { view, home } = ctx;
  const all = view.taken.map((t) => ({ ...t, much: t.of ? 8 : 1 }));
  // Amr's own corner looks like blank paper; it's no place for somebody else's card.
  const taken = [...all, ...(ctx.avoid ?? []).map((r) => ({ ...r, much: 8 }))];
  const width = view.w - 24 - view.left;
  const fit = act.films.filter(
    (f) => widthOf(whole(reelOf(act, f).shape.boxes)) * home.scale < width
  );
  const films = fit.length ? fit : act.films;
  const film = films[ctx.random() < 0.5 ? films.length - 1 : 0];
  const reel = reelOf(act, film);
  const { boxes } = reel.shape;
  for (const size of PROP_SIZES) {
    const scale = home.scale * size;
    const own = propRect(act, film, reel.shape);
    const all = whole(own ? [...boxes, own] : boxes);
    const [w, h] = [widthOf(all) * scale, heightOf(all) * scale];
    const [across, down] = [view.w - 16 - view.left - w, view.h - 16 - view.top - h];
    if ((across < 0 || down < 0) && size > PROP_SIZES[PROP_SIZES.length - 1]) continue;
    let best = { x: 0, y: 0, score: Infinity, cover: 0 };
    for (let i = 0; i <= 24; i++)
      for (let j = 0; j <= 20; j++) {
        const left = view.left + 8 + (Math.max(0, across) * i) / 24;
        const top = view.top + 8 + (Math.max(0, down) * j) / 20;
        const box = { left, top, right: left + w, bottom: top + h };
        // Over some words if need be, but not over what somebody may want to press.
        const cover = taken.reduce((sum, t) => sum + shared(box, t) * t.much, 0);
        const far = Math.hypot((box.left + box.right) / 2 - home.x, box.bottom - home.y);
        const score = cover * 6 + Math.abs(far - 320) * 3;
        if (score < best.score)
          best = { x: left - all.left * scale, y: top - all.top * scale, score, cover };
      }
    const stop: Stop = {
      kind: "stop",
      reel,
      at: { x: best.x, y: best.y, scale },
      rounds: Math.abs(reel.step.x) + Math.abs(reel.step.y) < 1 ? roundsOf(reel) : 1,
      ...comings(act, film),
    };
    const wants = act.parts.find((p) => p !== "any" && p !== "air");
    const look =
      act.use === "side" || act.use === "through" ? "card" : (wants && LOOKS[wants]) || "card";
    const at = (r: Rect): Rect => ({
      left: best.x + r.left * scale,
      top: best.y + r.top * scale,
      right: best.x + r.right * scale,
      bottom: best.y + r.bottom * scale,
    });
    if (own && look === "dot") {
      // The bar is wide and flat; the thing itself is as wide as it's tall.
      const d = Math.max(widthOf(own), heightOf(own));
      own.top = own.bottom - d;
      if (film.wall === "right") own.right = d;
      else if (act.use === "beside") own.left = -d;
    }
    const prop = own ? { prop: { look, rect: at(own) } } : {};
    return { stop, part: null, covers: best.cover, ...prop };
  }
  throw new Error("unreachable");
}

/** The part as the sheet has it, in units from the anchor: deep enough to be one. */
function propRect(act: PageAct, film: Film, shape: Shape): Rect | null {
  const { bar } = PAGE_SHEETS[act.code] as PageSheet;
  const all = whole(shape.boxes);
  const [a, b] = [Math.min(shape.on[0], shape.on[1]) - 14, Math.max(shape.on[0], shape.on[1]) + 14];
  const box = bar?.[0] ?? bar?.[1];
  const wide = box ? box[2] - box[0] : 0;
  const tall = box ? box[3] - box[1] : 0;
  const mid = (a + b) / 2;
  const [left, right] = b - a > wide ? [a, b] : [mid - wide / 2, mid + wide / 2];
  switch (act.use) {
    case "top":
      return { left, right, top: 0, bottom: Math.max(44, all.bottom > 8 ? all.bottom + 10 : 0) };
    case "behind":
      return {
        left: Math.min(left, all.left - 8),
        right: Math.max(right, all.right + 8),
        top: 0,
        bottom: 120,
      };
    case "under":
      return { left, right, top: -44, bottom: 0 };
    case "side":
      return film.wall === "left"
        ? { left: -70, right: 0, top: all.top - 8, bottom: all.bottom + 8 }
        : { left: 0, right: 70, top: all.top - 8, bottom: all.bottom + 8 };
    case "beside":
      return film.wall === "left"
        ? { left: -wide, right: 0, top: -tall, bottom: 0 }
        : { left: 0, right: wide, top: -tall, bottom: 0 };
    case "through":
      return { left: 0, right: wide, top: 0, bottom: tall };
    default:
      return null;
  }
}

const shared = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** One of his ways from here to there: that way round, and not the one he has just come by. */
export function wayTo(
  ways: readonly Way[],
  a: Point,
  b: Point,
  opts: {
    random: () => number;
    quick?: boolean;
    slim?: boolean;
    recent?: readonly string[];
    named?: PageSheetId;
  }
): Way {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const fits = ways.filter(
    (w) =>
      (!w.to ||
        (w.to === "left" ? dx < -30 : dx > 30) ||
        (Math.abs(dx) <= 30 && w.course === "dash")) &&
      (!w.only || (w.only === "up" ? dy < -120 : dy > 90)) &&
      (!opts.slim || w.slim) &&
      (!opts.quick || w.course === "dash")
  );
  const named = fits.find((w) => w.code === opts.named) ?? ways.find((w) => w.code === opts.named);
  if (named) return named;
  const fresh = fits.filter((w) => !opts.recent?.includes(w.code));
  const list = fresh.length ? fresh : fits.length ? fits : ways.filter((w) => w.course === "dash");
  let at = opts.random() * list.reduce((sum, w) => sum + w.weight, 0);
  for (const w of list) if ((at -= w.weight) < 0) return w;
  return list[list.length - 1];
}

function tripBy(
  way: Way,
  from: Point | null,
  to: Point | null,
  ctx: PlanContext,
  scale: [number, number],
  more: Partial<Trip> = {}
): Trip {
  const act = ACT_BY_CODE.get(way.code)!;
  const reel = reelOf(act, act.films[way.film ?? 0]);
  return {
    kind: "trip",
    reel,
    from,
    to,
    scale,
    course: way.course,
    ms: flightMs(way.course, from ?? ctx.home, to ?? ctx.home),
    ...(way.fit ? { fit: true } : {}),
    ...(way.ready ? { ready: way.ready } : {}),
    ...more,
  };
}

/** Behind which edge a scene comes up, for whoever has to go down there first. */
function behind(stop: Stop): Hidden | null {
  if (stop.enter !== "rise" && stop.leave !== "sink") return null;
  const { act, film } = stop.reel;
  const far = FLYER * stop.at.scale;
  switch (act.use) {
    case "top":
    case "behind":
      return { side: "below", at: stop.at.y, far };
    case "under":
      return { side: "above", at: stop.at.y, far };
    case "side":
      return { side: film.wall === "left" ? "left" : "right", at: stop.at.x, far };
    default:
      return null;
  }
}

/** Where he sets down on the way in, or sets off on the way out: his soles as the scene has them, or the edge he goes behind. */
function door(stop: Stop, at: "first" | "last", hidden: Hidden | null): Point {
  const p = soles(stop, at);
  if (!hidden) return p;
  if (hidden.side === "below") return { x: p.x, y: hidden.at };
  if (hidden.side === "above") return { x: p.x, y: hidden.at + hidden.far };
  return { x: hidden.at + (hidden.side === "left" ? 1 : -1) * hidden.far * 0.35, y: p.y };
}

const sheetsOf = (legs: readonly Leg[]): PageSheetId[] =>
  Array.from(new Set(legs.map((l) => l.reel.act.code)));

function outing(found: Found, legs: readonly Leg[], away: boolean, ctx: PlanContext): Planned {
  const { act } = found.stop.reel;
  return {
    act,
    plan: { legs, away, ...(ctx.still ? { still: { slot: act.still, ms: STILL_MS } } : {}) },
    part: found.part,
    prop: found.prop,
    sheets: ctx.still ? [act.code] : sheetsOf(legs),
  };
}

/** Amr there, the scene, and home. */
function amrGoes(found: Found, ctx: PlanContext, named?: PageSheetId): Planned {
  const { stop } = found;
  const { home, random, quick, recent } = ctx;
  const k = stop.at.scale;
  const hidden = behind(stop);
  const legs: Leg[] = [];
  // What begins behind an edge he goes down there for, first.
  const dive = stop.enter === "rise" || stop.reel.act.use === "behind" ? hidden : null;
  const there = door(stop, "first", dive);
  const slim = !!dive;
  let way = wayTo(OUT, home, there, { random, quick, slim, recent, named });
  // The balloons let him down gently, if there's room for that where he's going.
  const landing = way.code === "b043" && !ctx.still ? landingOn(found, ctx) : null;
  if (way.code === "b043" && dive) way = wayTo(OUT, home, there, { random, quick: true, slim });
  if (landing) {
    legs.push(tripBy(way, null, landing.top, ctx, [home.scale, k]), landing.stop);
  } else legs.push(tripBy(way, null, there, ctx, [home.scale, k], dive ? { dive } : {}));
  legs.push(landing ? { ...stop, enter: "own" } : stop);
  const last = door(stop, "last", stop.leave === "sink" ? hidden : null);
  const emerge = stop.leave === "sink" ? hidden : null;
  const back = wayTo(HOME, last, home, {
    random,
    quick,
    slim: !!emerge,
    recent: [...(recent ?? []), way.code],
    named: named === "b051" ? named : undefined,
  });
  legs.push(tripBy(back, last, null, ctx, [k, home.scale], emerge ? { emerge } : {}));
  return outing(found, legs, true, ctx);
}

/** Letting go of the balloons, over the place where the next scene starts. */
function landingOn(found: Found, ctx: PlanContext): { top: Point; stop: Stop } | null {
  const { stop } = found;
  if (stop.reel.act.use !== "top" || stop.enter === "rise") return null;
  const reel = reelOf(ACT_BY_CODE.get(LANDING)!);
  const k = stop.at.scale;
  const to = soles(stop, "first");
  // It begins with him hanging there: no use standing on it first.
  if (to.y - stop.at.y > 8) return null;
  const probe: Stop = {
    kind: "stop",
    reel,
    at: { x: 0, y: stop.at.y, scale: k },
    rounds: 1,
    enter: "own",
    leave: "take-off",
  };
  // He ends where the next scene has him begin.
  const at = { ...probe.at, x: to.x - soles(probe, "last").x };
  const top = Math.min(...reel.shape.boxes.map((b) => b.top)) * k + at.y;
  if (top < ctx.view.top + 2) return null;
  const down = { ...probe, at };
  return { top: soles(down, "first"), stop: down };
}

/** A friend that comes flying, and what it does where it lands. */
function friendFlies(act: PageAct, ctx: PlanContext): Planned | null {
  const flight = ARRIVALS[act.code]!;
  const reel = reelOf(act);
  for (const code of flight.then) {
    const found = findStop(ACT_BY_CODE.get(code)!, { ...ctx, asked: false });
    if (!found && !(ctx.asked && code === flight.then[flight.then.length - 1])) continue;
    const landed = found ?? withProp(ACT_BY_CODE.get(code)!, ctx);
    const { stop } = landed;
    const k = stop.at.scale;
    const hidden = stop.reel.act.use === "behind" ? behind(stop) : null;
    const to = door(stop, "first", hidden);
    const wide = 180 * k;
    const from = {
      left: { x: ctx.view.left - wide * 0.5, y: Math.max(to.y - 60, ctx.view.top + 200 * k) },
      right: { x: ctx.view.w + wide * 0.5, y: Math.max(to.y - 60, ctx.view.top + 200 * k) },
      above: { x: to.x - 90, y: ctx.view.top - 10 },
    }[flight.from];
    const trip: Trip = {
      kind: "trip",
      reel,
      from,
      to,
      scale: [k, k],
      course: flight.course,
      ms: Math.max(2400, flightMs(flight.course, from, to)),
      ...(reel.film.loop ? {} : { fit: true }),
      ...(hidden ? { dive: { ...hidden, far: tallOf(reel) * k } } : {}),
    };
    const planned = outing(
      landed,
      [trip, hidden ? stop : { ...stop, enter: stop.reel.act.use === "top" ? "land" : "own" }],
      false,
      ctx
    );
    return { ...planned, act, ...(ctx.still ? stillOf(act, ctx) : {}) };
  }
  return null;
}

/** Only the one picture of a flight, in the free air. */
function stillOf(act: PageAct, ctx: PlanContext): Partial<Planned> {
  const { stop } = withProp(act, ctx);
  return {
    plan: { legs: [stop], away: amrIn(act), still: { slot: act.still, ms: STILL_MS } },
    part: null,
    prop: undefined,
    sheets: [act.code],
  };
}

/** The scene as an outing for the page as it is now, or null where there's no room for it. */
export function planOuting(act: PageAct, ctx: PlanContext): Planned | null {
  if (ARRIVALS[act.code]) return friendFlies(act, ctx);
  if (isWay(act.code)) {
    if (ctx.still) return { act, part: null, ...stillOf(act, ctx) } as Planned;
    // The flight is what it's about: it ends on whatever there's room for, then home.
    for (const code of [...PERCHES].sort(() => ctx.random() - 0.5)) {
      const found = findStop(ACT_BY_CODE.get(code)!, { ...ctx, asked: false });
      if (found && farEnough(found, ctx)) return { ...amrGoes(found, ctx, act.code), act };
    }
    if (!ctx.asked) return null;
    return { ...amrGoes(withProp(ACT_BY_CODE.get(PERCHES[0])!, ctx), ctx, act.code), act };
  }
  const found = findStop(act, ctx);
  if (!found) return null;
  if (!amrIn(act)) return outing(found, [found.stop], false, ctx);
  if (!ctx.asked && !farEnough(found, ctx)) return null;
  return amrGoes(found, ctx);
}

const farEnough = ({ stop }: Found, { home }: PlanContext): boolean =>
  Math.hypot(stop.at.x - home.x, stop.at.y - home.y) > NEAR_PX;
