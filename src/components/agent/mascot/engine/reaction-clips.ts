/**
 * Amr's drawn reactions: the everyday ones again, each acted out from wind-up to
 * settle on sheets of its own (docs/mascot/reaction-sheets.json, R01–R20, and the album's in
 * album-clips.ts), where
 * engine/clips.ts holds one picture or borrows another gesture's cells.
 *
 * Nothing in clips.ts changes. An entry here is a second version of a reaction,
 * played in place of today's once every frame it names has shipped and its pack
 * has loaded (actVersion and holdVersion in engine/sprite-poses.ts). So the
 * sheets can come back a few at a time, and a phone that hasn't fetched one yet
 * still answers at once.
 *
 * A drawn clip is named `drawn:<reaction>`, so nothing registered to today's
 * drawing (the wink's lid, a pen mark) lands on it by accident. mascot-ink.tsx
 * places the drawn versions' own pen marks under these names.
 *
 * Pure data, with type-only imports, like clips.ts.
 */

import type { MascotReaction } from "@/lib/agent/mascot/store";
import { clip, s, type Clip, type FrameRef, type PoseHold, type Step } from "./clips";
import { ALBUM_ACTS, ALBUM_HOLDS } from "./album-clips";
import type { MicroName } from "./reactions";
import type { SpritePose } from "./sprite-poses";

/** One beat of a sheet, 1 to 8. The manifest has it only once the sheet ships. */
const b = (sheet: number, beat: number, ms: number): Step =>
  s(`r${String(sheet).padStart(2, "0")}.${beat}` as FrameRef, ms);

/** `[beat, ms]` pairs of one sheet. `still` is the beat that says it in one picture. */
function drawn(
  name: string,
  fallback: SpritePose,
  sheet: number,
  still: number,
  beats: readonly (readonly [beat: number, ms: number])[],
  loop?: readonly (readonly [beat: number, ms: number])[]
): Clip {
  return clip(
    `drawn:${name}`,
    fallback,
    beats.map(([beat, ms]) => b(sheet, beat, ms)),
    {
      still: b(sheet, still, 0).f,
      ...(loop ? { loop: loop.map(([beat, ms]) => b(sheet, beat, ms)) } : {}),
    }
  );
}

/** A heel tap: a look at the shoe, three taps, and back on both feet. */
const taps = (side: "Left" | "Right", o: 0 | 4) =>
  drawn(`heelTap${side}`, "waiting", 7, o + 2, [
    [o + 1, 230],
    [o + 2, 190],
    [o + 3, 150],
    [o + 2, 180],
    [o + 3, 150],
    [o + 2, 180],
    [o + 3, 260],
    [o + 4, 260],
  ]);

const stepping = (side: "Left" | "Right", o: 0 | 4) =>
  drawn(`step${side}`, "waiting", 7, o + 3, [
    [o + 1, 200],
    [o + 3, 240],
    [o + 4, 280],
  ]);

const listening = (side: "Left" | "Right", o: 0 | 4) =>
  drawn(`listen${side}`, "waiting", 8, o + 2, [
    [o + 1, 150],
    [o + 2, 560],
    [o + 3, 340],
  ]);

const listeningCloser = (side: "Left" | "Right", o: 0 | 4) =>
  drawn(`listenCloser${side}`, "waiting", 8, o + 2, [
    [o + 1, 130],
    [o + 2, 680],
    [o + 3, 220],
    [o + 2, 260],
    [o + 3, 260],
  ]);

const pointing = (name: string, beats: readonly (readonly [number, number])[], still: number) =>
  drawn(name, "waving", 18, still, beats);

/** Any reaction may have a drawn version, except a scene and the stroll. */
export type DrawnReaction = Exclude<MascotReaction, "stroll" | `scene:${string}`>;

