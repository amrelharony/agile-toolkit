/**
 * Who comes to see Amr, and what they do together: the book's colleagues on the album's
 * stage sheets (stage-sheets.ts), with the timing each was drawn for. A friend has three
 * sheets of its own (walking in, standing there, and the visitor's hand) and two with
 * Amr; some pairs have a scene he watches, and six sheets hold a crowd.
 *
 * Lines are beats (album-script.ts): the slot, how long it's held, and repeats. Pure
 * data: visit.ts plays it, choose.ts picks who comes.
 */

import type { StageId } from "./stage-sheets";

interface Friend {
  /** As the visitor would call it: for the Scenes list. */
  name: string;
  /** How tall it is beside him (he's 1): how far a stride goes, and whether he bends down to it. */
  tall: number;
  walk: readonly [sheet: StageId, loop: string];
  /** Standing there, breathing (every friend's row 1), and what it does now and then. */
  alive: readonly [sheet: StageId, quirk: string];
  /** The visitor's hand: near it, on it, lifting it, letting it go. */
  you: readonly [sheet: StageId, near: string, tap: string, carried: string, drop: string];
}

export const FRIENDS = {
  ahwa: {
    name: "Ahwa Cup",
    tall: 0.42,
    walk: ["a004", "1-8:90"],
    alive: ["a005", "5-6:160 7:700 8:500"],
    you: ["a006", "1:300 2:700", "3:90 4:250", "5-6:220", "7:160 8:900"],
  },
  cat: {
    name: "Scope Creep Cat",
    tall: 0.55,
    walk: ["a031", "5-6:110 3-4:110 1:110 7-8:110"],
    alive: ["a032", "5:300 6:350 7:500 8:900"],
    you: ["a033", "1:300 2:700", "3:200 4:500", "5-6:400", "7:200 8:1000"],
  },
  zombie: {
    name: "Zombie Backlog",
    tall: 0.7,
    walk: ["a034", "1-8:130"],
    alive: ["a035", "5:120 6:350 7:900 8:700"],
    you: ["a036", "1:400 2:700", "3:150 4:700", "5-6:350", "7:400 8:1000"],
  },
  duck: {
    name: "Rubber Duck Analyst",
    tall: 0.45,
    walk: ["a042", "5-8:100"],
    alive: ["a043", "5-6:200 7:1000 8:450"],
    you: ["a044", "1:400 2:800", "3:120 4:500", "5-6:160", "7:120 8:900"],
  },
  octopus: {
    name: "Overengineering Octopus",
    tall: 0.65,
    walk: ["a045", "1-8:110"],
    alive: ["a046", "5-6:350 7:800 8:900"],
    you: ["a047", "1:400 2:800", "3:150 4:600", "5-6:350", "7:250 8:900"],
  },
  dinosaur: {
    name: "Dinosaur",
    tall: 1.2,
    walk: ["a063", "1-8:130"],
    alive: ["a064", "5-6:150 7:700 8:900"],
    you: ["a065", "1:350 2:700", "3:250 4:700", "5-6:350", "7:130 8:900"],
  },
  termite: {
    name: "Technical Debt Termite",
    tall: 0.42,
    walk: ["a066", "1-8:70"],
    alive: ["a067", "5:350 6:500 7:600 8:1000"],
    you: ["a068", "1:350 2:700", "3:500 4:700", "5-6:400", "7:350 8:900"],
  },
  fox: {
    name: "Firefighter Fox",
    tall: 0.65,
    walk: ["a074", "1-2:95 4-6:95 8:95"],
    alive: ["a075", "5:250 6:130 7:900 8:600"],
    you: ["a076", "1:300 2:900", "3:400 4:1000", "5:300 6:600", "7:250 8:700"],
  },
  turtle: {
    name: "Retrospective Turtle",
    tall: 0.58,
    walk: ["a077", "1-2:170 3:350 4-6:170 7:350 8:170"],
    alive: ["a078", "5:250 6:1000 7:1200 8:600"],
    you: ["a079", "1:600 2:1200", "3:700 4:1000 8:400", "5-6:500", "7:500 8:700"],
  },
  rabbit: {
    name: "Deadline Rabbit",
    tall: 0.62,
    walk: ["a095", "1-8:75"],
    alive: ["a096", "[5-6:120]x2 7:800 8:350"],
    you: ["a097", "1:150 2:700", "3:180 4:700", "5-6:240", "7:180 8:900"],
  },
  owl: {
    name: "Perfectionist Owl",
    tall: 0.55,
    walk: ["a098", "1-8:110"],
    alive: ["a099", "5:180 6:450 7:600 8:180"],
    you: ["a100", "1:800 2:500", "3:500 4:600", "5-6:320", "7:500 8:900"],
  },
  mouse: {
    name: "Experiment Mouse",
    tall: 0.45,
    walk: ["a106", "1-8:75"],
    alive: ["a107", "5:250 6:350 7:900 8:400"],
    you: ["a108", "1:400 2:700", "3:120 4:700", "5-6:500", "7:130 8:900"],
  },
  hippo: {
    name: "HiPPO",
    tall: 0.95,
    walk: ["a109", "1-8:130"],
    alive: ["a110", "5:350 6:450 7:800 8:700"],
    you: ["a111", "1:400 2:800", "3:130 4:900", "5-6:500", "7:160 8:900"],
  },
  wolf: {
    name: "Blame Game Wolf",
    tall: 0.85,
    walk: ["a127", "1-8:120"],
    alive: ["a128", "5:400 6:450 7:600 8:700"],
    you: ["a129", "1:500 2:700", "3:120 4:600", "5-6:400", "7:250 8:900"],
  },
  ghost: {
    name: "Data Ghost",
    tall: 0.6,
    walk: ["a130", "1-8:130"],
    alive: ["a131", "5:250 6-5:160 6:160 7:800 8:600"],
    you: ["a132", "1:500 2:700", "[3-4:110]x2", "5-6:350", "7:400 8:800"],
  },
  camel: {
    name: "Capacity Camel",
    tall: 0.9,
    walk: ["a138", "1-3:160 5-7:160"],
    alive: ["a139", "5-6:350 7:700 8:250"],
    you: ["a140", "1:500 2:800", "3:400 4:800", "5-6:300", "7:200 8:1000"],
  },
  monkey: {
    name: "Meeting Monkey",
    tall: 0.55,
    walk: ["a141", "1-8:90"],
    alive: ["a142", "5:450 6:800 7:350 8:800"],
    you: ["a143", "1:400 2:800", "3:130 4:600", "5-6:350", "7:250 8:900"],
  },
  parrot: {
    name: "Customer Voice Parrot",
    tall: 0.52,
    walk: ["a159", "5:90 2-3:90 8:90 1:90 6-7:90 4:90"],
    alive: ["a160", "[5-6:130]x2 7:800 8:400"],
    you: ["a161", "1:350 2:700", "3:250 4:700", "5:130 6:450", "7:140 8:900"],
  },
  chameleon: {
    name: "Requirement Chameleon",
    tall: 0.62,
    walk: ["a162", "1-8:150"],
    alive: ["a163", "5:500 6-7:200 8:1000 7-5:140"],
    you: ["a164", "1:400 2:700", "3:400 4:900", "5:500 6:900", "7:150 8:900"],
  },
  falcon: {
    name: "Value Falcon",
    tall: 0.8,
    walk: ["a170", "1-8:100"],
    alive: ["a171", "5:300 6:500 7:300 8:800"],
    you: ["a172", "1:600 2:500", "3:400 4:1000", "5-6:320", "7:350 8:800"],
  },
  peacock: {
    name: "Vanity Metrics Peacock",
    tall: 0.9,
    walk: ["a173", "1-3:165 5-7:165"],
    alive: ["a174", "5:300 6:400 7:1000 8:900"],
    you: ["a175", "1:700 2:700", "3:90 4:1400 3:90", "5-6:500", "7:250 8:1000"],
  },
  ox: {
    name: "Captain Blocker Ox",
    tall: 0.95,
    walk: ["a191", "1:175 2:220 3:175 5:175 6:220 7:175"],
    alive: ["a192", "5:600 6:400 7-6:120 7:120 8:250"],
    you: ["a193", "1:700 2:700", "3:500 4:800", "5-6:600", "7:400 8:900"],
  },
  sticky: {
    name: "Agile Sticky",
    tall: 0.42,
    walk: ["a194", "1-8:80"],
    alive: ["a195", "5:250 6:700 7:130 8:500"],
    you: ["a196", "1:300 2:600", "3:160 4:500", "5-6:240", "7:300 8:900"],
  },
  beaver: {
    name: "Dependable Beaver",
    tall: 0.58,
    walk: ["a202", "1-8:110"],
    alive: ["a203", "[5-6:110]x2 7:900 8:500"],
    you: ["a204", "1:400 2:700", "3:130 4:700", "5-6:500", "7:140 8:900"],
  },
  hamster: {
    name: "Feature Factory Hamster",
    tall: 0.5,
    walk: ["a205", "1-8:70"],
    alive: ["a206", "[5:90 1:90]x2 5:90 6:350 7:700 8:450"],
    you: ["a207", "1:400 2:700", "3:300 4:700", "5:400 6:800", "7:250 8:900"],
  },
  badger: {
    name: "Assurance Badger",
    tall: 0.88,
    walk: ["a223", "1-8:120"],
    alive: ["a224", "5:250 6:900 7:350 8:200"],
    you: ["a225", "1:400 2:900", "3:350 4:900", "5-6:450", "7:150 8:900"],
  },
  raccoon: {
    name: "Automation Raccoon",
    tall: 0.92,
    walk: ["a226", "5:100 2-4:100 1:100 6-8:100"],
    alive: ["a227", "5:200 [6-7:350]x2 8:800"],
    you: ["a228", "1:450 2:900", "3:500 4:900", "5-6:450", "7:350 8:1100"],
  },
  spider: {
    name: "Dependency Spider",
    tall: 0.42,
    walk: ["a234", "1-8:90"],
    alive: ["a235", "5:250 6:300 7:900 8:350"],
    you: ["a236", "1:300 2:600", "3:500 4:500", "5-6:450", "7:250 8:800"],
  },
  hedgehog: {
    name: "Silo Hedgehog",
    tall: 0.55,
    walk: ["a237", "1-2:100 3:140 4-6:100 7:140 8:100"],
    alive: ["a238", "5:350 6:700 7:300 8:600"],
    you: ["a239", "1:500 2:600", "3:500 4:700", "5:400 6:900", "7:250 8:1000"],
  },
} as const satisfies Readonly<Record<string, Friend>>;

