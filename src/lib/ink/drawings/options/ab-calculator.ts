import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
});

/** The post a balance hangs from. */
const POST: InkStroke[] = [
  { d: "M24 7.4L24.2 42", w: 2.8 },
  { d: "M15 43.4L33.4 43", w: 3 },
];

/** A pan with its letter, hung from (x, y) on the beam. */
const pan = (x: number, y: number, letter: "a" | "b", fill: InkStroke["fill"]): InkStroke[] => {
  const top = y + 9;
  const plate = `M${x - 7.6} ${top}L${x + 7.6} ${top - 0.2}L${x + 6} ${top + 11}L${x - 6} ${top + 11.2}Z`;
  const mark =
    letter === "a"
      ? `M${x - 2.6} ${top + 8.6}L${x} ${top + 2.4}L${x + 2.7} ${top + 8.4}M${x - 1.5} ${top + 6.4}L${x + 1.6} ${top + 6.3}`
      : `M${x - 2} ${top + 2.6}L${x - 1.9} ${top + 8.6}M${x - 2} ${top + 2.7}Q${x + 2.8} ${top + 2.4} ${x + 2} ${top + 4.2}Q${x + 1.4} ${top + 5.4} ${x - 1.6} ${top + 5.4}Q${x + 3.4} ${top + 5.4} ${x + 2.6} ${top + 7.4}Q${x + 1.8} ${top + 8.8} ${x - 1.9} ${top + 8.6}`;
  return [
    { d: `M${x} ${y}L${x - 6.6} ${top}M${x} ${y}L${x + 6.6} ${top}`, w: 1.5 },
    { d: plate, fill },
    { d: mark, w: 1.7 },
  ];
};

/** What the counts weigh: neither, A, B, or not to be read. */

export const LEVEL = draw("level", [
  ...POST,
  { d: "M10.6 11.6L37.6 11.4", w: 2.6 },
  ...pan(11, 11.6, "a", "paper"),
  ...pan(37, 11.4, "b", "accent"),
]);

export const A_WINS = draw("a-wins", [
  ...POST,
  { d: "M10.6 16L37.6 7.4", w: 2.6 },
  ...pan(11, 16, "a", "paper"),
  ...pan(37, 7.6, "b", "accent"),
]);

export const B_WINS = draw("b-wins", [
  ...POST,
  { d: "M10.6 7.4L37.6 16", w: 2.6 },
  ...pan(11, 7.6, "a", "paper"),
  ...pan(37, 16, "b", "accent"),
]);

export const TIED_DOWN = draw("tied-down", [
  ...POST,
  { d: "M10.6 11.6L37.6 11.4", w: 2.6 },
  ...pan(11, 11.6, "a", "paper"),
  ...pan(37, 11.4, "b", "accent"),
  // A rope from each pan to the foot.
  { d: "M11 32Q10.4 38.4 17 42.6M37 31.8Q37.6 38.2 31.2 42.4", tone: "warning", w: 2.8 },
  { d: "M19.6 9.4Q24.4 14.8 28.8 9.2M19.4 14Q24 8.4 29 13.8", tone: "warning", w: 2.8 },
]);

/** A flask of its own for each version, by how far the test has come. */

const flask = (x: number) =>
  `M${x - 3} 8.4L${x - 2.8} 19.4L${x - 8.8} 35.6Q${x - 9.4} 39.6 ${x - 5.6} 39.8L${x + 5.8} 39.6Q${x + 9.4} 39.2 ${x + 8.8} 35.4L${x + 2.8} 19.2L${x + 3} 8.2Z`;
const rim = (x: number) => `M${x - 5} 8.4L${x + 5} 8.2`;
const filled = (x: number, y: number) => {
  // The glass is this wide where the liquid stands.
  const w = 2.8 + ((y - 19.4) / 16.2) * 6;
  return `M${x - w} ${y}Q${x} ${y - 2} ${x + w} ${y}L${x + 8.8} 35.4Q${x + 9.4} 39.2 ${x + 5.8} 39.6L${x - 5.6} 39.8Q${x - 9.4} 39.6 ${x - 8.8} 35.6Z`;
};
const glass = (x: number): InkStroke[] => [
  { d: flask(x), fill: "paper" },
  { d: rim(x), w: 2.8 },
];

export const FLASKS_EMPTY = draw("flasks-empty", [...glass(13.4), ...glass(34.6)]);

export const FLASKS_HALF = draw("flasks-half", [
  ...glass(13.4),
  { d: filled(13.4, 30.6), fill: "sub", w: 1.8 },
  ...glass(34.6),
  { d: filled(34.6, 31.6), fill: "accent", w: 1.8 },
]);

export const FLASKS_FULL = draw("flasks-full", [
  ...glass(13.4),
  { d: filled(13.4, 22), fill: "sub", w: 1.8 },
  ...glass(34.6),
  { d: filled(34.6, 22), fill: "accent", w: 1.8 },
  { d: "M29.8 31.6L33.4 35.4L39.8 27.4M8.6 31.8L12.2 35.6L18.6 27.6", w: 2.8 },
]);

/** The people a version needs. */
const head = (x: number, y: number, r: number) => ring(x, y, r, r, -2.2, 0.3);

export const CROWD = draw("crowd", [
  { d: head(11.6, 17.6, 4.6), fill: "paper" },
  { d: "M3.6 35.6Q3.8 25.4 11.4 25.2Q17 25.4 18.6 29.6", w: 2.2 },
  { d: head(36.4, 17.4, 4.6), fill: "paper" },
  { d: "M44.4 35.4Q44.2 25.2 36.6 25Q31 25.2 29.4 29.4", w: 2.2 },
  { d: head(24, 14.8, 6), fill: "accent" },
  {
    d: "M12.6 41.8Q12.8 25.6 24 25.4Q35.2 25.6 35.4 41.6Z",
    fill: "accent",
  },
]);
