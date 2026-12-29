import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * What stands round a canvas board rather than on it: the way in on an empty
 * one, the template gallery's kinds, the live boards, what a finger does, and a
 * screen with nothing on it. The things on a board are in ./canvas.
 */

const draw = (name: string, strokes: InkStroke[], pen = OPTION_PEN): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen,
  strokes,
  // Notes lie on boards here, and a board's lines don't show through a note.
  opaque: true,
});

/** `d` (absolute M, L and Q only) moved by (dx, dy). */
const moved = (d: string, dx: number, dy: number) =>
  d.replace(
    /(-?[\d.]+)[\s,]+(-?[\d.]+)/g,
    (_, x: string, y: string) =>
      `${Math.round((Number(x) + dx) * 10) / 10} ${Math.round((Number(y) + dy) * 10) / 10}`
  );

/** A board's corner with the first notes on it, one held by tape, and the pen that wrote them. Shown at 96 px. */
export const BOARD_START = draw(
  "board-start",
  [
    {
      d: "M4.4 7.6Q24 6.4 43.8 7.2Q44.6 25 43.6 41.4Q24 42.6 4.8 41.8Q3.6 24 4.4 7.6Z",
      fill: "paper",
    },
    {
      d: "M5 16.4L43.6 15.8M4.8 25L43.8 24.6M4.8 33.4L43.6 33M14.4 7.4L14.8 41.6M24.2 7.2L24 41.8M33.8 7.2L34 41.6",
      tone: "sub",
      w: 0.5,
    },
    { d: "M8.2 12.2L20.6 11.6L21.2 23.8L8.8 24.4Z", fill: "warning" },
    { d: "M11 16.4L17.8 16M11.2 19.8L15.4 19.6", w: 1 },
    { d: "M12 13.4L11.6 9.8L18 9.4L18.4 13Z", fill: "accent", w: 0.7 },
    { d: "M25.4 10.6L36.6 11.4L35.8 22.4L24.6 21.6Z", fill: "accent2" },
    { d: "M28 14.6L33.8 15M27.8 18L31.2 18.2", w: 1 },
    { d: "M10.4 28L20.8 28.6L20.2 38.8L9.8 38.2Z", fill: "danger" },
    { d: "M12.8 31.6L18 31.9M12.6 34.8L15.8 35", w: 1 },
    { d: "M24.8 37.6Q26.4 33.4 28.2 36Q29.6 38.2 31 36.2", tone: "accent", w: 1.6 },
    { d: "M32.6 32L43 19.4L46.4 22.2L36 34.8Z", fill: "accent3" },
    { d: "M32.6 32L31 36.4L36 34.8Z", fill: "paper" },
    { d: "M40.8 22L44.2 24.8", w: 1 },
  ],
  1.4
);

// ── The gallery's kinds ─────────────────────────────────────────────────

/** Back over what was: an arrow that turns back round a note. */
const RETRO = draw("templates-retro", [
  { d: "M12 38.2A17.4 17.4 0 1 0 8.8 16.8" },
  { d: "M8.4 7.4L8.6 17.2L17.8 14.2" },
  { d: "M17.6 18.4L32.4 17.8L33 32.6L18.2 33.2Z", fill: "warning", w: 2 },
  { d: "M21.4 23.2L29 22.9M21.6 27.8L26.2 27.6", w: 1.8 },
]);

/** A leaf off the calendar, a stretch of its days taken. */
const PLANNING = draw("templates-planning", [
  { d: "M6.6 9.4L41.2 9L41.8 42L7 42.6Z", fill: "paper" },
  {
    d: "M6.8 18.4L41.4 18",
    fillD: "M6.6 9.4L41.2 9L41.4 18L6.8 18.4Z",
    fill: "danger",
  },
  { d: "M15.8 4.6L16 12.4M32 4.4L32.2 12.2", w: 2.8 },
  { d: "M12.4 28.2L36 27.8L36.2 33.6L12.6 34Z", fill: "accent", w: 1.8 },
  {
    d: `${dot(14.6, 23.4)}${dot(21, 23.3)}${dot(27.4, 23.2)}${dot(33.8, 23.1)}${dot(14.6, 38.4)}${dot(21, 38.3)}`,
    w: 2.8,
  },
]);

