/**
 * Amr's poses: where each one sits on the sprite sheet, which pose answers each
 * store reaction, and which single shot the sprite should show right now. Pure,
 * so it stays free of React and the DOM; mascot-sprite.tsx renders the result.
 *
 * The sheet comes from the pack's pet_request.json: 8 columns × 11 rows of
 * 192×208 cells. Rows 9 and 10 hold 16 look directions, clockwise from up.
 * The interactive pet's reactions and held poses play clips from the lazy packs
 * (engine/clips.ts); until a clip's pack has loaded, a pose of this sheet stands in.
 */

import type { MascotDrag, MascotHold, MascotReaction } from "@/lib/agent/mascot/store";
import { FRAMES, PACKS, type PackId } from "../mascot-packs";
import {
  ACT_CLIPS,
  HOLD_CLIPS,
  LIFTED_CLIP,
  TALK_CLIP,
  clipFrames,
  clipMs,
  type Clip,
  type PoseHold,
} from "./clips";
import {
  ACT_UPGRADES,
  AHEAD,
  HOLD_UPGRADES,
  MICRO_UPGRADES,
  STAND_INS,
  type DrawnReaction,
  type NewReaction,
} from "./reaction-clips";
import type { MicroName } from "./reactions";
import { HOLD_SCENES, SCENES } from "./scenes";

/** The sheet's cell and the figure's rows live in figure-metrics.ts (no imports). */
export { FIGURE_BOTTOM, FIGURE_TOP, SHEET } from "./figure-metrics";

export type SpritePose =
  | "idle"
  | "running-right"
  | "running-left"
  | "waving"
  | "jumping"
  | "failed"
  | "waiting"
  | "running"
  | "review";

interface PoseDef {
  row: number;
  frames: number;
  fps: number;
  /** The column shown when reduced motion freezes this pose. */
  still: number;
}

/** Idle plays at its own pace: long breaths and one quick blink (see the CSS). */
const IDLE_LOOP_S = 4;

export const POSES: Record<SpritePose, PoseDef> = {
  idle: { row: 0, frames: 6, fps: 6 / IDLE_LOOP_S, still: 0 },
  "running-right": { row: 1, frames: 8, fps: 12, still: 1 },
  "running-left": { row: 2, frames: 8, fps: 12, still: 1 },
  waving: { row: 3, frames: 4, fps: 6, still: 1 },
  jumping: { row: 4, frames: 5, fps: 8, still: 2 },
  failed: { row: 5, frames: 8, fps: 6, still: 3 },
  waiting: { row: 6, frames: 6, fps: 6, still: 3 },
  running: { row: 7, frames: 6, fps: 6, still: 2 },
  review: { row: 8, frames: 6, fps: 5, still: 4 },
};

/** The first of the two look rows. */
const LOOK_ROW = 9;
/** A 16th of a turn. */
const LOOK_STEP_DEG = 22.5;
/** Closer than this (px from his face) he faces the viewer, not the cursor. */
const LOOK_DEAD_ZONE = 48;

/**
 * Which look pose faces a cursor at this offset from his head (screen px, +y is
 * down), or null when the cursor is on top of him.
 */
export function lookIndex(dx: number, dy: number): number | null {
  if (Math.hypot(dx, dy) < LOOK_DEAD_ZONE) return null;
  const deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
  return Math.round((deg + 360) / LOOK_STEP_DEG) % 16;
}

/** A degree of tilt looks as far as a cursor this many px from his face. */
const LOOK_PX_PER_DEG = 8;

/**
 * Which look pose follows the phone's tilt: toward the low side, up when it's
 * leaned back and down when it's brought upright. Null near level (6°), like a
 * cursor on top of him.
 */
export function tiltLook(roll: number, pitch: number): number | null {
  return lookIndex(roll * LOOK_PX_PER_DEG, -pitch * LOOK_PX_PER_DEG);
}

type Pointing =
  | "pointUp"
  | "pointUpRight"
  | "pointRight"
  | "pointDownRight"
  | "pointDownLeft"
  | "pointLeft"
  | "pointUpLeft";

/**
 * The pointing pose aimed at something this far from him (screen px, +y is
 * down). Seven directions (S03); straight down splits between the two diagonals.
 */
