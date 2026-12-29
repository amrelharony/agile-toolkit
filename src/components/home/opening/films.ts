/**
 * The thirty films drawn for this panel (film-sheets.ts): how each is timed, who is in it
 * and where, and how it gets from what was on the stage before to its first picture, and
 * from its last one back to Amr and a friend who can be touched. Their props are often
 * larger than they are, so nothing may blink in or out: it's there before he is, comes in
 * moving, or is hidden by a puff of cloud while it comes and goes.
 *
 * Pure data; play.ts plays it. A frame is the whole stage, so places are units from the
 * stage's left edge and heights are units from its floor (he is 177 tall).
 */

import type { FriendId, Stand } from "@/components/agent/mascot/engine/company/scripts";
import type { FilmId } from "./film-sheets";

/**
 * One side of a frame, cut at `from` or `to`; only what is `under` or `above` so high,
 * where the rest of that side belongs to somebody else.
 */
export interface Part {
  from?: number;
  to?: number;
  under?: number;
  above?: number;
}

/** During these beats of the line (counted from 0) the picture, or a part of it, moves. */
export interface Move {
  beats: readonly [first: number, last: number];
  part?: Part;
  /** From where to where, against where it was drawn: across, and up. */
  x?: readonly [number, number];
  y?: readonly [number, number];
  /** It comes down before them: only that part shows, and they stand there until it's down. */
  hides?: boolean;
}

/** Where a puff of cloud goes up: from, to, and how high. */
export type Cloud = readonly [from: number, to: number, high: number];

export interface Film {
  code: FilmId;
  title: string;
  /** Beats, as the acts have them (engine/album-script.ts). */
  line: string;
  /** The picture that says it. */
  still: number;
  /** Where he stands as it begins and as it's over; a third number is how big he is drawn. */
  amr: Stand;
  /**
   * And his friends. One with no place to begin from comes in with the film. They are drawn
   * larger here than on their own sheets, so on their own feet they are that much larger too.
   */
  cast: Readonly<Partial<Record<FriendId, Stand>>>;
  /** `here`: it's already going on. `comes`: he always comes in to it. Otherwise either. */
  way?: "here" | "comes" | "below";
  /**
   * What is there before he is, a friend with it (drawn at `at`): parts of a picture, come
   * down from so high. Called off before it began, it goes behind the clouds it ends with,
   * or one of its own.
   */
  set?: {
    slot: number;
    parts: readonly Part[];
    at?: number;
    drops?: number;
    puff?: readonly Cloud[];
  };
  moves?: readonly Move[];
  /** Over what comes out of nowhere as it begins, and over what goes there as it ends. */
  puff?: { in?: readonly Cloud[]; out?: readonly Cloud[] };
  /** How he is as it ends: he gets up, or drops to his feet from so high. */
  up?: "floor" | "knee" | "bent";
  hop?: number;
  /** The friends who drop to theirs, and from how high. */
  falls?: Readonly<Partial<Record<FriendId, number>>>;
}

