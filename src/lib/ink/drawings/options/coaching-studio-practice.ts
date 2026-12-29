import type { PracticeMood } from "@/lib/ai/tasks/coaching-practice.lite";
import type { PracticePush, PracticeStance, TakeawayKind } from "@/lib/stores/workspace-types";
import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person } from "../people";

/**
 * Practising a hard conversation: the scene it plays in, how the other person
 * may take it, how hard their door is to open, and their mood with each line.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* ---- The same person, taking it in five ways ---- */

const shoulders = (x = 24): InkStroke => ({
  d: `M${x - 17.4} 44.6Q${x - 15.8} 32 ${x} 31.6Q${x + 16} 32 ${x + 17.4} 44.4Z`,
  fill: "accent2",
});
const head = (x = 24, y = 19): InkStroke => ({
  d: ring(x, y, 12.4, 12.2, -2.2, 0.24),
  fill: "paper",
});
const eyes = (x1: number, x2: number, y: number): InkStroke => ({
  d: `${dot(x1, y)}${dot(x2, y)}`,
  w: 3.4,
});

export const REACTION_ART: Record<PracticeStance, InkDrawing> = {
  calm: draw("reaction-calm", [
    shoulders(),
    head(),
    eyes(19.2, 28.6, 17.4),
    { d: "M18.8 23.4Q24 28 29.4 23.2", w: 2.4 },
  ]),
  /** Brows up, both palms up. */
  defensive: draw("reaction-defensive", [
    shoulders(),
    { d: "M9.6 44.4L6.6 32.6M38.6 44.2L41.6 32.4", w: 3 },
    { d: ring(6.8, 28.6, 3.6, 4.2, -2, 0.3), fill: "paper", w: 2.2 },
    { d: ring(41.4, 28.4, 3.6, 4.2, -2, 0.3), fill: "paper", w: 2.2 },
    head(24, 18),
    eyes(19.4, 28.6, 17.6),
    { d: "M15.8 12.8Q18.4 10 21 11.6M27 11.6Q29.6 10 32.2 12.6", w: 2.2 },
    { d: ring(24, 24.4, 2.8, 2, -2, 0.3), w: 2 },
  ]),
  upset: draw("reaction-upset", [
    shoulders(),
    head(),
    eyes(19.2, 28.6, 18.6),
    { d: "M15.8 15.2L20.6 12.6M32.2 15L27.4 12.4", w: 2.2 },
    { d: "M19.2 26.4Q24 22 29 26.2", w: 2.4 },
  ]),
  /** Eyes aside, lips together. */
  quiet: draw("reaction-quiet", [
    shoulders(),
    head(),
    eyes(24.4, 32.6, 19.4),
    { d: "M20.4 15.6L25.2 15.4M29.8 15.4L33.6 15.6", w: 1.9 },
    { d: "M25.4 25.6L31 25.2", w: 2.4 },
  ]),
  /** One eye on the watch. */
  busy: draw("reaction-busy", [
    shoulders(20),
    head(20, 18),
    eyes(20.4, 28, 20.4),
    { d: "M17 15.8L21.6 16.6M26.6 16.4L31 15.4M21 26L27.6 25.4", w: 2.2 },
    { d: "M14 44.4Q16.4 38 25.4 37.2L45 34.4L45.2 41.6L30 44.4Z", fill: "accent2", w: 2.2 },
    { d: ring(36.2, 36.6, 7, 6.9, -2.2, 0.3), fill: "warning", w: 2.4 },
    { d: "M36.2 32.8L36.4 36.8L39.6 38.2", w: 2 },
  ]),
};

/* ---- The mood a reply shows, drawn for 24 px: a face and nothing else ---- */

const face = (fill: InkStroke["fill"]): InkStroke => ({
  d: ring(24, 24, 19.6, 19.4, -2.2, 0.2),
  fill,
  w: 3.2,
});

