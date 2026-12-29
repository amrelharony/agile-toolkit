import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** The five games. */

/** A penny lying flat: its edge, then the front rim of its face. */
const flat = (x: number, y: number): InkStroke[] => [
  {
    d: `M${x - 7} ${y}Q${x - 6.6} ${y - 2.8} ${x} ${y - 2.8}Q${x + 6.6} ${y - 2.8} ${x + 7} ${y}L${x + 7} ${y + 3.6}Q${x + 6.6} ${y + 6.4} ${x} ${y + 6.4}Q${x - 6.6} ${y + 6.4} ${x - 7} ${y + 3.6}Z`,
    fill: "wood",
  },
  {
    d: `M${x - 7} ${y}Q${x - 6.6} ${y + 2.8} ${x} ${y + 2.8}Q${x + 6.6} ${y + 2.8} ${x + 7} ${y}`,
    w: 1.6,
  },
];

/** Pennies on their way from one pile to the next. */
export const PENNIES = draw("pennies", [
  ...flat(11.4, 37),
  ...flat(11, 32.6),
  ...flat(11.6, 28.2),
  ...flat(37, 37),
  { d: "M10.6 21.6Q10.6 15 15.4 12.2M33.2 13.4Q38.2 17.6 38 29.6", w: 1.8, tone: "sub" },
  { d: "M34.8 26.4L38 30.4L41.2 26.2", w: 1.8, tone: "sub" },
  { d: ring(24.4, 11.6, 7.6, 7.6, -2.2, 0.3), fill: "wood" },
  { d: ring(24.4, 11.6, 4.2, 4.2, -1, 0.2), w: 1.5 },
]);

/** A note going round the stations: two dots from each, in a corner of its own. */
export const DOT_NOTE = draw("dot-note", [
  { d: "M6.6 5.6L41.6 4.6Q42.4 24 44.4 40.4Q25 39 4.4 43.6Q6.4 24 6.6 5.6Z", fill: "warning" },
  { d: `${dot(12.8, 12)}${dot(19.4, 11.8)}`, w: 5, tone: "accent" },
  { d: `${dot(30, 11.4)}${dot(36.4, 11.2)}`, w: 5, tone: "accent3" },
  { d: `${dot(12, 36)}${dot(18.6, 35.2)}`, w: 5, tone: "danger" },
  { d: `${dot(31, 33.8)}${dot(37.4, 33.8)}`, w: 5, tone: "info" },
]);

/** A coin tossed over the board. */
export const COIN_BOARD = draw("coin-board", [
  { d: "M4 18.8L44 18.2L44.4 43L4.2 43.6Z", fill: "paper" },
  { d: "M17.4 19.4L17.2 42.6M30.8 19.2L31 42.4", tone: "sub", w: 1.6 },
  { d: "M7 29L14 28.8L14.2 34L7 34.2Z", fill: "info", w: 1.8 },
  { d: "M20.6 26.4L27.4 26L27.6 31.4L20.6 31.8Z", fill: "accent3", w: 1.8 },
  { d: "M20.8 34.8L27.6 34.4L27.6 39.6L20.8 40Z", fill: "info", w: 1.8 },
  { d: "M34.2 28L41 27.8L41.2 33.2L34.4 33.4Z", fill: "moss", w: 1.8 },
  { d: ring(24, 12.4, 8.6, 8.6, -2.2, 0.3), fill: "warning" },
  { d: ring(24, 10.4, 2.4, 2.5, -2, 0.3), w: 1.6 },
  { d: "M19 18Q20 14.4 24 14.4Q28 14.4 29 18", w: 1.6 },
  { d: "M11 15.6Q9.4 10.4 12.4 5.6M37 15.6Q38.6 10.4 35.6 5.6", tone: "sub", w: 1.6 },
]);

