/**
 * One visit to Amr, from the first step onto the page to the last one off it: his
 * friends walk in from his own edge of the screen, he makes room if they need it, they
 * have their moment together on one drawn sheet (or he watches theirs), somebody stays
 * about for a while and answers the visitor's hand, and they walk off again.
 *
 * It's a clockwork with no page in it: `frame(now)` says what's on the stage and what
 * Amr does, the layer (mascot-company.tsx) draws the one and hands the other to his
 * sprite through his strings (puppet.ts). A tap on him, a carry, his panel opening: his
 * sprite stops doing what the visit says, and the visit lets go of him at once.
 *
 * Distances are in units, across from Amr's feet at home (see actor.ts).
 */

import type { PackId } from "../../mascot-packs";
import { IDLE_BREATH, RISES, WITH_FRIENDS, stroll } from "../album-clips";
import { beatsMs, slotAt } from "../album-script";
import { clipFrameAt, clipMs, type Clip } from "../clips";
import { clipPacks } from "../sprite-poses";
import { createActor, timing, walkMs, type Actor, type StagePicture } from "./actor";
import type { PuppetFrame } from "./puppet";
import { friendOf, type Act, type FriendId, type Stand } from "./scripts";
import { STAGE_SCALE, STAGE_SHEETS, type StageId } from "./stage-sheets";

/** How far the screen goes on each side of his feet at home, in units. */
export interface Room {
  left: number;
  right: number;
}

export interface VisitPlan {
  act: Act;
  room: Room;
  /** The side of the screen he's parked on: they come in from there. */
  side: "left" | "right";
  /** Nobody walks in: it's already going on (what he was up to while nobody looked). */
  sudden?: boolean;
  /** Somebody he hasn't been seen with before: a hand to shake first, where it's small. */
  meeting?: boolean;
  /** How long somebody stays about afterwards, in ms. */
  stay?: number;
  /** Reduced motion: one picture of the moment, held; nobody walks. */
  still?: boolean;
}

/** What a visit needs of Amr's sprite. */
export interface VisitHooks {
  /** Whether these sheets of his are in, sending for the ones that aren't. */
  ready(packs: readonly PackId[]): boolean;
  /** He's doing what the visit says. */
  showing(): boolean;
  /** Goodbye: something of his own to do, once they're off. */
  wave(): void;
}

export interface VisitFrame {
  pictures: StagePicture[];
  /** What Amr does; null leaves him to himself. */
  amr: PuppetFrame | null;
  done: boolean;
}

export type VisitPhase = "enter" | "meet" | "act" | "stay" | "leave" | "home" | "done";

export interface Visit {
  readonly cast: readonly FriendId[];
  readonly act: Act;
  phase(): VisitPhase;
  actor(id: FriendId): Actor | undefined;
  /** The visitor did something to a friend: Amr has a face for it. */
  touched(id: FriendId, what: "tap" | "lift" | "drop", now: number): void;
  /** Time to go: on foot, on foot and quickly, or off at once. */
  leave(now: number, how: "walk" | "hurry" | "now"): void;
  frame(now: number): VisitFrame;
}

/** Between his feet and a scene of theirs that he watches. */
const WATCHING_GAP = 52;
/** A picture gives way to the next in this long. */
export const FADE_MS = 70;
/** How long a friend stays about. */
export const STAY_MS = { min: 10_000, more: 12_000, short: 2600 } as const;
/** A still picture's time on the page. */
export const STILL_MS = 5000;
/** Played with, a friend stays on a little. */
const LINGER_MS = 4000;
/** Off the page in a hurry goes this much faster. */
const HURRY = 1.7;
/** They set off this long after one another, at least. */
const APART_MS = 450;
/** He won't be kept waiting for: another thing has him this long and they leave. */
const PATIENCE_MS = 8000;
/** This many of them and they don't stand about: there's no room to, they'd be behind him. */
const CROWD = 3;
/** Small enough for him to go down to, or shake the hand of. */
const SMALL = 0.56;
/** Down on a knee he faces a friend this far to his left: nearer, his foot would be on it. */
const KNEELS_TO = { from: -100, to: -62 } as const;
/** This far from his spot he steps back to it; a smaller difference is only leaned out of. */
const STEP_HOME = 9;
/** Let go of from this high up (units), it's worth a laugh. */
const HIGH = 130;