export function pointToward(dx: number, dy: number): Pointing {
  const deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
  const a = Math.abs(deg);
  const right = deg >= 0;
  if (a <= 22.5) return "pointUp";
  if (a <= 67.5) return right ? "pointUpRight" : "pointUpLeft";
  if (a <= 112.5) return right ? "pointRight" : "pointLeft";
  return right ? "pointDownRight" : "pointDownLeft";
}

/** Where look pose 0–15 sits on the sheet. */
export function lookCell(index: number): { row: number; col: number } {
  return { row: LOOK_ROW + Math.floor(index / 8), col: index % 8 };
}

type ReactionDef =
  | { pose: SpritePose; loops: number }
  | { pose: "idle"; anim: "spin" | "wiggle"; seconds: number };

type SceneReaction = `scene:${string}`;
type BaseReaction = Exclude<MascotReaction, keyof typeof ACT_CLIPS | SceneReaction | NewReaction>;

/** Each live-sheet reaction as a pose. Spin turns through the look rows; wiggle shakes idle. */
const REACTIONS: Record<BaseReaction, ReactionDef> = {
  wave: { pose: "waving", loops: 3 },
  excited: { pose: "jumping", loops: 3 },
  dance: { pose: "jumping", loops: 4 },
  surprised: { pose: "jumping", loops: 2 },
  confused: { pose: "failed", loops: 1 },
  headShake: { pose: "failed", loops: 1 },
  listening: { pose: "waiting", loops: 3 },
  thinking: { pose: "running", loops: 4 },
  talking: { pose: "review", loops: 2 },
  nod: { pose: "review", loops: 1 },
  spin: { pose: "idle", anim: "spin", seconds: 0.8 },
  wiggle: { pose: "idle", anim: "wiggle", seconds: 0.5 },
};

function loopSeconds(pose: SpritePose, speed: number): number {
  const { frames, fps } = POSES[pose];
  return frames / fps / speed;
}

const isScene = (r: MascotReaction): r is SceneReaction => r.startsWith("scene:");

/** Whether every frame of a clip is in the manifest: its sheets have shipped. */
export function clipShipped(c: Clip): boolean {
  return clipFrames(c).every((f) => f.startsWith("base:") || f in FRAMES);
}

/** A context scene by name, once its sheet has shipped (engine/scenes.ts). */
export function shippedScene(name: string): Clip | undefined {
  const c = SCENES[name];
  return c && clipShipped(c) ? c : undefined;
}

/**
 * The reaction that plays for this one today: itself, or for a reaction that came
 * with the reaction sheets its stand-in, null when it has none (reaction-clips.ts).
 */
export function standIn(reaction: MascotReaction): MascotReaction | null {
  return reaction in STAND_INS ? STAND_INS[reaction as NewReaction] : reaction;
}

/**
 * The clip a reaction plays today, or undefined when it plays a live-sheet row.
 * A scene whose sheet hasn't shipped, and a new reaction with no stand-in, have
 * neither, and play nothing. Its drawn version, if any, is actVersion's to pick.
 */
export function actClip(reaction: MascotReaction): Clip | undefined {
  if (isScene(reaction)) return shippedScene(reaction.slice("scene:".length));
  const today = standIn(reaction);
  return today === null ? undefined : ACT_CLIPS[today as keyof typeof ACT_CLIPS];
}

/** The live-sheet row a reaction plays when it has no clip; undefined when it has neither. */
function liveRow(reaction: MascotReaction): ReactionDef | undefined {
  if (isScene(reaction)) return undefined;
  const today = standIn(reaction);
  return today === null ? undefined : REACTIONS[today as BaseReaction];
}

/** A clip's drawn version, once every frame of it has shipped. */
const shippedUpgrade = (c: Clip | undefined): Clip | undefined =>
  c && clipShipped(c) ? c : undefined;

/** Whether a reaction plays anything at all: today's version, or its own shipped art. */
export function reactionPlays(reaction: MascotReaction): boolean {
  return (
    !!actClip(reaction) ||
    !!liveRow(reaction) ||
    !!shippedUpgrade(ACT_UPGRADES[reaction as DrawnReaction])
  );
}

