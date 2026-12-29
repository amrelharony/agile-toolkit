import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What a score from 1 to 5 looks like, for each of the survey's three questions. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* Flow state: one person at work, and how many want something just now. */

const BUSY: InkStroke[] = [
  { d: "M8.4 44.6Q10.4 37 24 36.8Q37.6 37 39.8 44.4Z", fill: "plum", w: 2.6 },
  { d: ring(24, 26.6, 8.6, 9, -2.2, 0.3), fillD: disc(24, 26.6, 8.6), fill: "paper", w: 2.6 },
  { d: "M13.8 26.4Q13.4 14.4 24 14.2Q34.6 14.4 34.2 26.4", w: 2.8 },
  {
    d: "M12.4 23.6L15.8 23.4L16 31L12.6 31.2ZM32.2 23.4L35.6 23.6L35.4 31.2L32 31Z",
    fill: "plum",
    w: 2.2,
  },
];
const ASKS: InkStroke[] = [
  "M32.6 4.6L43.8 4.2L44.6 5.4L44.4 11.6L43.2 12.4L36.8 12.6L33 16L33.6 12.4L32 11.6L31.8 5.6Z",
  "M4.4 4.4L15.6 4.6L16.4 5.6L16.2 11.6L14.6 12.4L15.2 16L11.4 12.6L4.8 12.4L3.6 11.4L3.4 5.6Z",
  "M38.4 19L44.2 18.8L45 20L44.8 26L43.8 27L40.6 27.2L37.4 30.2L37.8 26.6L37.4 20.2Z",
  "M3.8 18.8L9.6 19L10.6 20.2L10.2 26.6L10.6 30.2L7.4 27.2L4.2 27L3.2 26L3 20Z",
].map((d) => ({ d, fill: "warning", w: 2 }));

const looks = (eyes: InkStroke, mouth: string): InkStroke[] => [eyes, { d: mouth, w: 2 }];
const OPEN: InkStroke = { d: `${dot(20.8, 25.8)}${dot(27.2, 25.8)}`, w: 3 };
const SHUT: InkStroke = { d: "M18.8 25.6Q20.6 27.4 22.4 25.6M25.6 25.6Q27.4 27.4 29.2 25.6", w: 2 };

export const FLOW_ART: InkDrawing[] = [
  looks(OPEN, "M21.8 32.2Q24 29.4 26.4 32.2"),
  looks(OPEN, "M21.4 31.8Q24 30.4 26.8 31.2"),
  looks(OPEN, "M21.2 31.2L26.8 31"),
  looks(OPEN, "M20.8 30.4Q24 32.6 27.2 30.2"),
  looks(SHUT, "M20.4 29.8Q24 33.4 27.6 29.6"),
].map((face, i) => draw(`flow-${i + 1}`, [...BUSY, ...face, ...ASKS.slice(0, 4 - i)]));

/* Feedback loops: how a letter comes back, from a snail to a letter that flies. */

const letter = (x: number, y: number): InkStroke[] => [
  {
    d: `M${x} ${y + 0.4}L${x + 16} ${y}L${x + 16.2} ${y + 10.4}L${x + 0.2} ${y + 10.8}Z`,
    fill: "plum",
    w: 2.2,
  },
  { d: `M${x + 0.6} ${y + 1}L${x + 8.2} ${y + 6}L${x + 15.6} ${y + 0.6}`, w: 1.8 },
];

