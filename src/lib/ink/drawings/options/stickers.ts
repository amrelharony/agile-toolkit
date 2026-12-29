import { dot, ring, turn } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing } from "../../types";

/**
 * The reactions people leave: on a board's objects (lib/whiteboard/stamps) and in a
 * live room (lib/realtime/room-reactions). The emoji stays what is stored, sent and
 * exported; these are how it is drawn. `components/ink/sticker` shows them.
 */

const draw = (name: string, strokes: InkDrawing["strokes"]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
});

const FACE = ring(24, 24.2, 18.4, 18, -2.2, 0.3);

export const THUMBS_UP = draw("thumbs-up", [
  {
    d: "M15.4 23Q21.8 18.6 22 10.6Q22 4.4 26.2 4.6Q31.4 5.8 29.8 13.6L28.6 18.4L40.4 18.2Q44.2 19 43.8 22.2Q43.4 24.6 41.6 25.2Q44.4 26.6 43.6 29.4Q42.6 31.6 40.8 31.8Q43 33.4 41.8 36Q40.6 37.8 38.8 37.8Q39.4 41 36 41.6L23 41.4Q18.6 40.8 15.4 38.8Z",
    fill: "accent",
  },
  { d: "M4.4 21.4L14 20.8L14.8 42L5.2 42.6Z", fill: "accent2" },
  { d: "M41.6 25.2L34.8 25M40.8 31.8L34.4 31.6M38.8 37.8L33.8 37.6", w: 1.8 },
]);

export const HEART = draw("heart", [
  {
    d: "M24 43Q5.6 30.4 4.8 18.2Q5.2 7.6 14.8 6.8Q21.6 7 24.2 14.2Q27.4 6.8 34.6 7Q43.8 8 43.4 18.8Q42 30.6 24 43Z",
    fill: "danger",
  },
  { d: "M11 19Q11.2 13.6 15.8 12.6", tone: "paper", w: 2.6 },
]);

export const LAUGHING = draw("laughing", [
  { d: FACE, fill: "warning" },
  { d: "M12 21Q15.4 15.2 18.8 20.4M29.2 20.4Q32.6 15.2 36 20.8" },
  { d: "M12.2 25.6Q24 27.6 36 25.4Q34.8 37.4 24.2 37.6Q13.6 37.2 12.2 25.6Z", fill: "paper" },
  { d: "M7.4 22.8Q2.4 28.6 6.4 30.8Q10.6 29.4 7.4 22.8Z", fill: "info", w: 1.8 },
  { d: "M40.8 22.6Q45.6 28.4 41.6 30.8Q37.4 29.2 40.8 22.6Z", fill: "info", w: 1.8 },
]);

export const PARTY = draw("party", [
  { d: "M4.6 43.6L15 18.6Q26 21.2 30 33Z", fill: "plum" },
  { d: "M11.6 27Q19 29.6 21.8 36.4M7.8 36Q11.6 37.6 12.8 40.4", w: 1.8 },
  { d: "M24.6 17.8Q23.4 12.4 27.4 10.6Q31.2 8.4 29.4 4", tone: "accent", w: 2.4 },
  { d: "M32.2 26.6Q35.4 22 38.8 24.8Q42 26.8 45 23.6", tone: "danger", w: 2.4 },
  { d: "M30.4 19.4L38.6 10.8", tone: "success", w: 2.4 },
  { d: `${dot(20.4, 9.8)}${dot(42.4, 16.4)}${dot(39.6, 34)}`, tone: "warning", w: 4.4 },
  { d: dot(36.2, 4.8), tone: "info", w: 4.4 },
]);

export const THINKING = draw("thinking", [
  { d: FACE, fill: "moss" },
  { d: "M12.4 14.4Q15.8 11.4 19.4 13.4M28.6 15.4L36 16.2" },
  { d: `${dot(16.6, 20.6)}${dot(31.6, 21.2)}`, w: 4 },
  { d: "M21.6 30.4Q26.6 27.8 32.6 29" },
  {
    d: "M9.4 45.4Q5.8 38.6 10.6 35.8Q14.6 34.6 16.8 38.2L26.6 34.4Q30.8 34.4 28.8 38L21.4 41.2Q19.4 46 14 46.4Z",
    fill: "paper",
  },
]);

export const EYES = draw("eyes", [
  { d: ring(14, 24, 9.4, 14, -2.2, 0.3), fill: "paper" },
  { d: ring(34.4, 24, 9.4, 14, -1.8, 0.3), fill: "paper" },
  { d: ring(11.4, 27, 4.6, 6, -2, 0.3), fill: "info" },
  { d: ring(31.8, 27, 4.6, 6, -2.4, 0.3), fill: "info" },
  { d: `${dot(10.6, 28)}${dot(31, 28)}`, w: 4.6 },
]);

/** An upright hand, fingers together, thumb out to the left. */
const PALM =
  "M18 40Q14 35.4 9.6 28.4Q8 24.6 10.6 24Q13 24 15.6 27.6L15 11.6Q15.2 8.6 17.4 8.8Q19.6 9 19.8 11.6L20.2 8Q20.6 5.6 22.8 5.8Q25 6 25 8.6L25.2 10Q25.8 8 27.8 8.4Q29.8 8.8 29.6 11.4L29.4 14.4Q30.4 12.8 32 13.4Q33.6 14.2 33.4 16.6Q33 28 30.4 34.4Q28.4 38.6 27.4 41Z";
const PALM_LINES = "M19.8 11.6L20.2 21M25 10L24.8 21M29.4 14.4L28.8 22";

export const CLAPPING = draw("clapping", [
  { d: turn(PALM, 34, 14, 26), fill: "wood" },
  { d: turn(PALM, 10, 40, 30), fill: "wood" },
  { d: turn(PALM_LINES, 10, 40, 30), w: 1.6 },
  { d: "M7.4 10.6L4 6.6M14.4 7L13.4 2.4M41.4 9.6L45 6", w: 2.2 },
]);

export const WOW = draw("wow", [
  { d: FACE, fill: "accent3" },
  { d: "M11.8 14.2Q15 10.2 18.8 12.2M29.4 12Q33.2 10 36.4 14" },
  { d: `${dot(16, 20.4)}${dot(32.2, 20.4)}`, w: 4.6 },
  { d: ring(24.2, 32.2, 4.8, 5.8, -2, 0.3), fill: "paper" },
]);

/** The drawing of each emoji the site offers as a reaction. */
export const STICKERS: Record<string, InkDrawing | undefined> = {
  "👍": THUMBS_UP,
  "❤️": HEART,
  "😂": LAUGHING,
  "🎉": PARTY,
  "🤔": THINKING,
  "👀": EYES,
  "👏": CLAPPING,
  "😮": WOW,
};