export type FriendId = keyof typeof FRIENDS;
export const FRIEND_IDS = Object.keys(FRIENDS) as FriendId[];
export const friendOf = (id: FriendId): Friend => FRIENDS[id];

/**
 * Where somebody stands on a sheet as it begins (null when they only come in later) and as
 * it ends, and how big they're drawn there against their own sheets (1 when it isn't said).
 */
export type Stand = readonly [from: number | null, to: number, size?: number];

/**
 * One scene of the company's. Where a friend and Amr stand as it begins, in the sheet's
 * own units, is on the sheet (stage-sheets.ts); what isn't is told here.
 */
export interface Act {
  code: StageId;
  title: string;
  /** Played once... */
  line: string;
  /** ...then this over and over, for as long as the visit stays. */
  loop?: string;
  /** Pages it belongs on: any part of the path, by name. */
  pages?: RegExp;
  /** Best after dark. */
  evening?: boolean;
  /**
   * Where its friend stands as it begins and as it ends, laid over its own sheets: the
   * middle of its feet there (the sheet's own x) can be a step or a tail away from that.
   */
  in?: number;
  out?: number;
  /** How big its friend is drawn on it, against the friend's own sheets: they match it. */
  size?: number;
  /** How Amr is as it ends, when he isn't standing: he gets up from there. */
  up?: "floor" | "knee" | "bent";
  /** Two friends or more: where each one stands. */
  cast?: Readonly<Partial<Record<FriendId, Stand>>>;
  /** And Amr, among them. */
  amr?: readonly [from: number, to: number];
}

