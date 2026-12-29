import { ring, turn } from "../../pen";
import {
  OPTION_PEN,
  OPTION_VIEWBOX,
  type InkDrawing,
  type InkStroke,
  type InkTone,
} from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* ---- The pager that goes round ---- */

const CASE =
  "M6.2 16.4Q6 12.4 10 12.2L38 11.8Q42 11.8 42 15.8L42.2 33Q42.2 37 38.2 37L10.2 37.4Q6.2 37.4 6.2 33.4Z";
const SCREEN = "M11.4 17.2L37 16.8L37.2 26.6L11.6 27Z";

/** Carried by whoever is on call. */
export const PAGER = draw("oncall-pager", [
  { d: CASE, fill: "sub" },
  { d: SCREEN, fill: "paper", w: 2 },
  { d: "M15 20.4L27.4 20.2M15 23.8L32.6 23.4", w: 2 },
  { d: ring(14.6, 32, 1.9, 1.9, -2, 0.3), fill: "success", w: 1.7 },
  { d: "M21.4 32.2L36 31.8", tone: "ink", w: 2.6 },
]);

const lying = (d: string) => turn(d, -9, 24, 25);

/** Nobody has it: it lies face up, and its screen is empty. */
export const PAGER_LEFT = draw("oncall-pager-left", [
  { d: "M3.4 43.4Q24 45 45.2 43", tone: "sub", w: 2 },
  { d: lying(CASE), fill: "paper" },
  { d: lying(SCREEN), fill: "warning", w: 2 },
  { d: lying("M13 32.2L16 32.2M21.4 32.2L36 31.8"), tone: "sub", w: 2.4 },
]);

/** Going off again and again. */
export const PAGER_RINGS = draw("oncall-pager-rings", [
  { d: turn(CASE, 7, 24, 25), fill: "sub" },
  { d: turn(SCREEN, 7, 24, 25), fill: "danger", w: 2 },
  { d: turn("M24.2 18.4L24.2 21M24.3 24.4L24.3 24.5", 7, 24, 25), w: 2.4 },
  { d: turn("M14 32.2L17 32.2M21.4 32.2L36 31.8", 7, 24, 25), w: 2.4 },
  { d: "M4.6 9.8Q6.6 6.4 10.4 5M38.6 3.8Q42.6 5 44.8 8.6", tone: "danger", w: 2.6 },
  { d: "M4 40.4Q6 43.6 9.4 44.6M44.6 41Q42.8 43.8 39.6 45", tone: "danger", w: 2.6 },
]);

/* ---- How loud a page is ---- */

const BELL =
  "M15.4 34.6Q17.8 31.6 17.8 26.4Q17.8 16.4 24 16.2Q30.2 16.4 30.2 26.4Q30.2 31.6 32.6 34.4Z";
const WAVES = [
  "M12.6 19.4Q10.4 23.8 11.6 28.6M35.4 19.4Q37.6 23.8 36.4 28.6",
  "M8.4 15.6Q4.6 23 7 31.2M39.6 15.6Q43.4 23 41 31.2",
  "M4.4 11.2Q-1.6 22 2.4 33.8M43.6 11.2Q49.6 22 45.6 33.8",
] as const;

function bell(name: string, paint: InkTone, waves: number): InkDrawing {
  return draw(name, [
    { d: ring(24, 13.4, 2.3, 2.3, -2, 0.3), w: 2 },
    { d: "M20.8 35.4Q21.6 39.6 24.2 39.6Q26.8 39.4 27.4 35.2Z", fill: "ink", w: 1.6 },
    { d: BELL, fill: paint },
    ...WAVES.slice(0, waves).map((d): InkStroke => ({ d, tone: paint, w: 2.6 })),
  ]);
}

/** One more wave on each side for each step up in severity. */
export const PAGE_BELLS = {
  sev1: bell("oncall-page-sev1", "danger", 3),
  sev2: bell("oncall-page-sev2", "danger", 2),
  sev3: bell("oncall-page-sev3", "warning", 1),
  sev4: bell("oncall-page-sev4", "accent", 0),
};