export const MOOD_ART: Record<PracticeMood, InkDrawing> = {
  calm: draw("mood-calm", [
    face("info"),
    { d: "M12.4 21Q16.4 24.6 20.2 21M28 21Q31.8 24.6 35.8 20.8", w: 3.2 },
    { d: "M16.4 31.4Q24 36.2 31.8 31.2", w: 3.2 },
  ]),
  guarded: draw("mood-guarded", [
    face("warning"),
    { d: "M11.8 15.8L20.6 17.4M36.4 15.6L27.6 17.2", w: 3 },
    { d: `${dot(16.6, 22.6)}${dot(31.6, 22.4)}`, w: 4.6 },
    { d: "M17.4 33.4L30.8 32.4", w: 3.2 },
  ]),
  upset: draw("mood-upset", [
    face("danger"),
    { d: "M12 19L20.4 14.6M36.2 18.8L27.8 14.4", w: 3 },
    { d: `${dot(16.8, 23.4)}${dot(31.6, 23.2)}`, w: 4.6 },
    { d: "M16 35.4Q24 27.4 32.2 35.2", w: 3.2 },
  ]),
  open: draw("mood-open", [
    face("success"),
    { d: `${dot(16.4, 19)}${dot(31.6, 18.8)}`, w: 4.8 },
    { d: "M13.6 27.2Q24 28.8 34.6 26.8Q33 38.4 24 38.4Q15.2 38 13.6 27.2Z", fill: "paper", w: 2.8 },
  ]),
  /** Eyes shut, lips shut. */
  closed: draw("mood-closed", [
    face("sub"),
    { d: "M11.8 19.4Q16.2 22.6 20.6 19.4M27.6 19.4Q32 22.6 36.4 19.2", tone: "paper", w: 3.6 },
    { d: "M16 32.6L32 32.2", tone: "paper", w: 4 },
  ]),
};

/* ---- How hard they push: the door you want through ---- */

const FRAME: InkStroke = { d: "M8.8 44.2L9 4L39 3.8L39.4 44.2Z", fill: "sub", w: 2.4 };
const LEAF: InkStroke = { d: "M13 44.2L13.2 8.4L34.8 8.2L35 44.2Z", fill: "wood", w: 2.4 };
const STEP: InkStroke = { d: "M3.4 44.6L44.8 44.2", w: 2.8 };

export const PUSH_ART: Record<PracticePush, InkDrawing> = {
  /** Already ajar. */
  gentle: draw("push-ajar", [
    STEP,
    { d: "M8.8 44.2L9 4L39 3.8L39.4 44.2Z", fill: "warning", w: 2.4 },
    { d: "M9.2 4.2L25.4 9.2L25.6 45L9 44.2Z", fill: "wood", w: 2.4 },
    { d: dot(21, 27.4), w: 3.8 },
  ]),
  /** Shut, and there is a key to it: a fair reason. */
  realistic: draw("push-key", [
    STEP,
    { d: "M4.6 44.2L4.8 4L30.6 3.8L30.8 44.2Z", fill: "sub", w: 2.4 },
    { d: "M8.8 44.2L9 8.4L26.4 8.2L26.6 44.2Z", fill: "wood", w: 2.4 },
    { d: dot(21.8, 25), w: 4 },
    { d: "M21.8 26L21.9 31", w: 2.6 },
    { d: ring(39.4, 21.4, 5, 4.9, -2, 0.3), fill: "warning", w: 2.6 },
    { d: "M39.4 26.4L39.6 42.4M39.6 36.4L44 36.2M39.6 41.6L44.6 41.4", w: 2.8 },
  ]),
  /** Barred on the inside. */
  tough: draw("push-barred", [
    STEP,
    FRAME,
    LEAF,
    { d: "M3.6 14.8L44.2 12.4L44.6 19.4L4 21.8Z", fill: "danger", w: 2.4 },
    { d: "M3.8 29.6L44.4 31.4L44.2 38.2L3.6 36.4Z", fill: "danger", w: 2.4 },
    { d: `${dot(8.4, 18)}${dot(39.8, 16)}${dot(8.4, 33.2)}${dot(39.6, 34.6)}`, w: 3 },
  ]),
};

/* ---- The scenes ---- */

const card = (x: number, y: number, fill: InkStroke["fill"]): InkStroke => ({
  d: `M${x} ${y}L${x + 7.4} ${y - 0.2}L${x + 7.6} ${y + 6.4}L${x + 0.2} ${y + 6.6}Z`,
  fill,
  w: 1.9,
});

