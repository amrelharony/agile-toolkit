import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * The health check's dimensions, a card each, as the workshop's deck has them.
 * None is painted green, amber or red: those belong to the lights beside them.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Something made for somebody: a present. */
const DELIVERING_VALUE = draw("delivering-value", [
  { d: "M8 23.6L40 23L39.4 43.4L8.8 43.8Z", fill: "accent3" },
  { d: "M20.4 23.4L20.6 43.6L27.4 43.4L27.4 23.2Z", fill: "paper", w: 1.8 },
  { d: "M5 15.6L43 15L43.2 23.4L5.2 24Z", fill: "accent3" },
  { d: "M20 15.4L20.2 23.8L27.8 23.6L27.8 15.2Z", fill: "paper", w: 1.8 },
  { d: "M24 14.6Q14.6 14.8 12.4 10Q12 5.2 16.4 4.8Q21.6 5.6 24 14.6Z", fill: "paper" },
  { d: "M24 14.6Q33.6 14.4 35.6 9.6Q35.8 4.8 31.4 4.6Q26.4 5.4 24 14.6Z", fill: "paper" },
]);

/** A box that rides out by itself. */
const EASY_TO_RELEASE = draw("easy-to-release", [
  { d: "M17.8 12.4L36.4 12L36.8 29.6L18 30Z", fill: "accent3" },
  { d: "M24.4 12.2L24.6 19L29.8 18.8L29.8 12.2", fill: "paper", w: 1.8 },
  {
    d: "M9.4 30.8L38.6 30.2Q44.8 30.6 44.8 36.6Q44.6 42.8 38.6 43L9.6 43.4Q3.4 43 3.4 37Q3.6 31.2 9.4 30.8Z",
    fill: "paper",
  },
  {
    d: `${ring(10.6, 37, 2.6, 2.6, -2, 0.3)}${ring(24, 36.8, 2.6, 2.6, -1.4, 0.3)}${ring(37.4, 36.6, 2.6, 2.6, -2.4, 0.3)}`,
    w: 2,
  },
  { d: "M4.6 15.4L13 15.2M7.6 20.4L13.4 20.3M4 25.4L13 25.2", tone: "sub", w: 1.8 },
]);

/** The table-tennis bat by the kitchen. */
const FUN = draw("fun", [
  { d: "M25.4 26.4L30.6 22L43.4 36.4Q43.8 40.8 39 42.2Z", fill: "paper" },
  {
    d: "M5.4 20.4Q3.2 9.4 13.4 5Q24 1.8 30.4 10.4Q34.4 17.6 30.8 24.4L26.6 28.6Q18.4 32.4 11.6 28.6Q6.8 25.6 5.4 20.4Z",
    fill: "accent3",
  },
  { d: "M32.8 20.4Q28.6 21.6 23.8 30", w: 2 },
  { d: ring(38.4, 11.8, 4.6, 4.6, -2.1, 0.3), fill: "paper" },
  { d: "M41.4 21.4Q43.6 23.6 44 27M35.4 22Q36.4 24 38.2 25.4", tone: "sub", w: 1.6 },
]);

/** Code with a heartbeat. */
const HEALTH_OF_CODEBASE = draw("health-of-codebase", [
  {
    d: "M3.8 8.4Q4 5.8 6.6 5.6L41.4 5.2Q44 5.4 44.2 8L44.4 39.6Q44.2 42.2 41.6 42.4L6.4 42.8Q3.8 42.6 3.6 40Z",
    fill: "paper",
  },
  { d: "M3.8 8.4Q4 5.8 6.6 5.6L41.4 5.2Q44 5.4 44.2 8L44.3 13.8L3.7 14.2Z", fill: "accent3" },
  {
    d: "M14.6 19.4Q11 19.4 11.2 23.4Q11.4 28 8 28.4Q11.4 28.8 11.2 33.4Q11.2 37.4 14.8 37.2",
    w: 2.6,
  },
  {
    d: "M33.4 19.2Q37 19.2 36.8 23.2Q36.6 27.8 40 28.2Q36.6 28.6 36.8 33.2Q36.8 37.2 33.2 37",
    w: 2.6,
  },
  { d: "M15.6 28.6L19.4 28.5L22 22.4L25.8 34.6L28.4 28.4L32.4 28.2", w: 2.4 },
]);

/** A book open on the table. */
const LEARNING = draw("learning", [
  { d: "M3.2 12.6L44.8 12L44.6 41.4Q33.8 39.4 24.2 43.4Q14.6 39.8 3.4 41.8Z", fill: "accent3" },
  { d: "M24 11.4Q16.4 5.4 6.8 7.8L6.6 36.8Q16.4 35 24 39.4Z", fill: "paper" },
  { d: "M24 11.4Q31.4 5.2 41 7.4L41.4 36.4Q31.8 34.8 24 39.4Z", fill: "paper" },
  {
    d: "M11 14.6Q15.6 14 19.6 16.2M11 20.8Q15.6 20.2 19.6 22.4M11 27Q15.4 26.6 19.4 28.6M28.4 16Q32.6 13.8 37 14.2M28.4 22.2Q32.6 20 37 20.4",
    tone: "sub",
    w: 1.8,
  },
]);

