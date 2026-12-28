/**
 * Amr's album, the sheets of him alone (docs/mascot/album-sheets.json, A001 to A222):
 * how each one is played. Breathing and fidgets, how he's carried, dropped and shaken,
 * what a burst of taps gets, falling properly asleep, the edges of the screen, small
 * games, and an answer for the things a tool does that he used to let pass.
 *
 * What a moment already had (a landing, a high five, a doze) gets its new drawing here
 * as an upgrade: today's plays until the sheet is loaded (reaction-clips.ts). What's
 * new is a scene (engine/scenes.ts), named after its sheet. A scene with a side has a
 * version for each half of the screen, the plain name for the right, where he starts,
 * and `.left` for the left.
 *
 * Every sheet here is Amr alone; the ones with company are in engine/company/.
 * Pure data, with type-only imports, like clips.ts.
 */

import type { MascotReaction } from "@/lib/agent/mascot/store";
import { beats } from "./album-script";
import { clip, s, type Clip, type FrameRef, type PoseHold, type Step } from "./clips";
import type { SpritePose } from "./sprite-poses";

/** A picture of an album sheet, 1 to 8. */
const pic = (code: string, slot: number) => `${code}.${slot}` as FrameRef;

type Spot = Pick<Step, "x" | "y" | "k" | "vy">;

/** A sheet's beats as steps. `from` puts him somewhere as they start (sheet px from his spot). */
function a(code: string, line: string, from?: Spot): Step[] {
  const { vy, k, ...spot } = from ?? {};
  return beats(line).map(([slot, ms], i) => ({
    ...s(pic(code, slot), ms),
    ...(i === 0 ? spot : {}),
    ...(vy === undefined ? {} : { vy }),
    ...(k === undefined ? {} : { k }),
  }));
}

/** These steps carry him `distance` sheet px sideways, evenly (left is negative). */
function over(distance: number, ...steps: Step[]): Step[] {
  const ms = steps.reduce((sum, st) => sum + st.ms, 0);
  return steps.map((st) => ({ ...st, vx: (distance / ms) * 1000 }));
}

/** An album clip under its own name. */
function album(name: string, steps: Step[], still: FrameRef, loop?: Step[]): Clip {
  return clip(name, "idle", steps, { still, ...(loop ? { loop } : {}) });
}

/** A drawn version of something he already does. */
const drawn = (
  name: string,
  fallback: SpritePose,
  steps: Step[],
  still: FrameRef,
  loop?: Step[]
): Clip => clip(`drawn:${name}`, fallback, steps, { still, ...(loop ? { loop } : {}) });

/*
 * Back to rest (A019, A020): he comes down from a cheer, up off a knee, straightens
 * after a laugh or turns to face you, instead of snapping back to his stance.
 */
const FROM_CHEER = a("a019", "1:600 2-4:90");
const FROM_KNEE = a("a019", "5-6:90 7:200 8:90");
const FROM_BENT = a("a020", "1-2:90 3:200 4:90");
const FROM_SIDE = a("a020", "7-8:90");
const FROM_FLOOR = a("a010", "5-8:110");
/** Up from wherever a scene with a friend leaves him (engine/company). */
export const RISES = {
  floor: album("rise.floor", FROM_FLOOR, pic("a010", 8)),
  knee: album("rise.knee", FROM_KNEE, pic("a019", 8)),
  bent: album("rise.bent", FROM_BENT, pic("a020", 4)),
} as const;

/* ── Standing there ─────────────────────────────────────────────────────── */

const BREATH = "1-4:280 3-2:280";
const BLINK = "5-6:50 7:90 8:120";
/**
 * Breathing (A002), in place of the live sheet's four-second loop: blinks at odd
 * moments, three to seven seconds apart, so it never reads as a loop.
 */
export const IDLE_BREATH: Clip = album(
  "idle.breath",
  [],
  "a002.1" as FrameRef,
  a(
    "a002",
    [2, 3, 1, 4, 2, 3]
      .map((breaths) => `[${BREATH}]x${breaths} ${BLINK}`)
      .concat("1:200")
      .join(" ")
  )
);