/** Dice in front of a wall that has begun to crack. */
export const DICE_DEBT = draw("dice-debt", [
  { d: "M4 4.6L44 4L44.4 32L4.2 32.6Z", fill: "danger" },
  {
    d: "M4.4 11.4L43.8 11M4.4 18.4L44 18M4.4 25.4L44 25M14 4.8L14 11M36 4.4L36 10.8M8.6 11.8L8.6 18M41 11.4L41 17.8M14 18.8L14 25",
    w: 1.5,
  },
  { d: "M26.4 4.6L23.2 9.8L28.4 13.4L24 18.6L28 22.8L26 27", w: 3.2 },
  { d: "M5.4 28.2L20.4 25.2L23.8 40.4L8.6 43.6Z", fill: "paper" },
  { d: `${dot(10.4, 31.8)}${dot(14.6, 34.4)}${dot(18.6, 37)}`, w: 3.4 },
  { d: "M27.6 27.4L42.6 29L41.2 43.8L26 42.4Z", fill: "paper" },
  { d: `${dot(31.6, 32)}${dot(38, 32.6)}${dot(30.8, 38.6)}${dot(37.2, 39.2)}`, w: 3.4 },
]);

/** Balls in the air, over the heads of the people passing them. */
export const BALL_PASS = draw("ball-pass", [
  { d: "M8.4 22.6Q9.6 8.2 21 8", tone: "sub", w: 1.7 },
  { d: "M27.6 8.6Q38 10 39.4 21.4M36 18.6L39.6 22L42.4 18", tone: "sub", w: 1.7 },
  { d: "M3.8 44.4Q4.4 37 10 36.8Q15.6 37 16.4 44.4Z", fill: "accent2" },
  { d: ring(10, 31.2, 4.6, 4.7, -2.2, 0.3), fill: "paper" },
  { d: "M31.6 44.4Q32.4 37 38 36.8Q43.6 37 44.2 44.4Z", fill: "accent3" },
  { d: ring(38, 31.2, 4.6, 4.7, -2, 0.3), fill: "paper" },
  { d: "M17 44.4Q17.8 35.2 24 35Q30.2 35.2 31 44.4Z", fill: "moss" },
  { d: ring(24, 28.6, 5, 5.1, -2.3, 0.3), fill: "paper" },
  { d: ring(24.2, 8.4, 4.6, 4.6, -2.2, 0.3), fill: "warning" },
  { d: ring(14.6, 21, 3.8, 3.8, -2.2, 0.3), fill: "warning" },
]);

/** Debt dice: what a team can spend a sprint's dice on. */

/** Sweeping up the loose bits. */
export const TIDY = draw("tidy", [
  { d: "M40.6 3.8L25.8 24.4", w: 3.6 },
  {
    d: "M20.4 21.4L30.4 28.4Q28 38.4 19.6 43.8Q11 41.8 4.4 34.4Q14.6 31.6 20.4 21.4Z",
    fill: "wood",
  },
  { d: "M18.2 25L28.6 32.2", w: 2.6 },
  { d: "M18.4 31.2Q15.6 35 11.6 37.4M23 34.4Q20.8 38.6 17 41", w: 1.6 },
  { d: "M33.4 36.6L40.8 35.4L41.8 41.2L34.2 42.4Z", fill: "danger", w: 1.8 },
  { d: `${dot(31, 32.6)}${dot(44, 31)}${dot(38.8, 30)}`, tone: "sub", w: 2.4 },
]);

/** A list of tests that ticks itself, over and over. */
export const AUTOMATE = draw("automate", [
  { d: "M5 4.8L31.4 4.2L32 38.6L5.4 39.2Z", fill: "paper" },
  {
    d: "M9 12L11.2 14.2L15 9.4M9.2 21.6L11.4 23.8L15.2 19M9.4 31.2L11.6 33.4L15.4 28.6",
    tone: "success",
    w: 2.6,
  },
  { d: "M18.6 12L27.4 11.6M18.8 21.6L25.6 21.4M19 31.2L22.4 31.2", tone: "sub", w: 1.8 },
  { d: ring(34.4, 33.6, 10, 10, -2.2, 0.3), fill: "success" },
  {
    d: "M39.4 32.2Q38.4 27.8 34 28Q29.2 28.6 29.2 33.8Q29.8 38.8 34.4 39Q37.6 38.8 39 36.4",
    w: 2.4,
  },
  { d: "M35.6 32.6L39.8 32.8L41 28.8", w: 2.2 },
]);