const SCENES: Readonly<Record<string, InkDrawing>> = {
  /** One more card for a board that is full. */
  "po-mid-sprint": draw("scene-one-more-card", [
    { d: "M3.4 5.6L34.4 5L34.8 40.4L3.8 41Z", fill: "paper" },
    card(6.4, 9, "accent"),
    card(6.6, 18.4, "accent"),
    card(6.8, 27.8, "accent"),
    card(15.8, 8.8, "accent"),
    card(16, 18.2, "accent"),
    card(16.2, 27.6, "accent"),
    { d: "M27.4 12.4L41 9.8L43.2 22L29.6 24.6Z", fill: "danger" },
    { d: "M38.4 28.4L44.2 33.4M44.8 26.6L45.2 28.4", tone: "sub", w: 2.2 },
  ]),
  /** The ring of the Daily Scrum, and a chair nobody is on. */
  "missing-daily": draw("scene-empty-place", [
    { d: ring(24, 24.4, 8.8, 8.6, -2.2, 0.3), fill: "wood", w: 2.4 },
    { d: disc(24, 8.4, 5.2), fill: "accent2", w: 2.4 },
    { d: disc(8.6, 21, 5.2), fill: "plum", w: 2.4 },
    { d: disc(14.4, 38.6, 5.2), fill: "accent3", w: 2.4 },
    { d: disc(33.8, 38.6, 5.2), fill: "accent", w: 2.4 },
    {
      d: "M35.4 18.4Q36.4 16.4 38.4 15.8M42 16.4Q44 17.6 44.4 19.8M43.8 23.4Q42.4 25.4 40 25.8M36.6 24.8Q35 23.6 34.8 21.6",
      tone: "sub",
      w: 2.4,
    },
  ]),
  /** A report for every day. */
  "status-reports": draw("scene-pile-of-reports", [
    { d: "M5 34L42.6 33L44 42.6L5.6 43.8Z", fill: "paper", w: 2.2 },
    { d: "M6.4 38.8L43.4 37.8", w: 1.8 },
    { d: "M7.6 24.6L41.4 25.8L42.4 33.6L6.4 33.8Z", fill: "paper", w: 2.2 },
    { d: "M7.4 29.2L41.8 29.8", w: 1.8 },
    { d: "M12 4.4L35.4 3.8L38 25.8L10.2 26.2Z", fill: "paper" },
    {
      d: "M15.6 21L15.8 16.6M21.6 20.8L21.6 12.8M27.8 20.6L27.6 15.4M33.4 20.4L32.8 10",
      tone: "accent2",
      w: 3.4,
    },
  ]),
  /** Everybody else talks. */
  "quiet-teammate": draw("scene-one-is-quiet", [
    ...person(24, 27.4, 1.24, "accent2", 2.4),
    { d: "M21.6 29.6L26.4 29.4", w: 2 },
    {
      d: "M5.4 5L16 4.6Q18.8 5 18.8 7.6L18.4 13.6Q17.8 16 15.2 16.2L10.4 16.4L5.6 21.4L6 16.2Q3.6 15.6 3.6 13.2L3.4 7.4Q3.4 5.4 5.4 5Z",
      fill: "warning",
      w: 2.2,
    },
    {
      d: "M32 4.6L42.8 5Q44.8 5.4 44.8 7.4L44.6 13.2Q44.4 15.6 42 16.2L42.6 21.4L37.6 16.4L32.8 16.2Q30.2 16 29.8 13.6L29.2 7.6Q29.4 5 32 4.6Z",
      fill: "plum",
      w: 2.2,
    },
    { d: "M7.4 10.6L14.8 10.4M33.4 10.4L41 10.6", w: 2 },
  ]),
  /** What was promised, torn across. */
  "missed-agreement": draw("scene-torn-promise", [
    {
      d: "M4.6 9.4L22.8 5.4L18.8 13.4L24.6 18.2L19.6 26L25 31.4L21.4 39.4L10.4 42Z",
      fill: "paper",
    },
    { d: "M28.6 6L43.6 9.6L40.2 42.4L27.4 40.6L30.6 32.4L25.6 26.6L30.4 19L25 14Z", fill: "paper" },
    {
      d: "M10 17.2L15.4 16M11.6 24.6L16 23.8M35 17.6L39.4 18.4M34.4 25.2L38.4 25.8",
      tone: "sub",
      w: 2.2,
    },
    { d: "M12.6 35.4Q14.8 30 16.6 34.4M32.6 36Q34.6 31 37 35.8", tone: "accent2", w: 2.4 },
  ]),
  /** The day is ringed, and it won't move. */
  "fixed-date": draw("scene-fixed-date", [
    { d: "M5 9.8L42.6 9.2L43 43.6L5.4 44.2Z", fill: "paper" },
    { d: "M5 9.8L42.6 9.2L42.7 18L5.1 18.6Z", fill: "danger", w: 2.2 },
    { d: "M14.6 4.6L14.8 13M33 4.2L33.2 12.6", w: 3.2 },
    { d: ring(24, 31, 10.6, 9.6, -2.3, 0.5), tone: "danger", w: 3.2 },
    { d: "M24 25.4L24.2 32", w: 3.6 },
    { d: dot(24.2, 36.6), w: 3.8 },
  ]),
  /** Over the retro and on. */
  "skip-retro": draw("scene-skipped-retro", [
    { d: "M6.4 20.4L41 19.8L41.4 41L6.8 41.6Z", fill: "paper" },
    { d: "M18 20.2L18.2 41.4M29.6 20L29.8 41.2", w: 2 },
    { d: "M9.4 25L14.8 24.8L15 30.4L9.6 30.6Z", fill: "success", w: 1.8 },
    { d: "M21 25L26.4 24.8L26.6 30.4L21.2 30.6Z", fill: "danger", w: 1.8 },
    { d: "M32.6 24.8L38 24.6L38.2 30.2L32.8 30.4Z", fill: "warning", w: 1.8 },
    { d: "M4 15.4Q22.6 -3.6 42.6 13.4", w: 3 },
    { d: "M43.6 5.6L43.4 14.2L34.8 13.6", w: 3 },
  ]),
  /** One hand at the wheel. */
  "decides-for-team": draw("scene-one-at-the-wheel", [
    { d: ring(22.4, 25, 18, 17.8, -2.2, 0.2), fill: "sub", w: 3 },
    { d: ring(22.4, 25, 12, 11.8, -2.2, 0.2), fill: "paper", w: 2.2 },
    {
      d: "M10.8 23L34 22.6L33.8 28L26.4 29.4L25.6 36.4L19 36.6L18.4 29.6L11 28.2Z",
      fill: "sub",
      w: 2.2,
    },
    { d: "M36.8 5L45 10.6L41.6 18.2L34.6 14.6Z", fill: "accent2", w: 2.2 },
    {
      d: "M34.8 8.4Q28.4 8.2 28 13.4Q28.6 19.4 34.4 19.6Q39.8 19 39.8 14.4Z",
      fill: "paper",
      w: 2.2,
    },
    { d: "M29 12.2L34 14.4M28.8 15.8L33.2 17.6", w: 1.8 },
  ]),
};