/**
 * What he does with himself while he stands (engine/fidgets.ts picks): small, on the
 * spot, and dropped the moment something real happens.
 */
export const FIDGETS = {
  shiftLeft: album("fidget.shiftLeft", a("a011", "1-3:140 4:2200 3-1:140"), pic("a011", 4)),
  shiftRight: album("fidget.shiftRight", a("a011", "5-7:140 8:2200 7-5:140"), pic("a011", 8)),
  arms: album(
    "fidget.arms",
    a("a012", "1-3:110 4:3600 5-7:110 8:2600 6:110 1:110"),
    pic("a012", 4)
  ),
  rock: album("fidget.rock", a("a013", "[1-2:140 3:280 4-6:140 7:280 8:140]x3"), pic("a013", 3)),
  look: album(
    "fidget.look",
    a("a014", "1-2:120 3:700 4:100 5:120 6:1000 7:120 8:400"),
    pic("a014", 3)
  ),
  watch: album("fidget.watch", a("a015", "1-3:120 4:700 5:500 6:900 7-8:120"), pic("a015", 4)),
  collar: album("fidget.collar", a("a016", "1:130 2:350 3:250 4:130"), pic("a016", 2)),
  badge: album("fidget.badge", a("a016", "5:600 6:130 7:350 8:700"), pic("a016", 5)),
  /** After a long stretch of the visitor's typing: he shakes his own arms loose. */
  loosen: album("fidget.loosen", a("a017", "1:350 2-5:200 [6:80 7:80]x4 8:700"), pic("a017", 6)),
  /** A fly on his nose: once a visit. */
  nose: album("fidget.nose", a("a018", "1-3:170 4:500 5:900 6:350 7:300 8:1000"), pic("a018", 5)),
} as const;
export type FidgetName = keyof typeof FIDGETS;

/* ── What a touch, a drop or a return gets ──────────────────────────────── */

export const ALBUM_ACTS = {
  // A full turn, every side of him (A001).
  spin: drawn("spin", "idle", a("a001", "1-8:90 1:90"), pic("a001", 1)),
  // Let go near the floor, from high up, and after a throw, one time in four.
  land: drawn(
    "land",
    "jumping",
    a("a028", "1-2:80 3:140 4-5:80 [6:110 7:110]x2 8:900"),
    pic("a028", 8)
  ),
  landHard: drawn(
    "landHard",
    "jumping",
    a("a029", "1-2:90 3:800 4:600 5:700 6-7:130 8:900"),
    pic("a029", 5)
  ),
  landHero: drawn(
    "landHero",
    "jumping",
    [...a("a030", "1-2:80 3:700 4:700 5:110 6:800 7:450 8:1000"), ...FROM_BENT],
    pic("a030", 6)
  ),
  standUp: drawn("standUp", "idle", FROM_FLOOR, pic("a010", 8)),
  // Two taps: he knocks back, and listens.
  knock: drawn(
    "knock",
    "waiting",
    a("a088", "1-3:110 4:400 5:120 6:700 7:300 8:800"),
    pic("a088", 6)
  ),
  ticklish: drawn("ticklish", "jumping", a("a092", "1-2:80 3:350 4:250"), pic("a092", 3)),
  windmill: drawn(
    "windmill",
    "jumping",
    [...a("a092", "5:90 [6:90 7:90]x2 8:900"), ...a("a019", "7:200 8:90")],
    pic("a092", 8)
  ),
  dizzy: drawn(
    "dizzy",
    "failed",
    [
      ...a("a093", "1:250 2-3:120 [4:350 5:350]x2 4:350 6:250 7:250 8:1000"),
      ...a("a019", "6:90 7:200 8:90"),
    ],
    pic("a093", 6)
  ),
  // The palm meets yours the moment you let go.
  highFive: drawn("highFive", "waving", a("a090", "5:100 6:450 7:600 8:700"), pic("a090", 5)),
  fistBump: drawn("fistBump", "waving", a("a089", "5:80 6:100 7:400 8:800"), pic("a089", 7)),
  // Back at the tab, back after days, and woken up.
  caughtDancing: drawn(
    "caughtDancing",
    "waving",
    a("a125", "[1:220 2:220]x2 3:90 4:350 5:900 6:300 7:700 8:900"),
    pic("a125", 5)
  ),
  waited: drawn(
    "waited",
    "waving",
    a("a126", "1:900 2:500 3:250 4:90 5:500 6:160 7:1000 8:600"),
    pic("a126", 5)
  ),
  wakeGently: drawn(
    "wakeGently",
    "jumping",
    a("a123", "1:500 2:700 3:180 4:500 5:700 6:180 7:130 8:1200"),
    pic("a123", 8)
  ),
  notSleeping: drawn(
    "notSleeping",
    "jumping",
    a("a124", "1:250 2-3:90 4:250 5-6:800 7:500 8:1200"),
    pic("a124", 4)
  ),
} satisfies Partial<Record<MascotReaction, Clip>>;

