/**
 * One opening, from the first figure on the stage to the friend who stays there: Amr
 * comes in one of several ways, his friend by the door it always uses, they have their
 * moment on one drawn sheet (or he watches theirs), and then he leaves the stage for his
 * corner while the friend stays behind and answers the visitor's hand.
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
  timing,
  walkMs,
  type Actor,
  type StagePicture,
} from "@/components/agent/mascot/engine/company/actor";
import {
  friendOf,
  type Act,
  type FriendId,
} from "@/components/agent/mascot/engine/company/scripts";
import { STAGE_SHEETS, type StageId } from "@/components/agent/mascot/engine/company/stage-sheets";
import { standsOf, stillSlot, widthOf } from "@/components/agent/mascot/engine/company/visit";
import { clipPacks } from "@/components/agent/mascot/engine/sprite-poses";
import type { PackId } from "@/components/agent/mascot/mascot-packs";
import type { PlaceId } from "./openings";

/** The stage: the drawings' 480 x 328 frame (home-hero.ts), and its floor. */
export const STAGE = { w: 420, h: 287, floor: 262.5 } as const;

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
  act: Act;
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

export interface PlayFrame {
  pictures: StagePicture[];
  amr: AmrPicture | null;
}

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
/** Between a scene of theirs and Amr, who watches it. */
const WATCHING_GAP = 46;
/** A friend this much slower than the others hurries a little. */
const LONGEST_WALK_MS = 2300;
const BRISK = 1.35;
/** Beside his button a quiet moment may last; here the next thing comes sooner. */
const LONGEST_HOLD_MS = 1600;
/** They set off this long after one another, at least. */
const APART_MS = 380;
/** Small enough for him to shake the hand of when it's over. */
const SMALL = 0.56;
/** From his feet to the edge of the picture he's in, on either side of the stage. */
const WING = 62;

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

export interface Placed {
  /** The sheet's left edge. */
  from: number;
  /** Where Amr stands as it begins and as it ends. */
  amr: readonly [number, number];
  /** Which side he comes in from. */
  side: "left" | "right";
}

/** The scene in the middle of the stage; one he only watches, a little aside for him. */
export function placeOn(act: Act): Placed {
  const w = widthOf(act.code);
  const { amr, cast } = standsOf(act);
  if (!amr) {
    const from = Math.round((STAGE.w - (w + WATCHING_GAP + WING)) / 2);
    const x = from + w + WATCHING_GAP;
    return { from, amr: [x, x], side: "right" };
  }
  const from = Math.round((STAGE.w - w) / 2);
  const [a0, a1] = [amr[0] ?? w / 2, amr[1]];
  const others = cast.map(([, [x0, x1]]) => x0 ?? x1);
  const middle = others.reduce((sum, x) => sum + x, 0) / Math.max(1, others.length);
  return { from, amr: [from + a0, from + a1], side: a0 < middle ? "left" : "right" };
}

/** What fits: the street door is the ahwa's, and some scenes are already going on. */
export function entrancesFor(act: Act, place: PlaceId): Entrance[] {
  // "Quick, look busy!" and the nap: they were at it before anybody came.
  if (act.loop || act.code === "a246") return ["there"];
  const own: Entrance[] = ["walk", "walk", "jog", "umbrella", "umbrella", "popUp", "there"];
  if (place === "ahwa") own.push("afar", "afar", "afar");
  return own;
}

/** How he says goodbye: a small hand to shake, or a last laugh with it. */
function goodbye(act: Act, amr: number, from: number): Clip {
  const { amr: him, cast } = standsOf(act);
  if (!him) return WITH_FRIENDS.applaud;
  const [id, [, x]] = cast.reduce((p, q) =>
    Math.abs(from + q[1][1] - amr) < Math.abs(from + p[1][1] - amr) ? q : p
  );
  const left = from + x < amr;
  if (cast.length === 1 && friendOf(id).tall <= SMALL && !act.up)
    return left ? WITH_FRIENDS.shakeLeft : WITH_FRIENDS.shakeRight;
  return left ? WITH_FRIENDS.laughLeft : WITH_FRIENDS.laughRight;
}

function entranceClip(how: Entrance, placed: Placed): { c: Clip; from: number } | null {
  const [x] = placed.amr;
  const outside = placed.side === "left" ? -WING : STAGE.w + WING;
  if (how === "walk") return { c: stroll(x - outside), from: outside };
  if (how === "jog") return { c: jog(x - outside), from: outside };
  if (how === "umbrella") return { c: UMBRELLA, from: x };
  if (how === "popUp") return { c: POP_UP, from: x };
  if (how === "afar") return { c: AFAR, from: x };
  if (how === "fetched") return { c: LANDS, from: x };
  return null;
}

