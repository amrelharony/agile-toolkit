import { disc, dot, ring } from "../../pen";
import { r1 } from "../../rng";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import type { ControlStatus } from "@/lib/stores/workspace-types";

/**
 * The auditor's marks: a stamp for each status, a seal for a finished framework,
 * evidence, and what the figures at the top count.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const TOP = -Math.PI / 2;
const point = (r: number, a: number) => `${r1(24 + Math.cos(a) * r)} ${r1(24 + Math.sin(a) * r)}`;
const arc = (r: number, from: number, to: number) =>
  `M${point(r, from)}A${r} ${r} 0 0 1 ${point(r, to)}`;
/** `n` dashes of a circle, from one angle to another. */
const dashes = (r: number, n: number, from = TOP, to = TOP + Math.PI * 2) => {
  const step = (to - from) / n;
  return Array.from({ length: n }, (_, i) =>
    arc(r, from + step * (i + 0.2), from + step * (i + 0.8))
  ).join("");
};

/** The same, round another centre. */
function dashesAt(cx: number, cy: number, r: number, n: number): string {
  const at = (a: number) => `${r1(cx + Math.cos(a) * r)} ${r1(cy + Math.sin(a) * r)}`;
  const step = (Math.PI * 2) / n;
  return Array.from({ length: n }, (_, i) => {
    const a = TOP + step * i;
    return `M${at(a + step * 0.2)}A${r} ${r} 0 0 1 ${at(a + step * 0.8)}`;
  }).join("");
}

export const STATUS_STAMP: Record<ControlStatus, InkDrawing> = {
  not_started: draw("stamp-not-started", [{ d: dashes(17, 9), tone: "sub", w: 2.4 }]),
  in_progress: draw("stamp-in-progress", [
    { d: "M24 7.2L24.2 40.8", fillD: `${arc(17, TOP, TOP + Math.PI)}Z`, fill: "info", w: 2 },
    { d: arc(17, TOP, TOP + Math.PI), w: 3 },
    { d: dashes(17, 5, TOP + Math.PI, TOP + Math.PI * 2), tone: "sub", w: 2.4 },
  ]),
  implemented: draw("stamp-implemented", [
    { d: ring(24, 24, 17.4, 17, -2.2, 0.3), fillD: disc(24, 24, 17), fill: "success", w: 3 },
    { d: "M15.4 24.8Q18.8 27.6 21.4 32Q26 22.6 33.4 16.2", w: 3.8 },
  ]),
  verified: draw("stamp-verified", [
    { d: ring(24, 24, 20.4, 20, -2.2, 0.3), fillD: disc(24, 24, 20), fill: "success", w: 2.8 },
    { d: ring(24, 24, 15.2, 15, 1.1, 0.3), fillD: disc(24, 24, 15), fill: "paper", w: 1.8 },
    {
      d: "M24 12.6L27.4 19.8L35 20.6L29.4 26L31 33.8L24 30L17.2 33.8L18.8 26L13.2 20.8L20.8 19.8Z",
      fill: "success",
      w: 2,
    },
  ]),
};

const PETALS = 12;
const rosette = Array.from({ length: PETALS }, (_, i) => {
  const step = (Math.PI * 2) / PETALS;
  const [x, y] = [
    (r: number, a: number) => r1(24 + Math.cos(a) * r),
    (r: number, a: number) => r1(18.6 + Math.sin(a) * r),
  ];
  const a = TOP + step * i;
  const start = i === 0 ? `M${x(13, a)} ${y(13, a)}` : "";
  return `${start}Q${x(18.4, a + step / 2)} ${y(18.4, a + step / 2)} ${x(13, a + step)} ${y(13, a + step)}`;
}).join("");

/** Every control of the framework is in place. */
export const SEAL = draw("seal", [
  { d: "M16.4 28.6L10.4 44.4L17.4 41.6L21 46.2L25 32.4Z", fill: "accent" },
  { d: "M31.8 28.6L37.8 44.2L30.8 41.6L27.2 46.2L23.2 32.4Z", fill: "accent" },
  { d: `${rosette}Z`, fill: "success", w: 2.4 },
  { d: ring(24, 18.6, 9.4, 9.2, -2.2, 0.3), fill: "paper", w: 1.8 },
  { d: "M19.4 19Q21.6 20.6 23 23Q25.4 17.8 29.2 14.8", w: 2.8 },
]);

/** The place where the seal will go. */
export const SEAL_PLACE = draw("seal-place", [{ d: dashes(15, 10), tone: "sub", w: 2 }]);

export const PAPER_CLIP = draw("paper-clip", [
  {
    d: "M31.4 15.4L31.6 32.6Q31.4 42.8 23.8 43Q16 42.8 15.8 33L15.6 12.8Q16 5 21.8 5Q27.4 5.2 27.6 12.6L27.8 31.6Q27.6 36.6 23.8 36.8Q20 36.6 19.8 31.8L19.6 16.4",
    w: 2.6,
  },
]);