/** One breath of sleep sitting up (A118), and on his side (A120). */
const ASLEEP_SITTING = "1:600 2-5:320 6-8:360";
const ASLEEP_LYING = "1:700 2:450 3:600 4:450";

export const ALBUM_HOLDS = {
  highFive: drawn("hold.highFive", "waving", [], pic("a090", 1), a("a090", "1-4:220")),
  fistBump: drawn("hold.fistBump", "waving", [], pic("a089", 1), a("a089", "1-4:200")),
  falling: drawn("hold.falling", "jumping", [], pic("a027", 1), a("a027", "1-4:75")),
  flying: drawn("hold.flying", "jumping", a("a027", "5-8:80"), pic("a027", 8)),
  wind: drawn("hold.wind", "waiting", [], pic("a157", 1), a("a157", "1-4:90")),
  windUp: drawn("hold.windUp", "waiting", [], pic("a157", 5), a("a157", "5-8:90")),
  sitting: drawn("hold.sitting", "idle", a("a010", "1-3:110"), pic("a010", 4), [
    ...a("a010", "4:2600"),
    ...a("r17", "1:1400 2:3200 1:1000 3:3400"),
    ...a("a010", "4:1200"),
  ]),
  // He nods off, then sleeps sitting up; now and then his own snore wakes him.
  dozing: drawn(
    "hold.dozing",
    "idle",
    a("a117", "1-2:500 3:800 4:300 5:800 6-7:400 8:1000"),
    pic("a118", 1),
    [
      ...a("a118", `[${ASLEEP_SITTING}]x7 1:600 2-5:320`),
      ...a("a122", "2:500 3:200 4:300 5-6:700 7:1000 8:700"),
    ]
  ),
  // Then he slides down on his side; he rubs his nose, and dreams of the winning goal.
  sleeping: drawn(
    "hold.sleeping",
    "idle",
    a("a119", "1:350 2:250 3:300 4:160 5:700 6:300 7:450 8:1000"),
    pic("a120", 1),
    [
      ...a("a120", `[${ASLEEP_LYING}]x14 1:700 5:250 6:600 7:450 8:600 [${ASLEEP_LYING}]x14`),
      ...a("a121", "[2:110 3:110]x2 4:220 5:120 6:700 7:250 8:900"),
    ]
  ),
} satisfies Partial<Record<PoseHold, Clip>>;

/** How he's asleep: today's doze, or sitting or lying in the album. */
export type Asleep = "dozing" | "sitting" | "lying";
/** Whether a clip has him asleep, and how: three z's drift up from his head. */
export function isAsleep(c: Clip | undefined): Asleep | null {
  if (c === ALBUM_HOLDS.sleeping) return "lying";
  if (c === ALBUM_HOLDS.dozing) return "sitting";
  return c && /^hold\.(dozing|sleeping)$/.test(c.name) ? "dozing" : null;
}

/* ── The edges of the screen ────────────────────────────────────────────── */