/** Every pack of his a play asks for: before it starts, and by the time it ends. */
export function packsOf(plan: PlayPlan): { first: PackId[]; then: PackId[] } {
  if (plan.still || plan.over) return { first: [], then: [] };
  const placed = placeOn(plan.act);
  const way = entranceClip(plan.entrance, placed);
  const first = [IDLE_BREATH, ...(way ? [way.c] : [])];
  const then = [goodbye(plan.act, placed.amr[1], placed.from), TRAVEL.down];
  if (!standsOf(plan.act).amr) first.push(WITH_FRIENDS.watch);
  if (plan.act.up) then.push(RISES[plan.act.up]);
  const packs = (clips: Clip[]) => Array.from(new Set(clips.flatMap(clipPacks)));
  return { first: packs(first), then: packs(then) };
}

/** And every stage sheet. */
export function sheetsOf(plan: PlayPlan): { first: StageId[]; then: StageId[] } {
  if (plan.still) return { first: [plan.act.code], then: [] };
  const cast = standsOf(plan.act).cast.map(([id]) => friendOf(id));
  const then = cast.map((f) => f.you[0]);
  // They only stand there.
  if (plan.over) return { first: cast.map((f) => f.alive[0]), then };
  const walks = plan.entrance === "there" ? [] : cast.map((f) => f.walk[0]);
  return {
    first: [plan.act.code, ...walks, ...cast.map((f) => f.alive[0])],
    then,
  };
}