export const ACT_UPGRADES: Partial<Record<DrawnReaction, Clip>> = {
  // R01: a nod that dips, a head-shake that turns.
  nod: drawn("nod", "review", 1, 4, [
    [1, 150],
    [2, 230],
    [3, 180],
    [2, 200],
    [3, 170],
    [4, 620],
  ]),
  headShake: drawn("headShake", "failed", 1, 8, [
    [5, 220],
    [6, 250],
    [7, 250],
    [6, 240],
    [7, 280],
    [8, 900],
  ]),
  // R02
  yes: drawn("yes", "jumping", 2, 2, [
    [1, 190],
    [2, 360],
    [3, 420],
    [4, 260],
  ]),
  thumbsUp: drawn("thumbsUp", "review", 2, 6, [
    [5, 170],
    [6, 260],
    [7, 170],
    [6, 560],
    [8, 200],
  ]),
  // R03
  thinking: drawn("thinking", "running", 3, 2, [
    [1, 220],
    [2, 760],
    [3, 160],
    [2, 160],
    [3, 160],
    [2, 420],
    [4, 900],
    [5, 760],
    [2, 520],
  ]),
  consider: drawn("consider", "waiting", 3, 2, [
    [1, 160],
    [2, 500],
    [3, 150],
    [2, 240],
  ]),
  rethink: drawn("rethink", "waiting", 3, 5, [
    [5, 640],
    [4, 460],
    [1, 170],
  ]),
  hangOn: drawn("hangOn", "waiting", 3, 6, [
    [2, 420],
    [6, 1500],
    [4, 700],
    [2, 500],
  ]),
  aha: drawn("aha", "jumping", 3, 7, [
    [7, 620],
    [8, 760],
  ]),
  // R04
  wink: drawn("wink", "idle", 4, 2, [
    [1, 260],
    [2, 440],
    [3, 420],
  ]),
  eyeContact: drawn("eyeContact", "idle", 4, 3, [
    [5, 340],
    [3, 480],
  ]),
  goodbye: drawn("goodbye", "waving", 4, 4, [
    [1, 180],
    [4, 860],
    [3, 280],
  ]),
  // R05
  poke: drawn("poke", "jumping", 5, 1, [
    [1, 250],
    [2, 270],
    [3, 170],
    [4, 190],
    [3, 170],
    [4, 420],
  ]),
  startle: drawn("startle", "jumping", 5, 5, [
    [5, 260],
    [6, 320],
    [7, 620],
    [8, 620],
  ]),
  // R06
  wave: drawn("wave", "waving", 6, 2, [
    [1, 170],
    [2, 210],
    [3, 200],
    [2, 200],
    [3, 200],
    [2, 200],
    [3, 320],
  ]),
  fingersWave: drawn("fingersWave", "waving", 6, 2, [
    [1, 160],
    [2, 280],
    [4, 220],
    [2, 200],
    [4, 280],
  ]),
  welcome: drawn("welcome", "waving", 6, 6, [
    [5, 320],
    [6, 900],
    [7, 680],
    [8, 840],
  ]),
  // R07
  heelTapLeft: taps("Left", 0),
  heelTapRight: taps("Right", 4),
  stepLeft: stepping("Left", 0),
  stepRight: stepping("Right", 4),
  // R08
  listenLeft: listening("Left", 0),
  listenRight: listening("Right", 4),
  listenCloserLeft: listeningCloser("Left", 0),
  listenCloserRight: listeningCloser("Right", 4),
  palmHello: drawn("palmHello", "waving", 8, 8, [
    [4, 220],
    [8, 420],
    [4, 180],
  ]),
  // R09
  patLeft: drawn("patLeft", "review", 9, 2, [
    [1, 210],
    [2, 660],
    [4, 320],
  ]),
  patRight: drawn("patRight", "review", 9, 3, [
    [1, 210],
    [3, 660],
    [4, 320],
  ]),
  hairTidy: drawn("hairTidy", "waiting", 9, 6, [
    [5, 240],
    [6, 420],
    [7, 420],
    [8, 520],
  ]),
  // R10
  passTime: drawn("passTime", "waiting", 10, 5, [
    [5, 900],
    [6, 480],
    [7, 480],
    [6, 440],
    [7, 440],
    [8, 820],
  ]),
  // R11
  cheer: drawn("cheer", "review", 11, 2, [
    [1, 210],
    [2, 170],
    [3, 250],
    [4, 260],
    [2, 620],
  ]),
  excited: drawn("excited", "jumping", 11, 2, [
    [1, 180],
    [3, 230],
    [4, 180],
    [3, 230],
    [4, 220],
    [2, 460],
  ]),
  clap: drawn("clap", "jumping", 11, 6, [
    [5, 150],
    [6, 140],
    [5, 130],
    [7, 140],
    [5, 130],
    [6, 140],
    [5, 130],
    [7, 150],
    [8, 620],
  ]),
  // R12
  dance: drawn("dance", "jumping", 12, 8, [
    [1, 230],
    [2, 230],
    [1, 230],
    [2, 230],
    [3, 200],
    [4, 200],
    [3, 200],
    [4, 200],
    [5, 260],
    [6, 260],
    [5, 260],
    [6, 260],
    [7, 330],
    [8, 820],
  ]),
  // R13
  downcast: drawn("downcast", "failed", 13, 2, [
    [1, 280],
    [2, 780],
    [3, 520],
    [4, 760],
  ]),
  offline: drawn("offline", "failed", 13, 4, [
    [1, 260],
    [2, 620],
    [4, 960],
  ]),
  online: drawn("online", "jumping", 13, 6, [
    [5, 320],
    [6, 620],
    [7, 420],
    [8, 600],
  ]),
  steady: drawn("steady", "idle", 13, 6, [
    [6, 600],
    [7, 460],
  ]),
  // R14
  shrug: drawn("shrug", "failed", 14, 2, [
    [1, 160],
    [2, 780],
    [3, 340],
    [4, 280],
  ]),
  concerned: drawn("concerned", "waiting", 14, 7, [
    [6, 340],
    [5, 400],
    [7, 820],
    [8, 520],
  ]),
  // R15
  happy: drawn("happy", "review", 15, 1, [
    [1, 340],
    [2, 300],
    [1, 260],
    [2, 320],
  ]),
  bashful: drawn("bashful", "waiting", 15, 3, [
    [3, 640],
    [4, 780],
  ]),
  peekFound: drawn("peekFound", "waving", 15, 7, [
    [7, 640],
    [8, 560],
  ]),
  // R16
  yawn: drawn("yawn", "waiting", 16, 3, [
    [1, 420],
    [2, 300],
    [3, 860],
    [4, 560],
  ]),
  stretch: drawn("stretch", "waiting", 16, 6, [
    [5, 280],
    [6, 640],
    [7, 640],
    [8, 560],
  ]),
  // R17
  wake: drawn("wake", "jumping", 17, 5, [
    [4, 400],
    [5, 620],
    [6, 300],
    [7, 260],
    [8, 420],
  ]),
  // R18: his whole body goes with it, then he looks back at you.
  pointLeft: pointing(
    "pointLeft",
    [
      [1, 170],
      [2, 640],
      [3, 1100],
    ],
    2
  ),
  pointRight: pointing(
    "pointRight",
    [
      [5, 170],
      [6, 640],
      [7, 1100],
    ],
    6
  ),
  pointUp: pointing(
    "pointUp",
    [
      [4, 220],
      [8, 2100],
    ],
    8
  ),
  // R19
  bow: drawn("bow", "waving", 19, 2, [
    [1, 210],
    [2, 560],
    [3, 220],
    [4, 520],
  ]),
  gladly: drawn("gladly", "waving", 19, 5, [
    [5, 780],
    [6, 720],
  ]),
  praise: drawn("praise", "review", 19, 8, [
    [7, 540],
    [8, 820],
  ]),
  // R20
  attentive: drawn("attentive", "waiting", 20, 1, [
    [1, 440],
    [2, 260],
    [1, 280],
  ]),
  weigh: drawn("weigh", "waiting", 20, 3, [
    [3, 380],
    [4, 420],
    [3, 320],
  ]),
  // He looks left and presents left: he starts in the corner on the right.
  unfold: drawn("unfold", "review", 20, 8, [
    [5, 260],
    [8, 720],
  ]),
  scan: drawn("scan", "waiting", 20, 5, [
    [5, 400],
    [6, 440],
    [5, 280],
  ]),
  reread: drawn("reread", "waiting", 20, 7, [
    [7, 460],
    [5, 320],
    [7, 380],
  ]),
  // The album's (A001 to A250), which come after these sheets where both draw a moment.
  ...ALBUM_ACTS,
};