/**
 * From his feet to the edge he's parked by, in sheet px: a little more on the left,
 * where his feet stand further into the box (amr-geometry BUTTON_SIDE).
 */
const EDGE = { right: 106, left: -109 } as const;

const walkRight = (distance: number, line = "1-8:100") => over(distance, ...a("a003", line));
const walkLeft = (distance: number, line = "1-8:100") => over(distance, ...a("a053", line));
/** He sets off with the first pictures of A056 and A057, and stops with the last. */
const STOP_RIGHT = a("a056", "5-7:90 8:250");
const STOP_LEFT = a("a057", "5-6:90 7:400 8:300");

/** Units a second, at a walk. */
const WALK = 136;
/** A walk of any length along the bottom of the screen, there and stopped (left is negative). */
export function stroll(distance: number): Clip {
  const right = distance > 0;
  const n = Math.max(4, Math.round((Math.abs(distance) / WALK) * 10));
  const code = right ? "a003" : "a053";
  const steps = Array.from({ length: n }, (_, i) => s(pic(code, (i % 8) + 1), 100));
  return album(
    "stroll.some",
    [
      ...a(right ? "a056" : "a057", "2-4:90"),
      ...over(distance, ...steps),
      ...(right ? STOP_RIGHT : a("a057", "5-6:90 7:200 8:250")),
    ],
    pic(code, 1)
  );
}

/** Off the edge on tiptoe, a look round it, once more, and back in. */
function peekRound(side: "left" | "right"): Step[] {
  const right = side === "right";
  // How far he goes to be out of sight, and where his hands come round the edge with most
  // of his face (A149).
  const gone = right ? 190 : -190;
  const grip = right ? 52 : -52;
  const tiptoe = right ? "a058" : "a059";
  const [hide, out] = right ? [5, "6-7:90"] : [1, "2-3:90"];
  const back = right ? "7-6:90" : "3-2:90";
  const away = grip + (right ? 85 : -85);
  return [
    ...over(gone, ...a(tiptoe, "[1-8:130]x2 1-4:130")),
    ...a("a149", `${hide}:900`, { x: away }),
    ...over(grip - away, ...a("a149", `${hide}:180`)),
    ...a("a149", `${hide}:450 ${out} ${hide + 3}:1200 ${back} ${hide}:300`, { x: grip }),
    ...over(away - grip, ...a("a149", `${hide}:180`)),
    ...a("a149", `${hide}:500`),
    ...over(grip - away, ...a("a149", `${hide}:160`)),
    ...a("a149", `${out} ${hide + 3}:900 ${back} ${hide}:260`, { x: grip }),
    ...(right
      ? [...a("a053", "1:100", { x: gone }), ...walkLeft(-gone, "2-8:100 1-6:100"), ...STOP_LEFT]
      : [
          ...a("a003", "1:100", { x: gone }),
          ...walkRight(-gone, "2-8:100 1-6:100"),
          ...STOP_RIGHT,
        ]),
  ];
}

/** Two steps to the edge, a shoulder against it, and back again. */
function lean(side: "left" | "right"): Step[] {
  return side === "right"
    ? [
        ...over(51, ...a("a056", "2-4:90"), ...a("a003", "1:100")),
        ...a("a156", "5:500 6:350 7:600 8:6500", { x: 51 }),
        ...over(-51, ...a("a057", "2-4:90"), ...a("a053", "1:100")),
        ...a("a057", "5-6:90 8:300"),
      ]
    : [
        ...over(-46, ...a("a057", "2-4:90"), ...a("a053", "1:100")),
        ...a("a156", "1:600", { x: -46 }),
        ...a("a156", "2:500 3:130 4:6500", { x: -82 }),
        ...over(46, ...a("a056", "2-4:90", { x: -46 }), ...a("a003", "1:100")),
        ...STOP_RIGHT,
      ];
}

