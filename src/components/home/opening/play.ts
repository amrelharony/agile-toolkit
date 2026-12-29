/**
 * One opening, from the first figure on the stage to the friend who stays there: Amr
 * comes in one of several ways, his friend by the door it always uses, they have their
 * moment on one drawn sheet (or he watches theirs), and then he leaves the stage for his
 * corner while the friend stays behind and answers the visitor's hand. A film's sheet is
 * the whole stage with their props on it (films.ts): these are there first, come in
 * moving, or appear and go in a puff of cloud.
 *
 * A clockwork with no page in it, like the company's visit.ts, whose sheets, figures and
 * timing it uses: `frame(now)` says what is on the stage, opening-show.tsx draws it.
 * Distances are in units (he stands 177), from the stage's left edge and up from its
 * floor, whatever size the panel has on the screen.
 */

import {
  RISES,
  ARRIVALS,
  TRAVEL,
  IDLE_BREATH,
  WITH_FRIENDS,
  stroll,
} from "@/components/agent/mascot/engine/album-clips";
import { beatsMs, slotAt } from "@/components/agent/mascot/engine/album-script";
import {
  clipFrameAt,
  clipMs,
  type Clip,
  type FrameRef,
} from "@/components/agent/mascot/engine/clips";
import {
  createActor,
  walkMs,
  type Actor,
  type StagePicture,
} from "@/components/agent/mascot/engine/company/actor";
import { friendOf, type FriendId } from "@/components/agent/mascot/engine/company/scripts";
import type { StageId } from "@/components/agent/mascot/engine/company/stage-sheets";
import { widthOf } from "@/components/agent/mascot/engine/company/visit";
import { clipPacks } from "@/components/agent/mascot/engine/sprite-poses";
import type { PackId } from "@/components/agent/mascot/mascot-packs";
import type { Cloud, Move, Part } from "./films";
import type { PlaceId } from "./openings";
import { STAGE, WATCHING_GAP, WING, castOf, type Scene, type SheetId } from "./scenes";

/** How Amr comes in. */
export const ENTRANCES = [
  "walk",
  "jog",
  "umbrella",
  "popUp",
  "afar",
  "there",
  /** Asked up from his corner: he has flown in from there and only lands. */
  "fetched",
] as const;
export type Entrance = (typeof ENTRANCES)[number];

export interface PlayPlan {
  scene: Scene;
  entrance: Entrance;
  /** Reduced motion, or a quiet context: one picture of the moment, held. */
  still?: boolean;
  /** Back on home in the same visit: it's over, and the friend is still about. */
  over?: boolean;
}

/** Amr's own picture: where his feet are, how far off the floor, how big. */
export interface AmrPicture {
  f: FrameRef;
  x: number;
  y: number;
  k: number;
  opacity: number;
}

/** A friend, or the scene itself. */
export interface PlayPicture extends Omit<StagePicture, "sheet"> {
  sheet: SheetId;
  /** Only this much of its cell, in units from its top left: left, top, right, bottom. */
  crop?: readonly [number, number, number, number];
}

/** A puff of cloud: it grows until 1, when it hides what's in it, and is gone at 2. */
export interface PuffPicture {
  at: Cloud;
  grown: number;
}

export interface PlayFrame {
  /** Those of the scene (`ofScene`) go before Amr, the rest behind him. */
  pictures: PlayPicture[];
  amr: AmrPicture | null;
  /** Before everybody. */
  puffs: PuffPicture[];
}

const ACT = "act";
/** It's the scene's own picture, or a part of it. */
export const ofScene = (p: PlayPicture): boolean => p.key.startsWith(ACT);
const SET = "set";
/** It's what stands there before anybody comes. */
export const ofSet = (p: PlayPicture): boolean => p.key.startsWith(SET);

export type PlayPhase = "enter" | "meet" | "act" | "after" | "leaving" | "stay";

