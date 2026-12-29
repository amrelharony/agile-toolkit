import type {
  CommunityKind,
  CommunitySessionFormat,
  CommunityStatus,
} from "@/lib/stores/workspace-types";
import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person } from "../people";
import { FLAG_PLANTED } from "./signs";

/** A community of practice: what its charter says, its fire and its pennant, and how a session ran. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* ── The charter ─────────────────────────────────────────────────── */

/** The picture of each section, by its id in lib/community/charter.ts. */
export const CHARTER_ART: Readonly<Record<string, InkDrawing>> = {
  /** The craft they love. */
  domain: draw("charter-craft", [
    { d: "M5.4 39.4L20.8 16.8L26.4 20.8L11 43.6Z", fill: "wood" },
    { d: "M11.4 11.8Q15.6 4.8 22 3.8L39.4 16.2L33.4 25Z", fill: "info" },
    {
      d: "M34.6 44.4Q24.8 37.8 24.6 31.6Q25 26.4 29.6 26.6Q33 27 34.6 30.4Q36.4 26.6 40 26.4Q44.6 26.6 44.6 31.6Q43.8 38 34.6 44.4Z",
      fill: "danger",
    },
  ]),
  /** What is hard today: the bell is cracked. */
  why: draw("charter-cracked-bell", [
    { d: ring(24, 40.4, 4.4, 4.2, -2.2, 0.3), fill: "sub", w: 2.4 },
    {
      d: "M24 6.4Q35.8 7.4 36.4 21.6Q36.6 30.8 43 37.4Q24 40.8 5.2 37.8Q11.4 31 11.6 21.8Q12.2 7.6 24 6.4Z",
      fill: "warning",
    },
    { d: "M20.4 6.6Q20.6 3 24 3Q27.4 3 27.8 6.4", w: 2.6 },
    { d: "M30.8 38.8L27 32.4L32.4 27.2L28 21.4L30 17", w: 2.6 },
  ]),
  who: draw("charter-people", [
    ...person(12, 14, 1.02, "accent2", 2.4),
    ...person(36.2, 13.6, 1.02, "plum", 2.4),
    ...person(24, 22.4, 1.32, "accent", 2.6),
  ]),
  /** Tools they share. */
  practice: draw("charter-toolbox", [
    { d: "M14.4 25.6L10.2 9.4L15 5L18.8 9L21.6 25.4Z", fill: "warning", w: 2.4 },
    {
      d: "M27 25.4L27.4 14.8Q22.6 11 26.4 5.4L27.4 9.8L31.6 9.6L32.2 5.2Q37 9.8 32.6 14.6L33 25.2Z",
      fill: "info",
      w: 2.4,
    },
    { d: "M4 24.4L44 23.8L42.2 43L6 43.6Z", fill: "danger" },
    { d: "M17.8 30.6L30.2 30.4L30.4 35.4L18 35.6Z", fill: "paper", w: 2.4 },
  ]),
  aims: FLAG_PLANTED,
  /** Seats round the fire. */
  ways: draw("charter-seats", [
    { d: "M15.4 38.6L32.8 32.4M15.6 32.2L32.6 38.8", w: 4 },
    {
      d: "M24.4 12.6Q26 18.4 30 22Q33.6 27.2 30.8 31.4Q28.4 34.6 24 34.4Q19.4 34.4 17.4 31Q15.2 26.6 19 21.8Q20 24.4 21.6 24.8Q21 18 24.4 12.6Z",
      fill: "warning",
    },
    { d: "M4.8 24L4 33.4M11.4 23.8L12.2 33.2M36.6 23.8L35.8 33.2M43.2 24L44 33.4", w: 2.6 },
    { d: "M2.6 18.6L13.6 18.4L13.8 23.4L2.8 23.6Z", fill: "accent2", w: 2.4 },
    { d: "M34.4 18.4L45.4 18.6L45.2 23.6L34.2 23.4Z", fill: "accent2", w: 2.4 },
    { d: "M7.4 42.6Q24 46.4 40.8 42.4", tone: "sub", w: 2 },
  ]),
  /** Where it stops. */
  not: draw("charter-fence", [
    { d: "M2.6 22.4L45.4 21.8M2.8 34.6L45.4 34", w: 2.8 },
    { d: "M4 43.4L4.2 14.8L7.6 9.4L11.2 14.6L11 43.2Z", fill: "paper", w: 2.4 },
    { d: "M14.6 43.2L14.8 14.4L18.2 9L21.8 14.2L21.6 43Z", fill: "paper", w: 2.4 },
    { d: "M25.2 43L25.4 14L28.8 8.6L32.4 13.8L32.2 42.8Z", fill: "paper", w: 2.4 },
    { d: "M35.8 42.8L36 13.8L39.4 8.4L43 13.6L42.8 42.6Z", fill: "paper", w: 2.4 },
  ]),
  /** What leaders are asked for: an open hand with a coin in it. */
  support: draw("charter-open-hand", [
    { d: ring(26.4, 11.6, 7.4, 7.2, -2.2, 0.3), fill: "warning", w: 2.6 },
    { d: "M26.4 8.2L26.6 15", w: 2.4 },
    {
      d: "M12.8 27.2Q18.6 22.6 24.4 26.6L33 27Q36.8 27.6 35.6 31L43 25.6Q46.6 25 45.4 29Q38.8 38.4 32.6 40.6Q22.6 41.6 12.8 38.4Z",
      fill: "paper",
    },
    { d: "M35.6 31Q31.4 33 24.4 32.4", w: 2.2 },
    { d: "M3.4 24.6L12.6 24.2L13 41.2L3.8 41.8Z", fill: "accent2" },
  ]),
  measures: draw("charter-thermometer", [
    {
      d: "M14.6 28.6L14.4 9Q14.8 3.4 20 3.4Q25.4 3.4 25.6 8.8L25.6 28.4Q30 32 28.8 38Q26.6 44.6 20 44.6Q13.4 44.4 11.4 38Q10.4 32 14.6 28.6Z",
      fill: "paper",
    },
    { d: "M20 16.8L20.2 32", tone: "danger", w: 4.4 },
    { d: ring(20.2, 36.4, 4.4, 4.4, -2.2, 0.3), fill: "danger", tone: "danger", w: 1.6 },
    { d: "M32.4 9.8L40.4 9.6M32.4 17.4L37 17.2M32.6 25L40.6 24.8", w: 2.6 },
  ]),
};

