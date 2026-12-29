import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person } from "../people";

/** The team that climbs the levels, and the eight dimensions it is scored on. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Three of them, standing together. */
export const TEAM = draw("team", [
  { d: "M8.6 43.6L9 25.4Q9.4 20.6 14 20.6Q18.6 20.8 19 25.6L18.6 43.8Z", fill: "accent2" },
  { d: ring(13.8, 14.6, 4.7, 4.8, -2.2, 0.3), fill: "wood" },
  { d: "M29.4 43.8L29 26.2Q29.4 21.2 34 21Q38.8 21.2 39.2 26L39.6 43.6Z", fill: "warning" },
  { d: ring(34.2, 15, 4.7, 4.8, -1.8, 0.3), fill: "paper" },
  { d: "M17.6 44.4L17.4 21.4Q18 15.6 24 15.4Q30.2 15.6 30.6 21.2L30.8 44.4Z", fill: "accent" },
  { d: ring(24, 8.8, 5.2, 5.3, -2.2, 0.3), fill: "wood" },
  { d: "M24 32.4L24.1 44.2", w: 1.9 },
]);

/** A sprint: work goes round and comes out as something finished. */
const SCRUM_PRACTICES = draw("scrum-practices", [
  {
    d: "M34.6 38.4Q24.6 45.4 14 39.4Q4 32.4 6.6 20.4Q10.4 8.4 23 7Q35.4 7 40.6 18.6L45 17.6L39.4 29L29.4 21.2L33.8 20.2Q30.6 13.8 23.2 14Q15.4 14.8 13.4 22.4Q12.4 29.6 18.2 33.4Q24.4 36.6 30.2 32.6Z",
    fill: "accent",
  },
  { d: "M18.4 20.6L28 20.2L28.4 29L18.8 29.4Z", fill: "warning", w: 1.9 },
]);

/** Two at one screen. */
const TEAM_COLLABORATION = draw("team-collaboration", [
  ...person(14.6, 13, 1.24, "accent2"),
  ...person(33.4, 13.2, 1.24, "warning"),
  { d: "M10.6 24.6L37.2 24.2L38 39.8L10 40.2Z", fill: "paper" },
  { d: "M4.6 40.2L43.4 39.8L41.4 44L6.8 44.2Z", fill: "accent" },
  { d: "M20 32.2L23.4 35.2L28.8 28.4", w: 2.6 },
]);

/** Code whose checks pass. */
const TECHNICAL_EXCELLENCE = draw("technical-excellence", [
  { d: "M3.8 6.4L42.6 5.8L43 35.6L4.2 36.2Z", fill: "paper" },
  { d: "M3.8 6.4L42.6 5.8L42.7 12.6L3.9 13.2Z", fill: "accent2" },
  { d: "M14 18.8L8.8 24.4L14.2 29.6M21.6 17.8L18.2 31", w: 2.6 },
  { d: ring(34.4, 33.8, 10, 9.8, -2.2, 0.3), fill: "success" },
  { d: "M29.4 34.2L33 38.2L39.8 29.2", w: 3 },
]);

/** The backlog, with what comes first on top. */
const PRODUCT_MANAGEMENT = draw("product-management", [
  { d: "M4 33.6L31.4 33L31.8 42.8L4.4 43.4Z", fill: "paper" },
  { d: "M3.6 20.4L31 19.8L31.4 29.6L4 30.2Z", fill: "accent2" },
  { d: "M4.2 5.8L31.6 5.2L32 16.2L4.6 16.8Z", fill: "warning" },
  { d: "M9.4 11.2L25.6 10.8", w: 2 },
  { d: "M9 25.2L22 24.9M9.4 38.4L19 38.2", tone: "sub", w: 1.9 },
  { d: "M40.2 42.6L39.8 8.4M34.8 14.2L39.8 7L45 13.8", w: 2.8 },
]);

