import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The checklist's six sections: the emblems on its shield, and the pictures by their titles. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Data privacy: a folder under lock. */
export const PRIVACY = draw("safety-privacy", [
  {
    d: "M4 12.4Q4.2 8.6 7.4 8.6L16.4 8.4L20.6 13L40 12.8Q43.4 13 43.4 16.4L43 37.4Q42.8 40.6 39.4 40.8L8 41Q4.4 40.8 4.2 37.2Z",
    fill: "warning",
  },
  { d: "M4.4 19L43 18.6", w: 1.8 },
  { d: "M19.2 28.4L19.2 25.2Q19.6 21.4 24 21.4Q28.4 21.6 28.6 25.2L28.6 28.2", w: 2.2 },
  {
    d: "M16.6 28.4L31 28.2Q32 28.4 32 29.4L31.8 38.4L16 38.6L15.8 29.4Q15.8 28.4 16.6 28.4Z",
    fill: "paper",
  },
  { d: `${dot(23.8, 32)}M23.9 32L23.9 34.8`, w: 2.4 },
]);

/** Security: a gate with its bars down. */
export const SECURITY = draw("safety-security", [
  {
    d: "M5 44L5.2 7.4L12 7.2L12 12.4L20.4 12.2L20.4 7L27.8 7L27.8 12.2L36.2 12L36.2 7.2L43 7.4L43 44Z",
    fill: "info",
  },
  { d: "M13.6 44L13.6 29.4Q14.4 19.6 24 19.4Q33.6 19.6 34.6 29.4L34.6 44Z", fill: "paper" },
  {
    d: "M18.8 22.4L18.8 40.4M24 20L24 41.4M29.4 22.4L29.4 40.4M14 29L34.4 28.8M13.8 36L34.6 35.8",
    w: 2,
  },
  { d: "M2.8 44.6Q24 46 45.2 44.4", tone: "sub", w: 1.8 },
]);

/** What the AI may do by itself: a robot's arm, with a coin in its grip. */
export const ACT = draw("safety-act", [
  { d: "M4.6 44.2L5 38.4Q5.4 36 8 36L18 35.8Q20.6 36 20.8 38.2L21.2 44Z", fill: "accent" },
  { d: "M12.6 34.4L9.4 18.2", w: 5 },
  { d: "M10.4 15.8L26.4 11.6", w: 5 },
  { d: ring(9.6, 16.4, 4.6, 4.6, -2.2, 0.3), fill: "paper" },
  { d: ring(28.6, 11.4, 3.8, 3.8, -2.2, 0.3), fill: "paper" },
  { d: "M27.4 15L25.6 21.4L29.4 27.2M32.2 13L39.4 15.6L41 22.4", w: 2.8 },
  { d: ring(35.8, 28.4, 6.8, 6.8, -2.1, 0.3), fill: "warning" },
  { d: "M35.6 25L35.8 31.8M33.4 26.6L35.6 24.8", w: 1.9 },
  { d: "M27 44.8Q35 45.6 44 44.4", tone: "sub", w: 1.8 },
]);

/** Content and safety: something said, and the line struck out of it. */
export const CONTENT = draw("safety-content", [
  {
    d: "M9.4 6.4Q24 4.6 38.6 6.2Q44.2 7.4 44.4 14L44.2 25.6Q43.6 32 38 32.8L24.6 33.4L14.4 42.8L15.4 33.2L9 32.6Q3.8 31.4 3.8 25.4L3.8 13.6Q4.2 7.4 9.4 6.4Z",
    fill: "paper",
  },
  { d: "M11.4 13.4L30.6 12.8M11.4 26.6L25.6 26.2", tone: "sub", w: 2 },
  { d: "M10.8 17L37 16.4L37.2 22L10.8 22.6Z", fill: "danger" },
]);

/** Operational: the pager of whoever is on call, going off. */
export const OPERATIONAL = draw("safety-operational", [
  {
    d: "M10 17.4L37.4 17Q41 17.2 41.2 20.8L41.4 38.2Q41 41.8 37.6 42L10.4 42.2Q6.8 42 6.6 38.4L6.6 21Q6.8 17.6 10 17.4Z",
    fill: "accent2",
  },
  { d: "M11.6 21.8L36.2 21.6L36.4 31L11.8 31.2Z", fill: "paper", w: 2 },
  { d: "M15 26.6L18.6 26.4L20.6 23.8L23.6 29.4L25.8 26.4L32.6 26.2", tone: "danger", w: 2 },
  { d: `${dot(14, 36.6)}${dot(20.4, 36.6)}`, w: 4 },
  { d: "M28 36.8L35.4 36.6", w: 2.6 },
  { d: "M16.4 11.8Q23.8 7.2 31.6 11.6M12 7Q23.8 0.6 36 6.8", tone: "danger", w: 2.2 },
]);

/** Governance: the rule book. */
export const GOVERNANCE = draw("safety-governance", [
  {
    d: "M9 40.4Q8.6 44 13 44.2L39.6 44L39.4 37.4",
    fillD: "M9 40.4Q8.6 44 13 44.2L39.6 44L39.4 37.4L12.4 37.6Q9.2 37.8 9 40.4Z",
    fill: "paper",
  },
  {
    d: "M9 40.4L8.8 9.4Q9 4.6 13.6 4.4L39.4 4.2L39.6 37.4L12.4 37.6Q9.2 37.8 9 40.4Z",
    fill: "moss",
  },
  { d: "M14.6 4.6L14.8 37.4", w: 1.8 },
  {
    d: "M31.4 14.6Q30 11.4 26.8 11.6Q23 12.2 23.4 15.2Q24 17.4 27.4 18.4Q31.4 19.8 31.2 22.6Q30.4 25 27.8 25M27.6 16.6Q23.2 16.8 22.8 19.8Q22.8 22.4 27 23.8Q30.6 25.2 30.6 27.6Q30 30.6 26.8 30.6Q23.6 30.4 22.4 27.4",
    w: 2.2,
  },
]);

/** By section id. */
export const SECTION_ART: Record<string, InkDrawing> = {
  privacy: PRIVACY,
  security: SECURITY,
  "act-or-look-up": ACT,
  content: CONTENT,
  operational: OPERATIONAL,
  governance: GOVERNANCE,
};