/* ── The fire ────────────────────────────────────────────────────── */

/** Two logs, crossed. */
const LOGS: InkStroke[] = [
  { d: "M5.4 37.6L38.6 30.2L40.6 36L7.4 43.6Z", fill: "wood", w: 2.6 },
  { d: "M9.4 30.4L42.6 37.8L40.8 43.6L7.6 36.2Z", fill: "wood", w: 2.6 },
];

const TWIGS = draw("fire-twigs", [
  { d: "M4.8 43.2Q24 46 43.4 43", tone: "sub", w: 2 },
  { d: "M14.6 34L8.2 30M33.2 32.6L40 28.8", w: 2.4 },
  { d: "M7.4 41.6L25.6 8.8L30 11.2L12 43.4Z", fill: "wood", w: 2.4 },
  { d: "M41 41.2L22.6 8.6L18.2 11.2L36.4 43Z", fill: "wood", w: 2.4 },
  { d: "M21.6 43.6L22 6.6L26.6 6.4L26.6 43.4Z", fill: "wood", w: 2.4 },
]);

const EMBERS = draw("fire-embers", [
  {
    d: "M22.4 26.4Q17.4 21.6 22.6 16.8Q27.2 12.2 22.8 6.6M31.4 25.4Q28.4 22 31.4 18.6",
    tone: "sub",
    w: 2.2,
  },
  ...LOGS,
  { d: `${dot(18.4, 34.2)}${dot(24.4, 37)}${dot(30.8, 34)}`, tone: "danger", w: 5 },
]);