export interface Play {
  readonly cast: readonly FriendId[];
  phase(): PlayPhase;
  actor(id: FriendId): Actor | undefined;
  /** Where his feet are now, when he's on the stage: units, y up from the floor. */
  amrAt(): { x: number; y: number; k: number } | null;
  /** Enough: whatever is going on is over, and he wants to go. */
  cut(now: number): void;
  /** Asked up from his corner ("fetched"): here he is. */
  landed(now: number): void;
  /** His corner has him. */
  gone(now: number): void;
  /** Nobody fetched him: he walks off by himself. */
  walkOff(now: number): void;
  frame(now: number): PlayFrame;
}

/** A picture gives way to the next in this long. */
const FADE_MS = 70;
/** Whoever is there from the start comes up out of the paper with the room. */
const INK_IN_MS = 420;
/** They take each other in before it begins. */
const MEET_MS = 240;
/** A friend this much slower than the others hurries a little. */
const LONGEST_WALK_MS = 2300;
const BRISK = 1.35;
/** They set off this long after one another, at least. */
const APART_MS = 380;
/** Small enough for him to shake the hand of when it's over. */
const SMALL = 0.56;
/** Further from it than this he can't reach its hand. */
const ARMS_LENGTH = 90;
/** A puff of cloud is up in this long, hides things for so long, and takes this long to go. */
const PUFF = { up: 150, holds: 90, goes: 430 } as const;
/** What hangs from above is let down in this long. */
const LET_DOWN_MS = 1100;
/** How fast he drops, units a ms². */
const GRAVITY = 0.0026;

const s = (
  f: string,
  ms: number,
  at: Partial<Pick<Clip["steps"][number], "x" | "y" | "k" | "vx" | "vy">> = {}
) => ({
  f: f as FrameRef,
  ms,
  ...at,
});
const clip = (name: string, steps: Clip["steps"]): Clip => ({
  name: `opening.${name}`,
  steps,
  still: steps[steps.length - 1].f,
  fallback: "idle",
});

/** Under his umbrella, down from over the panel. Units above the floor, and how long. */
const DROP = { from: 300, ms: 1500, sway: 26 } as const;
const UMBRELLA = clip("umbrella", [
  ...Array.from({ length: 12 }, (_, i) => {
    const at = (n: number) => -DROP.from * (1 - n / 12);
    return s(`a153.${4 + (i % 2)}`, DROP.ms / 12, {
      x: Math.round(Math.sin((i / 12) * Math.PI * 2) * DROP.sway * (1 - i / 12)),
      y: Math.round(at(i)),
      vy: (DROP.from / DROP.ms) * 1000,
    });
  }),
  ...ARRIVALS.down.steps.map((step, i) =>
    i === 0 ? { ...step, x: 0, y: 0 } : { ...step, ms: Math.min(step.ms, 420) }
  ),
]);

const LANDS = clip(
  "lands",
  ARRIVALS.down.steps.map((step) => ({ ...step, ms: Math.min(step.ms, 420) }))
);

/** Up from behind the panel's lower edge, hands first (A150). */
const BELOW = 88 + (STAGE.h - STAGE.floor) - 8;
const POP_UP = clip("popUp", [
  s("a150.1", 260, { y: BELOW + 60, vy: -230 }),
  s("a150.1", 260, { y: BELOW }),
  s("a150.2", 260),
  s("a150.3", 620),
  s("a150.4", 260, { y: BELOW, vy: -120 }),
  ...[5, 6].map((n) => s(`a150.${n}`, 90, { vy: -((BELOW - 31) / 180) * 1000 })),
  s("a150.7", 120, { y: 0 }),
  s("a150.8", 380),
]);

/** And down behind it again. */
const POP_DOWN = clip("popDown", [
  s("a150.5", 260, { y: 0 }),
  ...[6, 5].map((n) => s(`a150.${n}`, 90, { vy: ((BELOW - 31) / 180) * 1000 })),
  s("a150.1", 160, { vy: 700 }),
]);

/** Off what isn't under him any more. */
function hop(high: number): Clip {
  const ms = Math.sqrt((2 * high) / GRAVITY);
  return clip("hop", [
    s("a150.6", ms, { y: -high, vy: (high / ms) * 1000 }),
    s("a150.5", 110, { y: 0 }),
    s("a150.8", 380),
  ]);
}