export interface VersionInput {
  reducedMotion: boolean;
  /** Which packs have loaded. */
  ready: (pack: PackId) => boolean;
  /** Which packs couldn't be fetched. */
  failed?: (pack: PackId) => boolean;
  /** The connection is slow or saving data: nothing is fetched just to look better. */
  frugal?: boolean;
}

/** A version picked: its clip (undefined: a live-sheet row), and packs to fetch for next time. */
export interface Version {
  clip: Clip | undefined;
  want: PackId[];
}

/**
 * Today's version or the drawn one. The drawn one plays when its packs are in.
 * Until then today's plays, whole, while the drawn one is fetched for the next
 * time; only when today's isn't loaded either (or there is none) is the drawn one
 * worth waiting for, and not once its fetch has failed. Reduced motion keeps today's
 * still, so it costs no download.
 */
function pick(
  today: Clip | undefined,
  todayPlays: boolean,
  upgrade: Clip | undefined,
  { reducedMotion, ready, failed, frugal }: VersionInput
): Version {
  const next = shippedUpgrade(upgrade);
  if (!next || (reducedMotion && todayPlays)) return { clip: today, want: [] };
  const missing = clipPacks(next).filter((p) => !ready(p));
  if (!missing.length) return { clip: next, want: [] };
  if (!todayPlays) return { clip: next, want: [] };
  if (frugal) return { clip: today, want: [] };
  if (!today || clipPacks(today).every(ready) || (failed && missing.some(failed)))
    return { clip: today, want: missing };
  return { clip: next, want: [] };
}

/**
 * Which version of a reaction to play, picked once as it starts. A new reaction
 * whose own sheet isn't in yet gets its stand-in's drawn version, if that one is.
 */
export function actVersion(reaction: MascotReaction, input: VersionInput): Version {
  const today = actClip(reaction);
  const plays = !!today || !!liveRow(reaction);
  const own = shippedUpgrade(ACT_UPGRADES[reaction as DrawnReaction]);
  const other = standIn(reaction);
  if (!own) return pick(today, plays, ACT_UPGRADES[other as DrawnReaction], input);
  const version = pick(today, plays, own, input);
  if (version.clip === own || other === null || other === reaction) return version;
  // Its own isn't in: the best version of what stands in for it.
  const { clip, want } = actVersion(other, input);
  return { clip, want: [...version.want, ...want] };
}

/** Which version of a held pose to show, picked once as it starts. */
export function holdVersion(hold: PoseHold, input: VersionInput): Version {
  return pick(HOLD_CLIPS[hold], true, HOLD_UPGRADES[hold], input);
}

/** An idle quirk's own face, once it has shipped and loaded; else its live-sheet row plays. */
export function microVersion(name: MicroName, ready: (pack: PackId) => boolean): Clip | undefined {
  return whenIn(MICRO_UPGRADES[name], ready);
}

/** A clip nothing waits for (a fidget, his breathing): itself once it's shipped and loaded. */
export function whenIn(c: Clip | undefined, ready: (pack: PackId) => boolean): Clip | undefined {
  const art = shippedUpgrade(c);
  return art && clipPacks(art).every(ready) ? art : undefined;
}

/** A moment worth fetching sheets for (reaction-clips.ts AHEAD). */
export type AheadMoment = keyof typeof AHEAD;

/** The reaction sheets worth fetching ahead of this moment, of those that have shipped. */
export function ahead(moment: AheadMoment): PackId[] {
  const sheets: readonly string[] = AHEAD[moment];
  return sheets.filter((p): p is PackId => p in PACKS);
}

/**
 * How long a reaction holds the stage. `speed` is the mood's playback rate, and
 * `version` the clip picked for it when that isn't today's (actVersion).
 */
export function reactionSeconds(reaction: MascotReaction, speed = 1, version?: Clip): number {
  const c = version ?? actClip(reaction);
  if (c) return clipMs(c) / 1000;
  const def = liveRow(reaction);
  if (!def) return 0;
  if ("seconds" in def) return def.seconds;
  return def.loops * loopSeconds(def.pose, speed);
}

