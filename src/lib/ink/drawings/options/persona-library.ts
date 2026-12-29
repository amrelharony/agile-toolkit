import { disc, dot, ring } from "../../pen";
import {
  OPTION_PEN,
  OPTION_VIEWBOX,
  type InkDrawing,
  type InkStroke,
  type InkTone,
} from "../../types";
import { FLAG_PLANTED } from "@/lib/ink/drawings/options/signs";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* The portraits: made-up people, so no faces, and one paint for hair and clothes alike,
   which is nobody's own colouring. */

const HEAD = ring(24, 18.4, 9.6, 10.8, -2.2, 0.3);

const HAIR = [
  "M13.8 18.4Q12.6 5.8 24 5.4Q35.4 5.8 34.4 18.2Q31 11.8 24 12Q17.4 11.8 13.8 18.4Z",
  "M13.2 21Q9 16.4 12.8 12Q12.8 5.8 19 6Q23.6 1.8 28.8 5.6Q35.4 5.4 35.4 11.8Q39.2 16.4 35 21Q34.6 13.8 29 12.8Q24 15 19.4 12.8Q14 14 13.2 21Z",
  "M13.8 19Q11.4 5.4 24.6 5Q37 5.6 34.4 19Q33.6 12.8 20.6 11.2Q15.8 13.4 13.8 19Z",
];

const NECKLINE: InkStroke[] = [
  { d: "M16.6 32.4Q24 42 31.6 32.2", w: 2 },
  { d: "M18.4 31.6L24 39L15.4 41.4L13.8 33.4M29.8 31.4L24 39L32.8 41.2L34.4 33.2", w: 2 },
  { d: "M14.6 33Q24 48 33.6 32.8M20.6 39.6L20.2 45.6M27.8 39.4L28.2 45.4", w: 2 },
];

const GLASSES: InkStroke = {
  d: `${ring(19.8, 20, 3.1, 3, -2, 0.1)}${ring(28.4, 20, 3.1, 3, -2, 0.1)}M23 19.6Q24 18.8 25.2 19.6`,
  w: 1.7,
};

const drawn = new Map<string, InkDrawing>();

/** The portrait a persona keeps: the same one for the same seed, in the paint of its name. */
export function portraitOf(seed: number, paint: InkTone): InkDrawing {
  const hair = seed % HAIR.length;
  const neckline = Math.floor(seed / HAIR.length) % NECKLINE.length;
  const glasses = Math.floor(seed / (HAIR.length * NECKLINE.length)) % 3 === 0;
  const name = `persona-${hair}${neckline}${glasses ? "g" : ""}-${paint}`;
  const known = drawn.get(name);
  if (known) return known;
  const art = draw(name, [
    { d: "M3.4 48Q4.6 33.6 17.6 31.4L30.4 31.2Q43.4 33.4 44.8 48Z", fill: paint },
    { d: "M19.8 26L19.4 32.6Q24 37.4 28.8 32.4L28.4 26Z", fill: "paper", w: 2 },
    NECKLINE[neckline],
    { d: HEAD, fill: "paper" },
    ...(glasses ? [GLASSES] : []),
    { d: HAIR[hair], fill: paint },
  ]);
  drawn.set(name, art);
  return art;
}

/** One of each, for the drawings' own sheet. */
export const PORTRAITS = [0, 4, 8, 9, 13].map((i) => portraitOf(i, "accent2"));

/* What a persona's lists hold. */

const TANGLE = draw("tangle", [
  { d: ring(24.4, 23.4, 15.4, 14.4, -2.2, 0.3), fill: "danger", w: 2.4 },
  {
    d: "M3 41.6Q14.6 41.4 16.4 30.4Q17.6 16.4 27.4 15.4Q35.6 16.4 33.6 24.6Q30.4 32.4 22.2 29.8Q14.6 25.2 20.6 17.8M12.4 17Q22 24.6 25.6 37.2M37.8 17.6Q24.8 22.6 14.4 33.6",
    w: 2.4,
  },
]);

