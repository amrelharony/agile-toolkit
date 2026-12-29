import type { StanceId } from "@/lib/stores/workspace-types";
import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person } from "../people";

/** The twelve stances of a Scrum Master, each by the thing it works with. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

export const STANCE_ART: Record<StanceId, InkDrawing> = {
  /** Lights the way for others. */
  "servant-leader": draw("stance-lantern", [
    { d: "M15.4 13.4Q15.8 4 24 4Q32.4 4 32.8 13.2", w: 2.8 },
    { d: "M14.8 17L33.4 16.8L35.2 36.6L13 36.8Z", fill: "paper", w: 2.6 },
    {
      d: "M24.2 19.4Q30.6 26.2 28.8 30.6Q27.2 34 24 34Q20.2 33.8 19.4 30.2Q19 26 24.2 19.4Z",
      fill: "warning",
      w: 2.4,
    },
    { d: "M13 12.6L35.4 12.2L33.6 17.6L14.8 17.8Z", fill: "wood", w: 2.6 },
    { d: "M10.4 37L37.8 36.6L38.2 43.6L10.2 44Z", fill: "wood", w: 2.6 },
  ]),
  /** The flip chart of an event. */
  facilitator: draw("stance-flip-chart", [
    { d: "M13.6 34L8.2 44.6M34.6 33.6L40.2 44.2M24.2 34L24.4 41.6", w: 2.8 },
    { d: "M6.4 7.6L41.4 6.8L42 34.2L6.8 35Z", fill: "paper" },
    { d: "M5 4.8L42.8 4L43 9L5.2 9.8Z", fill: "wood", w: 2.2 },
    { d: "M11.4 14.4L20.4 14.2L20.6 22.8L11.6 23Z", fill: "warning", w: 2 },
    { d: "M25.6 20.2L34.6 20L34.8 28.6L25.8 28.8Z", fill: "accent", w: 2 },
    { d: "M25.8 14.4L35.4 14.2M12 28.8L20.6 28.6", tone: "sub", w: 2 },
  ]),
  /** Asks. */
  coach: draw("stance-question", [
    {
      d: "M9 5Q24 3 39.4 4.8Q44.2 6 44 11.4L43.4 27Q42.6 31.4 37.8 31.8L22.6 32.4L11.4 43.6L13 32.4L9.4 32.2Q5 31.4 4.6 26.8L4 11.2Q4.4 6 9 5Z",
      fill: "plum",
    },
    {
      d: "M18.8 14.4Q19.2 9.4 24.2 9.4Q30.2 9.8 29.4 14.6Q28.4 18 24.8 19Q24 19.8 24 22",
      w: 3,
    },
    { d: dot(24, 27.2), w: 3.8 },
  ]),
  /** Knows the way, when asked. */
  mentor: draw("stance-compass", [
    { d: ring(24, 25.6, 17.6, 17.4, -2.2, 0.24), fill: "paper", w: 2.8 },
    { d: "M20.6 5.2Q24 2.4 27.4 5.2L27 8.6L21 8.6Z", fill: "wood", w: 2 },
    { d: "M32.8 15.6L27.6 29.4L20.4 21.8Z", fill: "danger", w: 2 },
    { d: "M15.2 35.6L20.4 21.8L27.6 29.4Z", fill: "accent2", w: 2 },
  ]),
  teacher: draw("stance-book", [
    { d: "M3.6 12.2L3.4 41.4Q14 38.8 24 43Q34.2 38.6 44.6 41L44.4 12Z", fill: "accent2" },
    { d: "M24 12.6Q16.4 5.6 6.8 7.4L6.6 36.2Q16.6 34.4 24 40Z", fill: "paper" },
    { d: "M24 12.6Q31.8 5.4 41.2 7.2L41.4 36Q31.6 34.2 24 40Z", fill: "paper" },
    {
      d: "M11 14.2Q15.6 14 19.6 16.8M11 20.4Q15.6 20.2 19.6 23M11 26.6Q15.4 26.4 19.4 29M28.4 16.8Q32.6 14 37 14M28.4 23Q32.6 20.2 37 20.2",
      tone: "sub",
      w: 1.8,
    },
  ]),
  /** Sweeps the way clear. */
  "impediment-remover": draw("stance-broom", [
    { d: "M42.4 3.8L25.2 23.2", w: 4 },
    {
      d: "M20.6 17.8L30.8 27.2Q29.4 36.8 21 44.4Q9 41.4 4 29.8Q12.8 24.6 20.6 17.8Z",
      fill: "warning",
    },
    { d: "M17 21.4L27.4 31", w: 2.4 },
    { d: "M12.8 29.4L9.6 34.8M18.4 33.4L15.2 39.6M23 36.4L20.8 41.4", w: 2 },
    { d: "M31.4 41.6L35 39M33.6 45L40.4 43.4M38.4 38L41.6 36.6", tone: "sub", w: 2 },
  ]),
  /** What the organisation can turn into. */
  "change-agent": draw("stance-butterfly", [
    {
      d: "M23.4 22.6Q14 4 5.4 8.4Q0.8 18.6 10 23.8Q16.6 26.4 23.4 24.4Q12.4 26.4 10.8 33Q11 42 18 40.4Q23 36 23.8 26Z",
      fill: "accent3",
    },
    {
      d: "M24.8 22.6Q34 3.8 42.6 8Q47.2 18.2 38 23.6Q31.4 26.2 24.8 24.2Q35.8 26.2 37.4 32.8Q37.2 41.8 30.2 40.2Q25.2 35.8 24.4 26Z",
      fill: "accent3",
    },
    { d: `${dot(11.8, 15.6)}${dot(36.4, 15.4)}`, tone: "paper", w: 5.4 },
    { d: "M24.1 18.4L24.2 36.6", w: 4 },
    { d: "M23.6 17.6Q22 10.4 17.8 7.6M24.8 17.6Q26.4 10.4 30.4 7.4", w: 1.9 },
  ]),
  /** Keeps the fences round the team, not the team. */
  manager: draw("stance-fence", [
    { d: "M2.8 23.8L45.2 23.2M2.8 35L45.2 34.4", w: 2.8 },
    { d: "M6 43.4L6.2 14.6L10.6 9L15 14.4L14.8 43.2Z", fill: "wood" },
    { d: "M19.6 43.2L19.8 14.2L24.2 8.6L28.6 14L28.4 43Z", fill: "wood" },
    { d: "M33.2 43L33.4 14L37.8 8.4L42.2 13.8L42 42.8Z", fill: "wood" },
  ]),
  "note-taker": draw("stance-notepad", [
    { d: "M5.4 8.4L34 7.8L34.6 43.4L6 44Z", fill: "paper" },
    { d: "M11.6 4.8L11.8 11.6M19.6 4.6L19.8 11.4M27.6 4.4L27.8 11.2", w: 2.8 },
    { d: "M11.6 19L27.6 18.6M11.8 26L25 25.8M12 33L20.4 32.8", w: 2.2 },
    { d: "M40.2 14.6L45 18.2L30.8 36.8L25 38.8L25.6 32.8Z", fill: "warning", w: 2.2 },
  ]),
  "process-police": draw("stance-whistle", [
    {
      d: "M18.4 15.8L44.2 15L44.4 24.6L30.4 25.2Q32 41 18.4 41.4Q4.8 41 4.4 28.4Q5.2 16.4 18.4 15.8Z",
      fill: "danger",
    },
    { d: ring(18.2, 28.4, 5, 4.9, -2.2, 0.3), fill: "paper", w: 2.2 },
    { d: "M28.4 15.4L28.2 20", w: 2.8 },
    { d: "M9 11.4L5.8 7.2M17.6 9.8L16.8 4.4M26.2 10L28.2 5.4", tone: "sub", w: 2.2 },
  ]),
  "team-boss": draw("stance-crown", [
    { d: "M7.2 33.8L4.4 14.4L15.4 23.2L24 7.8L32.8 23L44 14L41.2 33.4Z", fill: "warning" },
    { d: "M7.4 34L41.2 33.4L41.4 41.4L7.6 42Z", fill: "danger" },
    { d: `${dot(4.6, 12)}${dot(24, 5.6)}${dot(43.8, 11.6)}`, w: 4.6 },
  ]),
  /** A letter carried from one to the other. */
  "go-between": draw("stance-letter", [
    { d: "M4 16.4L10.6 16.2M3.4 24.2L9 24M4.6 32L10.8 31.8", tone: "sub", w: 2.4 },
    { d: "M14.6 11.6L44.4 11L44.8 37.6L15 38.2Z", fill: "paper" },
    { d: "M15 38.2L26 25.6M44.8 37.6L33.6 25.4", w: 1.9 },
    { d: "M14.6 11.6L29.8 28L44.4 11", w: 2.4 },
    { d: ring(29.8, 27, 4, 4, -2.2, 0.3), fill: "danger", w: 2.2 },
  ]),
};

/** The purse the points come out of. */
export const PURSE = draw("stance-purse", [
  {
    d: "M16.4 14.6Q3.4 24.6 4.8 35.6Q6.8 44.2 24 44.2Q41.6 44 43.4 35.2Q44.2 24.2 31.6 14.4Z",
    fill: "wood",
  },
  { d: "M16.6 14.4Q9.8 9 11.4 4.8Q17.6 8 24 4.2Q30.6 8 36.8 4.4Q38.2 9 31.4 14.2Z", fill: "wood" },
  { d: "M14.4 15Q24 12.6 33.8 14.6", tone: "danger", w: 4 },
  { d: ring(24, 29.6, 7, 6.8, -2.2, 0.3), fill: "warning", w: 2.4 },
]);

/** Whose reading it is, on the rule and in its key: you, and the team. */
export const YOU = draw("stance-you", person(24, 16.4, 2, "accent", 3.2));
export const TEAM = draw("stance-team", [
  ...person(10.6, 19, 1.28, "info", 2.8),
  ...person(37.4, 19, 1.28, "info", 2.8),
  ...person(24, 21, 1.6, "info", 3),
]);