/** The lumps stay in the sieve, the fine grains fall through. */
const REFINEMENT = draw("templates-refinement", [
  { d: ring(14.8, 12.8, 5.6, 5.2, -2.2, 0.3), fill: "wood" },
  { d: ring(26.8, 13.4, 4.4, 4.2, -2, 0.3), fill: "wood" },
  { d: "M5.6 17.8Q7 33.6 21.2 34Q35.2 33.6 36.4 17.4Z", fill: "accent2" },
  { d: "M10.6 26.6L32 26.2M15 18.6L16 32.6M21.2 18.4L21.4 33.4M27.4 18.4L26.6 32.4", w: 1.5 },
  { d: "M3.8 17.9L45 16.8", w: 3 },
  {
    d: `${dot(13.6, 38.6)}${dot(21.2, 38)}${dot(28.4, 38.8)}${dot(17.4, 43)}${dot(25, 43.2)}`,
    w: 3,
  },
]);

/** A torch on what nobody knows yet. */
const DISCOVERY = draw("templates-discovery", [
  {
    d: "M24 13.4L27.8 11.4M31.4 9.6L35.4 7.5M39 5.7L43.4 3.4M24.2 34.6L28 36.6M31.6 38.4L35.6 40.5M39.2 42.3L43.6 44.6",
    fillD: "M22.4 15L43.6 4.4L43.8 43.8L22.6 33Z",
    fill: "warning",
    tone: "sub",
    w: 1.6,
  },
  { d: "M4 19.4L15.4 19L15.6 28.8L4.2 29.2Z", fill: "accent2" },
  { d: "M15.4 19L22.2 14.6L22.6 33.2L15.6 28.8Z", fill: "accent" },
  { d: "M8.4 19.4L11.4 19.3", w: 3.4 },
  { d: "M28.4 14L43 13.4L43.6 33.6L29 34.2Z", fill: "paper" },
  { d: "M32.8 21.2Q32.8 18 36 18Q39.4 18.2 39 21.2Q38.6 23.2 36.6 24.2Q35.8 24.8 35.9 26.4", w: 2 },
  { d: dot(35.9, 30), w: 2.8 },
]);

/** Boxes, and what leads from one to the next. */
const DIAGRAMS = draw("templates-diagrams", [
  { d: "M4 6.6L19.4 6.2L19.8 17.4L4.2 17.8Z", fill: "accent2" },
  { d: "M36 3.4L45 12.2L36.2 21L27.2 12.2Z", fill: "warning" },
  { d: "M27.4 31.2L44.4 30.8L44.8 43L27.6 43.4Z", fill: "accent" },
  { d: "M19.8 12L26.6 12", w: 2 },
  { d: "M36.2 21L36.2 29.6M32.4 26L36.2 30.2L39.8 25.8", w: 2 },
  { d: "M11.8 17.8L11.8 31Q12 37.3 18 37.2L26.4 37.2M22.6 33.4L26.8 37.2L22.8 41", w: 2 },
]);

/** What the team kept: a note in its own folder. */
const CUSTOM = draw("templates-custom", [
  {
    d: "M5 22L4.8 11Q5 9 7 8.8L16.6 8.6Q18.2 8.8 19 10.2L20.8 13L41 12.6Q43.2 12.8 43.2 15L43.2 21",
    fill: "paper",
    fillD:
      "M5 22L4.8 11Q5 9 7 8.8L16.6 8.6Q18.2 8.8 19 10.2L20.8 13L41 12.6Q43.2 12.8 43.2 15L43.2 22Z",
  },
  { d: "M18.4 5L35 6.4L33.8 24L17 22.6Z", fill: "warning", w: 2 },
  { d: "M22 10.6L31 11.3M21.7 15L27.4 15.5", w: 1.8 },
  {
    d: "M3.4 20.8L44.8 20.4L42.4 41Q42.2 42.8 40.2 43L8.4 43.4Q6.4 43.2 6.2 41.4Z",
    fill: "accent3",
  },
]);

/** A picture for each heading of the template gallery, by its section's id. */
export const TEMPLATE_KINDS: Readonly<Record<string, InkDrawing>> = {
  retro: RETRO,
  planning: PLANNING,
  refinement: REFINEMENT,
  discovery: DISCOVERY,
  diagrams: DIAGRAMS,
  custom: CUSTOM,
};

// ── The live boards ─────────────────────────────────────────────────────

