import { dot, ring } from "../../pen";
import { r1 } from "../../rng";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person } from "../people";

/** The charter's chapters, its four templates, its figures, and a version rolled up. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* ---- What a rule is about ---- */

const TALK = draw("two-balloons", [
  {
    d: "M20.6 17.6L40.2 17.2Q43.8 17.4 43.8 21L43.6 33.4Q43.4 36.8 40 36.8L39.2 43.6L31.4 37L22.6 37.2Q19 37 19 33.6Z",
    fill: "accent2",
  },
  { d: `${dot(28.4, 30.6)}${dot(33.4, 30.4)}${dot(38.2, 30.2)}`, w: 3.4 },
  {
    d: "M7.8 4.8L29.4 4.4Q33 4.6 33 8.2L32.8 20.6Q32.4 24 29 24L16.4 24.2L9.4 31.4L9.6 24.2Q4.6 24.2 4.6 20.8L4.4 8.4Q4.4 5 7.8 4.8Z",
    fill: "paper",
  },
  { d: "M10.6 11.4L27 11M10.8 17.4L21 17.2", w: 2 },
]);

const MEETING = draw("round-the-table", [
  ...person(24, 11.6, 0.95, "plum"),
  ...person(9.8, 17, 0.95, "accent2"),
  ...person(38.2, 16.8, 0.95, "moss"),
  { d: "M18.4 37L15.6 45M29.8 37L32.6 45", w: 2.6 },
  { d: ring(24, 32.4, 20, 6.8, -2.6, 0.22), fill: "wood" },
  { d: "M18.4 30.4L27.4 29.8L29.2 34L19.6 34.6Z", fill: "paper", w: 1.8 },
]);

const DECISION = draw("signpost", [
  { d: "M6 45Q24 46.2 42 44.8", tone: "sub", w: 1.6 },
  { d: "M22.4 3.6L25.8 3.4L26 44.6L22 44.8Z", fill: "wood", w: 2 },
  { d: "M12.4 7.4L36.6 7L43.6 13L36.8 19L12.6 19.4Z", fill: "warning" },
  { d: "M35.6 23.6L11.4 24L4.4 30L11.6 36L35.8 35.6Z", fill: "accent2" },
  { d: "M18 13.4L33.4 13.2M14.6 30L30 29.8", w: 2 },
]);

const WORK = draw("open-laptop", [
  { d: "M9.2 7.4L38.8 7L39.4 30.4L8.8 30.8Z", fill: "accent2" },
  { d: "M18.6 13.6L13.6 18.6L18.8 23.4M29.4 13.4L34.4 18.2L29.6 23.2M25.8 12.8L22.4 24.4", w: 2.4 },
  { d: "M8.8 30.8L39.4 30.4L44.8 38.6Q44.6 41.8 41.4 41.8L6.8 42.2Q3.6 42 3.4 39Z", fill: "paper" },
  { d: "M18.6 37.6L29.6 37.4", w: 2.4 },
]);

const CONFLICT = draw("head-to-head", [
  { d: "M3.8 19.2L13.8 19L13.6 12.6L23 24L13.8 35.4L14 29.2L4 29.4Z", fill: "accent2" },
  { d: "M44.2 18.8L34.2 19L34.4 12.4L25 23.8L34.4 35.2L34.2 29L44.2 28.8Z", fill: "danger" },
  { d: "M24 3.8L24 10.4M16.6 5.6L19.4 11M31.4 5.4L28.6 10.8", w: 2 },
  { d: "M24 37.6L24 44.2M17 42.6L19.4 37.4M31 42.4L28.8 37.2", w: 2 },
]);

const OTHER = draw("pinned-slip", [
  { d: "M8.4 8.4L39.4 7.8L40 33.6L31 42.6L8.8 43Z", fill: "paper" },
  { d: "M31 42.6L31.6 34L40 33.6Z", fill: "wood", w: 2 },
  { d: "M14.4 19L33.6 18.6M14.6 26L32.6 25.6M14.8 33L25.4 32.8", w: 2 },
  { d: ring(24, 7.8, 3.6, 3.6, -2.2, 0.3), fill: "danger", w: 2 },
]);

export const CATEGORY_ART = {
  communication: TALK,
  meetings: MEETING,
  decisions: DECISION,
  work: WORK,
  conflict: CONFLICT,
  other: OTHER,
} as const;

/* ---- The four templates ---- */

const LADDER = draw("ladder-with-a-bell", [
  { d: "M5.6 45L9 3.8M25.6 45L22.6 3.6", w: 2.8 },
  { d: "M8.4 10.6L23 10.4M7.8 19.2L23.6 19M7 27.8L24.4 27.6M6.2 36.4L25 36.2", w: 2.6 },
  {
    d: "M28 19.2Q30.6 17 30.8 11.8Q31.4 5.8 36.4 5.6Q41.4 5.8 42 11.6Q42.2 16.8 45 18.8Z",
    fill: "warning",
  },
  { d: `${dot(36.4, 22.4)}`, w: 4.6 },
  { d: "M29.4 32.4L45 32L45.2 43L29.6 43.4Z", fill: "paper" },
  { d: "M29.8 32.8L37.4 38.8L44.8 32.4", w: 2 },
]);