/** Your own talk: the stage is empty and the curtain is up. */
export const OWN_SCENE_ART = draw("scene-bare-stage", [
  { d: "M4 4.6L44 4L44.2 36.6L4.2 37.2Z", fill: "paper" },
  { d: "M24 4.4L35.4 36.6L12.8 36.8Z", fill: "warning", w: 1.6 },
  { d: "M4 4.6L15.4 4.4Q15 22 7.6 36.8L4.2 37.2Z", fill: "danger" },
  { d: "M44 4L32.6 4.2Q33.2 21.8 40.8 36.4L44.2 36.6Z", fill: "danger" },
  { d: "M9 5Q9.4 19 6.4 30M39 5Q38.8 18.8 41.8 29.8", w: 1.7 },
  { d: "M3.2 37.2L45 36.6L45 43.6L3.4 44.2Z", fill: "wood" },
]);

/** The picture of a scene, by its id in lib/coaching/scenes.ts. */
export const sceneArt = (id: string): InkDrawing => SCENES[id] ?? OWN_SCENE_ART;
/** Every scene's picture (for the sheet and the tests). */
export const SCENE_ART = SCENES;

/* ---- What a practice leaves behind ---- */

export const TAKEAWAY_ART: Readonly<Record<TakeawayKind, InkDrawing>> = {
  "went-well": draw("takeaway-went-well", [
    { d: ring(24, 24, 19, 18.8, -2.2, 0.2), fill: "success", w: 3 },
    { d: "M14.6 24.6L21.4 32L34 15.6", w: 4.4 },
  ]),
  "try-next": draw("takeaway-try-next", [
    {
      d: "M4.4 18.4L23.8 18L23.6 8.4L44 24L24 39.8L24 30.4L4.6 30.8Z",
      fill: "warning",
      w: 3,
    },
  ]),
  opener: draw("takeaway-opener", [
    { d: "M3.4 44.6L44.8 44.2", w: 2.8 },
    { d: "M8.8 44.2L9 4L39 3.8L39.4 44.2Z", fill: "warning", w: 2.6 },
    { d: "M9.2 4.2L25.4 9.2L25.6 45L9 44.2Z", fill: "wood", w: 2.6 },
    { d: dot(21, 27.4), w: 3.8 },
  ]),
  ask: draw("takeaway-ask", [
    {
      d: "M9 5Q24 3 39.4 4.8Q44.2 6 44 11.4L43.4 27Q42.6 31.4 37.8 31.8L22.6 32.4L11.4 43.6L13 32.4L9.4 32.2Q5 31.4 4.6 26.8L4 11.2Q4.4 6 9 5Z",
      fill: "plum",
    },
    { d: "M18.8 14.4Q19.2 9.4 24.2 9.4Q30.2 9.8 29.4 14.6Q28.4 18 24.8 19Q24 19.8 24 22", w: 3 },
    { d: dot(24, 27.2), w: 3.8 },
  ]),
  note: draw("takeaway-note", [
    { d: "M33.6 4.8L43.2 14L18.4 38.8L4.8 43.2L9 29.4Z", fill: "accent2" },
    { d: "M28.4 10L38 19.4M9 29.4L18.4 38.8", w: 2.4 },
  ]),
};