export const HOLD_UPGRADES: Partial<Record<PoseHold, Clip>> = {
  watching: drawn(
    "hold.watching",
    "waiting",
    10,
    2,
    [[1, 220]],
    [
      [2, 2200],
      [4, 620],
      [2, 1700],
      [3, 760],
    ]
  ),
  peekHide: drawn("hold.peekHide", "idle", 15, 6, [[5, 170]], [[6, 2000]]),
  ...ALBUM_HOLDS,
};

/** The idle quirks' faces: today each plays a row of another gesture. */
export const MICRO_UPGRADES: Partial<Record<MicroName, Clip>> = {
  eyebrowFlash: drawn("micro.eyebrowFlash", "waiting", 4, 5, [[5, 620]]),
  smirk: drawn("micro.smirk", "review", 4, 6, [[6, 1200]]),
  squintThink: drawn("micro.squintThink", "running", 4, 7, [[7, 1500]]),
  deepBreath: drawn("micro.deepBreath", "idle", 4, 8, [[8, 1400]]),
};

/**
 * Reactions that arrived with these sheets, and what each plays until its own has
 * shipped: the reaction that answered the same moment before, or null where Amr
 * let the moment pass. Nothing changes on the site before the art is in.
 */
export const STAND_INS = {
  /** The connection dropped, and came back. */
  offline: "downcast",
  online: "yes",
  /** Someone he knows is back after days away. */
  welcome: "wave",
  /** Thanked, a second time. */
  gladly: "bow",
  /** A rare unlock. */
  praise: "cheer",
  /** His panel is closed on him. */
  goodbye: null,
  /** The answer is taking a while; and longer still. */
  hangOn: null,
  passTime: null,
  /** The answer has come, after a wait. */
  aha: null,
  /** Let go from high up, or after a throw. */
  landHard: "land",
  landHero: "land",
  /** A second tap, and the ones past a tickle: today they let the first one's answer play on. */
  knock: null,
  ticklish: null,
  windmill: null,
  /** A second long press on his hand. */
  fistBump: "fingersWave",
  /** Back at the tab after a while: once a day he's caught at it. */
  caughtDancing: "wave",
  /** Back after days. */
  waited: "wave",
  /** Woken from lying down, and from sitting up. */
  wakeGently: "wake",
  notSleeping: "wake",
} as const satisfies Partial<Record<MascotReaction, MascotReaction | null>>;

