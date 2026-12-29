import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person } from "../people";

/** The checks a team can take, each as the thing it is named after, and who answers one. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Five stones on top of each other: each layer rests on the one below. */
const FIVE_LAYERS = draw("five-layers", [
  { d: "M3.4 37.2L44.4 36.8L44.8 44.4L3.2 45Z", fill: "wood" },
  { d: "M7.6 29.4L40.2 29L40.6 36.8L7.2 37.2Z", fill: "accent3" },
  { d: "M12 21.6L36.2 21.2L36.4 29L11.6 29.4Z", fill: "paper" },
  { d: "M16 13.8L32.2 13.4L32.4 21.2L15.8 21.6Z", fill: "accent3" },
  { d: "M20 5.6L28.4 5.4L28.6 13.4L19.8 13.8Z", fill: "paper" },
]);

const AROUND = [-90, -30, 30, 90, 150, 210].map((deg) => {
  const a = (deg * Math.PI) / 180;
  return { x: 24 + Math.cos(a) * 17.6, y: 24 + Math.sin(a) * 17.6 };
});

/** Everybody round one table, seen from above. */
const TEAM_DYNAMICS = draw("team-dynamics", [
  ...AROUND.map(
    (p, i): InkStroke => ({
      d: ring(p.x, p.y, 4.9, 4.9, -2.2 + i * 0.4, 0.3),
      fill: i % 2 ? "accent2" : "info",
      w: 2,
    })
  ),
  { d: ring(24, 24, 12.2, 12, -2.2, 0.3), fill: "wood" },
  { d: "M18.4 18.6L26.4 18.2L26.8 26.6L18.8 27Z", fill: "paper", w: 1.8 },
  { d: "M25.6 27.4L30.6 24.4L32.2 29L27.4 31.4Z", fill: "warning", w: 1.7 },
]);

/** Six petals: what a team needs round it to do well. */
const TEAM_CONDITIONS = draw("team-conditions", [
  { d: "M24 24Q23.2 34 24.6 45.2", w: 2.6 },
  { d: "M24.4 40.6Q31 32.2 40.4 34Q36.4 42.6 24.4 40.6Z", fill: "moss", w: 2 },
  ...[0, 60, 120, 180, 240, 300].map((deg): InkStroke => {
    const a = (deg * Math.PI) / 180;
    return {
      d: ring(24 + Math.sin(a) * 9.4, 17 - Math.cos(a) * 9.4, 4.7, 5.9, -2.2, 0.3, deg),
      fill: "accent",
      w: 2,
    };
  }),
  { d: ring(24, 17, 4.8, 4.8, -2, 0.3), fill: "warning", w: 2 },
]);

/** A camp at the foot, weather on the way, a flag at the top. */
const TEAM_STAGE = draw("team-stage", [
  { d: "M9.6 44L26.8 14.4Q28.6 11.8 30.6 14.6L46 43.6Z", fill: "moss" },
  { d: "M28.6 13.4L28.2 2.2", w: 2.4 },
  { d: "M28.2 2.8Q34 3.6 40 6Q34 8.2 28.4 9.8Z", fill: "success", w: 1.9 },
  {
    d: "M5.6 24.4Q2 24 2.6 20.4Q3.2 17.4 6.6 17.8Q7.4 12.4 12.4 12.8Q16.8 13.2 17.4 17.4Q21.6 17.2 21.6 21Q21.4 24.2 17.8 24.2Z",
    fill: "sub",
    w: 2,
  },
  { d: "M13.4 23.6L10.2 29.2L14.4 29L11.6 34.4", w: 2 },
  { d: "M2.8 44.4L13.6 30.8L24.4 44Z", fill: "accent3" },
  { d: "M13.6 30.8L10.6 44.2L17 44.2Z", fill: "paper", w: 1.7 },
]);

const STOPS: [number, number][] = [
  [6.4, 42],
  [18.6, 43],
  [31.4, 41.6],
  [40.8, 34],
  [31.4, 26.6],
  [18.6, 25.2],
  [9.8, 17],
];

/** A path with seven stops, the flag at the last. */
const TEAM_JOURNEY = draw("team-journey", [
  {
    d: "M6.4 42Q12 43.4 18.6 43Q26 43 31.4 41.6Q40.8 39.8 40.8 34Q40 27.4 31.4 26.6L18.6 25.2Q10 23.6 9.8 17",
    tone: "sub",
    w: 3.4,
  },
  { d: "M9.8 17L9.4 2.6", w: 2.6 },
  { d: "M9.4 3.2Q19.4 5 29.4 8.6Q19.6 11.2 9.6 14Z", fill: "accent" },
  ...STOPS.map(
    ([x, y], i): InkStroke => ({
      d: ring(x, y, 3.3, 3.3, -2.2, 0.3),
      fill: i < 6 ? "accent2" : "accent",
      w: 1.9,
    })
  ),
]);

