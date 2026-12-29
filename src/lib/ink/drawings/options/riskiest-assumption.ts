import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** Riskiest Assumption: how much falls with it, how much backs it, and the panes of its map. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const r1 = (n: number) => Math.round(n * 10) / 10;

/** One block of the tower, about its middle, leaning by `deg`. */
const block = (cx: number, cy: number, deg: number, fill: InkStroke["fill"]): InkStroke => {
  const t = (deg * Math.PI) / 180;
  const at = (x: number, y: number) =>
    `${r1(cx + x * Math.cos(t) - y * Math.sin(t))} ${r1(cy + x * Math.sin(t) + y * Math.cos(t))}`;
  return { d: `M${at(-8.4, -4.6)}L${at(8.2, -4.8)}L${at(8.5, 4.6)}L${at(-8.2, 4.8)}Z`, fill };
};
const GROUND: InkStroke = { d: "M5.4 44.2Q24 45 42.8 44", tone: "sub", w: 1.8 };

/** Risk, 1 to 5: the plan as a tower of blocks. The more rests on this one, the further it goes over. */
export const RISK_ART: Record<1 | 2 | 3 | 4 | 5, InkDrawing> = {
  1: draw("risk-1", [
    GROUND,
    block(24, 39, 0, "accent2"),
    block(24.2, 29.4, 0.6, "warning"),
    block(23.8, 19.8, -0.6, "accent"),
    block(24, 10.2, 0.4, "accent2"),
  ]),
  2: draw("risk-2", [
    GROUND,
    block(22, 39, 0, "accent2"),
    block(22.8, 29.4, 1, "warning"),
    block(25.4, 19.8, 3, "accent"),
    block(26.6, 10.3, 5, "accent2"),
  ]),
  3: draw("risk-3", [
    GROUND,
    block(18, 39, 0, "accent2"),
    block(19.8, 29.4, 5, "warning"),
    block(23.4, 20, 11, "accent"),
    block(28.6, 11.6, 17, "accent2"),
  ]),
  4: draw("risk-4", [
    GROUND,
    block(13.4, 39, 0, "accent2"),
    block(16, 29.6, 9, "warning"),
    block(21.4, 20.8, 20, "accent"),
    block(33.8, 14.4, 42, "accent2"),
    { d: "M26.4 5.4Q31.4 3.6 35.6 5.2M43.6 24.4Q43.4 28.6 41.4 32", tone: "sub", w: 1.8 },
  ]),
  5: draw("risk-5", [
    GROUND,
    block(12.4, 39, 0, "accent2"),
    block(36.4, 38.8, 2, "accent2"),
    block(25, 37.4, 38, "warning"),
    block(33.6, 28.6, -24, "accent"),
    {
      d: "M9 30.6L6.6 26.6M14.6 28.4L14.4 23.6M20.6 28.2L23 23.8M42.6 21.4L45 18.4",
      tone: "danger",
      w: 2,
    },
  ]),
};

const SHEET = "M12 5.4L36.4 5.2L36.2 43L11.8 42.8Z";