/** In from the street behind, and nearer with every step (A054). */
const AFAR = clip(
  "afar",
  Array.from({ length: 16 }, (_, i) => {
    const near = i / 15;
    return s(`a054.${(i % 8) + 1}`, 120, {
      k: 0.6 + 0.4 * near,
      y: Math.round(-38 * (1 - near)),
    });
  })
);

/** In at a run, and a stop. */
function jog(distance: number): Clip {
  const right = distance > 0;
  const code = right ? "a060" : "a061";
  const slots = right ? [1, 2, 7, 5, 6, 3] : [1, 2, 3, 4, 5, 2, 7, 8];
  const ms = (Math.abs(distance) / 290) * 1000;
  const n = Math.max(4, Math.round(ms / 60));
  const vx = (distance / ms) * 1000;
  return clip("jog", [
    ...Array.from({ length: n }, (_, i) => s(`${code}.${slots[i % slots.length]}`, ms / n, { vx })),
    ...(right
      ? [s("a056.5", 90), s("a056.6", 90), s("a056.7", 90), s("a056.8", 220)]
      : [s("a057.5", 90), s("a057.6", 90), s("a057.7", 200), s("a057.8", 220)]),
  ]);
}

/** How big he's drawn in it. */
const sizeIn = ({ amr }: Scene): number => amr?.[2] ?? 1;

/** Where he stands as it begins and as it ends: to the right of one he only watches. */
export function amrIn(scene: Scene): { from: number; to: number; side: "left" | "right" } {
  const { amr, cast, left, code } = scene;
  if (!amr) {
    const x = left + widthOf(code as StageId) + WATCHING_GAP;
    return { from: x, to: x, side: "right" };
  }
  const from = amr[0] as number;
  const others = cast.map(([, [x0, x1]]) => x0 ?? x1);
  const middle = others.reduce((sum, x) => sum + x, 0) / Math.max(1, others.length);
  return { from, to: amr[1], side: from < middle ? "left" : "right" };
}

/** What fits: the street door is the ahwa's, and some scenes are already going on. */
export function entrancesFor(scene: Scene, place: PlaceId): Entrance[] {
  const way = scene.film?.way;
  if (scene.going || way === "below") return ["there"];
  // Drawn smaller he's further back, where nothing comes down from the frame or up from it.
  const near = sizeIn(scene) === 1;
  const own: Entrance[] = ["walk", "walk", "jog"];
  if (near) own.push("umbrella", "umbrella", "popUp");
  if (near && place === "ahwa") own.push("afar", "afar", "afar");
  if (way !== "comes") own.push("there");
  return own;
}

/** How he says goodbye: a small hand to shake, or a last laugh with it. */
function goodbye({ amr, cast, up, film }: Scene): Clip {
  if (!amr) return WITH_FRIENDS.applaud;
  const [, me] = amr;
  const [id, [, x, size = 1]] = cast.reduce((p, q) =>
    Math.abs(q[1][1] - me) < Math.abs(p[1][1] - me) ? q : p
  );
  const left = x < me;
  const small = friendOf(id).tall * (film ? size : 1) <= SMALL;
  const reach = !film || Math.abs(x - me) <= ARMS_LENGTH;
  if (cast.length === 1 && small && !up && reach)
    return left ? WITH_FRIENDS.shakeLeft : WITH_FRIENDS.shakeRight;
  return left ? WITH_FRIENDS.laughLeft : WITH_FRIENDS.laughRight;
}

/** How he gets to his feet when it's over, if he isn't on them. */
function toHisFeet({ film, up }: Scene): Clip | null {
  if (film?.way === "below") return POP_UP;
  if (film?.hop) return hop(film.hop);
  return up ? RISES[up] : null;
}