/** Which way we are going, and why. */
const MISSION = draw("mission", [
  { d: "M20.4 7.4Q20.2 2.8 24.2 2.8Q28 3 27.6 7.4", w: 2.2 },
  { d: ring(24, 25.8, 18.4, 18.2, -2.2, 0.3), fill: "accent3", w: 2.4 },
  { d: ring(24, 25.8, 13.6, 13.4, -1.4, 0.3), fill: "paper", w: 1.6 },
  { d: "M31.6 17.4L26.8 28.2L21.4 23.4Z", fill: "accent2", w: 1.9 },
  { d: "M16.4 34.2L21.4 23.4L26.8 28.2Z", fill: "paper", w: 1.9 },
]);

/** A shoe already off the ground. */
const SPEED = draw("speed", [
  {
    d: "M13.6 12.4Q17.8 15.6 22.4 12.2L30 23.2Q33.4 25.6 40.4 26.4Q45 28 44.4 33.6L11.4 34.4Q9.4 23.4 13.6 12.4Z",
    fill: "accent3",
  },
  { d: "M11.2 34.2L44.4 33.4Q44.8 38.6 40.4 39L14.6 39.6Q11 39 11.2 34.2Z", fill: "paper" },
  { d: "M23.4 20.6L28.2 17.4M26.6 24.4L31.4 21.4", w: 1.9 },
  { d: "M13.8 26.4Q19.4 29.6 25.6 34", w: 1.8 },
  { d: "M3.4 17.4L9.4 17.2M4.6 24.4L8.4 24.3M3 31.4L8 31.2", tone: "sub", w: 1.8 },
]);

/** Everybody rows. */
const TEAMWORK = draw("teamwork", [
  { d: "M9.4 28.6Q9.6 20.4 14.6 20.2Q19.6 20.4 19.8 28.4Z", fill: "accent2" },
  { d: "M24.4 28.4Q24.6 20.2 29.6 20Q34.6 20.2 34.8 28.2Z", fill: "accent3" },
  { d: ring(14.6, 13.8, 4.4, 4.6, -2.2, 0.3), fill: "paper" },
  { d: ring(29.6, 13.6, 4.4, 4.6, -1.8, 0.3), fill: "paper" },
  { d: "M3.4 28.4L45 27.6Q42.4 37.8 34.4 38L13 38.4Q5.8 37.6 3.4 28.4Z", fill: "paper" },
  { d: "M15.6 24.4L8 42.4M30.6 24.2L23.2 42.2", w: 2.6 },
  {
    d: "M28.4 43Q32 40.8 35.4 43Q38.6 44.8 42.4 42.6M12.4 43.6Q15.6 41.6 18.8 43.4",
    tone: "sub",
    w: 1.7,
  },
]);

/** The team wrote this one itself. */
export const OWN_DIMENSION = draw("own-dimension", [
  { d: "M4.4 11.4L37.4 10.8L38 42.6L4.8 43.2Z", fill: "paper" },
  { d: "M4.4 11.4L37.4 10.8L37.6 18L4.5 18.6Z", fill: "accent3" },
  { d: "M10.4 26.4L21.4 26.2M10.4 33.4L17.4 33.2", tone: "sub", w: 1.8 },
  { d: "M22.8 36.4L25 29.2L38.8 9.6Q41.4 7.2 43.8 9.2Q45.6 11.6 44 14L30 33.2Z", fill: "wood" },
  { d: "M25 29.2L30 33.2M36.4 13L41.4 17", w: 1.7 },
]);

/** By the dimension's own name. */
export const DIMENSION_ART: Readonly<Record<string, InkDrawing>> = {
  "Delivering Value": DELIVERING_VALUE,
  "Easy to Release": EASY_TO_RELEASE,
  Fun: FUN,
  "Health of Codebase": HEALTH_OF_CODEBASE,
  Learning: LEARNING,
  Mission: MISSION,
  Speed: SPEED,
  Teamwork: TEAMWORK,
};

/** One road, then two: the team sees it both ways. */
export const FORK = draw("fork", [
  { d: "M24 45L23.8 31", w: 4.6 },
  { d: "M23.8 31.4Q23 22 11.6 9.6", w: 4.2 },
  { d: "M23.8 31.4Q25 22 36.4 9.6", w: 4.2 },
  { d: "M9.4 22L10.6 8.4L24 9.8", w: 4.2 },
  { d: "M38.8 22L37.4 8.4L29.4 9.2", w: 4.2 },
]);
