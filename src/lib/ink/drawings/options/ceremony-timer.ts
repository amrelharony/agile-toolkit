import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What people do in each of the agendas to run. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Daily Scrum: round the team, one of them talking. */
export const ROUND_THE_TEAM = draw("round-the-team", [
  { d: ring(8.6, 20.6, 5.4, 5.4, -2.2, 0.3), fill: "wood" },
  { d: ring(39.6, 20.4, 5.4, 5.4, -1.8, 0.3), fill: "accent2" },
  { d: ring(14.6, 38.4, 5.4, 5.4, -2.4, 0.3), fill: "plum" },
  { d: ring(33.6, 38.6, 5.4, 5.4, -2, 0.3), fill: "moss" },
  { d: ring(24, 9.4, 6, 6, -2.2, 0.3), fill: "accent" },
  {
    d: "M16.4 23Q16.6 20.6 19.4 20.6L22.4 20.6L24.2 17L26 20.6L29 20.6Q31.8 20.8 31.8 23.4L31.6 27.4Q31.4 30 28.6 30L19.4 30Q16.6 30 16.4 27.4Z",
    fill: "paper",
    w: 2,
  },
  { d: "M20.4 24.2L28 24M20.6 26.9L25 26.8", w: 1.6 },
]);

/** Sprint Planning: the goal stands on the table, the work is laid out round it. */
export const PLAN_ON_TABLE = draw("plan-on-table", [
  { d: "M7.6 35.4L7 44.4M40.6 35.2L41.2 44.2", w: 3 },
  { d: "M10.4 20.4L37.8 20L45 32.8L44.6 36L3.6 36.4L3.2 33.2Z", fill: "wood" },
  { d: "M3.2 33.2L45 32.8", w: 2 },
  { d: "M11.6 23.6L18.4 23.4L17 30.2L8.8 30.4Z", fill: "paper", w: 1.9 },
  { d: "M29.8 23.2L36.4 23L39.4 29.8L31.4 30Z", fill: "accent3", w: 1.9 },
  { d: "M24 27.6L23.8 3.8", w: 2.6 },
  { d: "M24 4.6Q31 6.6 38.4 9.2Q31.4 12 24.2 15Z", fill: "success" },
]);

/** Backlog Refinement: what is too big goes in, what comes through is ready. */
export const SIEVE = draw("sieve", [
  { d: "M13.2 3.8L30.6 6L28.8 19L11 17Z", fill: "accent2" },
  { d: "M17 9L26.2 10.2", w: 1.9 },
  { d: "M5.6 20.6Q8.6 32.8 22.6 33.2Q36.6 32.8 39.4 20.4Z", fill: "paper" },
  {
    d: "M12.4 21L15.6 31.4M19 21L20 33M26 21L25.4 33M32.8 21L30 31.2M8 26.4Q22 28.6 37.2 26",
    w: 1.5,
    tone: "sub",
  },
  { d: "M3.4 20.8L45 19.8", w: 3.4 },
  { d: "M9.4 37.4L16.6 36.8L17.2 43.8L10 44.2Z", fill: "success", w: 2 },
  { d: "M20.8 37.6L27.8 37.2L28 44.2L20.8 44.4Z", fill: "success", w: 2 },
  { d: "M31.8 36.8L38.8 37.4L38 44.4L31.2 43.8Z", fill: "success", w: 2 },
]);

/** Sprint Review: the curtain goes up on what is done. */
export const CURTAIN = draw("curtain", [
  { d: "M15.8 22.4L32.4 22L32.8 34.6L15.6 35Z", fill: "paper" },
  { d: "M20 28.8L23 31.8L28.6 25", tone: "success", w: 3 },
  { d: "M3.4 43.4Q24 41.6 44.8 43.2L41 36L7.4 36.2Z", fill: "wood" },
  { d: "M4.6 5L19 5.2Q18.6 20 9.4 25.6Q12.2 32 11.4 39.4L4.2 39.6Z", fill: "danger" },
  { d: "M43.6 5L29.4 5.2Q29.8 20 38.8 25.6Q36 32 36.8 39.4L44 39.6Z", fill: "danger" },
  {
    d: "M3.4 4L44.8 3.8L44.6 9.8Q39.4 14 34.4 10Q29.4 14.2 24.2 10Q19 14.2 14 10Q8.8 14 3.6 9.8Z",
    fill: "danger",
  },
]);

/** Sprint Retrospective: the team looks at itself. */
export const HAND_MIRROR = draw("hand-mirror", [
  { d: "M20.8 31L20.2 42.8Q24 46 27.8 42.8L27.2 31Z", fill: "wood" },
  { d: ring(24, 17.8, 14, 14.4, -2.3, 0.3), fill: "wood" },
  { d: ring(24, 17.8, 10, 10.4, -2, 0.3), fill: "info", w: 2 },
  { d: `${dot(20.4, 15.8)}${dot(27.4, 15.6)}`, w: 3.2 },
  { d: "M19.2 20.4Q23.8 25.4 28.8 20.2", w: 2.4 },
]);

/** 1-2-4-All: alone, in pairs, in fours, then everybody. */
export const ONE_TWO_FOUR = draw("one-two-four", [
  { d: ring(24, 8.4, 5, 5, -2.2, 0.3), fill: "accent" },
  {
    d: `${ring(17.4, 21.2, 4.6, 4.6, -2.2, 0.3)}${ring(30.6, 21, 4.6, 4.6, -1.8, 0.3)}`,
    fill: "wood",
  },
  {
    d: `${ring(8, 33.6, 4.2, 4.2, -2.2, 0.3)}${ring(18.6, 33.8, 4.2, 4.2, -1.7, 0.3)}${ring(29.4, 33.6, 4.2, 4.2, -2.4, 0.3)}${ring(40, 33.8, 4.2, 4.2, -2, 0.3)}`,
    fill: "plum",
  },
  { d: "M4 41.2Q4.6 44.6 9 44.4L39.4 44.2Q43.6 44.4 44.2 41", w: 2.4 },
]);

/** A time-box of their own: a clock still to be set. */
export const CLOCK_TO_SET = draw("clock-to-set", [
  { d: ring(20.6, 21.6, 16.8, 16.8, -2.3, 0.3), fill: "paper" },
  { d: "M20.4 8.6L20.5 11.8M33.6 21.4L30.4 21.5M20.8 34.6L20.7 31.4M7.6 21.8L10.8 21.7", w: 2.4 },
  { d: dot(20.6, 21.6), w: 4.4 },
  { d: "M40 20.6L45 25.6L31.4 40.8L24.8 43.4L26.6 36.4Z", fill: "warning" },
  { d: "M36.8 24.2L41.8 29.2", w: 2 },
]);

/** An agenda the team saved: its segments on a sheet of their own. */
export const OWN_AGENDA = draw("own-agenda", [
  { d: "M8.6 4.4Q24 3.4 39.4 4.2L40 43.6Q24 44.8 8.2 43.8Z", fill: "paper" },
  { d: "M13.8 10.2L34.4 9.8L34.4 16.2L14 16.6Z", fill: "accent", w: 2 },
  { d: "M14 21.2L23.8 21L23.8 27.4L14 27.6Z", fill: "warning", w: 2 },
  { d: "M14 32.2L30 31.8L30 38.2L14 38.4Z", fill: "accent3", w: 2 },
]);
