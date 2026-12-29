import { dot, ring } from "../../pen";
import {
  OPTION_PEN,
  OPTION_VIEWBOX,
  type InkDrawing,
  type InkStroke,
  type InkTone,
} from "../../types";

/**
 * Volume 2's opening scene, a figure at a time: the meeting assistant with its
 * page, and the people round the table, who heard two different things. Every
 * figure is cut off at the table's edge, y 45.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** The assistant, holding up a page that says Friday. */
export const ASSISTANT = draw("standup-assistant", [
  { d: "M12 8.8L11.8 4.8", w: 2.2 },
  { d: dot(11.8, 3.8), tone: "accent", w: 3.6 },
  {
    d: "M6.4 9.4L17.6 9Q20.4 9 20.4 11.8L20.4 19.4Q20.4 22 17.8 22L6.4 22.2Q3.8 22.2 3.8 19.6L3.6 12.2Q3.6 9.4 6.4 9.4Z",
    fill: "accent",
  },
  { d: `${dot(9, 14.6)}${dot(15.4, 14.4)}`, w: 3 },
  { d: "M9 18.4L15.4 18.2", w: 1.8 },
  { d: "M7.4 25.6L17.4 25.4L19.4 44.8L5.4 45Z", fill: "paper" },
  { d: "M10 31.8L15 31.6", tone: "accent", w: 2.4 },
  { d: "M17.8 28.4Q21.4 28.4 24.8 25.2", w: 2.6 },
  { d: "M23.8 6.4L44 5.6L45 32.4L24.8 33.2Z", fill: "paper" },
  { d: "M23.8 6.4L44 5.6L44.2 12.2L24 12.8Z", fill: "danger", w: 2.2 },
  {
    d: "M29.4 27.4L29.2 17.8L34 17.6M29.4 22.4L33 22.2M36.4 27.2L36.4 21.4Q37 21.2 38 21.4M41 27L40.8 21.2",
    w: 2,
  },
  { d: dot(40.7, 17.8), w: 2.2 },
]);

const body = (fill: InkTone): InkStroke => ({
  d: "M7.6 45Q8 34.4 21.4 34.2Q34.6 34.4 35.2 44.8",
  fillD: "M7.6 45Q8 34.4 21.4 34.2Q34.6 34.4 35.2 44.8Z",
  fill,
});
const face = (): InkStroke => ({ d: ring(21.4, 23.6, 9, 9.4, -2, 0.25), fill: "paper" });
/** Marks either side of a head that is nodding. */
const NOD: InkStroke = {
  d: "M7.8 19.4Q5.8 23.6 7.8 27.6M35 19.2Q37 23.4 35 27.4",
  tone: "sub",
  w: 2,
};
const SMILE: InkStroke = { d: "M17.6 27.2Q21.4 30.4 25.2 27", w: 2 };
const SHUT_EYES: InkStroke = { d: "M16 23.2Q17.8 21.2 19.6 23M23.4 23Q25.2 21 27 22.8", w: 2 };
/** A balloon with a question mark in it. */
const ASKS: InkStroke[] = [
  {
    d: "M29.4 3.6L41.6 3.4Q44.8 3.6 44.8 6.8L44.6 15.4Q44.6 18.6 41.4 18.6L36.4 18.8L31.6 23.2L31.8 18.8Q26.8 18.6 26.8 15.4L26.6 6.6Q26.6 3.8 29.4 3.6Z",
    fill: "paper",
    w: 2.2,
  },
  { d: "M33 8.6Q33.4 6.2 35.8 6.4Q38.4 6.8 37.8 9.2Q37.2 10.8 35.6 12", w: 2 },
  { d: dot(35.5, 15.2), w: 2.4 },
];
const UNSURE: InkStroke[] = [
  { d: `${dot(18, 23.8)}${dot(24.4, 23.6)}`, w: 2.8 },
  { d: "M18.6 28.4L23.8 27.8", w: 1.8 },
];

/** Two who heard "agreed". */
export const NODS = [
  draw("standup-nods-1", [
    body("accent2"),
    face(),
    {
      d: "M12.6 21.6Q13 13.4 21.6 13.4Q30 13.4 30.4 21.2Q25.6 20.4 23.4 17.2Q19 21 12.6 21.6Z",
      fill: "ink",
      w: 1.6,
    },
    SHUT_EYES,
    SMILE,
    NOD,
  ]),
  draw("standup-nods-2", [
    body("moss"),
    { d: ring(21.4, 11.2, 4.2, 3.8, -1.6, 0.25), fill: "wood" },
    face(),
    {
      d: "M12.6 22.4Q12.8 14 21.4 13.8Q30 14 30.2 22Q26.4 17.6 21.4 17.6Q16.2 17.8 12.6 22.4Z",
      fill: "wood",
      w: 2,
    },
    SHUT_EYES,
    SMILE,
    NOD,
  ]),
];

/** Two who heard a suggestion. */
export const ASK = [
  draw("standup-asks-1", [
    body("accent3"),
    {
      d: "M12 23.4Q9.4 34.4 13.2 38.2L29.6 38Q33.4 34 30.8 23Q30 12.6 21.4 12.6Q12.8 12.8 12 23.4Z",
      fill: "wood",
    },
    face(),
    { d: "M13 21.8Q15.4 15.2 21 15Q26 16.6 29.8 21.4", w: 2 },
    ...UNSURE,
    ...ASKS,
  ]),
  draw("standup-asks-2", [
    body("wood"),
    face(),
    {
      d: "M12.6 20.6Q14.4 13.4 21.6 13.6Q28.4 13.8 30.2 20.4L26 18.4L22.6 20L18.6 18.2Z",
      fill: "sub",
      w: 1.8,
    },
    ...UNSURE,
    ...ASKS,
  ]),
];