/** The numbers, on a stand where everybody can see them. */
const METRICS_TRANSPARENCY = draw("metrics-transparency", [
  { d: "M15 34.2L8.6 45M33 34L39.4 44.8", w: 2.6 },
  { d: "M4.4 6.4L43.4 5.8L43.8 34L4.8 34.6Z", fill: "paper" },
  { d: "M2.8 5.8L45.2 5.2", w: 3 },
  { d: "M10.4 29.6L10.2 22.4L16.2 22.2L16.4 29.5Z", fill: "accent", w: 1.9 },
  { d: "M20.6 29.4L20.4 17.2L26.4 17L26.6 29.3Z", fill: "accent", w: 1.9 },
  { d: "M30.8 29.2L30.6 11.6L36.6 11.4L36.8 29.1Z", fill: "accent", w: 1.9 },
]);

/** Something that grows a little at a time. */
const CONTINUOUS_IMPROVEMENT = draw("continuous-improvement", [
  { d: "M12.8 31.4L35.4 31L32.6 44L15.8 44.4Z", fill: "wood" },
  { d: "M10.6 26.8L37.6 26.4L37.4 31.4L10.8 31.8Z", fill: "wood" },
  { d: "M24.2 26.4Q23.4 17.4 24.8 8.6", w: 2.6 },
  { d: "M24 20.4Q21 12.4 9.4 12.2Q12.2 21.6 24 20.4Z", fill: "moss" },
  { d: "M24.4 15.2Q26.4 5.4 38.6 4.4Q37.2 15.4 24.4 15.2Z", fill: "moss" },
]);

/** Showing the people who asked for it what was built. */
const STAKEHOLDER_ENGAGEMENT = draw("stakeholder-engagement", [
  { d: "M5.4 4.6L42.4 4.2L42.8 25.4L5.8 25.8Z", fill: "info" },
  { d: "M20.6 9.4L20.8 20.6L30 14.8Z", fill: "paper", w: 2 },
  ...person(11.4, 31, 0.94, "accent2"),
  ...person(36.8, 31, 0.94, "warning"),
  ...person(24, 30.4, 1.02, "accent"),
]);

/** The fire everybody sits round. */
const AGILE_CULTURE = draw("agile-culture", [
  {
    d: "M24.6 4Q26 11.4 32.4 17.6Q37.6 23.6 35 30Q31.6 35.8 23.8 35.8Q15.6 35.4 13 29.4Q11.4 23.2 16.2 17.8Q17.6 21.4 20 22.2Q18.8 12.4 24.6 4Z",
    fill: "danger",
  },
  {
    d: "M24.4 21.4Q29.4 26 28.6 30.4Q27.2 34.4 23.8 34.4Q19.6 34 19.2 30Q19 27 21.4 25.4Q22.4 27 23.4 27Q23 24.2 24.4 21.4Z",
    fill: "warning",
    w: 1.8,
  },
  { d: "M8.4 34.6L41.6 40.8L40.6 45L7.4 38.8Z", fill: "wood" },
  { d: "M39.4 34.4L6.4 40.8L7.4 45L40.4 38.6Z", fill: "wood" },
  { d: `${dot(6.4, 20.4)}${dot(41.8, 17)}${dot(38, 8.6)}`, tone: "sub", w: 2.4 },
]);

/** By the dimension's id. */
export const DIMENSION_ART: Readonly<Record<string, InkDrawing>> = {
  "scrum-practices": SCRUM_PRACTICES,
  "team-collaboration": TEAM_COLLABORATION,
  "technical-excellence": TECHNICAL_EXCELLENCE,
  "product-management": PRODUCT_MANAGEMENT,
  "metrics-transparency": METRICS_TRANSPARENCY,
  "continuous-improvement": CONTINUOUS_IMPROVEMENT,
  "stakeholder-engagement": STAKEHOLDER_ENGAGEMENT,
  "agile-culture": AGILE_CULTURE,
};