/** How wide a sheet's cell is, in units. */
export const widthOf = (sheet: StageId): number => STAGE_SHEETS[sheet].w / STAGE_SCALE;

/** Who's in an act, and where each of them stands on its sheet as it begins and ends. */
export function standsOf(act: Act): { amr: Stand | null; cast: Array<[FriendId, Stand]> } {
  const sheet = STAGE_SHEETS[act.code] as { x: Readonly<Record<string, number>>; end?: number };
  if (act.cast) {
    return {
      amr: act.amr ?? null,
      cast: Object.entries(act.cast) as Array<[FriendId, Stand]>,
    };
  }
  const who = Object.keys(sheet.x).filter((n) => n !== "amr") as FriendId[];
  return {
    amr: [sheet.x.amr, sheet.end ?? sheet.x.amr],
    cast: who.map((id) => {
      const at = act.in ?? sheet.x[id];
      return [id, [at, act.out ?? at, act.size]];
    }),
  };
}

/**
 * Where an act goes on this screen: how far he steps in from his spot to make room for
 * it (0 when it all fits beside him), and where the sheet's left edge is then. Null
 * where the screen is too narrow for it.
 */
export function placeAct(
  act: Act,
  room: Room,
  side: "left" | "right"
): { shift: number; from: number } | null {
  const w = widthOf(act.code);
  const { amr } = standsOf(act);
  if (!amr) {
    const from = side === "right" ? -WATCHING_GAP - w : WATCHING_GAP;
    return (side === "right" ? -from <= room.left : from + w <= room.right)
      ? { shift: 0, from }
      : null;
  }
  const at = amr[0] ?? w / 2;
  const [left, right] = [at, w - at];
  if (w > room.left + room.right) return null;
  let shift = 0;
  if (right > room.right) shift = room.right - right;
  else if (left > room.left) shift = left - room.left;
  shift = Math.round(shift);
  return { shift, from: shift - at };
}

/** A small friend, alone with him: he shakes its hand the first time, and gets down to it later. */
function withSmall({ act, room, side, meeting }: VisitPlan): { shakes?: Clip; kneels?: Clip } {
  const { amr, cast } = standsOf(act);
  if (!amr || cast.length !== 1 || friendOf(cast[0][0]).tall > SMALL) return {};
  const [begins, ends] = cast[0][1];
  if (meeting) {
    const left = (begins ?? 0) < (amr[0] ?? 0);
    return { shakes: left ? WITH_FRIENDS.shakeLeft : WITH_FRIENDS.shakeRight };
  }
  const gap = ends - amr[1];
  const near = gap >= KNEELS_TO.from && gap <= KNEELS_TO.to;
  return near && !act.up && placeAct(act, room, side)?.shift === 0
    ? { kneels: WITH_FRIENDS.down }
    : {};
}

/** Every pack of his a visit may ask for, fetched before anybody sets off. */
export function packsFor(plan: VisitPlan): PackId[] {
  const placed = placeAct(plan.act, plan.room, plan.side);
  if (!placed || plan.still) return [];
  const { shakes, kneels } = withSmall(plan);
  const clips: Clip[] = [IDLE_BREATH, WITH_FRIENDS.laughLeft, WITH_FRIENDS.laughRight];
  if (shakes) clips.push(shakes);
  if (kneels) clips.push(kneels);
  if (!standsOf(plan.act).amr) clips.push(WITH_FRIENDS.watch, WITH_FRIENDS.applaud);
  if (placed.shift) clips.push(stroll(placed.shift));
  // He may end up a little away from where the scene had him start.
  const { amr } = standsOf(plan.act);
  const end = amr ? placed.from + amr[1] : 0;
  if (placed.shift || Math.abs(end) > STEP_HOME) clips.push(stroll(-1), stroll(1));
  if (plan.act.up) clips.push(RISES[plan.act.up]);
  return Array.from(new Set(clips.flatMap(clipPacks)));
}

/** Every stage sheet a visit shows. */
export function sheetsFor(plan: Pick<VisitPlan, "act" | "still">): StageId[] {
  if (plan.still) return [plan.act.code];
  const friends = standsOf(plan.act).cast.flatMap(([id]) => {
    const { walk, alive, you } = friendOf(id);
    return [walk[0], alive[0], you[0]];
  });
  return [plan.act.code, ...friends];
}