/** The fire says how the community is: twigs laid, a flame, or embers while it rests. */
export const FIRE_ART: Readonly<Record<CommunityStatus, InkDrawing>> = {
  forming: TWIGS,
  active: draw("fire-bright", [
    ...LOGS,
    {
      d: "M25 2.8Q27.2 10.2 33.4 15.6Q39 21.8 36.2 28.8Q33 35.2 24.2 35.2Q15 35 12 28.6Q9.8 21.4 15.6 15Q17.2 19.4 19.8 20.4Q18.4 10.6 25 2.8Z",
      fill: "danger",
    },
    {
      d: "M24.4 18.4Q30.4 24 29.4 28.8Q28.2 33 24.2 33Q19.8 32.8 18.8 28.6Q18.6 23.8 24.4 18.4Z",
      fill: "warning",
      w: 2,
    },
  ]),
  resting: EMBERS,
};

/** How it's going, by how much stands out: a bright fire, a low one, embers. */
export const FIRE_LOW = draw("fire-low", [
  ...LOGS,
  {
    d: "M24.6 15.6Q26 21 30 24.2Q33.2 28.6 31 32.4Q28.6 35.4 24.2 35.4Q19.4 35.2 17.4 32.2Q15.4 28.2 19 24Q19.8 26.6 21.6 27Q21.2 20.6 24.6 15.6Z",
    fill: "danger",
  },
]);

/* ── The pennants ────────────────────────────────────────────────── */

/** A pennant's cloth: a triangle for a community, a shield for a guild, a swallowtail for a chapter. */
const CLOTH: Record<CommunityKind, InkStroke> = {
  community: { d: "M5.6 7L42.8 6.4L24.6 45Z", fill: "accent2" },
  guild: {
    d: "M7 7L41 6.4L41.2 23.6Q39.6 37.4 24.2 45Q8.8 37.8 7 24Z",
    fill: "accent3",
  },
  chapter: { d: "M8 7L40.4 6.4L40.8 44.4L24.4 36L8.4 45Z", fill: "plum" },
};

/** The status in small, for the middle of a pennant. */
const SMALL_FIRE: Record<CommunityStatus, InkStroke[]> = {
  forming: [{ d: "M16.4 26.4L26.4 11.8M32 26.2L21.8 11.8M24.3 27.2L24 11", w: 2.6 }],
  active: [
    {
      d: "M24.6 10.4Q26 15 29.4 17.8Q32 21.4 30 24.8Q27.8 27.6 24.2 27.4Q20 27.4 18.2 24.4Q16.8 21 19.8 17.4Q20.6 19.6 22 19.8Q21.8 14.4 24.6 10.4Z",
      fill: "warning",
      w: 2.4,
    },
  ],
  resting: [
    { d: "M24.4 18.6Q20.8 16 24 13.6Q26.6 11.6 24.6 9.6", w: 2 },
    { d: "M16.6 26.6L32 22.4M16.8 22.4L31.8 26.6", w: 3 },
    { d: dot(24.2, 24.4), tone: "danger", w: 4.4 },
  ],
};

const kinds = Object.keys(CLOTH) as CommunityKind[];
const states = Object.keys(SMALL_FIRE) as CommunityStatus[];

/** Every pennant, by "kind-status". */
export const PENNANTS: Readonly<Record<string, InkDrawing>> = Object.fromEntries(
  kinds.flatMap((kind) =>
    states.map((status) => [
      `${kind}-${status}`,
      draw(`pennant-${kind}-${status}`, [
        CLOTH[kind],
        { d: "M3.2 4.8L45 4.2", w: 3.6 },
        ...SMALL_FIRE[status],
      ]),
    ])
  )
);

/* ── The sessions ────────────────────────────────────────────────── */

