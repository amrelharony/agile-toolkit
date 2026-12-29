import { dot, ring } from "../../pen";
import {
  OPTION_PEN,
  OPTION_VIEWBOX,
  type InkDrawing,
  type InkStroke,
  type InkTone,
} from "../../types";

/** The Kano survey's five answers as faces, and its categories as the model's own curves. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const head = (fill: InkTone): InkStroke => ({ d: ring(24, 24.4, 18.6, 18.2, -2.2, 0.3), fill });

/** I like it: eyes shut with joy, a wide grin. */
export const FACE_LIKES = draw("face-likes", [
  head("success"),
  { d: "M12.6 20.4Q16 14.8 19.6 20M28.4 20Q32 14.6 35.6 20.2", w: 2.6 },
  { d: "M13 26.4Q24 28.8 35 26.2Q33.6 37.6 24 37.8Q14.6 37.6 13 26.4Z", fill: "paper" },
]);

/** I expect it: a calm nod. */
export const FACE_EXPECTS = draw("face-expects", [
  head("info"),
  { d: "M12.8 20.8Q16 24 19.6 21M28.6 21Q32 24 35.4 20.6", w: 2.6 },
  { d: "M17.4 31.4Q24 34.6 30.8 31.2" },
  { d: "M44.4 12.4Q46.6 17 46.2 21.6M3.6 12.6Q1.6 17 1.9 21.4", tone: "sub", w: 1.6 },
]);

/** I'm neutral: looks straight at you, says nothing. */
export const FACE_NEUTRAL = draw("face-neutral", [
  head("warning"),
  { d: `${dot(16.6, 20.8)}${dot(31, 20.6)}`, w: 4.6 },
  { d: "M16 32L32.4 31.6", w: 2.6 },
]);

/** I can live with it: a brow up, a crooked mouth. */
export const FACE_PUTS_UP = draw("face-puts-up", [
  head("wood"),
  { d: `${dot(18.2, 22.4)}${dot(32.6, 22.2)}`, w: 4.4 },
  { d: "M11.6 17.6L20 18.4M27 14.6Q31.4 10.8 36 14.4", w: 2.4 },
  { d: "M15.6 33.4Q20.6 29.8 24.4 32.4Q28.6 35.2 33 30.4", w: 2.6 },
]);

/** I dislike it: brows down, corners of the mouth too. */
export const FACE_DISLIKES = draw("face-dislikes", [
  head("danger"),
  { d: "M12 16.6L20 18.4M36.2 16.4L28.2 18.4", w: 2.4 },
  { d: `${dot(17, 23.4)}${dot(31.2, 23.2)}`, w: 4.4 },
  { d: "M15.4 35.4Q24 26.6 32.8 35.2", w: 2.8 },
]);

/**
 * The model's two axes: how much of it is there (left to right) against how the
 * customer feels (bottom to top). They cross where nobody feels anything.
 */
const AXES: InkStroke = { d: "M4 24.2L44.4 23.8M23.8 44.4L24.2 3.8", tone: "sub", w: 1.8 };

const curve = (name: string, line: string, area?: string, fill?: InkTone): InkDrawing =>
  draw(name, [AXES, { d: line, w: 3.6, cut: true, ...(area ? { fill, fillD: area } : {}) }]);

/** Must-be: bad when it's missing, and only ever just all right. */
export const CURVE_MUST_BE = curve(
  "curve-must-be",
  "M8 43.4Q11.4 26.2 43.6 26",
  "M8 43.4Q11.4 26.2 43.6 26L43.6 24L6.6 24.2Z",
  "danger"
);

/** Performance: the more of it, the better. */
export const CURVE_PERFORMANCE = curve(
  "curve-performance",
  "M6.6 41.4L41.4 6.4",
  "M6.6 41.4L41.4 6.4L41.6 24L6.4 24.2Z",
  "accent"
);

/** Attractive: nobody misses it, everybody is glad of it. */
export const CURVE_ATTRACTIVE = curve(
  "curve-attractive",
  "M4.6 22Q36.6 21.6 40.2 4.6",
  "M4.6 22Q36.6 21.6 40.2 4.6L41.6 24L4.4 24.2Z",
  "success"
);

/** Indifferent: there or not, it is all the same. */
export const CURVE_INDIFFERENT = curve(
  "curve-indifferent",
  "M4.6 25.2Q12 20.4 20 24.2Q28 28.2 35 23.6Q39.4 21.2 43.6 23"
);

/** Reverse: the more of it, the worse. */
export const CURVE_REVERSE = curve(
  "curve-reverse",
  "M6.6 6.8L41.4 41.4",
  "M6.6 6.8L41.4 41.4L41.6 24L6.4 24.2Z",
  "warning"
);

/** Questionable: the two answers can't both be so. */
export const CURVE_QUESTIONABLE = draw("curve-questionable", [
  AXES,
  { d: ring(24, 24, 13.4, 13.2, -2.2, 0.3), fill: "plum", tone: "ink" },
  { d: "M19.6 20.4Q19.8 16 24.2 16Q28.8 16.2 28.4 20Q28 22.8 25.4 24Q24.2 24.8 24.2 27", w: 2.8 },
  { d: dot(24, 31.4), w: 3.6 },
]);

/** Too few answers for a curve, or none. */
export const CURVE_NOT_YET = draw("curve-not-yet", [
  AXES,
  {
    d: "M6.4 39.4L11.6 34.8M16 31L20.8 26.8M27.4 21L32.2 16.8M36.6 13L41.4 8.8",
    tone: "sub",
    w: 2.6,
  },
]);