/** A story's card on its way to the next column. */
export const SPRINT_BOARD = draw("live-sprint-board", [
  { d: "M3.4 5.6Q24 4.8 44.6 5.4Q45.2 24 44.4 42.6Q24 43.4 3.8 42.8Q3 24 3.4 5.6Z", fill: "paper" },
  {
    d: "M3.6 12.6L44.6 12.2",
    fillD: "M3.6 5.8L44.6 5.4L44.6 12.2L3.6 12.6Z",
    fill: "accent2",
    w: 1.8,
  },
  { d: "M17.2 5.4L17.4 42.8M31 5.2L31 42.8", w: 1.8 },
  {
    d: "M6.4 16.4L14.2 16.1L14.4 22.2L6.6 22.5ZM6.4 26L14.2 25.7L14.4 31.8L6.6 32.1Z",
    fill: "warning",
    w: 1.7,
  },
  { d: "M34.2 16.2L41.8 15.9L42 22L34.4 22.3Z", fill: "success", w: 1.7 },
  { d: "M22.4 24.8L37.2 27.4L35.8 35L21 32.4Z", fill: "accent" },
  { d: "M21.2 38.8Q29 40.8 38.6 38.6M35 35.4L39.2 38.4L36 42", tone: "accent", w: 2.2 },
]);

/** The steps along the top, and a story under each, slice by slice. */
export const STORY_MAP = draw("live-story-map", [
  {
    d: "M3.8 5.8L12.2 5.4L12.4 13.8L4 14.2ZM15 5.6L23.4 5.4L23.6 13.8L15.2 14ZM26.2 5.4L34.6 5.2L34.8 13.6L26.4 13.8ZM37.2 5.4L44.4 5.2L44.6 13.4L37.4 13.6Z",
    fill: "accent2",
    w: 1.9,
  },
  { d: "M3.4 17.8L44.8 17.4", w: 2.2 },
  {
    d: "M4 21.4L12.2 21.2L12.4 28.8L4.2 29ZM15.2 21.3L23.4 21L23.6 28.6L15.4 28.9ZM26.4 21L34.6 20.8L34.8 28.4L26.6 28.6Z",
    fill: "warning",
    w: 1.9,
  },
  {
    d: "M3.6 32.4L8.6 32.3M12.4 32.3L17.4 32.2M21.2 32.2L26.2 32.1M30 32L35 31.9M38.8 31.8L43.8 31.7",
    tone: "sub",
    w: 1.7,
  },
  {
    d: "M4.2 35.8L12.4 35.6L12.6 43.2L4.4 43.4ZM26.4 35.4L34.6 35.2L34.8 42.8L26.6 43Z",
    fill: "accent3",
    w: 1.9,
  },
]);

// ── What a finger does ──────────────────────────────────────────────────

/** A hand with one finger out, its tip at (20, 10). */
const ONE =
  "M16.8 29.6L16.9 13.2Q17 10 20 10Q23 10.1 23.1 13.2L23.2 22.4Q25.8 21 28 23.4Q30.8 22 32.6 24.8Q35.6 24 36.8 27.2L36.6 35Q36 42 29 42.4L24.2 42.4Q20 42.2 17.2 38.2L10.6 29.8Q9.4 27.6 11.2 26.4Q13.2 25.4 14.8 27.2L16.8 29.6";
const ONE_FOLDS = "M23.2 22.6L23.3 28M28 23.6L28.2 28.2M32.6 25L32.8 28.6";
/** That hand with the finger's tip at (24.6, y). */
const oneFinger = (y: number): InkStroke[] => [
  { d: moved(ONE, 4.6, y - 10), fillD: `${moved(ONE, 4.6, y - 10)}Z`, fill: "paper" },
  { d: moved(ONE_FOLDS, 4.6, y - 10), w: 1.7 },
];

const DRAG = draw("finger-drag", [
  { d: "M16 8.6L4.4 8.4M8.6 4.2L4.2 8.4L8.4 12.8", tone: "accent", w: 2.6 },
  { d: "M33.4 8.6L44.4 8.4M40.2 4.2L44.6 8.4L40.4 12.8", tone: "accent", w: 2.6 },
  ...oneFinger(11.4),
]);

const TAP = draw("finger-tap", [
  {
    d: "M15.4 12L11.8 9.4M18.8 6.8L17.4 3.6M30.6 6.8L32 3.6M34 12L37.6 9.4",
    tone: "accent",
    w: 2.6,
  },
  ...oneFinger(11.6),
]);

const DOUBLE_TAP = draw("finger-double-tap", [
  {
    d: "M18 11.6Q19.8 7.8 24.6 7.7Q29.4 7.8 31.2 11.6M12.8 9.4Q16.2 3.2 24.6 3Q33 3.2 36.4 9.4",
    tone: "accent",
    w: 2.5,
  },
  ...oneFinger(12.2),
]);

/** Held: a ring fills round the tip. */
const HOLD = draw("finger-hold", [
  { d: ring(24.6, 13, 9.6, 9.4, -2.3, 0.3), fill: "accent" },
  { d: ring(24.6, 13, 5.4, 5.2, -2, 0.3), fill: "paper", w: 1.6 },
  ...oneFinger(11.8),
]);