/** Out along the bottom of the screen, a look at the page, and back to his corner. */
function wander(side: "left" | "right"): Step[] {
  const out = side === "right" ? -300 : 300;
  const left = (d: number) => [
    ...a("a057", "1:400 2-4:90"),
    ...walkLeft(d, "[1-8:100]x2 1-6:100"),
    ...STOP_LEFT,
  ];
  const right = (d: number) => [
    ...a("a056", "1:200 2-4:90"),
    ...walkRight(d, "[1-8:100]x2 1-6:100"),
    ...STOP_RIGHT,
  ];
  const look = a("a014", "1-2:120 3:900 4:100 5:120 6:900 7:120 8:300");
  return side === "right"
    ? [...left(out), ...look, ...right(-out)]
    : [...right(out), ...look, ...left(-out)];
}

/** How far down he has to go for his hands to hold the bottom of the screen (A150). */
const BELOW = 88;
/** He ducks out of sight, his fingers come back, then his eyes, and up he jumps. */
const POP_UP: Step[] = [
  ...a("a094", "5-7:90"),
  ...a("a094", "8:320", { y: 0, vy: 440 }),
  ...a("a150", "1:900", { y: 200 }),
  ...a("a150", "1:200", { y: BELOW + 60, vy: -300 }),
  ...a("a150", "1-2:450 3:700", { y: BELOW }),
  ...a("a150", "4:260", { y: BELOW, vy: -120 }),
  ...a("a150", "5-6:90", { vy: -315 }),
  ...a("a150", "7:120 8:500", { y: 0 }),
];

/** Off into the page and back with a story to tell: he shrinks as he goes (A055, A054). */
const INTO_THE_PAGE: Step[] = [
  ...a("a001", "2-5:90"),
  ...[1, 0.94, 0.88, 0.82, 0.77, 0.72, 0.68, 0.64].flatMap((k, i) =>
    a("a055", `${(i % 8) + 1}:130`, { k })
  ),
  ...[0.61, 0.58, 0.55, 0.53].flatMap((k, i) => a("a055", `${i + 1}:130`, { k })),
  ...a("a055", "4:700", { k: 0.52 }),
  ...a("a001", "6-8:110", { k: 0.52 }),
  ...[0.53, 0.55, 0.58, 0.61, 0.64, 0.68, 0.72, 0.77].flatMap((k, i) =>
    a("a054", `${i + 1}:120`, { k })
  ),
  ...[0.82, 0.87, 0.92, 0.96, 1, 1, 1, 1].flatMap((k, i) => a("a054", `${i + 1}:120`, { k })),
];

/**
 * Jogged, climbed and dropped: how he gets from corner to corner when he's sent there by
 * the arrow keys. A travelling scene is held for as long as the way takes, its arrival is
 * played at the end of it (mascot-assistant.tsx).
 */
export const TRAVEL = {
  right: album(
    "travel.right",
    a("a056", "2-4:60"),
    pic("a060", 1),
    a("a060", "1-2:55 7:55 5-6:55 3:55")
  ),
  left: album("travel.left", a("a057", "2-4:60"), pic("a061", 1), a("a061", "1-5:55 2:55 7-8:55")),
  up: album("travel.up", a("a062", "2:150"), pic("a152", 1), a("a152", "1-8:90")),
  down: album("travel.down", a("a153", "1-3:90"), pic("a153", 4), a("a153", "4-5:120")),
} as const;
/** And how he arrives. */
export const ARRIVALS = {
  right: album("arrive.right", STOP_RIGHT, pic("a056", 8)),
  left: album("arrive.left", STOP_LEFT, pic("a057", 8)),
  /** He hangs from the header a moment before he lets go of it. */
  up: album(
    "arrive.up",
    [
      ...a("a151", "[1:220 2:130 3:220 4:130]x2 5:350 6:130 7:700 6:90 8:500", { y: -28 }),
      ...a("a028", "1-2:80", { y: 0 }),
      ...a("a028", "4-5:80"),
    ],
    pic("a151", 1)
  ),
  down: album("arrive.down", a("a153", "6-7:90 8:900"), pic("a153", 8)),
} as const;
export type TravelWay = keyof typeof TRAVEL;