/** Two of each friend's, the one for a first meeting first. */
export const DUOS: Readonly<Record<FriendId, readonly Act[]>> = {
  ahwa: [
    {
      code: "a007",
      title: "A quiet minute together",
      line: "1-2:500 3-5:180 6:900 [7:3000 8:1500]x3",
      up: "floor",
    },
    {
      code: "a008",
      title: "The eyebrow conversation",
      line: "1-2:600 3:500 4:700 5:500 6:800 7:700 8:1000",
      pages: /decision/,
      size: 0.95,
      in: 116,
    },
    {
      code: "a009",
      title: "Wake up, the kettle is on",
      line: "1:500 2:700 3:200 4:700 5:300 6:600 7:400 8:1200",
      out: 44,
    },
  ],
  cat: [
    {
      code: "a037",
      title: "Asleep on his shoe",
      line: "1:500 2-4:300 5:150 6:700 7:400 8:9000",
      size: 1.1,
      in: 31,
      out: 47,
    },
    {
      code: "a038",
      title: "Just one tiny change",
      line: "1:500 2-4:350 5:250 6:500 7:800 8:1200",
      pages: /planning|priorit|moscow|sprint-goal|planner/,
      size: 1.1,
      in: 99,
    },
  ],
  zombie: [
    {
      code: "a039",
      title: "The Zombie dance",
      line: "[1-8:200]x4 8:400",
      evening: true,
      up: "bent",
      size: 1.2,
      in: 42,
    },
    {
      code: "a040",
      title: "Who still needs me?",
      line: "1:500 2:300 3:700 4:900 5:350 6:500 7:700 8:1200",
      pages: /backlog|refinement|kanban/,
      size: 1.2,
      in: 113,
    },
  ],
  duck: [
    {
      code: "a048",
      title: "A duck for a hat",
      line: "1:400 2:130 3:900 4:250 5:1200 6:180 7:500 8:800",
      up: "bent",
      size: 1.12,
      in: 37,
      out: 33,
    },
    {
      code: "a049",
      title: "Tell it to the Duck",
      line: "1:400 2-3:300 4:600 5:1000 6:700 7:800 8:1200",
      pages: /root-cause|bug|review|coaching/,
      size: 1.3,
      in: 114,
      out: 120,
    },
  ],
  octopus: [
    {
      code: "a050",
      title: "Six high fives",
      line: "1:400 2:260 3:220 4:180 5:130 6:400 7:600 8:1200",
      up: "bent",
      size: 1.3,
      in: 48,
      out: 44,
    },
    {
      code: "a051",
      title: "Six hands for one mug",
      line: "1:500 2-5:260 6:600 7:900 8:1200",
      pages: /flow|cycle-time|kanban|value-stream|canvas/,
      size: 1.2,
      in: 116,
      out: 120,
    },
  ],
  dinosaur: [
    {
      code: "a069",
      title: "Measuring up",
      line: "1-2:500 3:700 4-5:300 6:350 7:900 8:1400",
      size: 0.96,
      in: 56,
      out: 47,
    },
    {
      code: "a070",
      title: "Seen it before",
      line: "1-2:500 3:800 4-5:450 6:1200 7:700 8:1400",
      pages: /priorit|wsjf|moscow|eisenhower|cost-of-delay|effort|rice|ice-score|kano|feature/,
      in: 111,
      size: 0.96,
    },
  ],
  termite: [
    {
      code: "a071",
      title: "Shorter and shorter",
      line: "1:600 2-5:450 6:600 7:1000 8:1400",
      up: "knee",
      size: 1.45,
      in: 35,
      out: 28,
    },
    {
      code: "a072",
      title: "One more strip of tape",
      line: "1:500 2-3:400 4:900 5:700 6:450 7:600 8:1300",
      pages: /debt|flaky|quality/,
      size: 1.45,
      in: 128,
      out: 136,
    },
  ],
  fox: [
    {
      code: "a080",
      title: "Sit down for once",
      line: "1:600 2:180 3:800 4:200 5:1100 6:400 7:1000 8:5000",
      up: "floor",
      size: 1.25,
      in: 46,
      out: 42,
    },
    {
      code: "a081",
      title: "False alarm",
      line: "1:700 2:250 3:500 4:800 5:700 6:500 7:1000 8:1500",
      pages: /incident|oncall|runbook|post-mortem/,
      size: 1.22,
      in: 121,
    },
  ],
  turtle: [
    {
      code: "a082",
      title: "Slow, slower",
      line: "[1-2:350 3:800 4-5:350 6:800 8:700]x3",
      size: 1.25,
    },
    {
      code: "a083",
      title: "Look back a little",
      line: "1:500 2:600 3:200 4:800 5:500 6:1100 7:350 8:1500",
      pages: /retro|sprint-review|improve/,
      size: 1.26,
      in: 115,
      out: 113,
    },
  ],
  rabbit: [
    {
      code: "a101",
      title: "Breathe in, breathe out",
      line: "1-2:500 [3-4:130]x3 5:700 6:500 7:900 8:1200",
      size: 1.22,
      in: 44,
      out: 47,
    },
    {
      code: "a102",
      title: "This way, faster!",
      line: "1:500 2-3:180 2:180 3:700 4-5:350 6:700 7:400 8:900",
      pages: /roadmap|release-planner|pi-planning|burndown|timer/,
      size: 1.27,
      in: 125,
      out: 135,
    },
  ],
  owl: [
    {
      code: "a103",
      title: "Who blinks first",
      line: "1:500 2:130 3:1200 [4-5:160]x2 6:500 7:600 8:1200",
      size: 1.25,
      in: 44,
      out: 41,
    },
    {
      code: "a104",
      title: "Almost straight",
      line: "1:600 2:300 3:700 4:450 5:600 6:350 7:900 8:1200",
      pages: /quality|review|dod|test|a11y/,
      size: 1.16,
    },
  ],
  mouse: [
    {
      code: "a112",
      title: "What goes up",
      line: "1:500 2:350 3:500 4-6:80 7:700 8:1200",
      size: 1.25,
      in: 46,
      out: 41,
    },
    {
      code: "a113",
      title: "Taste it first",
      line: "1-2:500 3:700 4-5:350 6:1000 7:600 8:1200",
      pages: /hypothesis|ab-calculator|riskiest|assumption|experiment|liberating/,
      up: "bent",
      size: 1.32,
      in: 120,
      out: 116,
    },
  ],
  hippo: [
    {
      code: "a114",
      title: "The other end of the bench",
      line: "1-2:500 3:450 4:120 5:500 6:900 7:220 8:1300",
      up: "bent",
      in: 56,
      out: 64,
    },
    {
      code: "a115",
      title: "Hold that opinion",
      line: "1-2:450 3:600 4:150 5:1000 6:120 7:700 8:1200",
      pages: /poker|vote|decision|estimation|sizing|stakeholder/,
      size: 1.04,
      in: 119,
      out: 110,
    },
  ],
  wolf: [
    {
      code: "a133",
      title: "How to howl",
      line: "1:400 2:800 3:400 4:700 5:600 6:500 7:1000 8:1200",
      evening: true,
      size: 1.1,
    },
    {
      code: "a134",
      title: "Who knocked it over?",
      line: "1:500 2:700 3:400 4:900 5:600 6:400 7:500 8:1200",
      pages: /post-mortem|root-cause|incident|psych-safety/,
      size: 1.1,
      in: 141,
      out: 126,
    },
  ],
  ghost: [
    {
      code: "a135",
      title: "Boo",
      line: "1:500 2-3:700 4-5:600 6:500 7:700 8:1200",
      evening: true,
      up: "bent",
      size: 1.05,
      in: 60,
      out: 31,
    },
    {
      code: "a136",
      title: "It was there all along",
      line: "1-4:450 5:600 6:250 7:800 8:1000",
      pages: /metrics|insights|dashboard|scorecard|inventory/,
      in: 127,
      out: 124,
    },
  ],
  camel: [
    {
      code: "a144",
      title: "Shared biscuit",
      line: "1:900 2:400 3:700 4:900 5:700 6:500 7:600 8:1200",
      size: 1.05,
      in: 46,
      out: 50,
    },
    {
      code: "a145",
      title: "Take one off",
      line: "1:500 2:600 3:1000 4:400 5:500 6:350 7:700 8:1200",
      pages: /capacity|sprint-planning|interrupt|sprint$/,
      in: 108,
    },
  ],
  monkey: [
    {
      code: "a146",
      title: "Monkey see",
      line: "1:350 2-3:450 4:900 5:700 6:400 7:800 8:1200",
      up: "bent",
      size: 1.25,
      in: 52,
      out: 49,
    },
    {
      code: "a147",
      title: "It could be a note",
      line: "1:400 2:350 3:500 4:350 5:1000 6:500 7:300 8:1000",
      pages: /standup|meeting|ceremony|facilitator|scrum-of-scrums|one-on-one/,
      size: 1.25,
      in: 117,
      out: 127,
    },
  ],
  parrot: [
    {
      code: "a165",
      title: "Same face",
      line: "1:400 2:100 3:600 4-5:700 6:1000 7:700 8:1000",
      size: 1.05,
      in: 45,
    },
    {
      code: "a166",
      title: "Not so loud",
      line: "1:600 2:700 3:500 4-5:900 6:600 7:900 8:1200",
      pages: /feedback|interview|nps|persona|jtbd/,
      size: 1.28,
      in: 96,
      out: 104,
    },
  ],
  chameleon: [
    {
      code: "a167",
      title: "Where did it go?",
      line: "1:600 2:500 3-5:600 6:800 7:900 8:1200",
      up: "bent",
      in: 51,
      out: 43,
    },
    {
      code: "a168",
      title: "Which one do you want?",
      line: "1:500 2-3:700 4:900 5:600 6:300 7:900 8:1300",
      pages: /refinement|story-mapper|example-mapping|spec|product-canvas/,
      up: "knee",
      size: 1.1,
      in: 124,
      out: 128,
    },
  ],
  falcon: [
    {
      code: "a176",
      title: "Flying lesson",
      line: "1:500 2-3:600 4:700 5:350 6:600 7:200 8:1300",
      size: 1.1,
    },
    {
      code: "a177",
      title: "What is it for?",
      line: "1:700 2:350 3:800 4:250 5:1100 6:600 7:500 8:1500",
      pages: /okr|goal|strategy|impact|opportunity|north/,
      size: 1.1,
      in: 127,
      out: 130,
    },
  ],
  peacock: [
    {
      code: "a178",
      title: "My good side",
      line: "1:500 2:180 3:500 4:800 5:1000 6:220 7:300 8:2000",
      size: 1.1,
      out: 67,
    },
    {
      code: "a179",
      title: "A cup with a use",
      line: "1:600 2:700 3:500 4-5:800 6:250 7:600 8:1500",
      pages: /metrics|dora|ebm|dashboard|velocity/,
      size: 1.04,
      out: 117,
    },
  ],
  ox: [
    {
      code: "a197",
      title: "Arm wrestling",
      line: "1:500 2-3:400 4:900 5:800 6:250 7:600 8:1200",
      size: 1.07,
      in: 62,
      out: 47,
    },
    {
      code: "a198",
      title: "Good that you stopped me",
      line: "1:500 2:250 3:400 4:700 5:900 6:450 7:250 8:1200",
      pages: /risk|impediment|premortem|safety|readiness/,
      size: 1.09,
      in: 124,
    },
  ],
  sticky: [
    {
      code: "a199",
      title: "Something on my back",
      line: "1:600 2:110 3:350 4:500 5:900 6:700 7:350 8:1200",
      size: 1.16,
      in: 46,
      out: 35,
    },
    {
      code: "a200",
      title: "One small push",
      line: "1:900 2:400 3:900 4:700 5:350 6:700 7:130 8:1000",
      pages: /kanban|canvas|parking-lot|notes-to-actions|board/,
      size: 1.2,
      out: 123,
    },
  ],
  beaver: [
    {
      code: "a208",
      title: "Tail and toe",
      line: "[1:350 2-6:200 7:600 8:400]x2",
      size: 1.24,
      in: 59,
      out: 56,
    },
    {
      code: "a209",
      title: "Is it safe to sit on?",
      line: "1:500 2:300 3:800 4-5:600 6:350 7:450 8:1400",
      pages: /dod|readiness|working-agreement|walking-skeleton/,
      up: "bent",
      size: 1.2,
      out: 130,
    },
  ],
  hamster: [
    {
      code: "a210",
      title: "One more peanut",
      line: "1:500 2-3:400 4:700 5:500 6:900 7:600 8:1200",
      size: 1.24,
      in: 40,
      out: 37,
    },
    {
      code: "a211",
      title: "Who are they for?",
      line: "1-3:380 4:500 5:1000 6:500 7:700 8:1300",
      pages: /velocity|burnup|feature-flag|sprint-metrics|epic/,
      up: "floor",
      size: 1.16,
      in: 98,
      out: 123,
    },
  ],
  badger: [
    {
      code: "a229",
      title: "Just in case",
      line: "1:500 2:160 3:600 4:900 5:700 6:160 7:800 8:1500",
      size: 0.85,
      in: 44,
      out: 42,
    },
    {
      code: "a230",
      title: "Hold the ladder",
      line: "1:500 2:600 3:450 4:600 5:700 6:250 7:500 8:1400",
      pages: /readiness|risk|slo|threat|control-map|safety/,
      size: 0.85,
      in: 117,
      out: 127,
    },
  ],
  raccoon: [
    {
      code: "a231",
      title: "The missing biscuit",
      line: "1:700 2:400 3:800 4:500 5:1000 6:900 7:800 8:1400",
      in: 33,
      out: 28,
    },
    {
      code: "a232",
      title: "One push is enough",
      line: "1:600 3:600 4:900 5:350 6:700 7:180 8:1500",
      pages: /agentic|feature-flag|prompt|ai-|llm|model|flaky|platform/,
      in: 123,
    },
  ],
  spider: [
    {
      code: "a240",
      title: "String pictures",
      line: "1:400 2:200 3:500 4:900 5:600 6:1000 7:400 8:1200",
      up: "knee",
      size: 1.24,
      in: 36,
      out: 27,
    },
    {
      code: "a241",
      title: "Everything hangs together",
      line: "1:500 2:700 3:500 4:600 3-4:250 5:700 6:450 7:400 8:1200",
      pages: /dependency|pi-planning|topolog|wardley|control-map/,
      size: 1.1,
      in: 108,
      out: 110,
    },
  ],
  hedgehog: [
    {
      code: "a242",
      title: "A careful hug",
      line: "1:350 2:600 3:800 4-5:700 6:900 7:400 8:3200",
      up: "knee",
      size: 1.29,
      out: 77,
    },
    {
      code: "a243",
      title: "Show me yours",
      line: "1:600 2:160 3:400 4-5:700 6:800 7:700 8:1200",
      pages: /onboarding|know-each-other|kickoff|team|community|skills/,
      up: "floor",
      size: 1.32,
      in: 122,
    },
  ],
};