/** A finger holding a note up, off the board. */
const PICK_UP = draw("finger-pick-up", [
  { d: "M9.4 27.4L8.2 33.8L16 34.8", tone: "sub", w: 1.7 },
  { d: "M10.4 5L35.6 3.6L37 24.2L11.8 25.6Z", fill: "warning" },
  { d: "M14.8 9.8L22 9.4", w: 1.8 },
  ...oneFinger(11.8),
]);

/** A finger and a thumb, apart and together. */
const PINCH = draw("finger-pinch", [
  {
    d: "M9 13.4Q3.8 20 5.8 27.8M3.4 16.6L9.4 13L11 19.6M1.9 23.6L6 28.4L10.4 24.2",
    tone: "accent",
    w: 2.5,
  },
  {
    d: "M32 44.4Q25.6 44 21.6 40.6L10.8 37.6Q7.6 36.2 8.6 33.2Q9.8 30.6 13 31.4L22.6 33.6Q24.6 30.4 22.6 27L13.8 12Q12.2 8.8 14.8 7.2Q17.6 6 19.4 8.8L30.4 24.4Q34 22.6 36.4 25.2Q40 24.8 41.2 28.2Q44.6 29.4 44.2 33.4L42.6 44.6Z",
    fill: "paper",
  },
  { d: "M30.4 24.4L32 29.6M36.4 25.2L37.4 30M41.2 28.2L41.4 32", w: 1.7 },
]);

const TWO =
  "M15.6 30L15.7 15.6Q15.8 12.6 18.6 12.6Q21.5 12.7 21.6 15.6L21.7 24L21.8 13.6Q22 10.6 24.8 10.6Q27.6 10.8 27.6 13.8L27.7 23.6Q30.6 22.4 32.4 25Q35.4 24.4 36.6 27.6L36.4 35.4Q35.8 42.4 28.8 42.8L24 42.8Q19.8 42.6 17 38.6L10.4 30.2Q9.2 28 11 26.8Q13 25.8 14.6 27.6L15.6 30";
const TWO_TAP = draw("finger-two-tap", [
  {
    d: "M11.4 12.2L7.8 9.8M17 8.2L15.8 4.4M26.4 6.4L27 3.2M32 11L35.8 8.4",
    tone: "accent",
    w: 2.6,
  },
  { d: moved(TWO, 0, 0.8), fillD: `${moved(TWO, 0, 0.8)}Z`, fill: "paper" },
  { d: "M21.7 24.6L21.8 29M27.7 24.4L27.8 29M32.4 25.8L32.6 29.4", w: 1.7 },
]);

export const FINGERS = {
  drag: DRAG,
  tap: TAP,
  doubleTap: DOUBLE_TAP,
  hold: HOLD,
  pickUp: PICK_UP,
  pinch: PINCH,
  twoTap: TWO_TAP,
} as const;

// ── Presenting ──────────────────────────────────────────────────────────

/** A screen pulled down on its stand, and no slide on it. */
export const EMPTY_SCREEN = draw("empty-screen", [
  { d: "M23.8 30.4L24 36.6M24 36.4L12.8 44.4M24 36.4L35.4 44.2" },
  { d: "M8.6 7.6L39.6 7.2L40 30L9 30.4Z", fill: "paper" },
  {
    d: "M13.6 12.6L18.4 12.5M22 12.4L26.8 12.4M30.4 12.3L35 12.2L35 16M35.1 19.6L35.2 24.8L31.2 24.9M27.4 25L22.6 25.1M18.8 25.2L13.8 25.3L13.7 21.6M13.7 18L13.6 12.6",
    tone: "sub",
    w: 1.7,
  },
  { d: "M5.4 6.6L42.8 6", w: 4.2 },
]);

/** A frame drawn round two notes, its last side still under the pen. */
export const FRAME_ROUND = draw("frame-round", [
  { d: "M9.6 14.4L21 14L21.4 25.4L10 25.8Z", fill: "warning", w: 1.9 },
  { d: "M24.4 18.6L35.8 18.2L36.2 29.6L24.8 30Z", fill: "accent2", w: 1.9 },
  { d: "M29.4 38.4L4.4 38.8L4 8.2L42.2 7.6L42.6 24.6" },
  { d: "M34.4 34L42.2 27.4L45.2 31L37.4 37.6Z", fill: "accent3", w: 1.9 },
  { d: "M34.4 34L31 38.4L37.4 37.6Z", fill: "paper", w: 1.9 },
]);
