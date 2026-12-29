import { disc, dot, ring } from "../../pen";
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

/** What a flag is for, in the colour its cloth is dyed. */
const DYE = {
  rollout: "success",
  experiment: "plum",
  kill_switch: "danger",
  permission: "info",
} as const satisfies Record<string, InkTone>;
type Purpose = keyof typeof DYE;

const dyed = (name: string, strokes: (dye: InkTone) => InkStroke[]): Record<Purpose, InkDrawing> =>
  Object.fromEntries(
    Object.entries(DYE).map(([purpose, dye]) => [purpose, draw(`${name}-${purpose}`, strokes(dye))])
  ) as Record<Purpose, InkDrawing>;

const POLE: InkStroke[] = [
  { d: "M4 44.2Q10 42.4 16.4 44.2", w: 2.4 },
  { d: "M10 43.4Q9.6 22 10 5.6", w: 3 },
  { d: dot(9.8, 5), w: 5 },
];
/** The switch on the cloth, pushed to on. */
const ON: InkStroke[] = [
  {
    d: "M19.4 10.8L29.2 11.6Q33 12.2 32.8 15.6Q32.4 19.2 28.8 19L19 18.2Q15.4 17.6 15.6 14.2Q16 10.8 19.4 10.8Z",
    fill: "ink",
    w: 1.6,
  },
  { d: disc(28.8, 15.3, 2.7), fill: "paper", tone: "paper", w: 1 },
];
const tornOut = (cx: number, cy: number, rx: number, ry: number): InkStroke => ({
  d: ring(cx, cy, rx, ry, -2, 0.2),
  fill: "paper",
  w: 1.6,
});

const flying = (dye: InkTone): InkStroke[] => [
  ...POLE,
  {
    d: "M10.4 7.4Q19 3.6 27.6 7.2Q36 10.6 44.6 7L40 16.6L44.6 26.2Q36 29.8 27.6 26.2Q19 22.6 10.4 26.2Z",
    fill: dye,
  },
  ...ON,
];
const frayed = (dye: InkTone): InkStroke[] => [
  ...POLE,
  {
    d: "M10.4 7.4Q19 3.6 27.6 7.2Q33.4 9.6 40.6 8L36.6 12.8L43 16.2L36.8 18.4L40.4 24.6L33.4 23L31.6 28.2L27.2 23.2L23.4 25.4Q16.4 23.4 10.4 26.2Z",
    fill: dye,
  },
  { d: "M43.6 16.6L45 18.4M31.2 29L30.2 31.4", w: 1.4 },
  ...ON,
  tornOut(14.6, 21.8, 1.9, 1.5),
];
const hanging = (dye: InkTone): InkStroke[] => [
  ...POLE,
  {
    d: "M10.4 7.4Q17.6 9 20.4 14.4Q23.8 21.4 23.2 28L25 35.4L20.6 33.6L17.8 37.2L14.8 33.4L10.2 35.6Z",
    fill: dye,
  },
  { d: "M13.6 10.6Q18.6 19 17.6 32.4M12.4 17Q14.4 23.4 13.8 30", w: 1.6 },
];
const hangingFrayed = (dye: InkTone): InkStroke[] => [
  ...POLE,
  {
    d: "M10.4 7.4Q17.6 9 20.4 14.4L18.8 18L22.6 21.4Q23.6 25 23.2 28L21 29.4L25.2 33.6L20.8 32.4L20.4 38.4L17.4 33L14.6 37.6L13 32.4L10.2 34.2Z",
    fill: dye,
  },
  { d: "M13.6 10.6Q17.8 17 17.4 26", w: 1.6 },
  { d: "M25.6 34L27.6 36M20.4 39L21 41.6M14.4 38.2L13.8 40.6", w: 1.3 },
  tornOut(14.6, 24.2, 1.6, 2.2),
];
const folded = (dye: InkTone): InkStroke[] => [
  ...POLE,
  { d: "M9.8 10.6Q14.4 12.4 13.2 17.4Q12 21.4 10.2 22", w: 1.4, tone: "sub" },
  {
    d: "M21 31.4Q32 30 43.4 31.2L44 44.4Q32 45 20.8 44.6Q17 41.6 20.4 38Q17.2 34.6 21 31.4Z",
    fill: dye,
  },
  { d: "M20.4 38L43.6 37.8", w: 1.8 },
  { d: "M43.4 34.6L26.4 34.8M43.8 41.2L26 41.4", w: 1.4 },
];

/** On, off, and the same past its time; retired, it is folded at the foot of its pole. */
export const FLYING = dyed("flag-flying", flying);
export const FRAYED = dyed("flag-frayed", frayed);
export const HANGING = dyed("flag-hanging", hanging);
export const HANGING_FRAYED = dyed("flag-hanging-frayed", hangingFrayed);
export const FOLDED = dyed("flag-folded", folded);