/** The packs a clip needs before it can play. */
export function clipPacks(c: Clip): PackId[] {
  if (c.driven === "talk") return ["faces", "talk"];
  // Their pictures are picked from sheets already in: whoever drives them saw to that.
  if (c.driven === "near" || c.driven === "puppet") return [];
  const packs: PackId[] = [];
  for (const f of clipFrames(c)) {
    if (f.startsWith("base:")) continue;
    const frame = FRAMES[f as keyof typeof FRAMES];
    if (!frame) continue; // not shipped: actClip never hands such a clip out
    const pack = frame[0];
    if (!packs.includes(pack)) packs.push(pack);
  }
  return packs;
}

/**
 * Held poses, most important first. Being let go (flying, falling) and a
 * long-press beat a reaction; the rest give way to one. Under a reaction, the
 * phone's tilt comes first, then a decision the visitor is making (a held
 * scene, HOLD_SCENES), then the page and the idle poses; a calm held scene
 * gives way to talking as well.
 */
const HOLDS_OVER_REACTIONS: readonly PoseHold[] = ["flying", "falling", "highFive", "fistBump"];
const PHONE_HOLDS: readonly PoseHold[] = ["whoa", "tipLeft", "tipRight"];
const PAGE_HOLDS: readonly PoseHold[] = [
  "wind",
  "windUp",
  "peekHide",
  "watching",
  "sleeping",
  "dozing",
  "sitting",
];

/** He leans toward a cursor beside him: engine/near.ts picks the pictures. */
const NEAR_CLIP: Clip = {
  name: "near",
  steps: [],
  still: "base:0:0",
  fallback: "idle",
  driven: "near",
};
/** He's got company: engine/company picks his pictures as well as theirs. */
const PUPPET_CLIP: Clip = {
  name: "company",
  steps: [],
  still: "base:0:0",
  fallback: "idle",
  driven: "puppet",
};

/**
 * A held scene's shot: its own key, so the same scene played as a reaction
 * (the Scenes tab) is a new shot that starts from its beginning, not from the hold's clock.
 */
function heldShot(shot: Shot, hold: MascotHold): Shot {
  return shot.anim === "clip" && shot.clip
    ? { ...shot, key: `hold:${shot.clip.name}`, hold }
    : shot;
}

/** The first held scene of this rank whose sheet has shipped. */
function heldScene(
  holds: readonly MascotHold[],
  rank: "decision" | "calm"
): { hold: MascotHold; clip: Clip } | undefined {
  for (const h of holds) {
    if (!h.startsWith("scene:")) continue;
    const name = h.slice("scene:".length);
    if (HOLD_SCENES[name] !== rank) continue;
    const c = shippedScene(name);
    if (c) return { hold: h, clip: c };
  }
  return undefined;
}

export interface ShotInput {
  /** Set while he's carried. */
  drag: MascotDrag | null;
  /** Poses held right now. */
  holds?: readonly MascotHold[];
  reaction: MascotReaction | null;
  /** The version picked for the reaction (actVersion), when it plays a clip. */
  act?: Clip;
  /** The version picked for a held pose (holdVersion); today's when left out. */
  held?: (hold: PoseHold) => Clip | undefined;
  micro: SpritePose | null;
  /** The micro-expression's own drawing, over its live-sheet row. */
  microClip?: Clip;
  talking: boolean;
  look: number | null;
  /** A friend is with him, and the two of them play together (engine/company). */
  puppet?: boolean;
  /** A cursor beside him has him leaning over (engine/near.ts). */
  near?: boolean;
  /** Something he does with himself while he stands there (engine/fidgets.ts). */
  fidget?: Clip;
  /** How he breathes when nothing else is on, once it has loaded; else the live sheet's idle. */
  breath?: Clip;
  reducedMotion: boolean;
  /** The mood's playback rate. */
  speed: number;
  /** Which packs have loaded (none, when left out). */
  ready?: (pack: PackId) => boolean;
  /** The stroll's clip for where he's parked (engine/clips.ts STROLL_FROM_*). */
  stroll?: Clip;
}

export interface Shot {
  /** Identifies what's on screen; a new key means a new shot. */
  key: string;
  row: number;
  col: number;
  anim: "none" | "frames" | "idle" | "spin" | "wiggle" | "clip";
  frames: number;
  /** Length of one loop. */
  seconds: number;
  /** For a clip: what plays (mascot-sprite.tsx steps its frames). */
  clip?: Clip;
  /** For a clip: show its still frame, nothing moves. */
  still?: boolean;
  /** Packs this shot is waiting for (a live-sheet pose stands in meanwhile). */
  needs?: PackId[];
  /** The held scene this shot shows: its clock runs from when it first showed. */
  hold?: MascotHold;
}

