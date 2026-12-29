import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The risk register's two scales as things you can see coming, and its figures. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* ---- Likelihood, 1 to 5: the sky, from clear to a storm overhead ---- */

const CLOUD =
  "M12.4 27.4Q4 27 4 19.8Q4.6 13.6 10.6 13.2Q12.4 4.4 21 4.4Q28.6 4.8 31 11.4Q34 9.6 38 11.2Q41.4 13 41 16.2Q44.6 17.8 44.2 22Q43 27.2 37.4 27.4Z";

export const SKY: readonly InkDrawing[] = [
  draw("sky-clear", [
    { d: ring(24, 24, 9.8, 9.8, -2.2, 0.3), fill: "warning", w: 2.6 },
    {
      d: "M24 9.4L24.2 4M34.4 13.8L38.4 9.8M38.8 24L44.2 24.2M34.2 34.4L38 38.4M24 38.8L23.8 44.2M13.8 34.2L9.8 38M9.4 24L4 23.8M13.8 13.8L10 9.8",
      w: 2.6,
    },
  ]),
  draw("sky-one-cloud", [
    { d: ring(19, 19, 8.6, 8.6, -2.2, 0.3), fill: "warning", w: 2.6 },
    {
      d: "M19 6.6L19.2 3.4M27.8 10.2L30.2 7.8M6.6 19L3.4 18.8M10.2 27.8L7.8 30.2M10.2 10.2L8 7.8",
      w: 2.4,
    },
    {
      d: "M22.6 42Q15.8 41.6 16 36.2Q16.8 31.4 21.4 31.6Q23.4 25.4 29.6 25.8Q35.4 26.4 36.6 31.8Q43.6 31.2 44.2 36.8Q44 41.8 38 42Z",
      fill: "paper",
    },
  ]),
  draw("sky-half", [
    { d: ring(30.6, 15, 8.6, 8.6, -2.2, 0.3), fill: "warning", w: 2.6 },
    { d: "M31 3.6L31.2 2.9M39 7L41.2 4.8M42.6 15.6L45.4 15.8M38.4 23.4L40.6 25.4", w: 2.4 },
    {
      d: "M12 40.6Q3.8 40 4 32.8Q4.6 26.8 10.8 26.6Q12.6 18.2 21 18.4Q28.6 18.8 30.6 25.4Q39.6 24.4 40.4 32.6Q40.4 40.2 32.6 40.6Z",
      fill: "paper",
    },
  ]),
  draw("sky-rain", [
    { d: CLOUD, fill: "sub" },
    {
      d: "M13.6 32.6L10.6 42M22.6 32.4L19.6 44M31.6 32.6L28.6 42M40.2 32L37.2 41",
      tone: "accent2",
      w: 3,
    },
  ]),
  draw("sky-storm", [
    { d: CLOUD, fill: "sub" },
    { d: "M26.4 22.4L17.4 34.4L23.6 34.2L20.4 45L34 30.4L27.4 30.6L30.6 22.2Z", fill: "warning" },
    { d: "M10.8 32L7.2 42.6M41 31.4L37.4 41.8", tone: "accent2", w: 3 },
  ]),
];

/* ---- Impact, 1 to 5: a cup, from a chip in the rim to pieces ---- */

const HANDLE = "M34 18.6Q44.4 17.4 43.6 25.6Q42.4 33.4 33 32.4";
const TABLE: InkStroke = { d: "M3.4 43.4Q24 44.8 44.8 43", tone: "sub", w: 1.6 };

export const CUP: readonly InkDrawing[] = [
  draw("cup-chipped", [
    TABLE,
    { d: HANDLE, w: 3 },
    {
      d: "M8.4 12.4L22.4 12L24.4 15.6L27.2 11.8L35.4 11.8L33.2 37.4Q32.6 42.4 28 42.6L16 42.8Q11.6 42.6 10.8 38Z",
      fill: "accent2",
      w: 2.6,
    },
  ]),
  draw("cup-cracked", [
    TABLE,
    { d: HANDLE, w: 3 },
    {
      d: "M8.4 12.4L35.4 11.8L33.2 37.4Q32.6 42.4 28 42.6L16 42.8Q11.6 42.6 10.8 38Z",
      fill: "accent2",
      w: 2.6,
    },
    { d: "M20.6 12.2L23.8 18.6L19.4 23.4L23.6 29.4", w: 2.4 },
  ]),
  draw("cup-no-handle", [
    TABLE,
    { d: "M39.6 25.4Q47 28.4 44.2 35.6Q41.4 41.8 34.4 40.4", w: 3.2 },
    { d: "M31.4 18.6L35 18.2M31 31.6L34 31.4", w: 3 },
    {
      d: "M4.4 12.4L31.4 11.8L29.2 37.4Q28.6 42.4 24 42.6L12 42.8Q7.6 42.6 6.8 38Z",
      fill: "accent2",
      w: 2.6,
    },
    { d: "M14.6 12.2L18.8 19.4L13.4 24.6L18.4 31.6L15.4 36.4M18.8 19.4L25.4 21.8", w: 2.4 },
  ]),
  draw("cup-leaking", [
    {
      d: "M20 44.4Q9.4 44.8 9.6 41.2Q12 38 22 38.4L38 38.2Q45.4 38.8 45 42Q43.4 44.8 34 44.4Z",
      fill: "wood",
      w: 2,
    },
    {
      d: "M4 15.6L11.4 15.4L14.8 21.4L18.6 17.6L23.4 27.4L28.8 24.8L27.8 36.4Q27.2 41 23 41.2L11.6 41.4Q7.4 41 6.6 37Z",
      fill: "accent2",
      w: 2.6,
    },
    { d: "M23.6 7.6L37 4.6L35.8 17.6L30 13.4Z", fill: "accent2", w: 2.4 },
    { d: "M35.4 26.6Q43.6 25.6 42.4 32Q41.2 36.4 36 36", w: 3 },
    { d: "M20.8 10.8L18.4 7.6M39.8 18.2L42.6 20.8", tone: "sub", w: 1.8 },
  ]),
  draw("cup-in-pieces", [
    {
      d: "M14 44.4Q3.2 44.6 3.4 39.4Q6.2 34.6 20 35.4L34 34.8Q45 35.4 45 40Q43.4 44.8 32 44.4Z",
      fill: "wood",
      w: 2,
    },
    { d: "M6.4 38.6L4.8 25.4L15.6 29.8L17.8 40.2Z", fill: "accent2", w: 2.4 },
    { d: "M20.6 39.6L23.8 27.6L33.6 36.6L30 41.4Z", fill: "accent2", w: 2.4 },
    { d: "M35.6 38.8L43.2 27.2L43.6 38Z", fill: "accent2", w: 2.4 },
    { d: "M13.2 12.8L22.6 10.6L19 20.6Z", fill: "accent2", w: 2.4 },
    { d: "M31.6 9.8Q40.6 9.2 38.8 17Q36.8 20.8 32.4 19.4", w: 3 },
    { d: "M8 19.4L4.6 15.8M25.8 20.8L26.6 15.4M27.4 6.8L28.2 3.4", tone: "sub", w: 1.8 },
  ]),
];