/** Evidence, 1 to 5: from a question in the head to a pile of sheets with a seal on it. */
export const EVIDENCE_ART: Record<1 | 2 | 3 | 4 | 5, InkDrawing> = {
  1: draw("evidence-1", [
    {
      d: "M13 31.4Q4.4 31 4.8 23.4Q5.2 17.4 11.4 17Q12.4 7.4 22.6 7Q31.8 6.8 34.6 14.4Q43 14.4 43.2 22.8Q43 31 34.4 31.4Q24 33 13 31.4Z",
      fill: "paper",
    },
    { d: "M19.8 15.8Q20.4 11.6 24.6 11.8Q28.8 12.4 28.2 16.4Q27.4 19.2 24 21.2", w: 2.6 },
    { d: dot(23.8, 26.4), w: 3.4 },
    { d: ring(14.6, 37.4, 2.8, 2.4, -2, 0.3), fill: "paper", w: 1.8 },
    { d: ring(8.8, 42.4, 1.6, 1.4, -2, 0.3), fill: "paper", w: 1.6 },
  ]),
  2: draw("evidence-2", [
    { d: "M20.6 18.6L43.8 18.8L43.6 35.4L38.4 35.6L38.6 42.4L31.6 35.6L20.8 35.4Z", fill: "info" },
    { d: "M4.4 5.6L29.8 5.4L29.6 24.2L16.4 24.4L8.8 31.4L9.2 24.4L4.6 24.2Z", fill: "paper" },
    { d: "M10 11.8L24.2 11.6M10.2 17.8L19.4 17.6", tone: "sub", w: 1.9 },
  ]),
  3: draw("evidence-3", [
    { d: "M9.6 8.6L38.6 8.2L38.4 44L9.8 44.2Z", fill: "wood" },
    { d: "M13.4 13L34.8 12.8L34.6 40L13.6 40.2Z", fill: "paper", w: 1.8 },
    { d: "M18.4 5L29.8 4.8L30 11.8L18.2 12Z", fill: "info" },
    { d: "M17.6 20L30.6 19.8M17.8 26.6L28 26.4", tone: "sub", w: 2 },
  ]),
  4: draw("evidence-4", [
    { d: SHEET, fill: "paper" },
    { d: "M17 27L21 26.8L20.8 36.4L17 36.4Z", fill: "accent2", w: 1.8 },
    { d: "M23 21.4L27 21.2L26.8 36.2L23 36.2Z", fill: "accent2", w: 1.8 },
    { d: "M29 14.6L33 14.4L32.8 36L29 36Z", fill: "accent2", w: 1.8 },
    { d: "M16 14.8Q18.2 16 19.6 18.6Q21.6 13.2 25.4 10.2", tone: "success", w: 3 },
  ]),
  5: draw("evidence-5", [
    { d: "M5 36.6L38 36.2L42.8 42.6L10.4 43.4Z", fill: "paper" },
    { d: "M5.6 30.8L37.6 30.2L42.6 36.6L10.6 37.4Z", fill: "paper" },
    { d: "M5 24.8L37 24.2L42.4 30.8L10.4 31.6Z", fill: "paper" },
    { d: "M20.6 17.6L16.4 32L23.4 28.8L28.8 32.4L27.6 17.4Z", fill: "danger", w: 1.8 },
    {
      d: "M24 3.6L27.4 5.6L31.2 5L32.4 8.8L35.6 11L34 14.4L34.6 18.2L30.8 19.2L28.2 22L24.6 20.4L20.8 21.6L18.6 18.4L15 17L15.8 13.2L14 9.8L17.2 7.8L18.8 4.4L22.4 4.8Z",
      fill: "warning",
    },
    { d: "M20 12.6Q22 13.6 23.2 16Q25.4 11.6 29 9", w: 2.4 },
  ]),
};

/** Not rated yet: the place for a picture, and nothing in it. */
export const NOT_RATED = draw("not-rated", [
  {
    d: "M8.4 13.6L8.6 9Q8.8 8 14 8M21 7.8L27.4 7.8M34.4 8Q39.4 8 39.6 9.4L39.6 14M39.8 21L39.8 27.4M39.6 34.4L39.4 39Q39 40.2 34 40.2M27 40.4L20.6 40.4M13.6 40.2Q8.8 40 8.6 38.8L8.4 34M8.2 27L8.2 20.6",
    tone: "sub",
    w: 2,
  },
]);

/** Test first: a crack in the block, under the glass. */
export const CRACKED_BLOCK = draw("cracked-block", [
  { d: "M4.4 17.4L33.4 16.8L33.6 43.6L4.6 44Z", fill: "danger" },
  { d: "M14.2 17.2L17.8 23.8L13 28L18.8 34.2L15.6 43.6", w: 2.6 },
  { d: "M18.8 34.2L25 37.8M13 28L7.4 29.4", w: 1.8 },
  { d: "M36.4 26.8L44 36.4", w: 5 },
  { d: ring(29, 16.8, 12.4, 12.2, -2.2, 0.3), fill: "paper" },
  { d: "M25 6.8L28.4 13.4L24 17.6L30.4 21.8L27.8 28", w: 3 },
]);

/** Defer: a folder put up on the shelf. */
export const SHELVED = draw("shelved", [
  { d: "M14.8 6.8L24.4 6.6L26.8 10.4L38.2 10.4L38 32.6L14.6 32.8Z", fill: "wood" },
  { d: "M14.8 14.8L38 14.6", w: 1.8 },
  { d: "M8.6 9.6L14.6 9.4L14.8 32.6L8.6 32.8Z", fill: "accent2" },
  { d: "M3.6 33L44.4 32.6L44.2 37L3.8 37.2Z", fill: "wood" },
  { d: "M10.4 37.4L10.6 43.6L16.6 37.4M37.4 37.2L37.2 43.4L31.4 37.2", w: 2 },
]);

/** Solid: stones laid on stones, none of them loose. */
export const SOLID_STONES = draw("solid-stones", [
  { d: "M3.8 31.4L23.6 31L23.8 43.6L4 43.8Z", fill: "accent2" },
  { d: "M23.6 31L44.2 30.8L44 43.4L23.8 43.6Z", fill: "moss" },
  { d: "M8 18.6L34 18.2L34.2 30.8L8.2 31.2Z", fill: "accent" },
  { d: "M34 18.2L41 18.4L40.8 30.8L34.2 30.8Z", fill: "accent2" },
  { d: "M12.4 6L36.2 5.6L36 18.2L12.6 18.4Z", fill: "moss" },
]);