/** Evidence that should be here, and isn't. */
export const MISSING_SHEET = draw("missing-sheet", [
  {
    d: "M11 10.4L11 6L15.4 5.8M20.4 5.8L26.4 5.6M30 5.8L38 13.6M38 18.4L38 24.2M38 29.2L38 35M38 39.6L38 43.6L33.8 43.8M28.8 43.8L22.8 44M17.6 44L11.2 43.8L11 39.6M11 34.6L11 28.6M11 23.6L11 17",
    w: 2.6,
  },
  { d: "M29.8 6.2L29.8 13.8L37.4 13.8", w: 2 },
]);

/* The figures. Where none is left to count, the picture says that instead. */

const LINES: InkStroke = { d: "M18.6 14.6L31.4 14.2M18.6 21.6L30 21.4", w: 2 };

/** The controls: sheets from the binder their cards are kept in. */
export const CONTROL_SHEETS = draw("control-sheets", [
  { d: "M15.2 4.6L43 4L44 36.6L38 37", fill: "accent", w: 2.4 },
  { d: "M5 9.6L36.8 9L37.8 43.2L5.8 43.8Z", fill: "paper", w: 2.6 },
  { d: `${dot(11.4, 18.4)}${dot(11.6, 34.6)}`, w: 4.4 },
  { d: "M18.4 18L31.6 17.6M18.6 26.2L32 25.8M18.8 34.4L27.6 34.2", w: 2 },
]);

const SHEET: InkStroke = {
  d: "M8.6 5.4L30.4 5L38 12.6L38.6 41.4L9.4 42Z",
  fill: "paper",
  w: 2.6,
};

/** A verified control with something to show for it, and the place for its stamp. */
export const PROVEN = [
  draw("proven-none", [SHEET, LINES, { d: dashesAt(34, 34, 8.6, 8), tone: "sub", w: 2 }]),
  draw("proven", [
    SHEET,
    LINES,
    { d: ring(34, 34, 10, 9.8, -2.2, 0.3), fillD: disc(34, 34, 10), fill: "success", w: 2.6 },
    { d: "M29 34.4Q31.4 36 32.8 38.6Q35.2 33 39.4 30", w: 3 },
  ]),
] as const;

const COURSES: InkStroke[] = [
  { d: "M4.2 19.4L44 19.2M4.2 30.6L44 30.4", w: 2.2 },
  {
    d: "M10.6 19.4L10.8 30.4M24.2 19.4L24 30.4M37.4 19.4L37.4 30.4M17 30.6L17.2 41.6M31.2 30.6L31 41.4",
    w: 2.2,
  },
];
/** A wall: not begun, whole, or with a brick missing where a control isn't in place yet. */
export const WALL = {
  none: draw("no-wall", [
    {
      d: "M9.6 8.2L4 8.4L4 13.6M4 19L4.2 25.2M4.2 30.6L4.2 36.6M4.2 41.8L9.8 41.8M15.4 41.7L21.2 41.7M27 41.6L32.8 41.5M38.6 41.4L44.2 41.4L44.2 36M44.2 30.6L44.2 24.6M44 19L44 13.2M44 8L38.4 8M32.8 8L27 8.1M21.2 8.1L15.4 8.2",
      tone: "sub",
      w: 2.4,
    },
  ]),
  whole: draw("no-gap", [
    { d: "M4 8.4L44 8L44.2 41.4L4.2 41.8Z", fill: "wood", w: 2.8 },
    ...COURSES,
    { d: "M17.2 8.4L17 19.2M31 8.2L31.2 19.2", w: 2.2 },
  ]),
  gap: draw("gap", [
    {
      d: "M4 8.4L16.8 8.2L17 19.2L31 19.2L31.2 8L44 8L44.2 41.4L4.2 41.8Z",
      fill: "wood",
      w: 2.8,
    },
    ...COURSES,
    { d: "M19.8 8.2L22.8 8.2M25.6 8.2L28.6 8.2", tone: "sub", w: 2.2 },
  ]),
};

/** Evidence, held together. */
export const EVIDENCE = draw("evidence", [
  { d: "M16 9.6L41.8 9L42.8 39.8L37 40.2", fill: "accent", w: 2.4 },
  { d: "M7.6 13.4L36 12.8L37 43.4L8.4 44Z", fill: "paper", w: 2.6 },
  { d: "M21 23.6L30.4 23.4M14 30.2L30.6 29.8M14.2 36.8L25.4 36.6", w: 2 },
  {
    d: "M18.8 10.4L19 21.4Q18.8 26.4 15.4 26.4Q12 26.2 12 21.6L11.8 9.6Q12.2 4 16.4 4Q21.4 4.2 21.6 9.6L21.8 17",
    w: 2.4,
  },
]);