function entranceClip(how: Entrance, scene: Scene): { c: Clip; from: number } | null {
  const { from: x, side } = amrIn(scene);
  const outside = side === "left" ? -WING : STAGE.w + WING;
  const way = (x - outside) / sizeIn(scene);
  if (how === "walk") return { c: stroll(way), from: outside };
  if (how === "jog") return { c: jog(way), from: outside };
  if (how === "umbrella") return { c: UMBRELLA, from: x };
  if (how === "popUp") return { c: POP_UP, from: x };
  if (how === "afar") return { c: AFAR, from: x };
  if (how === "fetched") return { c: LANDS, from: x };
  return null;
}

/** Every pack of his a play asks for: before it starts, and by the time it ends. */
export function packsOf({ scene, entrance, still, over }: PlayPlan): {
  first: PackId[];
  then: PackId[];
} {
  if (still || over) return { first: [], then: [] };
  const way = entranceClip(entrance, scene);
  const first = [IDLE_BREATH, ...(way ? [way.c] : [])];
  const then = [goodbye(scene), TRAVEL.down];
  if (!scene.amr) first.push(WITH_FRIENDS.watch);
  if (scene.film?.way === "below") first.push(POP_DOWN);
  const up = toHisFeet(scene);
  if (up) then.push(up);
  const packs = (clips: Clip[]) => Array.from(new Set(clips.flatMap(clipPacks)));
  return { first: packs(first), then: packs(then) };
}

/** And every sheet. */
export function sheetsOf({ scene, entrance, still, over }: PlayPlan): {
  first: SheetId[];
  then: SheetId[];
} {
  if (still) return { first: [scene.code], then: [] };
  const cast = castOf(scene).map(friendOf);
  const then = cast.map((f) => f.you[0]);
  // They only stand there.
  if (over) return { first: cast.map((f) => f.alive[0]), then };
  const walks = entrance === "there" ? [] : cast.map((f) => f.walk[0]);
  // One who drops to the floor as it ends does so on the sheet it's picked up on.
  const drops = castOf(scene).flatMap((id) =>
    scene.film?.falls?.[id] ? [friendOf(id).you[0]] : []
  );
  return { first: [scene.code, ...walks, ...cast.map((f) => f.alive[0]), ...drops], then };
}

/** From the side it stands nearest: right of him from the right, in a film. */
const middleOf = ({ amr, cast, film }: Scene): number =>
  amr && (film || cast.length === 1) ? (amr[0] as number) : STAGE.w / 2;

/** The other side of a frame. */
const restOf = ({ from, to }: Part): Part => (to !== undefined ? { from: to } : { to: from });

/** How far something has moved, `p` of its way: slower where it comes to a stand on the stage. */
function along({ beats: [first, last] }: Move, way: Move["x"], p: number): number {
  if (!way) return 0;
  const [a, b] = way;
  const off = (n: number) => Math.abs(n) > STAGE.w / 3;
  let t = p;
  // Over more than one picture it's going at a pace of its own.
  if (first === last) t = off(a) ? 1 - (1 - p) ** 2 : off(b) ? p * p : p * p * (3 - 2 * p);
  return a + (b - a) * t;
}