export const FORMAT_ART: Readonly<Record<CommunitySessionFormat, InkDrawing>> = {
  talk: draw("format-microphone", [
    { d: "M20.6 24.4L26.6 30.4L11.6 43.8L6.4 38.6Z", fill: "sub", w: 2.8 },
    { d: ring(31.2, 17, 12.2, 12, -2.2, 0.3), fill: "info" },
    { d: "M21.8 20.6L34.6 7.4M25.4 26.6L40.4 11.2M23.4 9.8L38.6 25.2", w: 1.7 },
    { d: "M18.8 22.4L28.6 32.2", w: 4 },
  ]),
  "lean-coffee": draw("format-coffee", [
    {
      d: "M18 13.4Q15 10 18 6.8Q20.6 4.2 18.4 2.8M27 13.2Q24 10 27 6.6Q29.6 4.2 27.4 2.8",
      tone: "sub",
      w: 2.4,
    },
    { d: "M34.6 21.4Q43.6 20.4 43.4 27.2Q42.8 34.4 33.4 34", w: 3 },
    { d: "M9 17.4L36 17L34.4 36.4Q33.4 40.4 29 40.6L16.4 40.8Q11.6 40.6 10.8 36.6Z", fill: "wood" },
    { d: "M4.4 44.4L41 44", w: 2.8 },
  ]),
  /** Something held up to look at. */
  demo: draw("format-easel", [
    { d: "M15.4 35L9.6 45M32.8 34.8L38.8 44.8M24 3L24.2 8", w: 3 },
    { d: "M5.4 8L42.6 7.4L43 34.4L5.8 35Z", fill: "paper" },
    { d: "M10 29.8L18.8 18.6L25.4 26L30.4 21.4L38.2 29.4Z", fill: "moss", w: 2 },
    { d: ring(33.4, 14.2, 3.2, 3.2, -2.2, 0.3), fill: "warning", w: 2 },
  ]),
  /** A saw through a plank. */
  workshop: draw("format-saw", [
    { d: "M3.6 33.8L44.2 33.2L44.4 42.6L3.8 43.2Z", fill: "wood" },
    {
      d: "M20.6 15.8L41 36.6L36.4 38.8L34.2 35.8L31.6 37L29.2 33.8L26.4 35L24 31.6L21.2 32.6L18.8 29.2L16 30L11.6 24.6Z",
      fill: "paper",
      w: 2.4,
    },
    { d: "M9.6 25.8Q3.6 19.6 7.2 12.6Q13.4 5.8 21.6 13.4Z", fill: "danger" },
    { d: "M12 18.6L15.4 15.6", tone: "paper", w: 3.4 },
  ]),
  reading: draw("format-book", [
    { d: "M3.4 13L3.2 41.8Q14 39 24 43.4Q34.2 38.8 44.8 41.4L44.6 12.8Z", fill: "danger" },
    { d: "M24 13.4Q16.2 6.4 6.6 8.2L6.4 36.8Q16.4 35 24 40.4Z", fill: "paper" },
    { d: "M24 13.4Q32 6.2 41.4 8L41.6 36.6Q31.8 34.8 24 40.4Z", fill: "paper" },
    {
      d: "M11 16Q15.6 15.8 19.4 18.6M11 23Q15.4 22.8 19.4 25.6M28.6 18.6Q32.6 15.8 37 15.8M28.6 25.6Q32.6 22.8 37 22.8",
      tone: "sub",
      w: 2,
    },
  ]),
  clinic: draw("format-stethoscope", [
    { d: "M9 6.6Q6.4 23.4 17.4 25Q28.6 24 26.2 6.4", w: 3.4 },
    { d: "M6.4 5.8L11.8 5.2M23.4 5L29 5.6", w: 3.6 },
    { d: "M17.4 25Q16.6 43.4 28 43.6Q38.4 43 37.4 30.4", w: 3 },
    { d: ring(37.2, 23.4, 7, 6.9, -2.2, 0.3), fill: "danger" },
    { d: dot(37, 23.4), tone: "paper", w: 4 },
  ]),
  /** Chairs in a ring, and the middle left open. */
  "open-space": draw("format-circle", [
    { d: ring(24, 24, 7, 6.8, -2.2, 0.3), fill: "warning", w: 2.2 },
    ...Array.from({ length: 7 }, (_, i): InkStroke => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 7;
      const [x, y] = [24 + Math.cos(a) * 17.4, 24.6 + Math.sin(a) * 17];
      return { d: ring(x, y, 4.2, 4.1, a, 0.3), fill: i % 2 ? "accent" : "accent2", w: 2.2 };
    }),
  ]),
  /** Not on the list: a box with something in it. */
  other: draw("format-other", [
    { d: "M9.4 20.4L38.6 20L39.8 42.4L8.4 43Z", fill: "wood" },
    { d: "M9.4 20.4L3.6 12.6L17 11.8L23.8 20.2Z", fill: "wood", w: 2.4 },
    { d: "M38.6 20L44.6 11.8L31 11.6L23.8 20.2Z", fill: "wood", w: 2.4 },
    { d: "M24 3.4L24.2 8.8M14.4 4.4L16.8 8.4M34 4L31.4 8.2", w: 2.6 },
  ]),
};