/* ── Scenes ─────────────────────────────────────────────────────────────── */

interface AlbumScene {
  steps: Step[];
  /** The slot that says it in one picture: the reduced-motion still. */
  still: FrameRef;
  loop?: Step[];
}

/** He shakes his fist three times, then his hand (A186): rock, paper or scissors. */
const throwHand = (slot: 5 | 6 | 7): AlbumScene => ({
  steps: a("a186", `[1:130 2:80 3:130 4:80]x2 1:130 2:80 3:130 ${slot}:1300`),
  still: pic("a186", slot),
});

const LIST: Record<string, AlbumScene> = {
  // Pastimes, on the spot.
  a181: { steps: a("a181", "[1-8:110]x5"), still: pic("a181", 2) },
  a182: {
    steps: a("a182", "1:500 2-3:250 4:900 5-6:130 7:600 8:1200"),
    still: pic("a182", 4),
  },
  // The scarf grows by the minute; told here in one sitting.
  a183: {
    steps: [
      ...a("a010", "1-3:110"),
      ...a("a183", "1-4:1500 5:1900 6:1600 7:350 8:2600"),
      ...FROM_FLOOR,
    ],
    still: pic("a183", 8),
  },
  a184: {
    steps: a("a184", "1:700 2:110 3:700 4:130 5:900 6:700 7:800 8:1000"),
    still: pic("a184", 5),
  },
  a185: {
    steps: a("a185", "[1:900 2:900]x3 3:450 4:200 5:500 6:350 7:1000 8:900"),
    still: pic("a185", 7),
  },
  // He offers a high five, and misses it himself.
  a091: {
    steps: a("a091", "1:900 2-3:80 [4:90 5:90]x2 6:400 7:500 8:800"),
    still: pic("a091", 5),
  },
  // A dive for the cursor when it flutters round him.
  a087: {
    steps: a("a087", "1:350 2-3:80 4:130 5:250 6:700 7:800 8:250"),
    still: pic("a087", 5),
  },
  a055: { steps: INTO_THE_PAGE, still: pic("a054", 1) },
  // Flat on his front, company for a long read.
  a155: {
    steps: [
      ...a("a010", "1-2:110"),
      ...a("a155", "[1-2:220 3:340 4-6:220 7:340 8:220]x5"),
      ...FROM_FLOOR,
    ],
    still: pic("a155", 1),
  },
  // Legs over the edge of a shelf the site draws under him (PROPS).
  a154: {
    steps: a("a154", "[1-2:180 3:300 4-6:180 7:300 8:180]x5"),
    still: pic("a154", 1),
  },

  // At the edges.
  a149: { steps: peekRound("right"), still: pic("a014", 3) },
  "a149.left": { steps: peekRound("left"), still: pic("a014", 3) },
  a150: { steps: POP_UP, still: pic("a150", 8) },
  a151: { steps: ARRIVALS.up.steps.slice(), still: pic("a151", 1) },
  a156: { steps: lean("right"), still: pic("a156", 5) },
  "a156.left": { steps: lean("left"), still: pic("a156", 1) },
  a003: { steps: wander("right"), still: pic("a014", 3) },
  "a003.left": { steps: wander("left"), still: pic("a014", 3) },
  // Up on a step out of a button's way: the jump, timed to the step itself.
  a062: {
    steps: a("a062", "3-4:70 5:220 6:80 7:140 8:600"),
    still: pic("a062", 8),
  },

  // Games. The hand he throws, and how it ends.
  "a186.wait": {
    steps: a("a186", "[1:130 2:80 3:130 4:80]x1 8:600"),
    still: pic("a186", 8),
    loop: a("a186", "8:4000"),
  },
  "a186.rock": throwHand(5),
  "a186.paper": throwHand(6),
  "a186.scissors": throwHand(7),
  "a187.his": {
    steps: [...a("a187", "1:500 [2:170 3:170]x3 4:1200"), ...FROM_SIDE],
    still: pic("a187", 4),
  },
  "a187.yours": {
    steps: [...a("a187", "5:800 6:500 7:700 8:1400"), ...FROM_BENT],
    still: pic("a187", 8),
  },
  // Which hand? He waits with both fists out; a tap opens one.
  a188: {
    steps: a("a188", "1:700 [2:170 3:170]x3 4:110 5:9000 8:250"),
    still: pic("a188", 5),
  },
  "a188.left": { steps: a("a188", "6:1500 8:250 1:900"), still: pic("a188", 6) },
  "a188.right": { steps: a("a188", "7:1500 8:250 1:900"), still: pic("a188", 7) },
  // In goal, shifting from foot to foot until a tap shoots at one side of him. The site
  // draws the ball (mascot-ball.tsx): one he holds, the other gets away.
  a189: {
    steps: [...a("a189", "[1:700 5:600]x7"), ...FROM_BENT],
    still: pic("a189", 1),
  },
  "a189.save": {
    steps: [...a("a189", "1:300 2:80 3:200 4:1700"), ...FROM_FLOOR, ...FROM_CHEER],
    still: pic("a189", 3),
  },
  "a189.miss": {
    steps: [...a("a189", "5:300 6:80 7:200 8:1700"), ...FROM_FLOOR],
    still: pic("a189", 7),
  },
  // He counts with his eyes shut until he's tapped, or gives up.
  a190: {
    steps: a("a190", "[1:800 2:450 3:800]x4 4-6:600 7:400 8:1200"),
    still: pic("a190", 1),
  },
  "a190.found": {
    steps: [...a("a190", "4-5:320 7:400 8:1200"), ...a("a019", "2-4:90")],
    still: pic("a190", 8),
  },

  // What a tool did (use-tool-reactions.ts), and undo.
  a213: {
    steps: a("a213", "1-2:110 3:300 4-5:130 6:330 7:700 8:900"),
    still: pic("a213", 8),
  },
  a214: {
    steps: a("a214", "1:500 2:600 3:150 4:450 5-6:110 7:500 8:600"),
    still: pic("a214", 7),
  },
  a215: {
    steps: [
      ...over(-60, ...a("a215", "1-8:90")),
      ...over(60, ...a("a003", "1-4:110")),
      ...a("a056", "6-7:90 8:250"),
    ],
    still: pic("a215", 4),
  },
  a216: {
    steps: [
      ...a("a216", "1:350 2:130 3:600 4:400 5:450 6:200 7:250 8:1200"),
      ...a("a019", "6:90 7:200 8:90"),
    ],
    still: pic("a216", 8),
  },
  a217: {
    steps: a("a217", "1:400 2:150 3-5:120 6:350 7:700 8:1000"),
    still: pic("a217", 7),
  },
  a218: {
    steps: a("a218", "1:350 2:130 3:250 4:500 5:300 6:130 7:700 [8:250 7:250]x2 8:500"),
    still: pic("a218", 7),
  },
};