export function createPlay(
  plan: PlayPlan,
  start: number,
  random: () => number = Math.random
): Play {
  const { act } = plan;
  const placed = placeOn(act);
  const { from } = placed;
  const stands = standsOf(act);
  const cast = stands.cast.map(([id]) => id);
  const sizes = new Map(stands.cast.map(([id, [, , size = 1]]) => [id, size] as const));
  const actors = new Map(cast.map((id) => [id, createActor(id, random, sizes.get(id))] as const));
  const actorOf = (id: FriendId) => actors.get(id) as Actor;
  // One that goes on for ever is watched for two rounds of it.
  const line = [act.line, ...(act.loop ? [act.loop, act.loop] : [])]
    .flatMap(timing)
    .map(([slot, ms]) => [slot, Math.min(ms, LONGEST_HOLD_MS)] as const);
  const lineMs = beatsMs(line);

  let phase: PlayPhase = "enter";
  let since = start;
  let amrX = placed.amr[0];
  let amrHere = plan.entrance !== "fetched" && !plan.over;
  let doing: { c: Clip; since: number; from: number; to: number } | null = null;
  let fading: { since: number; slot: number } | null = null;
  let saidBye = false;
  const starts = new Map<FriendId, { at: number; to: number; pace: number }>();
  const there = plan.entrance === "there" || !!plan.still;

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

  /** Each by the side it stands nearest, the one with furthest to go first. */
  const setOff = () => {
    const way = entranceClip(plan.entrance, placed);
    if (way && amrHere) doIt(way.c, start, way.from, placed.amr[0]);
    for (const side of ["left", "right"] as const) {
      const own = stands.cast
        .filter(([, [x]]) => x !== null)
        .map(([id, [x]]) => ({ id, to: from + (x as number) }))
        .filter(({ to }) => {
          const middle = stands.amr && cast.length === 1 ? placed.amr[0] : STAGE.w / 2;
          return to < middle === (side === "left");
        })
        .sort((p, q) => (side === "left" ? q.to - p.to : p.to - q.to));
      let last = start - APART_MS;
      let arrived = 0;
      for (const { id, to } of own) {
        const size = sizes.get(id) ?? 1;
        const w = widthOf(friendOf(id).walk[0]) * size * 0.6;
        const outside = side === "left" ? -w : STAGE.w + w;
        const slow = walkMs(id, to - outside, size);
        const pace = slow > LONGEST_WALK_MS ? BRISK : 1;
        const takes = slow / pace;
        const at = Math.max(last + APART_MS, arrived - takes + 220);
        starts.set(id, { at, to, pace });
        last = at;
        arrived = at + takes;
        actorOf(id).put(outside);
      }
    }
  };

  /** It's over, or cut short `part` of the way: they stand where it left them. */
  const settle = (now: number, part: number) => {
    for (const [id, [x0, x1]] of stands.cast) {
      const actor = actorOf(id);
      actor.put(from + (x0 ?? x1) + (x1 - (x0 ?? x1)) * part);
      actor.stand(now);
    }
    amrX = placed.amr[0] + (placed.amr[1] - placed.amr[0]) * part;
  };

  if (plan.over) {
    settle(start, 1);
    enter("stay", start);
  } else if (there) enter(plan.still ? "act" : "meet", start);
  else setOff();

  const slotNow = (now: number): number =>
    plan.still ? stillSlot(act) : slotAt(line, now - since);

  const sheet = (slot: number, opacity: number): StagePicture => ({
    key: "act",
    sheet: act.code,
    slot,
    x: from,
    y: 0,
    at: [0, STAGE_SHEETS[act.code].floor],
    flip: false,
    opacity,
    k: 1,
    front: false,
  });

  const step = (now: number) => {
    if (phase === "enter") {
      starts.forEach(({ at, to, pace }, id) => {
        const actor = actorOf(id);
        if (now >= at && actor.mode() === "away") actor.walk(to, now, pace);
      });
      const here = Array.from(starts.keys()).every((id) =>
        ["standing", "near"].includes(actorOf(id).mode())
      );
      if (!busy(now) && here && amrHere) enter("meet", now);
    }
    if (phase === "meet" && now - since >= (there ? INK_IN_MS : MEET_MS)) {
      enter("act", now);
      if (!stands.amr) doIt(WITH_FRIENDS.watch, now);
    }
    if (phase === "act" && !plan.still) {
      if (now - since > FADE_MS) cast.forEach((id) => actorOf(id).leave());
      if (now - since >= lineMs) {
        fading = { since: now, slot: line[line.length - 1][0] };
        doing = null;
        settle(now, 1);
        enter("after", now);
        if (act.up) doIt(RISES[act.up], now);
      }
    }
    if (phase === "after" && !busy(now)) {
      if (!saidBye) {
        saidBye = true;
        doIt(goodbye(act, amrX, from), now);
      } else enter("leaving", now);
    }
    if (phase === "leaving" && !busy(now) && !amrHere) enter("stay", now);
  };

  function amrFrame(now: number): AmrPicture | null {
    if (!amrHere) return null;
    // On the one sheet with everybody.
    if (phase === "act" && stands.amr && (there || now - since >= FADE_MS)) return null;
    if (phase === "meet" && there && stands.amr) return null;
    const opacity = there && phase === "meet" ? Math.min(1, (now - start) / INK_IN_MS) : 1;
    if (doing) {
      const t = now - doing.since;
      const at = clipFrameAt(doing.c, t);
      const over = t >= clipMs(doing.c);
      return {
        f: at.f,
        x: over ? doing.to : doing.from + at.x,
        y: over ? 0 : -at.y,
        k: over ? 1 : at.k,
        opacity,
      };
    }
    return { f: clipFrameAt(IDLE_BREATH, now - start).f, x: amrX, y: 0, k: 1, opacity };
  }

  return {
    cast,
    phase: () => phase,
    actor: (id) => actors.get(id),
    amrAt() {
      if (!amrHere) return null;
      return { x: amrX, y: 0, k: 1 };
    },
    cut(now) {
      if (plan.still || phase === "leaving" || phase === "stay") return;
      if (phase === "act") {
        const part = Math.min(1, (now - since) / lineMs);
        fading = { since: now, slot: slotNow(now) };
        settle(now, part);
      } else if (phase === "enter") {
        // He's wherever he had got to; the ones on their way still come in.
        const at = amrFrame(now);
        if (at) amrX = Math.min(STAGE.w - 20, Math.max(20, at.x));
        starts.forEach(({ to, pace }, id) => {
          if (actorOf(id).mode() === "away") actorOf(id).walk(to, now, pace);
        });
      } else if (phase === "meet" && there) settle(now, 0);
      doing = null;
      enter("leaving", now);
    },
    landed(now) {
      if (amrHere || phase !== "enter") return;
      amrHere = true;
      doIt(LANDS, now, placed.amr[0]);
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
      doIt(stroll(to - amrX), now, amrX, to);
      enter("leaving", now);
    },
    frame(now) {
      step(now);
      if (phase === "leaving" && doing === null && amrX > STAGE.w) {
        amrHere = false;
        enter("stay", now);
      }
      const pictures: StagePicture[] = [];
      for (const id of cast) {
        const p = actorOf(id).frame(now);
        if (p) pictures.push(p);
      }
      if (phase === "act")
        pictures.push(sheet(slotNow(now), plan.still ? 1 : Math.min(1, (now - since) / FADE_MS)));
      else if (phase === "meet" && there) {
        // They come up out of the paper as the scene's own first picture.
        pictures.push(sheet(line[0][0], Math.min(1, (now - start) / INK_IN_MS)));
      } else if (fading) {
        const gone = (now - fading.since - FADE_MS) / FADE_MS;
        if (gone >= 1) fading = null;
        else pictures.push(sheet(fading.slot, 1 - Math.max(0, gone)));
      }
      return { pictures, amr: amrFrame(now) };
    },
  };
}
