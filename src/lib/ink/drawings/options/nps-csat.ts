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

/* A score of 1 to 5, in the lines of the page's own faces (MoodFace). */

const EYES: InkStroke = { d: `${dot(17.6, 20.8)}${dot(30.4, 20.6)}`, w: 3.8 };
const face = (level: number, fill: InkTone, strokes: InkStroke[]) =>
  draw(`score-${level}`, [{ d: ring(24, 24.4, 18.4, 18, -2.2, 0.34), fill, w: 2.8 }, ...strokes]);

/** By score, 1 to 5. */
export const SCORE_FACES: Record<number, InkDrawing> = {
  1: face(1, "danger", [
    EYES,
    { d: "M12.5 17.3L19 14.2M35.5 17L29 13.9", w: 2.8 },
    { d: "M15.8 34.6Q24 25.7 32.2 34.3", w: 2.8 },
  ]),
  2: face(2, "wood", [EYES, { d: "M16.8 33.1Q24 28.6 31.2 32.9", w: 2.8 }]),
  3: face(3, "warning", [EYES, { d: "M17 31.4Q24 32.2 31 31", w: 2.8 }]),
  4: face(4, "moss", [EYES, { d: "M16.1 28.8Q24 36.7 32.2 28.6", w: 2.8 }]),
  5: face(5, "success", [
    { d: "M13.9 21.8Q17.3 16.3 20.6 21.4M27.4 21.4Q30.7 16.1 34.1 21.6", w: 2.8 },
    {
      d: "M15.4 27.6Q24 28.6 32.9 27.4Q31.7 37.9 24 37.9Q16.6 37.7 15.4 27.6Z",
      fill: "paper",
      w: 2.6,
    },
  ]),
};

/** Would you tell a friend? */
const TELL_A_FRIEND = draw("tell-a-friend", [
  { d: "M2.4 44.8Q3 33.6 12.4 33.2Q21.8 33.6 22.4 44.6Q12.4 45.8 2.4 44.8Z", fill: "accent2" },
  { d: ring(12.4, 25.2, 5.8, 6.2, -2.2, 0.3), fill: "paper" },
  { d: "M27.4 44.8Q28 34.6 36.4 34.2Q45 34.6 45.6 44.6Q36.4 45.8 27.4 44.8Z", fill: "accent3" },
  { d: ring(36.4, 26.8, 5.4, 5.8, -2.2, 0.3), fill: "paper" },
  {
    d: "M10.4 2.6L40 2.2Q43.6 2.6 43.4 6L43 13.4Q42.6 16.4 39.4 16.4L22.4 16.8L17.4 21.4L17 16.8L10.6 17Q7.4 16.6 7.4 13.6L7.2 6Q7.4 2.8 10.4 2.6Z",
    fill: "paper",
  },
  {
    d: "M25.6 13.8Q19.6 9.8 21.6 7Q23.8 5 25.8 7.8Q28 4.8 30 6.8Q31.8 9.6 25.6 13.8Z",
    fill: "danger",
    w: 1.7,
  },
]);

/** How was it? Asked at the till. */
const RECEIPT_FACE = draw("receipt-face", [
  {
    d: "M9.4 4.4L38.4 3.6L39.2 42.4L34.4 38.8L29.6 43L24.6 39.2L19.8 43.2L14.8 39.6L10.2 43.4Z",
    fill: "paper",
  },
  { d: "M15 10.4L25 10.2M29.6 10L33.4 9.8M15.2 15.6L22.6 15.4M29.8 15.2L33.6 15", w: 2 },
  { d: ring(24.4, 27, 7.8, 7.6, -2.2, 0.3), fill: "warning", w: 2.2 },
  { d: `${dot(21.8, 25.2)}${dot(27.2, 25)}`, w: 2.6 },
  { d: "M20.8 28.8Q24.4 32.6 28.2 28.6", w: 2 },
]);

/** By survey. */
export const KIND_ART = { nps: TELL_A_FRIEND, csat: RECEIPT_FACE } as const;