export function createVisit(
  plan: VisitPlan,
  hooks: VisitHooks,
  start: number,
  random: () => number = Math.random
): Visit | null {
  const { act, room, side } = plan;
  const placed = placeAct(act, room, side);
  if (!placed) return null;
  const { shift, from } = placed;
  const stands = standsOf(act);
  const { shakes, kneels } = withSmall(plan);
  const cast = stands.cast.map(([id]) => id);
  const sizes = new Map(stands.cast.map(([id, [, , size = 1]]) => [id, size] as const));
  const actors = new Map(cast.map((id) => [id, createActor(id, random, sizes.get(id))] as const));
  const actorOf = (id: FriendId) => actors.get(id) as Actor;
  const line = timing(act.line);
  const loop = act.loop ? timing(act.loop) : null;
  const lineMs = beatsMs(line);
  /** Just off the page on his side, for this friend. */
  const outside = (id: FriendId): number => {
    const w = widthOf(friendOf(id).walk[0]) * (sizes.get(id) ?? 1);
    return side === "right" ? room.right + w * 0.6 : -room.left - w * 0.6;
  };

  let phase: VisitPhase = plan.sudden || plan.still ? "act" : "enter";
  let since = start;
  let hurried = false;
  // Amr: where he stands, and what he's doing there.
  let at = 0;
  let clip: { c: Clip; since: number; from: number; to: number } | null = null;
  let mine = false;
  let lastTaken = start;
  let hidden = false;
  let waitingSince = start;
  // The act's sheet on its way out.
  let fading: { since: number; slot: number } | null = null;
  let laughed = false;
  let touchedAt = -Infinity;
  let greeted = !shakes;
  let goodbye = false;
  const starts = new Map<FriendId, number>();
  // Out in the page he waits for them to go, and a crowd isn't one for standing about.
  const stayMs =
    shift || cast.length >= CROWD
      ? STAY_MS.short
      : (plan.stay ?? STAY_MS.min + random() * STAY_MS.more);

  const enter = (next: VisitPhase, now: number) => {
    phase = next;
    since = now;
  };
  const take = (now: number) => {
    if (!mine) lastTaken = now;
    mine = true;
  };
  /** He does this, from where he stands; `by` moves him while he does. */
  const doIt = (c: Clip, now: number, by = 0) => {
    take(now);
    clip = { c, since: now, from: at, to: at + by };
  };
  /** Still at it? What he has finished leaves him where it took him. */
  const doing = (now: number) => {
    if (clip && now - clip.since >= clipMs(clip.c)) {
      at = clip.to;
      clip = null;
    }
    return clip !== null;
  };
  /** Back to his own spot, a few steps when it's further than a lean. True while he's at it. */
  const goHome = (now: number): boolean => {
    if (!mine || doing(now)) return mine;
    if (Math.abs(at) > STEP_HOME && hooks.showing()) {
      doIt(stroll(-at), now, -at);
      return true;
    }
    letGo();
    return false;
  };

  /** They set off one after another, the one with furthest to go first, so nobody overtakes. */
  const setOff = (now: number) => {
    const order = stands.cast
      .filter(([, [x]]) => x !== null)
      .map(([id, [x]]) => ({ id, to: from + (x as number) }))
      .sort((p, q) => Math.abs(q.to - outside(q.id)) - Math.abs(p.to - outside(p.id)));
    let last = now + (shift ? 250 : 0) - APART_MS;
    let arrived = 0;
    for (const { id, to } of order) {
      const takes = walkMs(id, to - outside(id), sizes.get(id));
      const go = Math.max(last + APART_MS, arrived - takes + 250);
      starts.set(id, go);
      last = go;
      arrived = go + takes;
      actorOf(id).put(outside(id));
    }
  };

  /** Off the page, the nearest to the edge first. */
  const walkOff = (now: number) => {
    const order = cast
      .filter((id) => actorOf(id).mode() !== "away")
      .sort(
        (p, q) => Math.abs(outside(p) - actorOf(p).x()) - Math.abs(outside(q) - actorOf(q).x())
      );
    order.forEach((id, i) => starts.set(id, now + i * (hurried ? 90 : 320)));
  };

  /** The moment's over, or cut short `part` of the way: they stand where it left them. */
  const settle = (now: number, part: number) => {
    for (const [id, [x0, x1]] of stands.cast) {
      if (x0 === null && part < 1) continue;
      const actor = actorOf(id);
      actor.put(from + (x0 ?? x1) + (x1 - (x0 ?? x1)) * part);
      actor.stand(now);
    }
    if (stands.amr)
      at = from + (stands.amr[0] ?? 0) + (stands.amr[1] - (stands.amr[0] ?? 0)) * part;
  };

  /** Amr isn't the visit's any more: whatever has him brings him home itself. */
  const letGo = () => {
    mine = false;
    clip = null;
    hidden = false;
    at = 0;
  };

  const leave: Visit["leave"] = (now, how) => {
    if (phase === "done") return;
    // Under reduced motion there's one picture, and nobody walks off either.
    if (how === "now" || plan.still) {
      letGo();
      actors.forEach((a) => a.leave());
      fading = null;
      enter("done", now);
      return;
    }
    if (how === "hurry") hurried = true;
    if (phase === "leave" || phase === "home") return;
    if (phase === "act") {
      const t = now - since;
      fading = { since: now, slot: slotNow(now) };
      settle(now, loop ? 1 : Math.min(1, t / lineMs));
      hidden = false;
      clip = null;
      if (act.up && stands.amr && mine) doIt(RISES[act.up], now);
    }
    enter("leave", now);
    walkOff(now);
  };

  const slotNow = (now: number): number => {
    const t = now - since;
    if (loop && t >= lineMs) return slotAt(loop, t - lineMs, true);
    return slotAt(line, t);
  };

  const sheetPicture = (slot: number, opacity: number): StagePicture => ({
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

  /** He's got other things to do (a tap, a carry): is the visit still on for him? */
  const his = () => !mine || hooks.showing();

  /** Everybody where the scene has them start. Played with while he was busy, they walk back. */
  const onTheirMarks = (now: number): boolean => {
    let ready = true;
    for (const [id, [x]] of stands.cast) {
      const actor = actorOf(id);
      const m = actor.mode();
      if (x === null || m === "away") continue;
      if (m === "standing" || m === "near") {
        if (Math.abs(actor.x() - (from + x)) <= 1) continue;
        actor.walk(from + x, now);
      }
      ready = false;
    }
    return ready;
  };

  /** The phases, each moving on to the next. */
  const step = (now: number) => {
    const t = now - since;
    if (phase === "enter") {
      if (!starts.size) {
        // He has to step aside first: whatever he's in the middle of, he finishes.
        if (shift) {
          take(now);
          if (!hooks.showing()) {
            if (t > PATIENCE_MS) enter("home", now);
            return;
          }
        }
        setOff(now);
        if (shift) doIt(stroll(shift), now, shift);
      }
      starts.forEach((go, id) => {
        const actor = actorOf(id);
        const stand = stands.cast.find(([who]) => who === id)?.[1][0] ?? 0;
        if (now >= go && actor.mode() === "away") actor.walk(from + stand, now);
      });
      const there = Array.from(starts.keys()).every((id) => {
        const m = actorOf(id).mode();
        return m === "standing" || m === "near";
      });
      if (there && !doing(now)) {
        // From here he's in it with them.
        take(now);
        waitingSince = now;
        enter("meet", now);
      }
      return;
    }
    if (phase === "meet") {
      if (doing(now)) return;
      if (!onTheirMarks(now)) {
        waitingSince = now;
        return;
      }
      if (!hooks.showing()) {
        if (now - waitingSince > PATIENCE_MS) {
          letGo();
          leave(now, "walk");
        }
        return;
      }
      if (t < 260) return;
      if (!greeted && shakes) {
        greeted = true;
        doIt(shakes, now);
        return;
      }
      enter("act", now);
      if (!stands.amr) doIt(WITH_FRIENDS.watch, now);
      return;
    }
    if (phase === "act") {
      if (plan.still) {
        if (stands.amr) take(now);
        hidden = !!stands.amr;
        if (t > STILL_MS) leave(now, "now");
        return;
      }
      if (stands.amr) {
        take(now);
        // Once the sheet with both of them is up, their own pictures step out of it.
        if (t >= FADE_MS) hidden = true;
      }
      if (t > FADE_MS) cast.forEach((id) => actorOf(id).leave());
      if (loop) {
        // It goes on till he's woken, or for as long as the visitor asked to see it.
        if (plan.stay && t > lineMs + plan.stay) leave(now, "walk");
        return;
      }
      if (t < lineMs) return;
      settle(now, 1);
      hidden = false;
      fading = { since: now, slot: slotNow(now) };
      enter("stay", now);
      if (act.up) doIt(RISES[act.up], now);
      else if (!stands.amr) doIt(WITH_FRIENDS.applaud, now);
      else if (kneels) doIt(kneels, now);
      else clip = null;
      return;
    }
    if (phase === "stay") {
      if (doing(now)) return;
      // At home he's himself again; out in the page he waits for them to go.
      if (!shift && goHome(now)) return;
      const held = cast.some((id) => ["carried", "falling"].includes(actorOf(id).mode()));
      const played = now - touchedAt < LINGER_MS;
      if (!held && !played && t > stayMs) leave(now, "walk");
      return;
    }
    if (phase === "leave") {
      // Out in the page he waits for them to pass before he goes home.
      if (!goodbye && t > 350 && !doing(now) && (shift || !goHome(now))) {
        goodbye = true;
        if (!shift && !hurried) hooks.wave();
      }
      starts.forEach((go, id) => {
        const actor = actorOf(id);
        const m = actor.mode();
        // One still on its way in turns round.
        if (now < go || !["standing", "near", "walking"].includes(m)) return;
        if (Math.abs(actor.x() - outside(id)) < 1) actor.leave();
        else actor.walk(outside(id), now, hurried ? HURRY : 1);
      });
      if (cast.every((id) => actorOf(id).mode() === "away")) {
        enter("home", now);
      }
      return;
    }
    if (phase === "home" && !goHome(now)) enter("done", now);
  };

  return {
    cast,
    act,
    phase: () => phase,
    actor: (id) => actors.get(id),
    touched(id, what, now) {
      touchedAt = now;
      if (phase !== "stay" || doing(now) || laughed) return;
      const actor = actorOf(id);
      const high = what === "drop" && (actor.frame(now)?.y ?? 0) > HIGH;
      if (what === "tap" || high) {
        laughed = true;
        const left = actor.x() < at;
        doIt(left ? WITH_FRIENDS.laughLeft : WITH_FRIENDS.laughRight, now);
      }
    },
    leave,
    frame(now) {
      // Something real has him: they notice, and go.
      const waits = phase === "meet" || (phase === "enter" && !starts.size);
      if (!his() && now - lastTaken > 200 && !waits) {
        const was = phase;
        if (plan.still) leave(now, "now");
        // In the middle of it, or on his way to it: it's over. One they had to themselves goes on.
        if (was === "enter" || (was === "act" && stands.amr)) leave(now, "hurry");
        letGo();
        if (was === "home") enter("done", now);
      }
      step(now);
      const pictures: StagePicture[] = [];
      cast.forEach((id) => {
        const p = actorOf(id).frame(now);
        if (p) pictures.push(p);
      });
      if (phase === "act")
        pictures.push(
          sheetPicture(
            plan.still ? stillSlot(act) : slotNow(now),
            plan.still ? 1 : Math.min(1, (now - since) / FADE_MS)
          )
        );
      else if (fading) {
        // Their own pictures are under it again before it goes.
        const p = (now - fading.since - FADE_MS) / FADE_MS;
        if (p >= 1) fading = null;
        else pictures.push(sheetPicture(fading.slot, 1 - Math.max(0, p)));
      }
      return { pictures, amr: mine ? amrFrame(now) : null, done: phase === "done" };
    },
  };

  function amrFrame(now: number): PuppetFrame {
    if (hidden) return { f: IDLE_BREATH.still, x: at, hidden: true };
    if (clip) {
      const t = now - clip.since;
      const { f, x } = clipFrameAt(clip.c, t);
      const arrived = t >= clipMs(clip.c);
      return { f, x: arrived ? clip.to : clip.from + x };
    }
    return { f: clipFrameAt(IDLE_BREATH, now - start).f, x: at };
  }
}

/** The one picture of an act that says it: the one it holds longest. */
export function stillSlot(act: Act): number {
  const held = new Map<number, number>();
  for (const [slot, ms] of timing(act.line)) held.set(slot, Math.max(held.get(slot) ?? 0, ms));
  return Array.from(held).sort((p, q) => q[1] - p[1])[0][0];
}