function poseShot(pose: SpritePose, reducedMotion: boolean, speed: number): Shot {
  const def = POSES[pose];
  if (reducedMotion) {
    return { key: pose, row: def.row, col: def.still, anim: "none", frames: 1, seconds: 0 };
  }
  return {
    key: `${pose}@${speed}`,
    row: def.row,
    col: 0,
    anim: pose === "idle" ? "idle" : "frames",
    frames: def.frames,
    seconds: loopSeconds(pose, speed),
  };
}

/** A clip when its packs are in, else the live-sheet pose that stands in for it. */
function clipShot(c: Clip, input: ShotInput, fallback: SpritePose = c.fallback): Shot {
  const missing = clipPacks(c).filter((p) => !input.ready?.(p));
  if (missing.length) {
    return { ...poseShot(fallback, input.reducedMotion, input.speed), needs: missing };
  }
  return {
    key: `clip:${c.name}`,
    row: 0,
    col: 0,
    anim: "clip",
    frames: 1,
    seconds: clipMs(c) / 1000,
    clip: c,
    still: input.reducedMotion,
  };
}

/**
 * What Amr shows now. Being carried or let go beats a reaction, which beats a
 * held pose, which beats talking and the cursor.
 */
export function chooseShot(input: ShotInput): Shot {
  const { drag, reaction, micro, talking, look, reducedMotion, speed } = input;
  const holds = input.holds ?? [];
  const holdClip = (h: PoseHold) => input.held?.(h) ?? HOLD_CLIPS[h];
  if (drag) return clipShot(LIFTED_CLIP, input, drag.vx < 0 ? "running-left" : "running-right");
  const top = HOLDS_OVER_REACTIONS.find((h) => holds.includes(h));
  if (top) return clipShot(holdClip(top), input);
  // On his way across the screen he walks, whatever he'd say to something meanwhile.
  const travel = holds.find((h) => h.startsWith("scene:travel."));
  const way = travel && shippedScene(travel.slice("scene:".length));
  if (travel && way) return heldShot(clipShot(way, input), travel);
  const act =
    reaction === "stroll" && input.stroll
      ? input.stroll
      : (input.act ?? (reaction ? actClip(reaction) : undefined));
  if (reaction && act) return clipShot(act, input);
  const def = reaction ? liveRow(reaction) : undefined;
  if (def) {
    if ("anim" in def && !reducedMotion) {
      const seconds = def.seconds;
      return { key: def.anim, row: POSES.idle.row, col: 0, anim: def.anim, frames: 1, seconds };
    }
    return poseShot(def.pose, reducedMotion, speed);
  }
  // With a friend beside him he keeps his feet, however the phone is held; short of windmilling.
  const phone = PHONE_HOLDS.find((h) => holds.includes(h) && (h === "whoa" || !input.puppet));
  if (phone) return clipShot(holdClip(phone), input);
  const deciding = heldScene(holds, "decision");
  if (deciding) return heldShot(clipShot(deciding.clip, input), deciding.hold);
  if (input.puppet) return clipShot(PUPPET_CLIP, input);
  const held = PAGE_HOLDS.find((h) => holds.includes(h));
  if (held) return clipShot(holdClip(held), input);
  if (micro && input.microClip) return clipShot(input.microClip, input);
  if (micro) return poseShot(micro, reducedMotion, speed);
  if (talking) return clipShot(TALK_CLIP, input);
  const calm = heldScene(holds, "calm");
  if (calm) return heldShot(clipShot(calm.clip, input), calm.hold);
  if (input.near && !reducedMotion) return clipShot(NEAR_CLIP, input);
  if (look !== null && !reducedMotion) {
    return { key: `look-${look}`, ...lookCell(look), anim: "none", frames: 1, seconds: 0 };
  }
  const still = reducedMotion ? undefined : (input.fidget ?? input.breath);
  return still ? clipShot(still, input) : poseShot("idle", reducedMotion, speed);
}