/** What a flag can be for. */
export const PURPOSE: Record<Purpose, InkDrawing> = {
  rollout: draw("purpose-rollout", [
    {
      d: "M4.6 43.6L4.6 36L14.4 35.8L14.6 28L24.2 27.8L24.4 19.8L34 19.6L34.2 11.4L43.6 11.2L43.4 43.4Z",
      fill: DYE.rollout,
    },
    { d: "M14.4 36L14.4 43.2M24.2 28L24.2 43.2M34 19.8L34 43.2", w: 1.6 },
    { d: "M5.4 25.4Q14 20.6 23.6 8M15.6 7.4L24.2 7L25.6 15.4", w: 2.6 },
  ]),
  experiment: draw("purpose-experiment", [
    {
      d: "M20.4 6L20.6 18L8.8 37.4Q6.6 43.8 12.6 44L35.4 44Q41.4 43.8 39.2 37.4L27.4 18L27.6 6",
      fill: "paper",
      fillD:
        "M20.4 6L20.6 18L8.8 37.4Q6.6 43.8 12.6 44L35.4 44Q41.4 43.8 39.2 37.4L27.4 18L27.6 6Z",
    },
    {
      d: "M13.8 29.6Q19 27.2 24 29.4Q29 31.6 34.2 29.4",
      fill: DYE.experiment,
      fillD:
        "M13.8 29.6Q19 27.2 24 29.4Q29 31.6 34.2 29.4L39.2 37.4Q41.4 43.8 35.4 44L12.6 44Q6.6 43.8 8.8 37.4Z",
      w: 1.8,
    },
    { d: "M17.6 5.4L30.4 5.2", w: 3.4 },
    { d: ring(19.4, 36.8, 2.8), fill: "paper", w: 1.8 },
    { d: ring(28.6, 38.6, 2), fill: "paper", w: 1.8 },
    { d: ring(36, 13.4, 2.4), w: 1.8 },
    { d: ring(41.4, 7.6, 1.6), w: 1.6 },
  ]),
  kill_switch: draw("purpose-kill-switch", [
    { d: "M24 30Q27 20.4 32.6 12.4", w: 5 },
    { d: ring(34.2, 9.2, 5.6), fill: DYE.kill_switch },
    { d: "M6.4 29.6Q24 28.4 41.6 29.6L41.2 43.8Q24 44.8 6.8 43.8Z", fill: "wood" },
    { d: "M15.4 30.6Q24 32.4 32.6 30.6", w: 3.6 },
    { d: "M13.6 35.4L13.6 40.6", w: 2.6 },
    { d: ring(33.8, 38, 2.8), w: 2.2 },
    { d: "M12 21.4Q8.4 14.6 14 8.6M10 9.4L14.6 8L15.8 12.8", w: 2 },
  ]),
  permission: draw("purpose-permission", [
    { d: "M22.2 21.6L40 39.6M33.4 32.8L38.4 28.2M38.2 37.6L42.4 33.8", w: 4.6 },
    { d: ring(15.4, 15.2, 10.4), fill: DYE.permission },
    { d: ring(12.6, 12.4, 3.2), fill: "paper", w: 2 },
    { d: "M11 14.8Q8.4 22 9.6 28.8", w: 1.6 },
    { d: "M4.6 31.4L9.8 27.6L15.4 30.6L15.6 43.6L4.8 44Z", fill: "paper", w: 1.8 },
    { d: "M7.6 35.4L12.6 35.2M7.6 39.2L12.4 39", w: 1.6 },
  ]),
};

/** The four figures, whatever the flags are for. */
export const LIVE = draw("flag-live", flying("accent"));
export const STALE = draw("flag-stale", frayed("warning"));
export const TAKEN_DOWN = draw("flag-taken-down", [
  ...folded("wood"),
  { d: ring(34, 15.4, 9), fill: "success" },
  { d: "M29.6 15.6L32.8 19.2L38.8 11.8", w: 2.8 },
]);
/** Past the day it should have gone: the leaf of that day, crossed out. */
export const DAY_CROSSED = draw("flag-day-crossed", [
  { d: "M6.4 9.4L41.4 8.4L42.4 42.6L7 43.6Z", fill: "paper" },
  { d: "M6.4 9.4L41.4 8.4L41.8 18.2L6.8 18.8Z", fill: "danger" },
  { d: "M15 4.6L15.2 12.4M32.8 4.2L33 12", w: 2.8 },
  { d: "M16 24.2Q23.6 30.4 32.6 38.4M32.4 23.4Q24.6 31 16.4 38.6", w: 3.4 },
]);