/** Two friends with a scene of their own, once both have been: he stands by and watches. */
export const PAIRS: readonly Act[] = [
  {
    code: "a041",
    title: "Off with the old, on with the new",
    line: "1:400 2-3:300 4:800 5-6:350 7:500 8:1200",
    cast: { cat: [32, 29], zombie: [92, 80] },
  },
  {
    code: "a052",
    title: "One thing at a time",
    line: "[1-2:200]x2 3:450 4:500 5:600 6:450 7:900 8:1200",
    cast: { duck: [28, 25], octopus: [92, 79] },
  },
  {
    code: "a073",
    title: "The old hand and the quick fix",
    line: "1:500 2:350 3:450 4:200 5:500 6-7:600 8:1300",
    cast: { termite: [38, 70, 1.55], dinosaur: [120, 107] },
  },
  {
    code: "a084",
    title: "Who gets there first",
    line: "1:600 2:150 3:400 4-5:550 6:700 7:1100 8:900",
    cast: { turtle: [35, 37], fox: [98, 97] },
  },
  {
    code: "a105",
    title: "Let go of it",
    line: "1:500 [2-3:250]x2 4:600 5:500 6:1000 7:600 8:1200",
    cast: { owl: [34, 30], rabbit: [88, 87] },
  },
  {
    code: "a116",
    title: "At eye level",
    line: "1-2:450 3:500 4:400 5:250 6:500 7:800 8:1200",
    cast: { hippo: [57, 47], mouse: [139, 128, 1.2] },
  },
  {
    code: "a137",
    title: "No one to blame",
    line: "1:500 2:600 3:110 4:600 5:350 6-7:700 8:1200",
    cast: { ghost: [35, 30], wolf: [95, 94] },
  },
  {
    code: "a148",
    title: "Invitation number nine",
    line: "1:450 2:500 3:600 4:350 5:450 6:1000 7:600 8:1200",
    cast: { camel: [43, 55], monkey: [123, 92] },
  },
  {
    code: "a169",
    title: "Say it once",
    line: "1:400 2:500 3:400 4:500 5:800 6:700 7:900 8:1300",
    cast: { parrot: [38, 30], chameleon: [100, 101] },
  },
  {
    code: "a180",
    title: "The one that counts",
    line: "1:600 2:700 3-4:500 5:700 6:1100 7:400 8:1500",
    cast: { falcon: [38, 35], peacock: [105, 108] },
  },
  {
    code: "a201",
    title: "You could have asked",
    line: "1:250 2:600 3:180 4:1100 6:900 7:450 8:1200",
    cast: { sticky: [45, 132, 1.15], ox: [119, 51] },
  },
  {
    code: "a212",
    title: "The tower",
    line: "1:350 2:250 3:800 4:600 5:500 6:400 7:800 8:1200",
    cast: { hamster: [35, 28], beaver: [101, 100] },
  },
  {
    code: "a233",
    title: "Where is the off switch?",
    line: "1:700 2:350 3-4:600 5:1000 6:800 7:400 8:1500",
    cast: { badger: [54, 45], raccoon: [140, 135] },
  },
  {
    code: "a244",
    title: "A line between us",
    line: "1:700 2:160 3:600 4:900 5:500 6:400 7:250 8:1500",
    cast: { hedgehog: [46, 46], spider: [98, 93] },
  },
];