/** The album's scenes, for engine/scenes.ts to add to the others. */
export const ALBUM_SCENES: ReadonlyArray<[string, Clip]> = [
  ...Object.entries(LIST),
  ...Object.entries(TRAVEL).map(([way, c]) => [`travel.${way}`, c] as const),
  ...Object.entries(ARRIVALS).map(([way, c]) => [`arrive.${way}`, c] as const),
].map(([name, { steps, still, loop }]) => [
  name,
  album(`scene:${name}`, steps.slice(), still, loop?.slice()),
]);

/** Scenes in which he leaves his spot. Everything else he does, he does standing on it. */
export const ROAMING: ReadonlySet<string> = new Set([
  "a003",
  "a003.left",
  "a149",
  "a149.left",
  "a150",
  "a151",
  "a156",
  "a156.left",
  "a215",
]);

/** Scenes with a version for each half of the screen: `.left` when he's parked there. */
export const SIDED: ReadonlySet<string> = new Set(["a003", "a149", "a156"]);

/** Called back while he's out: this fast, in sheet px a second. */
const HURRY = 620;
/**
 * The run home from `x` sheet px off, when the visitor needs the strip he's strolling
 * on, or comes near him. He jogs, or hurries his walk while the jog isn't in.
 */
export function runHome(x: number, ready: (pack: "a060" | "a061") => boolean): Clip {
  const right = x < 0;
  const ms = Math.max(240, (Math.abs(x) / HURRY) * 1000);
  const jog = ready(right ? "a060" : "a061");
  // The pictures each sheet runs through (A060 and A061 repeat a leg in one of theirs).
  const walk = [1, 2, 3, 4, 5, 6, 7, 8];
  const slots = !jog ? walk : right ? [1, 2, 7, 5, 6, 3] : [1, 2, 3, 4, 5, 2, 7, 8];
  const code = jog ? (right ? "a060" : "a061") : right ? "a003" : "a053";
  const n = Math.max(2, Math.round(ms / 60));
  const steps = Array.from({ length: n }, (_, i) => s(pic(code, slots[i % slots.length]), ms / n));
  steps[0] = { ...steps[0], x };
  return album("run-home", over(-x, ...steps), pic(code, 1));
}

