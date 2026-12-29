import { dot, ring, turn } from "../../pen";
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

/** Still flaking: a bulb lit on one side and dark on the other. */
export const FLICKER = draw("flaky-flicker", [
  { d: "M4.4 7.6L8.6 10.2M3.4 17.6L8 17.6M5.4 28L9.2 25.4", w: 2 },
  {
    d: "M18.6 31Q18 27.4 15 24.6Q11.2 20.8 11.8 15.8Q13.2 6.6 24 6.2Q34.8 6.6 36.2 15.8Q36.8 20.8 33 24.6Q30 27.4 29.4 31Z",
    fill: "paper",
  },
  {
    d: "M24.6 6.4L21.4 16.6L26.8 19.6L23.4 30.6",
    fill: "warning",
    fillD:
      "M24.6 6.4L21.4 16.6L26.8 19.6L23.4 30.8L18.6 31Q18 27.4 15 24.6Q11.2 20.8 11.8 15.8Q13.2 6.6 24.6 6.4Z",
    w: 1.8,
  },
  { d: "M18.4 31L29.6 31L29 39.4Q28 42.6 24 42.8Q20 42.6 19 39.4Z", fill: "sub" },
  { d: "M19.4 35.2L28.6 34.8M19.8 39L28.2 38.6", tone: "paper", w: 1.6 },
]);

/** A lidded jar with the flake in it, and a label to write the days on. */
const jar = (fill: InkTone): InkStroke[] => [
  {
    d: "M11 13.2Q7 16.2 7 21L7.4 40Q7.8 44.2 12.2 44.4L35.8 44.4Q40.2 44.2 40.6 40L41 21Q41 16.2 37 13.2Z",
    fill,
  },
  { d: "M11.4 5Q24 3.8 36.6 5L37 12.6Q24 14.2 11 12.6Z", fill: "wood" },
  { d: "M17.4 5.6L17.2 12.6M24 5.4L24 12.8M30.6 5.6L30.8 12.6", w: 1.4 },
  { d: "M24 15.8L24 25.4M19.8 18.2L28.2 23M28.2 18.2L19.8 23", w: 1.8 },
  { d: "M8.8 28.2L39 27.8L39.2 40.6L9 41Z", fill: "paper", w: 1.8 },
];
export const JAR = draw("flaky-jar", jar("info"));
/** Kept too long: the glass gives. */
export const CRACKED_JAR = draw("flaky-jar-cracked", [
  ...jar("warning"),
  { d: "M34.6 13.4L31.8 18L36 21L33 27.6M36 21L40.4 20.2M31.8 18L29.4 17.4", w: 1.8 },
]);

const STICK = -30;
const held = (d: string) => turn(d, STICK, 22, 19);
const hole = (x: number, y: number) => {
  const a = (STICK * Math.PI) / 180;
  const [dx, dy] = [x - 22, y - 19];
  return dot(22 + dx * Math.cos(a) - dy * Math.sin(a), 19 + dx * Math.sin(a) + dy * Math.cos(a));
};
/** Mended: a plaster, and it holds. */
export const PLASTER = draw("flaky-plaster", [
  {
    d: held("M9 12L35 12Q41.2 12.4 41.2 19Q41.2 25.6 35 26L9 26Q2.8 25.6 2.8 19Q2.8 12.4 9 12Z"),
    fill: "wood",
  },
  { d: held("M15.4 12.2L28.6 12L28.8 25.8L15.6 26Z"), fill: "paper", w: 1.8 },
  { d: `${hole(9, 16.4)}${hole(9, 21.6)}${hole(35, 16.4)}${hole(35, 21.6)}`, w: 2.6 },
  { d: ring(34.4, 34.4, 9.2), fill: "success" },
  { d: "M29.8 34.6L33.2 38.2L39.4 30.6", w: 2.8 },
]);

/** Pass or fail on the same code: a throw of the die. */
export const DIE = draw("flaky-die", [
  { d: "M6.4 13.4L24 22.6L24 44.6L6.8 34.6Z", fill: "success" },
  { d: "M41.6 13.4L41.2 34.6L24 44.6L24 22.6Z", fill: "danger" },
  { d: "M24 4L41.6 13.4L24 22.6L6.4 13.4Z", fill: "paper" },
  { d: `${dot(15.8, 13.4)}${dot(24, 13.4)}${dot(32.2, 13.4)}`, w: 3.4 },
  { d: "M10.4 26.4L13.8 32.2L20 26.8", w: 2.8 },
  { d: "M29 26L36.6 31M36.6 22L29 35", w: 2.8 },
]);