/** A gate, and a letter that gets through it: how news travels here. */
const WESTRUM = draw("westrum", [
  {
    d: "M4 44.6L4.4 20.4Q5 4.4 24 4Q43 4.4 43.6 20.2L44 44.2L35.4 44.4L35.2 21.4Q34.8 12.4 24 12.2Q13.2 12.4 12.8 21.6L12.6 44.6Z",
    fill: "accent2",
  },
  { d: "M20.4 4.6L21.4 12.2M27.8 4.4L27 12.2M4.6 28.6L12.6 28.8M35.4 28.4L43.6 28.2", w: 1.7 },
  { d: "M9.4 23.4L38.4 22.8L38.8 39.6L9.6 40.2Z", fill: "paper" },
  { d: "M9.6 23.6L24.2 33.2L38.2 23", w: 2 },
  { d: ring(24.2, 33.4, 2.7, 2.7, -2, 0.3), fill: "danger", w: 1.8 },
]);

/** It moves, and nobody is quite in there: with a sticky note on its forehead. */
const ZOMBIE_SCRUM = draw("zombie-scrum", [
  {
    d: "M8.6 22.4Q7.4 7.4 23.8 7Q40.4 7.2 39.8 22L38.8 34.4Q36.6 44.4 24.2 44.6Q11.6 44.2 9.6 34.8Z",
    fill: "moss",
  },
  { d: ring(16.8, 25, 4.6, 4.8, -2.2, 0.3), fill: "paper", w: 2 },
  { d: ring(31.6, 24.4, 3.3, 3.3, -2, 0.3), fill: "paper", w: 2 },
  { d: `${dot(15.8, 26.2)}${dot(32.2, 24)}`, w: 2.8 },
  {
    d: "M14.4 37Q24 34.4 34.4 36.2M18.2 33.8L18.6 38.6M23.6 33.2L23.8 38M29.2 33.4L29.2 38",
    w: 1.9,
  },
  { d: "M17.4 3.4L31.4 5L29.8 17.6L16 16Z", fill: "warning", w: 2 },
  { d: "M20.4 8.4L27 9.2M20 12.2L25 12.8", tone: "sub", w: 1.6 },
]);

/** The values and principles, on a scroll. */
const MANIFESTO = draw("manifesto", [
  { d: "M10.8 8L37.2 7.6L37.6 39.8L10.4 40.2Z", fill: "paper" },
  {
    d: "M6 8Q6 3.6 10 3.6L38 3.2Q42 3.4 42 7.6Q41.8 11.8 38 11.8L10.2 12.2Q6.2 12 6 8Z",
    fill: "accent3",
  },
  {
    d: "M6 40.4Q6 36.2 10 36.2L38 35.8Q42 36 42 40.2Q41.8 44.4 38 44.4L10.2 44.8Q6.2 44.6 6 40.4Z",
    fill: "accent3",
  },
  { d: "M15.8 17.4L32.4 17M15.8 22.2L30 21.9M15.8 27L24.4 26.8", tone: "sub", w: 2 },
  { d: ring(30.6, 28.8, 3.4, 3.4, -2, 0.3), fill: "danger", w: 1.9 },
]);

/** A bus line with four stops: a team rides as far as it needs. */
const FLUENCY_ZONES = draw("fluency-zones", [
  {
    d: "M4.4 8Q4.6 4.8 7.6 4.8L34 4.4Q38 4.6 39.6 8.4L43.4 16.8L43.6 25.4L4.2 25.8Z",
    fill: "accent3",
  },
  { d: "M8.8 9.6L16 9.4L16.2 16.4L8.8 16.6Z", fill: "paper", w: 1.8 },
  { d: "M19.8 9.4L27 9.3L27.2 16.2L19.8 16.4Z", fill: "paper", w: 1.8 },
  { d: "M30.8 9.2L35.2 9.1L38.2 16L31 16.2Z", fill: "paper", w: 1.8 },
  { d: ring(13, 26, 3.7, 3.7, -2, 0.3), fill: "ink", w: 1.9 },
  { d: ring(34.4, 25.6, 3.7, 3.7, -2, 0.3), fill: "ink", w: 1.9 },
  { d: "M4.4 40.2Q24 39.4 43.8 40", w: 2.4 },
  ...[5.8, 18, 30.2, 42.2].map(
    (x, i): InkStroke => ({
      d: ring(x, 40, 3.5, 3.5, -2.2, 0.3),
      fill: i < 2 ? "accent" : "paper",
      w: 1.9,
    })
  ),
]);