const CORE_CLOCK = draw("clock-with-core", [
  { d: ring(24, 24.4, 19.6, 19.4, -2.2, 0.2), fill: "paper", w: 2.8 },
  { d: "M24 24.6L10.4 14.6A16.8 16.8 0 0 1 36.6 13.4Z", fill: "accent" },
  { d: "M24 38.6L24 41M38.4 24.4L40.8 24.4M7.4 24.6L9.8 24.6", w: 2.4 },
  { d: dot(23.8, 24.6), w: 4.6 },
]);

const SHUT_DOOR = draw("door-with-a-sign", [
  { d: "M3.6 44.6Q24 45.8 44.4 44.2", tone: "sub", w: 1.8 },
  { d: "M9.4 44.2L9.8 4.2L38.2 3.8L38.6 44Z", fill: "wood" },
  { d: `${dot(33.6, 34.4)}`, w: 5 },
  { d: "M15.8 19.4L24 11.2L32.4 19.2", w: 2 },
  { d: dot(24, 10.6), w: 4 },
  { d: "M13.6 19.4L34.4 19L34.6 29.6L13.8 30Z", fill: "danger" },
  { d: "M19 24.8L29.2 24.4", w: 3.6 },
]);

const ROBOTS_WORK = draw("robots-work-read", [
  { d: "M13.6 11.4L13.4 6.4", w: 2 },
  { d: dot(13.4, 5), w: 4.4 },
  { d: "M4 11.6L23 11.2L23.4 25.4L4.4 25.8Z", fill: "accent2" },
  { d: `${dot(9.8, 17)}${dot(17.4, 16.8)}`, w: 3.8 },
  { d: "M10 21.6L17.4 21.4", w: 2 },
  { d: "M6 29L21.4 28.8L22.6 43.4L4.8 43.8Z", fill: "accent2" },
  { d: "M21.8 33.4L29.4 31", w: 2.6 },
  { d: "M27.6 16L44 15.6L44.4 43L28 43.4Z", fill: "paper" },
  { d: "M31.6 22.4L40 22.2M31.8 28L37 27.8", w: 1.9 },
  { d: "M31.6 35.6L35 39L41.8 31.6", tone: "success", w: 3.4 },
]);

export const TEMPLATE_ART = {
  "urgency-ladder": LADDER,
  "core-hours": CORE_CLOCK,
  "focus-time": SHUT_DOOR,
  "ai-use": ROBOTS_WORK,
} as const;

/* ---- Beside the ladder's rungs: how loud each level is ---- */

export const LADDER_BELL = draw("rung-bell", [
  {
    d: "M8 36.4Q13.4 31.6 13.6 21.4Q14.4 8.2 24 8Q33.8 8.2 34.4 21.2Q34.8 31.4 40.2 36Z",
    fill: "warning",
    w: 3,
  },
  { d: "M19 41Q24 46 29 40.8", w: 3 },
  { d: "M5.6 14.4Q6.4 9 10.4 5.6M42.4 14.2Q41.6 8.8 37.6 5.4", w: 2.6 },
]);

export const LADDER_BALLOON = draw("rung-balloon", [
  {
    d: "M9.4 8.4L38.6 8Q43.4 8.2 43.4 13L43.2 28.4Q42.8 33.2 38 33.2L22.6 33.6L13.8 42.4L14 33.8Q4.8 33.6 4.8 28.6L4.6 13.2Q4.8 8.6 9.4 8.4Z",
    fill: "accent2",
    w: 3,
  },
  { d: `${dot(14.6, 21)}${dot(24, 20.8)}${dot(33.4, 20.6)}`, w: 4.4 },
]);

export const LADDER_LETTER = draw("rung-letter", [
  { d: "M4.4 11.4L43.6 10.8L44 38.6L4.8 39.2Z", fill: "paper", w: 3 },
  { d: "M5.4 12.4L24.2 27.4L42.8 11.8", w: 2.8 },
]);

/* ---- The figures ---- */

export const ARTICLES = draw("articles", [
  { d: "M13.4 4.8L42.6 4.4L43.4 37L14 37.6Z", fill: "accent3" },
  { d: "M5 10.4L34.4 10L35.2 43.4L5.6 44Z", fill: "paper" },
  { d: `${dot(11.4, 19)}${dot(11.6, 27.4)}${dot(11.8, 35.8)}`, w: 3.8 },
  { d: "M17 19L28.6 18.8M17.2 27.4L26 27.2M17.4 35.8L29 35.6", w: 2.2 },
]);