/** A running shoe leaving its trail. */
export const RUSH = draw("rush", [
  {
    d: "M10.8 16.6Q15 21.6 20.6 18L30.4 26.4Q36 30 41.4 30.2Q45 31 44.8 35.4L10 36.4Q7.8 26 10.8 16.6Z",
    fill: "danger",
  },
  { d: "M9.8 36.2L44.8 35.2Q45 40.4 41 40.8L13 41.6Q9.8 41.2 9.8 36.2Z", fill: "paper" },
  { d: "M23.8 20.6L20.6 25M27.4 23.8L24.2 28.2M31 26.8L28 31", w: 2 },
  { d: "M10 27.4Q14.6 29.6 15.6 36", w: 1.6 },
  { d: "M3.4 21.4L6.8 21.2M3 28.4L6 28.2M3.6 35.4L6.8 35.2", tone: "sub", w: 1.8 },
]);

/** A total the team counted up itself, written down. */
export const TYPED_TOTAL = draw("typed-total", [
  { d: "M5 13.6L33.4 13L33.8 42.4L5.4 43Z", fill: "paper" },
  { d: "M10.6 22.4L20.4 22.2M10.6 29L17 28.8", tone: "sub", w: 1.9 },
  { d: "M10.4 37L28.6 36.6", w: 2.4 },
  { d: "M38 4L44.4 8.4L28.8 30.6L20.8 34.4L22.2 26Z", fill: "warning" },
  { d: "M22.2 26L28.8 30.6L20.8 34.4Z", fill: "paper", w: 1.8 },
]);

/** A round of ball pass. */

export const PLAN = draw("plan", [
  { d: "M8 7.4L36.6 6.8L37 43.4L8.2 44Z", fill: "paper" },
  { d: "M15 4L15 10.4M22.4 3.8L22.4 10.2M29.8 3.6L29.8 10", w: 2.4 },
  { d: "M13.4 18L30.6 17.6M13.4 25L26 24.8M13.6 32L20.6 31.8", tone: "sub", w: 1.8 },
  { d: "M40.4 17L45 20.4L31.4 38.6L25.4 41L26.4 34.8Z", fill: "warning" },
]);

export const PLAY = draw("play", [
  { d: ring(24, 16, 11.4, 11.4, -2.2, 0.3), fill: "warning" },
  { d: "M17 13.6Q18.4 9.4 22.4 8.6", w: 1.8 },
  { d: "M13.4 32L14.4 38.4M24 33.4L24 43.6M34.6 32L33.6 38.4", w: 2.6 },
]);

export const IMPROVE = draw("improve", [
  { d: "M4.2 44L4 35.4L17.4 35L17.2 26.8L30.6 26.4L30.4 18.2L44 17.8L44.2 43.6Z", fill: "moss" },
  { d: "M5.6 25.4L25.4 7.6", w: 2.8 },
  { d: "M16.6 7L26.2 6.8L25.4 16.4", w: 2.8 },
]);

/** The dot game's three rules. */

/** The whole pile moves together. */
export const RULE_PUSH = draw("rule-push", [
  { d: "M12.4 6.4L31.4 5.8L32 24.6L12.8 25.2Z", fill: "warning" },
  { d: "M8.6 11.4L27.4 10.8L28 29.6L9 30.2Z", fill: "warning" },
  { d: "M4.6 16.4L23.4 15.8L24 34.8L5 35.4Z", fill: "warning" },
  { d: `${dot(9.8, 21.2)}${dot(13.8, 21)}`, tone: "accent", w: 3.6 },
  { d: `${dot(15.6, 30)}${dot(19.6, 29.8)}`, tone: "accent3", w: 3.6 },
  { d: "M9.6 41.8L42.6 41.2M36.4 36L43.4 41.2L36.6 45", w: 2.6 },
]);

/** Each note goes on as soon as it is done. */
export const RULE_SINGLE = draw("rule-single", [
  { d: "M4 5L15.6 4.6L16 16L4.4 16.4Z", fill: "warning" },
  { d: "M18 18.4L29.6 18L30 29.4L18.4 29.8Z", fill: "warning" },
  { d: "M32 31.8L43.6 31.4L44 42.8L32.4 43.2Z", fill: "warning" },
  { d: "M19.4 9.6Q24.2 9.6 24.4 14.4M21.8 12L24.4 14.8L27 11.8", w: 1.9 },
  { d: "M33.4 23Q38.2 23 38.4 27.8M35.8 25.4L38.4 28.2L41 25.2", w: 1.9 },
  { d: `${dot(9.8, 10.6)}${dot(23.8, 24)}${dot(37.8, 37.4)}`, tone: "accent", w: 3.8 },
]);