/* ── What stands out ─────────────────────────────────────────────── */

/** The sign before a line of "How it's going", by what the line is about. */
export const SIGN_ART = {
  /** A meeting day gone by. */
  late: draw("sign-late", [
    { d: "M5 10L38.8 9.4L39.2 40.4L5.4 41Z", fill: "paper" },
    { d: "M5 10L38.8 9.4L38.9 18.4L5.1 19Z", fill: "danger", w: 2.4 },
    { d: "M13.6 4.6L13.8 13M30.2 4.2L30.4 12.6", w: 3.4 },
    { d: "M14.6 24.6L27.4 36M27.2 24.2L14.8 36.4", tone: "danger", w: 3.8 },
  ]),
  /** A seat nobody sits on. */
  attendance: draw("sign-empty-seat", [
    { d: "M13 28L10.6 44M34 27.6L36.8 43.6M13.2 5.6L12.8 27", w: 3.2 },
    { d: "M10.4 5.4Q23 3 35.4 5L34.8 19.2Q23.4 21 11.2 19.6Z", fill: "wood" },
    { d: "M9.4 26.6L36.8 25.8L38.4 32L8.2 32.6Z", fill: "wood" },
  ]),
  /** One, and room beside them. */
  core: draw("sign-one-person", [
    ...person(16.6, 15.4, 1.5, "accent2", 2.8),
    ...person(36.4, 19.4, 1.24, "paper", 1.6).map((part) => ({ ...part, tone: "sub" as const })),
  ]),
  /** A number still in the queue. */
  topic: draw("sign-queue-ticket", [
    {
      d: "M7.4 6.8L40 6.2L40.2 18.6Q35.4 19.4 35.4 24Q35.6 28.6 40.4 29.2L40.6 42.6L7.8 43.2L7.6 29.6Q12.4 28.8 12.4 24.4Q12.2 19.8 7.4 19.2Z",
      fill: "warning",
    },
    { d: "M16.4 24.2L18.2 24.2M22 24.1L23.8 24.1M27.6 24L29.4 24", w: 2.6 },
    { d: "M15.8 13L31.6 12.7M16 35.8L26 35.6", w: 2.8 },
  ]),
  /** The pulse fell. */
  pulse: draw("sign-heartbeat", [
    {
      d: "M24 42.8Q6 31.4 4.4 18.6Q4.4 7.2 14 6.8Q20.8 7 24 13.8Q27.6 6.8 34.4 6.6Q43.8 7.2 43.6 18.4Q42 31.2 24 42.8Z",
      fill: "danger",
    },
    { d: "M5.4 23.6L15.4 23.4L19.4 15.8L25.6 31.4L29.4 23.4L42.4 23.2", tone: "paper", w: 5 },
    { d: "M4.6 23.6L15.4 23.4L19.4 15.8L25.6 31.4L29.4 23.4L43 23.2", w: 2.2 },
  ]),
} as const;