export function createPlay(
  plan: PlayPlan,
  start: number,
  random: () => number = Math.random
): Play {
  const { scene } = plan;
  const { film, beats, cast: stands } = scene;
  const at = amrIn(scene);
  const size = sizeIn(scene);
  const cast = castOf(scene);
  const actors = new Map(
    stands.map(([id, [, , k = 1]]) => [id, createActor(id, random, k)] as const)
  );
  const actorOf = (id: FriendId) => actors.get(id) as Actor;
  const lineMs = beatsMs(beats);
  /** What moves in it, and from when to when. */
  const moves = (film?.moves ?? []).map((move) => {
    const [first, last] = move.beats;
    return { move, from: beatsMs(beats.slice(0, first)), to: beatsMs(beats.slice(0, last + 1)) };
  });
  /** Until then the ones who walked in are still on, behind what comes down before them. */
  const takesOver = moves.find(({ move }) => move.hides)?.to ?? FADE_MS;

  let phase: PlayPhase = "enter";
  let since = start;
  let amrX = at.from;
  let amrHere = plan.entrance !== "fetched" && !plan.over;
  let doing: { c: Clip; since: number; from: number; to: number } | null = null;
  let fading: { since: number; slot: number; t: number } | null = null;
  let puff: { clouds: readonly Cloud[]; since: number } | null = null;
  let saidBye = false;
  /** Called off before it began: until then what was set up still stands there. */
  let setGoes = 0;
  const starts = new Map<FriendId, { at: number; to: number; pace: number }>();
  const there = plan.entrance === "there" || !!plan.still;
  /** From behind the panel's edge: whoever landed on the stage goes down there first. */
  const below = film?.way === "below";

  const enter = (next: PlayPhase, now: number) => {
    phase = next;
    since = now;
  };
  const doIt = (c: Clip, now: number, x = amrX, to = amrX) => {
    doing = { c, since: now, from: x, to };
  };
  /** Still at it? */
  const busy = (now: number): boolean => {
    if (doing && now - doing.since >= clipMs(doing.c)) {
      amrX = doing.to;
      doing = null;
    }
    return doing !== null;
  };

  /** Off the stage on the side it comes in by. */
  const outsideOf = (id: FriendId, side: "left" | "right") => {
    const k = stands.find(([who]) => who === id)?.[1][2] ?? 1;
    const w = widthOf(friendOf(id).walk[0]) * k * 0.6;
    return { k, x: side === "left" ? -w : STAGE.w + w };
  };
  const sideOf = (x: number) => (x < middleOf(scene) ? "left" : "right");

  /** Each by the side it stands nearest, the one with furthest to go first. */
  const setOff = () => {
    const way = entranceClip(plan.entrance, scene);
    if (way && amrHere) doIt(way.c, start, way.from, at.from);
    for (const side of ["left", "right"] as const) {
      const own = stands
        .flatMap(([id, [x]]) => (x !== null && sideOf(x) === side ? [{ id, to: x }] : []))
        .sort((p, q) => (side === "left" ? q.to - p.to : p.to - q.to));
      let last = start - APART_MS;
      let arrived = 0;
      for (const { id, to } of own) {
        const outside = outsideOf(id, side);
        const slow = walkMs(id, to - outside.x, outside.k);
        const pace = slow > LONGEST_WALK_MS ? BRISK : 1;
        const takes = slow / pace;
        const goes = Math.max(last + APART_MS, arrived - takes + 220);
        starts.set(id, { at: goes, to, pace });
        last = goes;
        arrived = goes + takes;
        actorOf(id).put(outside.x);
      }
    }
  };

  /** It's over, or cut short `part` of the way: they stand where it left them. */
  const settle = (now: number, part: number) => {
    for (const [id, [x0, x1]] of stands) {
      const actor = actorOf(id);
      const from = x0 ?? film?.set?.at ?? x1;
      actor.put(from + (x1 - from) * part);
      actor.stand(now);
      const high = film?.falls?.[id];
      if (high && part === 1 && !plan.over) actor.fall(high, now);
    }
    amrX = at.from + (at.to - at.from) * part;
  };

  if (plan.over) {
    settle(start, 1);
    enter("stay", start);
  } else if (there) enter(plan.still ? "act" : "meet", start);
  else setOff();

  const slotNow = (now: number): number => (plan.still ? scene.still : slotAt(beats, now - since));

  /** A part of a frame, as units of the sheet's own cell. */
  const cropOf = ({ from = -Infinity, to = Infinity, under = Infinity, above = -Infinity }: Part) =>
    [from - scene.left, scene.floor - under, to - scene.left, scene.floor - above] as const;
  const sheet = (slot: number, opacity: number, over: Partial<PlayPicture> = {}): PlayPicture => ({
    key: ACT,
    sheet: scene.code,
    slot,
    x: scene.left,
    y: 0,
    at: [0, scene.floor],
    flip: false,
    opacity,
    k: 1,
    front: false,
    ...over,
  });
  /** One picture of the scene, `t` into it: whole, or with a part of it on the move. */
  const pictureAt = (slot: number, opacity: number, t: number): PlayPicture[] => {
    const now = plan.still ? undefined : moves.filter((m) => m.from <= t).pop();
    if (!now) return [sheet(slot, opacity)];
    const { move, from, to } = now;
    const p = Math.min(1, (t - from) / (to - from));
    const x = scene.left + along(move, move.x, p);
    const y = along(move, move.y, p);
    if (!move.part) return [sheet(slot, opacity, { x, y })];
    if (p === 1 && x === scene.left && !y) return [sheet(slot, opacity)];
    const moved = sheet(slot, opacity, { key: `${ACT}.part`, x, y, crop: cropOf(move.part) });
    return move.hides
      ? [moved]
      : [sheet(slot, opacity, { crop: cropOf(restOf(move.part)) }), moved];
  };
  /** What stands there before anybody comes. */
  const setPictures = (now: number): PlayPicture[] => {
    const set = film?.set;
    if (!set || there || !(setGoes || ["enter", "meet", "act"].includes(phase))) return [];
    if (phase === "act" && now - since > FADE_MS) return [];
    const left = 1 - Math.min(1, (now - start) / LET_DOWN_MS);
    const opacity = set.drops ? 1 : Math.min(1, (now - start) / INK_IN_MS);
    const y = (set.drops ?? 0) * left ** 3;
    return set.parts.map((part, i) =>
      sheet(set.slot, opacity, { key: `${SET}.${i}`, y, crop: cropOf(part) })
    );
  };
  const puffUp = (clouds: readonly Cloud[] | undefined, now: number) => {
    if (clouds) puff = { clouds, since: now };
  };
  const puffs = (now: number): PuffPicture[] => {
    if (!puff) return [];
    const t = now - puff.since;
    const going = (t - PUFF.up - PUFF.holds) / PUFF.goes;
    if (going >= 1) puff = null;
    const grown = Math.min(1, t / PUFF.up) + Math.max(0, going);
    return puff ? puff.clouds.map((cloud) => ({ at: cloud, grown })) : [];
  };

  const step = (now: number) => {
    if (setGoes && now >= setGoes) {
      setGoes = 0;
      for (const [id, [x0]] of stands) if (x0 === null) actorOf(id).stand(now);
    }
    if (phase === "enter") {
      starts.forEach(({ at: goes, to, pace }, id) => {
        const actor = actorOf(id);
        if (now >= goes && actor.mode() === "away") actor.walk(to, now, pace);
      });
      const here = Array.from(starts.keys()).every((id) =>
        ["standing", "near"].includes(actorOf(id).mode())
      );
      if (!busy(now) && here && amrHere) {
        enter("meet", now);
        if (below) doIt(POP_DOWN, now);
        puffUp(film?.puff?.in, now + MEET_MS - PUFF.up);
      }
    }
    if (phase === "meet" && now - since >= (there ? INK_IN_MS : MEET_MS) && !(below && busy(now))) {
      enter("act", now);
      if (!scene.amr) doIt(WITH_FRIENDS.watch, now);
    }
    if (phase === "act" && !plan.still) {
      if (now - since > takesOver) cast.forEach((id) => actorOf(id).leave());
      const out = film?.puff?.out;
      if (out && puff?.clouds !== out && now - since >= lineMs - PUFF.up) puffUp(out, now);
      if (now - since >= lineMs) {
        // A film's last picture has him elsewhere, and is gone at once: he'd be seen twice.
        fading = film ? null : { since: now, slot: beats[beats.length - 1][0], t: lineMs };
        doing = null;
        settle(now, 1);
        enter("after", now);
        const up = toHisFeet(scene);
        if (up) doIt(up, now);
      }
    }
    if (phase === "after" && !busy(now)) {
      if (!saidBye) {
        saidBye = true;
        doIt(goodbye(scene), now);
      } else enter("leaving", now);
    }
    if (phase === "leaving" && !busy(now) && !amrHere) enter("stay", now);
  };

  function amrFrame(now: number): AmrPicture | null {
    if (!amrHere) return null;
    // On the one sheet with everybody.
    if (phase === "act" && scene.amr && (there || below || now - since >= takesOver)) return null;
    if (phase === "meet" && there && scene.amr) return null;
    const opacity = there && phase === "meet" ? Math.min(1, (now - start) / INK_IN_MS) : 1;
    if (doing) {
      const t = now - doing.since;
      const f = clipFrameAt(doing.c, t);
      const over = t >= clipMs(doing.c);
      return {
        f: f.f,
        x: over ? doing.to : doing.from + f.x * size,
        y: over ? 0 : -f.y * size,
        k: over ? size : f.k * size,
        opacity,
      };
    }
    return { f: clipFrameAt(IDLE_BREATH, now - start).f, x: amrX, y: 0, k: size, opacity };
  }

  return {
    cast,
    phase: () => phase,
    actor: (id) => actors.get(id),
    amrAt() {
      if (!amrHere) return null;
      return { x: amrX, y: 0, k: size };
    },
    cut(now) {
      if (plan.still || phase === "leaving" || phase === "stay") return;
      if (phase === "act") {
        const t = now - since;
        fading = { since: now, slot: slotNow(now), t };
        settle(now, Math.min(0.99, t / lineMs));
        puffUp(film?.puff?.out, now);
      } else if (phase === "enter" || (phase === "meet" && !there)) {
        // He's wherever he had got to; the ones on their way still come in.
        const him = amrFrame(now);
        if (him) amrX = Math.min(STAGE.w - 20, Math.max(20, him.x));
        starts.forEach(({ to, pace }, id) => {
          if (actorOf(id).mode() === "away") actorOf(id).walk(to, now, pace);
        });
        // What was set up for them goes behind a cloud, and the friend in it stands there on
        // its own feet; one who was to come in later comes now.
        if (film?.set) {
          puffUp(film.set.puff ?? film.puff?.out, now);
          setGoes = now + PUFF.up;
        }
        for (const [id, [x0, x1]] of stands) {
          if (x0 !== null) continue;
          actorOf(id).put(film?.set ? (film.set.at ?? x1) : outsideOf(id, sideOf(x1)).x);
          if (!film?.set) actorOf(id).walk(x1, now);
        }
      } else if (phase === "meet") {
        if (film) {
          fading = { since: now, slot: beats[0][0], t: 0 };
          puffUp(film.puff?.out, now);
        }
        settle(now, 0);
      }
      doing = null;
      enter("leaving", now);
    },
    landed(now) {
      if (amrHere || phase !== "enter") return;
      amrHere = true;
      doIt(LANDS, now, at.from);
    },
    gone(now) {
      amrHere = false;
      doing = null;
      if (phase !== "leaving") this.cut(now);
      enter("stay", now);
    },
    walkOff(now) {
      if (!amrHere) return;
      const to = STAGE.w + WING;
      doIt(stroll((to - amrX) / size), now, amrX, to);
      enter("leaving", now);
    },
    frame(now) {
      step(now);
      if (phase === "leaving" && doing === null && amrX > STAGE.w) {
        amrHere = false;
        enter("stay", now);
      }
      const pictures = setPictures(now);
      for (const id of cast) {
        const p = actorOf(id).frame(now);
        if (p) pictures.push(p);
      }
      if (phase === "act") {
        const opacity = plan.still ? 1 : Math.min(1, (now - since) / FADE_MS);
        pictures.push(...pictureAt(slotNow(now), opacity, now - since));
      } else if (phase === "meet" && there) {
        // They come up out of the paper as the scene's own first picture.
        pictures.push(...pictureAt(beats[0][0], Math.min(1, (now - start) / INK_IN_MS), 0));
      } else if (fading) {
        const gone = (now - fading.since - FADE_MS) / FADE_MS;
        if (gone >= 1) fading = null;
        else pictures.push(...pictureAt(fading.slot, 1 - Math.max(0, gone), fading.t));
      }
      return { pictures, amr: amrFrame(now), puffs: puffs(now) };
    },
  };
}