/** The next station has room for one more: only then does a note come over. */
export const RULE_PULL = draw("rule-pull", [
  { d: "M4.2 7L16.4 6.6L16.8 18.8L4.6 19.2Z", fill: "warning" },
  { d: `${dot(8.8, 13)}${dot(12.4, 12.9)}`, tone: "accent", w: 3.4 },
  { d: "M20.6 11.8Q30.4 11.6 31.4 19.4M28 16.8L31.6 20.4L34.6 16.2", w: 2.2 },
  { d: "M30 24.6L41.2 24.2L41.6 34", tone: "sub", w: 1.6 },
  { d: "M16.6 24.6L27.4 24.2L27.8 38L16.8 38.4Z", fill: "warning" },
  { d: "M10.4 30.6L10.6 43L45 42.4L44.8 30", w: 2.8 },
  { d: "M11.4 33.6L44 33L44.2 42L11.6 42.6Z", fill: "wood" },
]);

/** What a round of coin-flip kanban came to. */

export const LEAD_TIME = draw("lead-time", [
  { d: ring(24, 27, 16, 16, -2.2, 0.25), fill: "paper" },
  { d: "M24 27L24 15.6Q34.6 16.4 35.2 27Z", fill: "accent2", w: 1.8 },
  { d: "M20.4 4.4L27.6 4.2M24 4.6L24 10.6M37.4 11.4L40.2 8.6", w: 3 },
]);

export const FINISHED = draw("finished", [
  { d: "M6 8L38.6 7.4L39 36L6.4 36.6Z", fill: "paper" },
  { d: "M12 15.6L31 15.2M12 22.6L24.6 22.4", tone: "sub", w: 1.9 },
  { d: ring(34.2, 33.4, 10, 10, -2.2, 0.3), fill: "success" },
  { d: "M29.4 34L33 37.4L39.6 28.8", w: 3 },
]);

export const IN_PROGRESS = draw("in-progress", [
  { d: "M14 5L38.4 4.6L38.8 21.4L14.4 21.8Z", fill: "accent3" },
  { d: "M9.6 12L34 11.6L34.4 28.4L10 28.8Z", fill: "warning" },
  { d: "M5 19L29.4 18.6L29.8 35.4L5.4 35.8Z", fill: "info" },
  { d: "M10.4 26L22.6 25.8", tone: "sub", w: 1.9 },
  { d: "M8 43.4L41.6 42.8M35.6 38.6L42.2 42.8L36 45.4", w: 2.4 },
]);

export const UNFINISHED = draw("unfinished", [
  { d: "M5.4 7.4L36.4 6.8L36.8 35.8L5.8 36.4Z", fill: "paper" },
  { d: "M11.4 15L30 14.6M11.4 22L21 21.8", tone: "sub", w: 1.9 },
  {
    d: "M25.4 20.4L44 20L43.6 24.4Q42.6 29.4 37 31.6Q42.8 34 43.8 39.2L44.2 43.6L25.4 44L25.6 39.4Q26.6 34 32.2 31.8Q26.6 29.6 25.6 24.8Z",
    fill: "paper",
  },
  { d: "M29.2 41.4Q30.4 37.8 34.8 36.4Q39.2 37.8 40.4 41.2Z", fill: "wood", w: 1.6 },
  { d: "M24 20.4L45 20M24 44L45 43.6", w: 3 },
]);

/** Five times in order, and the one in the middle. */
export const MIDDLE_ONE = draw("middle-one", [
  { d: "M4.4 41L4.6 34.4L10 34.2L10.2 41", fill: "paper", w: 1.9 },
  { d: "M12.8 41L13 28.8L18.4 28.6L18.6 41", fill: "paper", w: 1.9 },
  { d: "M21.2 41L21.4 22.4L27.4 22.2L27.6 41", fill: "accent2" },
  { d: "M30.2 41L30.4 14.6L35.8 14.4L36 41", fill: "paper", w: 1.9 },
  { d: "M38.6 41L38.8 6.6L44.2 6.4L44.4 41", fill: "paper", w: 1.9 },
  { d: "M3.4 41.6L45 41", w: 2.6 },
  { d: "M24.4 8L24.4 17.4M20.8 14L24.4 18L28 13.8", tone: "sub", w: 2 },
]);