/** A toolbox with a robot in it, among the other tools. */
const AI_CAPABILITIES = draw("ai-capabilities", [
  { d: "M37.4 28L38.2 14.6", w: 4 },
  {
    d: "M33.8 5.6L35.4 10.2L40.2 10.4L42 5.6Q45.6 9 43.2 13.4Q38.4 17.4 33.8 13.4Q31 9.4 33.8 5.6Z",
    fill: "sub",
    w: 1.9,
  },
  { d: "M17.6 9.4L17.4 4", w: 2 },
  { d: ring(17.4, 3.4, 1.8, 1.8, -2, 0.3), fill: "danger", w: 1.6 },
  { d: "M6.4 11.6Q6.4 9.2 8.8 9.2L26 8.8Q28.4 9 28.6 11.4L28.8 28L6.4 28.4Z", fill: "info" },
  { d: ring(12.8, 17, 2.7, 2.7, -2, 0.3), fill: "paper", w: 1.8 },
  { d: ring(22.2, 16.8, 2.7, 2.7, -2, 0.3), fill: "paper", w: 1.8 },
  { d: "M3.4 25.4L44.4 25L44.6 44L3.6 44.4Z", fill: "accent" },
  { d: "M3.6 31.6L20 31.4M28 31.3L44.4 31", w: 1.8 },
  { d: "M20 28.8L28 28.6L28.2 34.8L20.2 35Z", fill: "paper", w: 1.8 },
]);

/** How hot it is, on a scale of five. */
const CONFLICT_LEVEL = draw("conflict-level", [
  {
    d: "M13.6 8Q13.8 2.8 18.6 2.8Q23.6 3 23.6 8L23.8 27.6Q29.4 31 29.2 36.6Q28.4 45 18.8 45.2Q8.8 44.8 8.2 36.4Q8.2 30.6 13.4 27.6Z",
    fill: "paper",
  },
  {
    d: "M16.4 17.4L21 17.4L21.2 29.2Q26.2 31.8 26 36.6Q25.2 42 18.8 42.2Q12 41.8 11.4 36.4Q11.4 31.6 16.2 29.2Z",
    fill: "danger",
    w: 1.7,
  },
  {
    d: "M28.6 7.4L37 7.2M28.6 12.2L37 12M28.6 17L37 16.8M28.6 21.8L37 21.6M28.6 26.6L37 26.4",
    w: 2.4,
  },
]);

/** Each check's picture, by the check's id. */
export const CHECK_PICTURES: Readonly<Record<string, InkDrawing>> = {
  "five-layers": FIVE_LAYERS,
  "team-dynamics": TEAM_DYNAMICS,
  "team-conditions": TEAM_CONDITIONS,
  "team-stage": TEAM_STAGE,
  "team-journey": TEAM_JOURNEY,
  westrum: WESTRUM,
  "zombie-scrum": ZOMBIE_SCRUM,
  manifesto: MANIFESTO,
  "fluency-zones": FLUENCY_ZONES,
  "ai-capabilities": AI_CAPABILITIES,
  "conflict-level": CONFLICT_LEVEL,
};

/** The people who do the work, round one board. */
export const ANSWERED_BY_TEAM = draw("answered-by-team", [
  { d: "M10 3.6L38 3.2L38.4 18.6L10.2 19Z", fill: "paper" },
  { d: "M14.6 7.4L20.8 7.2L21 13.4L14.8 13.6Z", fill: "warning", w: 1.7 },
  { d: "M26.6 7L32.8 6.8L33 13L26.8 13.2Z", fill: "accent2", w: 1.7 },
  ...person(9.6, 26.6, 0.98, "info"),
  ...person(38.4, 26.4, 0.98, "info"),
  ...person(24, 28.4, 1.08, "info"),
]);

/** Somebody the work is for: it has arrived, and they hold it in both hands. */
export const ANSWERED_BY_STAKEHOLDERS = draw("answered-by-stakeholders", [
  { d: "M4 44.6Q3 22 24 21.4Q45 21.8 44.2 44.4Z", fill: "accent3" },
  { d: ring(24, 11.6, 8, 8.2, -2.2, 0.3), fill: "paper" },
  { d: "M14.8 30.4L33.4 30L33.8 44.8L14.6 45Z", fill: "wood" },
  { d: "M21.4 30.3L26.8 30.2L27 36.2L21.4 36.4Z", fill: "paper", w: 1.7 },
  { d: ring(14, 38.4, 2.8, 2.9, -2, 0.3), fill: "paper", w: 1.8 },
  { d: ring(34.4, 38, 2.8, 2.9, -2, 0.3), fill: "paper", w: 1.8 },
]);