/** A crowd, once everyone in it has been. */
export const CROWDS = {
  /** When nobody's there for a long time, they all nod off together. */
  nap: {
    code: "a245",
    title: "The big nap",
    line: "1:700 2-8:360",
    loop: "1:700 2-8:360",
    cast: { dinosaur: [43, 43], ahwa: [68, 68], cat: [100, 100], mouse: [60, 40] },
    amr: [118, 118],
    up: "floor",
  },
  /** What was going on while the visitor was in another tab. */
  busy: {
    code: "a246",
    title: "Quick, look busy!",
    line: "[1:220 2:130 3:220 4:130]x2 5:700 6:180 7:1100 8:1200",
    cast: { fox: [50, 34, 1.3], zombie: [144, 136, 1.28], duck: [197, 196, 1.4] },
    amr: [82, 83],
  },
  photo: {
    code: "a247",
    title: "One photo, please",
    line: "1:350 2:250 3:400 4-5:500 6:220 7:1000 8:1400",
    cast: {
      rabbit: [30, 40, 0.95],
      duck: [100, 104, 0.95],
      cat: [128, 114, 1.15],
      turtle: [null, 161, 1.2],
    },
    amr: [88, 81],
  },
  pull: {
    code: "a248",
    title: "Pull!",
    line: "[1:260 2:130 3:260 4:130]x7 1:260 5:250 6:110 7:500 8:1700",
    cast: { beaver: [116, 141, 1.3], monkey: [170, 187, 1.25], hamster: [205, 218, 1.15] },
    amr: [49, 75],
    up: "floor",
  },
  reach: {
    code: "a249",
    title: "Just out of reach",
    line: "1-2:300 3-4:250 5:700 6:350 7:130 8:1700",
    cast: { mouse: [32, 132, 1.2], ox: [113, 81, 1.1], beaver: [150, 168, 1.25] },
    amr: [217, 214],
    up: "floor",
  },
  bow: {
    code: "a250",
    title: "Take a bow",
    line: "1:400 2:350 3:450 4:200 5:700 6:900 [7-8:350]x3 7:700",
    cast: { ahwa: [28, 32, 1.05], owl: [72, 76], dinosaur: [98, 126], sticky: [178, 171, 1.05] },
    amr: [127, 125],
  },
} as const satisfies Readonly<Record<string, Act>>;
export type CrowdName = keyof typeof CROWDS;

/** Every act there is, by its sheet. */
export const ACTS: ReadonlyMap<StageId, Act> = new Map<StageId, Act>(
  [...FRIEND_IDS.flatMap((id) => DUOS[id]), ...PAIRS, ...Object.values(CROWDS)].map((act: Act) => [
    act.code,
    act,
  ])
);

/**
 * Two crowds hold on to something the site draws, in units of their sheet's cell: the
 * rope goes on from here to whoever pulls at its other end (A248, slots 1 to 4), and the
 * biscuit hangs here until it's reached (A249, slots 1 to 5).
 */
export const ROPE: {
  readonly sheet: StageId;
  readonly ends: readonly (readonly [number, number])[];
} = {
  sheet: "a248",
  ends: [
    [3, 83],
    [2, 85],
    [16, 80],
    [3, 92],
  ],
};
export const TREAT = { sheet: "a249", at: [150, 15], until: 5 } as const;
