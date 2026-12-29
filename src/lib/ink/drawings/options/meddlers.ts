import { dot, ring } from "../../pen";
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

/* ── Where a game's people come from ──────────────────────────────────────── */

/** Everybody by name: a badge on its cord. */
const NAME_BADGE = draw("name-badge", [
  { d: "M14.6 3.2L23.6 13.4M33.6 3L25 13.4", tone: "sub", w: 2.2 },
  { d: "M6 14.4L42.2 13.6L42.8 43.6L5.6 44.4Z", fill: "paper" },
  { d: "M6 14.4L42.2 13.6L42.4 22.6L5.8 23.2Z", fill: "accent2" },
  { d: "M20 18.6L28.6 18.4", tone: "paper", w: 3 },
  { d: ring(15.4, 30.4, 3.6, 3.7, -2.2, 0.3), fill: "wood", w: 1.9 },
  { d: "M9.6 40.4Q10 35.6 15.4 35.4Q21 35.6 21.4 40.4", w: 1.9 },
  { d: "M26.4 30.6L37.4 30.2M26.4 36.4L34.4 36.2", w: 2.2 },
]);

/** By role: whichever hat is worn. */
const HATS_ON_PEGS = draw("hats-on-pegs", [
  { d: "M3.4 6.6L44.8 5.8L45 11.6L3.4 12.2Z", fill: "wood" },
  { d: "M13.6 12L13.4 16.4M34.6 11.8L34.8 16.2", w: 3 },
  { d: "M5.6 29.4Q5 17.4 13.6 16.8Q22.4 17.2 22 29.2Z", fill: "warning" },
  { d: "M3.2 29.4L24 29L24.2 33.2L3.2 33.6Z", fill: "warning" },
  { d: "M11.2 17.4Q10.4 23 10.8 29.2M16.4 17.4Q17.2 23 17 29", w: 1.8 },
  { d: "M26.6 34.4Q26 18.4 35 16.6Q43.6 17.8 43.4 34Z", fill: "accent2" },
  { d: "M25.4 34.6L44.4 34L44.8 41.4L25.4 42Z", fill: "plum" },
  { d: "M30.6 35L30.8 41.6M35 34.8L35.2 41.4M39.6 34.6L39.8 41.2", w: 1.6 },
]);

/** Typed in: a list and the pencil it is written with. */
const LIST_AND_PENCIL = draw("list-and-pencil", [
  { d: "M5.6 4.8L34.2 4L35 43.4L6.2 44.4Z", fill: "paper" },
  { d: "M12 13.6L28.4 13.2M12 21.6L26.4 21.4M12 29.6L20.6 29.4", w: 2.2 },
  { d: "M39.4 12.8L45 18.2L29.6 34.8L23.2 36.8L24.4 29.6Z", fill: "warning" },
  { d: "M35.4 17.2L41 22.6", w: 1.9 },
  { d: "M24.4 29.6L29.6 34.8L23.2 36.8Z", fill: "paper", w: 1.9 },
]);

const pawn = (x: number, y: number, fill: InkTone): InkStroke[] => [
  {
    d: `M${x - 7} ${y + 27}Q${x - 6.6} ${y + 21} ${x - 3.4} ${y + 10}L${x + 3.4} ${y + 10}Q${x + 6.6} ${y + 21} ${x + 7} ${y + 27}Z`,
    fill,
  },
  { d: ring(x, y + 6, 5.4, 5.4, -2.2, 0.3), fill },
];

/** Nobody in particular yet: pawns with no face. */
const BLANK_PAWNS = draw("blank-pawns", [
  ...pawn(12.4, 8.4, "paper"),
  ...pawn(35.6, 8.2, "paper"),
  ...pawn(24, 16.6, "paper"),
]);

/** Each source's picture, by the source. */
export const SOURCE_ART = {
  names: NAME_BADGE,
  roles: HATS_ON_PEGS,
  typed: LIST_AND_PENCIL,
  placeholders: BLANK_PAWNS,
} as const satisfies Record<string, InkDrawing>;

/* ── How well a structure copes ───────────────────────────────────────────── */

const HEAD = ring(24, 24.4, 18.6, 18.2, -2.2, 0.34);
const EYES: InkStroke = { d: `${dot(17.6, 20.8)}${dot(30.2, 20.6)}`, w: 4 };
const face = (name: string, tone: InkTone, lines: InkStroke[]) =>
  draw(name, [{ d: HEAD, fill: tone }, ...lines]);

/** Five faces, from "Badly" to "Very well". */
export const COPE_FACES: readonly InkDrawing[] = [
  face("copes-badly", "danger", [
    EYES,
    { d: "M12.6 17L19 14M35.2 16.8L28.8 13.8M16 34.4Q24 25.8 32 34.2" },
  ]),
  face("copes-not-well", "wood", [EYES, { d: "M17 33Q24 28.6 31 32.8" }]),
  face("copes-just-about", "warning", [EYES, { d: "M17.2 31.4Q24 32.2 31 31" }]),
  face("copes-well", "moss", [EYES, { d: "M16.2 28.8Q24 36.6 32 28.6" }]),
  face("copes-very-well", "success", [
    { d: "M14 21.8Q17.4 16.4 20.6 21.2M27.4 21.2Q30.8 16 34 21.6" },
    { d: "M15.4 27.6Q24 28.6 32.8 27.4Q31.6 37.8 24 37.8Q16.6 37.6 15.4 27.6Z", fill: "paper" },
  ]),
];

/** The place a face will take, before anybody has said. */
export const NOT_RATED = draw("not-rated", [
  {
    d: "M8 15.4Q10.4 10.6 14.8 8.2M22 6.2Q27.4 5.8 31.8 7.8M37.4 11.8Q41.2 15.8 42.4 21M42.2 28Q40.6 33.6 36.8 37.4M30.6 41.4Q25.4 43.4 20 42.2M13.4 39.2Q9.2 36.2 7 31.4M5.6 24.6",
    tone: "sub",
    w: 2.2,
  },
]);