const SEAL_RIM =
  "M24 4.4Q28.2 2.8 30.6 6.2Q35.2 6.2 36 10.6Q40 13 38.6 17.4Q40.6 21.8 36.6 24.4Q35.6 29 31 28.8Q28.2 32.4 24 30.4Q19.8 32.6 17 29Q12.4 29 11.6 24.6Q7.6 22 9.4 17.6Q7.8 13 11.8 10.8Q12.8 6.4 17.2 6.4Q19.8 2.8 24 4.4Z";

export const WAX_SEAL = draw("wax-seal", [
  { d: "M15.4 26L10.4 43.6L16.8 40.4L20.8 45L24.4 30Z", fill: "accent2" },
  { d: "M32.8 26L38 43.2L31.4 40.4L27.6 45L23.6 30Z", fill: "accent2" },
  { d: SEAL_RIM, fill: "danger" },
  { d: ring(24, 17.4, 8, 7.8, -2.2, 0.26), w: 1.9 },
  { d: "M20 17.6L23.2 20.6L28.4 14.4", w: 2.6 },
]);

export const SIGNING = draw("signing", [
  { d: "M3.8 9L37 8.4L37.6 42.8L4.2 43.4Z", fill: "paper" },
  { d: "M9.6 16.2L29.4 15.8M9.8 22.4L22 22.2", tone: "sub", w: 1.9 },
  { d: "M9 37.8L32.4 37.4", w: 1.8 },
  {
    d: "M10 33.6Q13.4 26.6 15.4 28Q16.4 30.6 13.6 34.4Q17.4 29 19.4 30.6Q19.4 33.6 21.6 33Q24 31.6 25.8 32.4",
    tone: "accent2",
    w: 2.4,
  },
  { d: "M39.4 7.8L44.6 12.6L31.6 29.4L26 32.2L27 25.8Z", fill: "warning" },
  { d: "M36 12.2L41.2 17", w: 1.9 },
]);

export const ROUND_LIST = draw("round-list", [
  { d: "M7 7.8L40.4 7.2L41.2 43.4L7.6 44Z", fill: "wood" },
  { d: "M11.4 12L36.4 11.6L36.8 39.8L11.8 40.2Z", fill: "paper", w: 1.9 },
  { d: "M17.4 4.6L30.6 4.4L30.8 11.6L17.6 11.8Z", fill: "accent2", w: 2 },
  { d: "M15.4 19.4L18 22L22.2 16.4M15.4 28.4L18 31L22.2 25.4", tone: "success", w: 2.8 },
  { d: "M16 33.8L21 38M21.2 33.6L16.2 38.2", tone: "danger", w: 2.6 },
  { d: "M26.4 19.6L33 19.4M26.4 28.4L31.4 28.2M26.6 36.2L33 36", w: 2 },
]);

/* ---- A version, rolled at both ends ---- */

const SCROLL: InkStroke[] = [
  { d: "M9.4 9L37.6 8.4L38 39.6L9.8 40.2Z", fill: "paper" },
  { d: "M15.4 17L31.6 16.6M15.6 22.8L31.8 22.4M15.8 28.6L22.4 28.4", w: 1.9 },
  { d: "M6.4 5.6L40.2 4.8Q43.4 7 40.6 10.4L6.8 11.2Q3.6 8.6 6.4 5.6Z", fill: "wood", w: 2 },
  { d: "M6.8 37.4L40.6 36.6Q43.8 38.8 41 42.4L7.2 43.2Q4 40.4 6.8 37.4Z", fill: "wood", w: 2 },
];

/** A version published before consent was kept with it: no seal, and nothing said. */
const KEPT_VERSION = draw("version", SCROLL);

/** Everyone had agreed: sealed. */
const AGREED_VERSION = draw("version-agreed", [
  ...SCROLL,
  {
    d: "M27.6 33.4L25 45L29.6 42.6L32 46L33.4 35.4M36.6 33.4L39.8 44.8L35 42.6L33 46",
    fill: "accent2",
    w: 1.8,
  },
  { d: ring(32.4, 28.6, 7.2, 7, -2.2, 0.26), fill: "danger" },
  { d: "M29.2 28.8L31.6 31.2L35.8 26.2", w: 2.4 },
]);

const PLACE = { x: 32.4, y: 28.8, r: 7.4 };
const onPlace = (a: number) =>
  `${r1(PLACE.x + Math.cos(a) * PLACE.r)} ${r1(PLACE.y + Math.sin(a) * PLACE.r)}`;

/** A proposal: the place of the seal, in dashes. */
const PROPOSED_VERSION = draw("version-proposed", [
  ...SCROLL,
  { d: ring(PLACE.x, PLACE.y, 8, 8, -2.2, 0.2), tone: "paper", fill: "paper", w: 2 },
  {
    d: Array.from({ length: 7 }, (_, i) => {
      const a = (i / 7) * Math.PI * 2;
      return `M${onPlace(a)}Q${onPlace(a + 0.3)} ${onPlace(a + 0.6)}`;
    }).join(""),
    w: 2,
  },
]);

export const VERSION_ART = {
  agreed: AGREED_VERSION,
  proposed: PROPOSED_VERSION,
  unknown: KEPT_VERSION,
} as const;