/**
 * What the site draws under him: a shelf to hang his legs from, a crate to fish from.
 * In sheet px of a pack's cell: from its left, its top, and how wide and deep it is.
 */
export const PROPS: Readonly<Record<string, { x: number; y: number; w: number; h: number }>> = {
  "scene:a154": { x: 30, y: 162, w: 134, h: 7 },
  "scene:a185": { x: 96, y: 166, w: 52, h: 52 },
};

/**
 * What passes the time with the others (lib/agent/mascot/context/moments.ts): `here` he
 * can do anywhere, `edge` only from his spot in a bottom corner, `top` only hanging from
 * the header, `roam` only where the strip beside him is free for a walk, and `reading`
 * where there's a long read.
 */
export const ALBUM_PASTIMES = {
  here: ["a181", "a182", "a183", "a184", "a185", "a091", "a154", "a055", "a188", "a189", "a190"],
  edge: ["a149", "a150", "a156"],
  roam: ["a003"],
  top: ["a151"],
  reading: ["a155"],
} as const;

/** Once a visit is enough. */
export const ONCE_A_VISIT: readonly string[] = ["a184", "a183", "a091", "a185"];

/**
 * Which way he faces what a friend is up to (engine/company): down to its height, a
 * laugh, a show to watch, a small hand to shake. `left` and `right` are the viewer's.
 */
export const WITH_FRIENDS = {
  down: album(
    "with.down",
    [...a("a219", "1:400 2-3:110 4:500 5:260 6:700 7:1100 8:600"), ...FROM_KNEE],
    pic("a219", 5)
  ),
  laughLeft: album(
    "with.laughLeft",
    a("a220", "1:300 2-3:130 3-2:110 3:200 4:500"),
    pic("a220", 3)
  ),
  laughRight: album("with.laughRight", a("a220", "5:250 6:110 5:250 6:110 7:700"), pic("a220", 7)),
  watch: album("with.watch", [], pic("a221", 1), a("a221", "1:500 2:120 3:500 4:120")),
  applaud: album("with.applaud", a("a221", "7:250 [8:110 7:110]x4"), pic("a221", 7)),
  shakeLeft: album(
    "with.shakeLeft",
    a("a222", "1-2:110 [3:130 2:130]x2 1:110 4:900"),
    pic("a222", 2)
  ),
  shakeRight: album(
    "with.shakeRight",
    a("a222", "5-6:110 [7:130 6:130]x2 5:110 8:900"),
    pic("a222", 6)
  ),
} as const;

/** Every other clip of the album: what isn't an upgrade or a scene. Tests go through them all. */
export const ALBUM_CLIPS: readonly Clip[] = [
  IDLE_BREATH,
  ...Object.values(FIDGETS),
  ...Object.values(WITH_FRIENDS),
];

/** The edge he's parked by, for the clips that reach for it (tests hold the art to it). */
export const EDGE_AT = EDGE;