const FILMS: readonly Film[] = [
  {
    code: "i01",
    title: "At your service",
    // The cup steps onto the tray as it will step off it.
    line: "6:420 1:500 [2-5:170]x2 6:300 7:700 8:1100",
    still: 4,
    amr: [150, 185],
    cast: { ahwa: [270, 262, 1.14] },
    way: "comes",
    // The tray.
    puff: { in: [[140, 242, 62]], out: [[178, 222, 112]] },
  },
  {
    code: "i02",
    title: "Where does it end?",
    line: "1:600 2-5:340 6:700 7:380 8:1400",
    still: 6,
    amr: [114, 204],
    cast: { cat: [261, 278, 1.45] },
    way: "comes",
    puff: { out: [[150, 325, 150]] },
    hop: 60,
    falls: { cat: 66 },
  },
  {
    code: "i03",
    title: "The longest hose",
    line: "1:480 2:400 3:600 4:380 5:700 6:900 7:500 8:1400",
    still: 6,
    amr: [308, 290],
    cast: { fox: [null, 165, 1.45] },
    way: "comes",
    moves: [{ beats: [0, 0], part: { to: 250 }, x: [-280, 0] }],
    puff: { out: [[0, 205, 118]] },
  },
  {
    code: "i04",
    title: "Full speed ahead",
    line: "1:500 [2-4:200]x3 5:700 6:800 7:700 8:1200",
    still: 6,
    amr: [157, 212],
    cast: { duck: [276, 280, 1.4] },
    way: "here",
    // Untied at last, and off they go.
    moves: [{ beats: [12, 12], part: { from: 68 }, x: [0, 62] }],
    puff: {
      in: [[30, 320, 110]],
      out: [
        [28, 72, 48],
        [160, 388, 110],
      ],
    },
    hop: 34,
    falls: { duck: 58 },
  },
  {
    code: "i05",
    title: "There is a shorter way",
    line: "1:600 2-3:380 4:500 5:1000 6:320 7:500 8:1200",
    still: 5,
    amr: [332, 347],
    cast: { octopus: [null, 203, 1.28] },
    set: { slot: 1, parts: [{ to: 295.5 }], at: 90 },
    puff: { out: [[95, 305, 150]] },
  },
  {
    code: "i06",
    title: "Short arms, big music",
    line: "1:600 2:420 3:800 4:380 5:600 [6-7:260]x4 8:1200",
    still: 6,
    amr: [297, 337],
    cast: { dinosaur: [131, 131] },
    way: "here",
    puff: { in: [[60, 338, 130]], out: [[80, 288, 135]] },
  },
  {
    code: "i07",
    title: "First!",
    line: "[1-2:110]x3 3:160 4:180 5:380 5:380 6:380 7:700 8:1400",
    still: 3,
    amr: [348, 140],
    cast: { rabbit: [null, 241, 1.45] },
    way: "comes",
    // The post and the ribbon.
    puff: { in: [[186, 330, 80]] },
    moves: [
      { beats: [0, 5], part: { to: 186 }, x: [-200, 0] },
      // Out at the right, him in tow, and in again at the left.
      { beats: [8, 8], x: [0, 420] },
      { beats: [9, 9], x: [-420, 0] },
    ],
  },
  {
    code: "i08",
    title: "Borrowed from behind",
    line: "1:400 2-4:380 5:700 6:1000 7:480 8:1400",
    still: 6,
    amr: [178, 271],
    cast: { termite: [35, 200, 1.55] },
    way: "here",
    puff: { in: [[10, 395, 60]], out: [[62, 378, 72]] },
    hop: 26,
    falls: { termite: 30 },
  },
  {
    code: "i09",
    title: "Nobody breathe",
    line: "1:600 2:700 3:900 4:700 5:280 6:260 7:1000 8:1300",
    still: 7,
    amr: [302, 295],
    cast: { owl: [null, 102, 1.48] },
    set: { slot: 1, parts: [{ to: 255.5 }], at: 125 },
    puff: { out: [[152, 262, 72]] },
    up: "floor",
  },
  {
    code: "i10",
    title: "At home anywhere",
    line: "1:500 2-3:400 4-5:500 6:550 7-8:1200",
    still: 7,
    amr: [271, 262],
    cast: { turtle: [140, 108, 1.45] },
    way: "comes",
    puff: {
      out: [
        [55, 170, 62],
        [170, 350, 150],
      ],
    },
    hop: 20,
  },
  {
    code: "i11",
    title: "Something is growing",
    line: "1:700 2-3:450 4:800 5:700 6:600 7:700 8:1300",
    still: 7,
    amr: [164, 137],
    cast: { zombie: [null, 270, 1.33] },
    set: { slot: 1, parts: [{ from: 219, under: 84 }] },
    puff: { out: [[203, 337, 84]] },
    falls: { zombie: 42 },
  },
  {
    code: "i12",
    title: "Who is measuring whom?",
    line: "1:500 2:600 3-4:700 5:500 6-7:600 8:1400",
    still: 7,
    amr: [149, 141],
    cast: { mouse: [null, 208, 1.3] },
    set: { slot: 1, parts: [{ from: 197 }], at: 265 },
    puff: { out: [[215, 318, 66]] },
    falls: { mouse: 58 },
  },
  {
    code: "i13",
    title: "Too polite for this door",
    line: "1:500 2:700 3:900 4:280 5:800 6:600 7:700 8:1300",
    still: 5,
    amr: [77, 138],
    cast: { hippo: [null, 238, 1.18] },
    set: { slot: 1, parts: [{ from: 140.5 }], at: 322, puff: [[138, 268, 205]] },
    puff: {
      out: [
        [28, 110, 36],
        [284, 368, 36],
      ],
    },
  },
  {
    code: "i14",
    title: "Who rang?",
    line: "1:420 2:500 3-5:700 6:1000 7:800 8:1300",
    still: 6,
    amr: [273, 276],
    cast: { wolf: [null, 118, 1.2] },
    set: { slot: 1, parts: [{ to: 234 }], at: 115 },
    puff: { out: [[158, 242, 140]] },
  },
  {
    code: "i15",
    title: "Behind the curtain",
    line: "1:900 2:700 3:900 4:500 5:700 6:260 7:700 8:1300",
    still: 4,
    amr: [216, 252],
    cast: { ghost: [144, 138, 1.25] },
    way: "comes",
    // Only the curtain: the feet that show under it are their own.
    moves: [{ beats: [0, 0], part: { above: 8 }, y: [235, 0], hides: true }],
    puff: {
      out: [
        [50, 118, 190],
        [300, 368, 190],
      ],
    },
    up: "bent",
  },
  {
    code: "i16",
    title: "One more passenger",
    line: "1:700 2:420 3:700 4:800 5:300 6:900 7:1200 8:1400",
    still: 7,
    amr: [102, 136],
    cast: { camel: [null, 262, 1.3] },
    set: { slot: 1, parts: [{ from: 147 }], at: 232 },
    puff: { out: [[85, 352, 140]] },
    hop: 14,
  },
  {
    code: "i17",
    title: "Is this seat taken?",
    line: "1:700 2-3:600 4-6:700 7:1000 8:1400",
    still: 8,
    amr: [83, 101],
    cast: { monkey: [null, 172, 1.25] },
    // The first chair and his sleeve share a few units: round the one, and past the other.
    set: {
      slot: 1,
      parts: [
        { from: 112.3, under: 61 },
        { from: 114.5, above: 60, under: 79 },
        { from: 117, above: 78 },
      ],
      at: 236,
    },
    puff: {
      out: [
        [74, 236, 84],
        [240, 402, 50],
      ],
    },
    hop: 18,
    falls: { monkey: 36 },
  },
  {
    code: "i18",
    title: "Pass it on",
    line: "1:700 2:500 3:420 4:500 5:800 6:700 7:800 8:1400",
    still: 8,
    amr: [171, 168],
    cast: { parrot: [null, 242, 1.15] },
    set: { slot: 5, parts: [{ from: 213 }], at: 258 },
    puff: { out: [[216, 308, 84]] },
    up: "bent",
    falls: { parrot: 74 },
  },
  {
    code: "i19",
    title: "Paint me a wall",
    line: "1:500 2:700 3:500 4:700 5:800 6:600 7:700 8:1400",
    still: 8,
    amr: [158, 213],
    cast: { chameleon: [332, 283, 1.28] },
    puff: {
      in: [
        [88, 132, 44],
        [186, 310, 150],
      ],
      out: [
        [128, 168, 44],
        [168, 326, 150],
      ],
    },
  },
  {
    code: "i20",
    title: "From up there",
    line: "1:700 2:600 3:700 4:500 5:700 6:600 7:700 8:1300",
    still: 6,
    amr: [315, 375],
    cast: { falcon: [null, 298, 1.31] },
    set: { slot: 1, parts: [{ to: 269.5 }], at: 110 },
    puff: { out: [[142, 256, 150]] },
  },
  {
    code: "i21",
    title: "The wind from behind",
    line: "1:700 2:420 3:180 [4-5:220]x2 6:800 [7-8:420]x3 8:700",
    still: 4,
    amr: [313, 333],
    cast: { peacock: [170, 167, 1.19] },
    way: "comes",
    up: "floor",
  },
  {
    code: "i22",
    title: "Raise the barrier",
    line: "1-2:700 3:600 4:700 5:500 6:700 7:1000 8:1300",
    still: 6,
    amr: [179, 295],
    cast: { ox: [324, 122, 1.14] },
    puff: { in: [[106, 286, 78]], out: [[92, 288, 80]] },
  },
  {
    code: "i23",
    title: "A very small stage",
    line: "1:520 1:500 [2-3:240]x3 4:380 5:500 6:600 7:200 8:1400 8:420",
    still: 8,
    amr: [205, 205],
    cast: { sticky: [null, 272] },
    // From the hips up, so he comes up from under the panel's edge and goes back there.
    way: "below",
    moves: [
      { beats: [0, 0], y: [-232, 0] },
      { beats: [13, 13], y: [0, -232] },
    ],
    // It went down with him, and is back before he is.
    puff: { out: [[238, 306, 96]] },
  },
  {
    code: "i24",
    title: "Mind the gap",
    line: "1-4:440 5:700 6:500 7:1000 8:1400",
    still: 8,
    amr: [100, 157],
    cast: { beaver: [218, 238, 1.42] },
    way: "here",
    puff: {
      in: [
        [30, 125, 60],
        [316, 412, 50],
      ],
      out: [
        [32, 288, 72],
        [312, 412, 50],
      ],
    },
    hop: 24,
    falls: { beaver: 22 },
  },
  {
    code: "i25",
    title: "Fresh from the press",
    line: "1:600 2-3:320 4:380 5:1000 6-7:600 8:1400",
    still: 8,
    amr: [300, 291],
    cast: { hamster: [null, 214, 1.2] },
    set: { slot: 1, parts: [{ to: 219 }], at: 115 },
    puff: {
      out: [
        [42, 190, 118],
        [324, 394, 96],
      ],
    },
    up: "bent",
  },
  {
    code: "i26",
    title: "Belt and braces",
    line: "1:700 2:420 3:600 4:700 5:800 6:420 7:700 8:1400",
    still: 8,
    amr: [228, 208],
    cast: { badger: [114, 84, 1.17] },
    way: "here",
    puff: {
      in: [
        [188, 265, 40],
        [282, 368, 190],
      ],
      out: [
        [122, 292, 74],
        [284, 366, 175],
      ],
    },
    up: "floor",
  },
  {
    code: "i27",
    title: "The coffee robot",
    line: "1:600 2:500 3:600 4:700 5:300 6:800 7:600 8:1400",
    still: 8,
    amr: [302, 289],
    cast: { raccoon: [null, 198] },
    set: { slot: 1, parts: [{ to: 269.5 }], at: 142 },
    puff: {
      out: [
        [56, 100, 60],
        [126, 256, 74],
        [262, 360, 88],
      ],
    },
    hop: 14,
  },
  {
    code: "i28",
    title: "Hold this for me",
    line: "1:700 2-3:450 4:500 5:800 6:600 7:800 8:1400",
    still: 4,
    amr: [320, 307],
    cast: { spider: [null, 168, 1.25] },
    set: { slot: 1, parts: [{ to: 272 }], at: 165, drops: 240 },
    // The hat, the thread, and all it's holding.
    puff: {
      out: [
        [85, 255, 220],
        [268, 345, 202],
      ],
    },
    falls: { spider: 86 },
  },
  {
    code: "i29",
    title: "A knock on the box",
    line: "1:700 2:800 3:600 4:700 5:500 6:1000 7:900 8:1500",
    still: 8,
    amr: [258, 228],
    cast: { hedgehog: [null, 156, 1.65] },
    // It looks out of its box until he comes, and is quickly gone.
    set: { slot: 4, parts: [{ to: 204 }], at: 125 },
    puff: { out: [[68, 318, 104]] },
  },
  {
    code: "i30",
    title: "The cover picture",
    line: "1:600 2-3:480 4:500 5:1200 6:700 7:260 8:1600",
    still: 5,
    amr: [121, 232, 0.694],
    cast: {
      dinosaur: [194, 148, 0.694],
      cat: [282, 284, 0.95],
      duck: [326, 326, 0.97],
      ahwa: [368, 364, 0.8],
    },
    puff: { out: [[92, 372, 112]] },
    hop: 26,
    falls: { cat: 24, duck: 70, ahwa: 60 },
  },
];

export const filmOf = (code: string): Film | undefined => FILMS.find((f) => f.code === code);