export const FEEDBACK_ART: InkDrawing[] = [
  draw("feedback-1", [
    { d: "M3.6 43.6L44.6 43.4", tone: "sub", w: 1.6 },
    {
      d: "M5 42.6Q8 38.6 14 37.8L31 37.4Q35 36.6 35.4 31.6Q36 27.6 39.4 27.6Q43 28 43 32.4Q42.6 41.8 33.4 42.6Z",
      fill: "paper",
      w: 2.4,
    },
    { d: "M38.2 27.8L36 22M41.4 28L43.6 22.4", w: 2 },
    { d: ring(20.6, 28.6, 10.6, 10.4, -2.2, 0.3), fillD: disc(20.6, 28.6, 10.6), fill: "wood" },
    { d: "M20.8 29.2Q24 27.4 24.8 30.6Q24.6 34 20.2 33.6Q14.8 32 15.6 27Q17.4 22.4 22.6 23", w: 2 },
    ...letter(12, 5.6),
  ]),
  draw("feedback-2", [
    { d: "M3.6 43.6L44.6 43.4", tone: "sub", w: 1.6 },
    { d: "M13.6 34L12.4 42M30.4 34L31.4 42", w: 4.6 },
    { d: ring(40, 30.4, 4.4, 4.2, -2.2, 0.3), fillD: disc(40, 30.4, 4.4), fill: "paper", w: 2.4 },
    { d: "M6.4 35.4Q7.6 17.8 21.6 17.6Q35.6 17.8 36.4 35.2Z", fill: "moss" },
    { d: "M15 34.6Q15 25.4 19.4 18.6M28.4 34.6Q28.4 25.4 24 18.6", w: 2 },
    { d: dot(41, 29.6), w: 2.4 },
    ...letter(13.2, 6.4),
  ]),
  draw("feedback-3", [
    { d: ring(11.8, 34.8, 8, 8, -2.2, 0.3), w: 2.6 },
    { d: ring(36.4, 34.8, 8, 8, -2.2, 0.3), w: 2.6 },
    { d: "M12 34.8L18.8 23.4L32.4 23.2L24 34.8L12 34.8M24 34.8L17.6 19", w: 2.6 },
    { d: "M36.4 34.8L31.4 17.4L36.8 16.8", w: 2.6 },
    { d: "M13.6 18.8L21.6 18.4", w: 3.4 },
    ...letter(27, 4.4),
  ]),
  draw("feedback-4", [
    {
      d: "M4.6 31.4Q11.4 30.6 17.6 23.4Q25 16 33.6 17.8Q38.2 19.4 37 24.4Q33 34.6 20.6 34.8Q10.8 35 4.6 31.4Z",
      fill: "info",
    },
    { d: "M19.2 27.6Q12.4 14.6 17 4.6Q28 10.4 28.6 26Z", fill: "info" },
    { d: dot(32.8, 21.8), w: 3 },
    { d: "M37.4 21.6L42.6 23.8L36.8 25.6Z", fill: "warning", w: 2 },
    ...letter(28.4, 28.6),
  ]),
  draw("feedback-5", [
    { d: "M4.8 21.6L44 5L31.8 39.8L22 28.6Z", fill: "plum" },
    { d: "M44 5L22 28.6L21.6 40.6L27 34.4", w: 2.4 },
    { d: "M4.6 32.4L13.6 29.6M6.4 42.4L15.2 38.2", tone: "sub", w: 2 },
  ]),
];

/* Cognitive load: as many books on the head as the score. */

const BOOKS: InkStroke[] = [
  { d: "M12.2 24.6L36 24.2L36.2 29L12.4 29.4Z", fill: "plum", w: 1.9 },
  { d: "M10.6 19.4L33.6 19L33.8 23.8L10.8 24.2Z", fill: "paper", w: 1.9 },
  { d: "M14 14.2L37.2 13.8L37.4 18.6L14.2 19Z", fill: "plum", w: 1.9 },
  { d: "M9.8 9L32.4 8.6L32.6 13.4L10 13.8Z", fill: "paper", w: 1.9 },
  { d: "M14.6 3.8L38.4 3.4L38.6 8.2L14.8 8.6Z", fill: "plum", w: 1.9 },
];
const UNDER: InkStroke = {
  d: ring(24, 37, 8, 7.8, -2.2, 0.3),
  fillD: disc(24, 37, 8),
  fill: "paper",
  w: 2.6,
};
const EYES: InkStroke = { d: `${dot(21, 36)}${dot(27, 36)}`, w: 3 };
const STRAIN: InkStroke = { d: "M19.2 34.8L22 36.2L19.4 37.4M28.8 34.8L26 36.2L28.6 37.4", w: 1.8 };
const SWEAT: InkStroke = {
  d: "M36.4 33.6Q39.6 37.6 36.6 39.2Q33.6 37.8 36.4 33.6Z",
  fill: "info",
  w: 1.8,
};

export const LOAD_ART: InkDrawing[] = [
  [EYES, { d: "M20.8 39.6Q24 42.6 27.2 39.4", w: 2 }],
  [EYES, { d: "M21.2 40Q24 41.6 26.8 39.8", w: 2 }],
  [EYES, { d: "M21.4 40.6L26.6 40.4", w: 2 }],
  [EYES, { d: "M21 41.4Q24 38.8 27 41.2", w: 2 }, SWEAT],
  [STRAIN, { d: "M20.4 41.4L22.2 40L24 41.4L25.8 40L27.6 41.4", w: 1.8 }, SWEAT],
].map((face, i) =>
  draw(`load-${i + 1}`, [UNDER, ...(face as InkStroke[]), ...BOOKS.slice(0, i + 1)])
);

/** Stands at the end of a scale where it is good to be. */
export const SUN = draw("good-end", [
  {
    d: "M24 4L24 10M24 38L24 44M4 24L10 24M38 24L44 24M9.8 9.8L14 14M34 34L38.2 38.2M38.2 9.8L34 14M14 34L9.8 38.2",
    w: 3.4,
  },
  { d: ring(24, 24, 8.6, 8.6, -2.2, 0.3), fillD: disc(24, 24, 8.6), fill: "warning", w: 3 },
]);