export type NewReaction = keyof typeof STAND_INS;

/**
 * Sheets fetched ahead of the moment that calls for them, so the drawn version is
 * the one that plays: `later` once the page has settled, `approach` as a cursor first
 * comes his way, `near` when a pointer reaches him, `tap` with the first tap and
 * `lift` as he's picked up; `rest` with the pack he yawns and sits from, `doze` once
 * he's sitting, `sleep` once he's nodded off. The others are fetched the first time
 * their reaction comes up, while today's version plays. r13 is among the first because
 * it holds going offline, when nothing can be fetched any more. `hello` is for someone
 * back after days away: he opens his arms once a visit, so there is no next time to
 * have it ready for; `away` is for the moment they come back to a tab they left.
 */
export const AHEAD = {
  later: ["a002", "r01", "r02", "r04", "r13"],
  approach: ["a085", "a086", "a094"],
  near: ["r03", "r05", "r09", "a090", "a021", "a022"],
  tap: ["a088", "a092"],
  lift: ["a023", "a028", "a027", "a029", "a024", "a158", "a026", "a025", "a030"],
  rest: ["a010", "r16", "r17"],
  doze: ["a117", "a118", "a122"],
  sleep: ["a119", "a120", "a121", "a123", "a124"],
  hello: ["r06", "a126"],
  away: ["a125"],
} as const;