/* ---- The figures ---- */

/** The page the active ones are written on. */
export const ACTIVE = draw("risks-on-the-page", [
  { d: "M8.6 5.4L38.8 4.6L39.6 43L9.2 43.8Z", fill: "paper" },
  { d: "M19.6 14.2L33.6 13.8M19.8 24.6L33.8 24.2M20 35L29.8 34.8", tone: "sub", w: 2.4 },
  { d: ring(14.2, 14.4, 2.5, 2.5, -2.2, 0.3), fill: "danger", w: 1.9 },
  { d: ring(14.4, 24.8, 2.5, 2.5, -2, 0.3), fill: "warning", w: 1.9 },
  { d: ring(14.6, 35.2, 2.5, 2.5, -2.4, 0.3), fill: "info", w: 1.9 },
]);

/** The day it was due, crossed and gone by. */
export const OVERDUE = draw("day-gone-by", [
  { d: "M6.4 10.2L41.4 9.4L42 38.4L32.2 43.6L7 43Z", fill: "paper" },
  { d: "M6.4 10.2L41.4 9.4L41.6 18L6.6 18.6Z", fill: "danger" },
  { d: "M42 38.4L32.4 37.4L32.2 43.6", w: 2 },
  { d: "M15 5L15.2 12.8M33 4.6L33.2 12.4", w: 3.2 },
  { d: "M16.4 24.4L29.4 35.4M29.6 24L16.8 36", tone: "danger", w: 3.4 },
]);

/** Nobody sits here. */
export const NO_OWNER = draw("empty-chair", [
  { d: "M13.4 43.6L14.2 29.6M35.4 43.4L34.4 29.4M19.4 40L19.6 31M29.8 39.8L29.4 31", w: 2.8 },
  { d: "M14.2 26.4L12.8 5.6Q24 2.8 35.2 5L34 26.2Z", fill: "wood", w: 2.6 },
  { d: "M19.8 9.6L20.4 25.4M28.2 9.4L27.8 25.2", w: 1.8 },
  { d: "M9.4 26.2Q24 23.8 38.8 25.8L38.4 31.4Q24 33 9.8 31.8Z", fill: "wood", w: 2.6 },
]);

/** All of it together, on the scale. */
export const EXPOSURE = draw("weights-on-a-scale", [
  { d: "M14.6 20.4L16.2 11.2L23.4 11L24.6 20.2Z", fill: "danger", w: 2.4 },
  { d: "M25.4 20.2L26.6 13.6L32.8 13.4L34 20Z", fill: "warning", w: 2.4 },
  { d: "M19.6 10.8Q19.4 6.8 19.8 6.8M29.6 13.2L29.6 10", w: 3 },
  { d: "M6 21L42.2 20.4L38.6 26.2L9.8 26.6Z", fill: "paper", w: 2.4 },
  { d: "M10.2 43.8L15.4 29.6L32.8 29.2L38.2 43.4Z", fill: "accent2", w: 2.4 },
  { d: ring(24.2, 36.6, 4.8, 4.8, -2.2, 0.3), fill: "paper", w: 2 },
  { d: "M24.2 36.8L26.8 33.8", w: 2 },
]);

/** From raised to closed. */
export const TIME_TO_MITIGATE = draw("umbrella-and-hours", [
  { d: "M17.4 18.4L17.6 36.8Q18 41.4 21.8 40.8Q24.6 39.8 24.2 36.8", w: 2.8 },
  {
    d: "M3.4 20.2Q5 6.6 17.2 5.8Q29.4 6.4 31.4 19.8Q27.2 16.4 24 19.8Q20.6 16.4 17.4 19.8Q13.8 16.4 10.6 20Q7.2 16.8 3.4 20.2Z",
    fill: "accent2",
    w: 2.6,
  },
  { d: ring(34.4, 32.4, 10, 10, -2.2, 0.3), fill: "paper", w: 2.4 },
  { d: "M34.4 26.4L34.6 32.6L38.8 35", w: 2.4 },
  { d: `${dot(34.4, 32.5)}`, w: 3.2 },
]);