const EVERY_DAY = draw("every-day", [
  { d: "M10.6 24.6L33.4 24.2Q34.4 40 27.6 43.4L16.8 43.6Q9.8 40.2 10.6 24.6Z", fill: "accent2" },
  { d: "M33.6 28Q42.4 26.4 41 33.2Q39 38.8 31.8 38", w: 2.8 },
  { d: "M10.8 15.6Q14.4 5.6 24.6 6Q31.6 6.6 34.4 12.6", tone: "danger", w: 2.8 },
  { d: "M35.6 5.4L35.4 13.4L27.8 12.4", tone: "danger", w: 2.8 },
]);

/** By list. */
export const LIST_ART = { goals: FLAG_PLANTED, pains: TANGLE, behaviours: EVERY_DAY } as const;

/* Who the product is for. */

const FRONT = "M10.4 45Q11 30.6 24 30.2Q37.2 30.6 37.8 44.8Q24 46.2 10.4 45Z";

const IN_FRONT = draw("in-front", [
  { d: FRONT, fill: "accent2" },
  { d: ring(24, 19.6, 7.6, 8, -2.2, 0.3), fill: "paper" },
  {
    d: "M24 1.4L25.8 5L29.8 5.6L26.8 8.2L27.6 12L24 10L20.6 12.2L21.2 8.2L18.2 5.6L22.4 5Z",
    fill: "warning",
    w: 1.6,
  },
]);

const ALSO = draw("also-served", [
  { d: "M20.6 41.6Q21.6 27.4 32.6 27Q44.4 27.4 45.2 41.4Q33 42.6 20.6 41.6Z", fill: "paper" },
  { d: ring(32.8, 17.6, 6.6, 7, -2.2, 0.3), fill: "paper" },
  { d: "M2.6 44.6Q3.4 31 15.4 30.4Q27.4 31 28.2 44.4Q15.4 45.8 2.6 44.6Z", fill: "info" },
  { d: ring(15.4, 20.8, 6.9, 7.2, -2.2, 0.3), fill: "paper" },
]);

const NOT_FOR = draw("not-for", [
  { d: "M5.6 45Q6.4 30.8 19 30.4Q31.6 30.8 32.4 44.8Q19 46.2 5.6 45Z", fill: "sub" },
  { d: ring(19, 19.4, 7.6, 8.2, -2.2, 0.3), fill: "paper" },
  { d: disc(36, 15, 8.6), fill: "paper", tone: "danger", w: 3 },
  { d: "M30 21L42 9.2", tone: "danger", w: 3 },
]);

/** By tier. */
export const TIER_ART = { primary: IN_FRONT, secondary: ALSO, anti: NOT_FOR } as const;

/* How much is known. */

const CLOUD = draw("guess-cloud", [
  {
    d: "M12 34.6Q3.4 33.6 4.2 25.6Q5.6 18.8 12.8 19.4Q13.8 8.6 24.4 8.6Q33.6 9 35.2 17.6Q44 17.8 44 26.4Q43.4 34 35.2 34.6Z",
    fill: "info",
  },
  { d: `${dot(14.4, 40)}${dot(9.4, 44.2)}`, w: 3.4 },
  {
    d: `M20 18.8Q20.8 14.6 24.6 15Q28.6 15.8 27.4 19.8Q26 22.4 23.8 24.2${dot(23.8, 29.2)}`,
    w: 2.6,
  },
]);

const PAGE = "M10.4 5.6L36.8 4.8L38 42L11.4 42.8Z";

const ONE_NOTE = draw("one-note", [
  { d: PAGE, fill: "paper" },
  { d: "M16 13.4Q19.4 10 22.6 13Q26 16 31.6 12.4M16.2 21L31.6 20.6M16.4 28.4L26.6 28", w: 2 },
]);

const STACK = draw("stack-of-notes", [
  { d: "M6 36.2L38 34.8L42.6 41L11.4 43.6Z", fill: "accent2" },
  { d: "M5 28.4L37 26.8L43 33.4L11 35.8Z", fill: "paper" },
  { d: "M5.4 20.4L36.6 18.8L42.6 25.4L10.8 27.8Z", fill: "warning" },
  { d: "M7 5.4L34.6 4.4L40.8 16.4L11.6 19Z", fill: "paper" },
  { d: "M14 9.4L30.6 8.6M16.2 14L28 13.2", w: 2 },
]);

/** By evidence level. */
export const EVIDENCE_ART = { assumed: CLOUD, some: ONE_NOTE, researched: STACK } as const;
