import type { DeepCheckId, StoryFlagId } from "@/lib/backlog/health";
import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The four DEEP checks, and what can be the matter with a story. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

export const CHECK_ART: Record<DeepCheckId, InkDrawing> = {
  /** A story card, close enough to read. */
  detailed: draw("deep-detailed", [
    { d: "M5 5.6L34.6 5L34.8 34.4L5.4 35Z", fill: "paper" },
    { d: "M10.4 12.4L28.4 12M10.4 18.6L18.4 18.4M10.4 24.6L15.6 24.4", tone: "sub", w: 2.4 },
    { d: "M36.4 36.6L43.8 43.8", w: 4.6 },
    { d: ring(28.6, 28.2, 11, 11, -2.2, 0.3), fillD: disc(28.6, 28.2, 11), fill: "accent2", w: 3 },
    { d: "M22.6 25.2L34.4 25M22.8 31.4L31.6 31.2", w: 3 },
  ]),
  /** A card against a ruler. */
  estimated: draw("deep-estimated", [
    { d: "M7.4 5.6L36.8 5L37 25.4L7.6 26Z", fill: "paper" },
    { d: "M13 12L30.8 11.6M13 18.4L23.4 18.2", tone: "sub", w: 2.4 },
    { d: "M4 31L44.2 30.6L44 42.8L4.2 43.2Z", fill: "accent2" },
    { d: "M9.4 31.4L9.4 37.6M15.8 31.4L15.8 35M22.2 31.4L22.2 37.6M28.6 31.4L28.6 35", w: 2 },
    { d: "M35 31.4L35 37.6M40 31.4L40 35", w: 2 },
  ]),
  /** Something is coming up. */
  emergent: draw("deep-emergent", [
    { d: "M24 30.6Q24.4 22 23.2 14.4", w: 2.8 },
    { d: "M23.4 18.6Q12.4 20.2 8.2 9.2Q19.4 6.6 23.4 18.6Z", fill: "success" },
    { d: "M23.8 14.4Q24.2 4.2 37.6 4.4Q37 15.4 23.8 14.4Z", fill: "success" },
    { d: "M12.6 36.8L35.4 36.6L32.6 44.4L15.8 44.6Z", fill: "wood" },
    { d: "M10 30.8L38 30.4L38 36.6L10.2 36.8Z", fill: "wood" },
  ]),
  /** First things first. */
  prioritized: draw("deep-prioritized", [
    { d: "M16.4 4.8L44 4.4L43.8 14L16.6 14.4Z", fill: "accent2" },
    { d: "M16.4 19.4L38.4 19L38.4 28.8L16.6 29.2Z", fill: "paper" },
    { d: "M16.4 34L32.4 33.8L32.2 43.4L16.6 43.8Z", fill: "paper" },
    { d: "M4.6 7.2L7.8 4.8L7.8 14.4", w: 2.6 },
    { d: "M4.2 21.4Q6.4 18 9 20Q11 22.6 4.4 28.8L10.4 28.6", w: 2.4 },
    { d: "M4.4 34.4Q9.6 32.6 9.4 36.4Q9 38.6 6.6 38.6Q10.4 38.8 9.8 41.8Q8 44.8 4.2 43", w: 2.4 },
  ]),
};

/** Small, one before each flag's words. */
export const FLAG_ART: Record<StoryFlagId, InkDrawing> = {
  /** A title nobody can read. */
  vague: draw("flag-vague", [
    { d: "M4.4 8.4L43.6 7.8L43.8 39.6L4.6 40.2Z", fill: "paper", w: 3 },
    {
      d: "M10.8 21Q13.4 13.4 16.4 20.6Q19.4 27.6 22.4 20.4Q25.4 13 28.4 20.2Q31.4 27.4 37 18",
      tone: "warning",
      w: 3.6,
    },
    { d: "M11.6 32.6L23.4 32.4", tone: "sub", w: 2.8 },
  ]),
  /** A checklist with nothing beside its boxes. */
  "no-criteria": draw("flag-no-criteria", [
    { d: "M8.4 4.4L39.6 4L39.8 43.6L8.6 44Z", fill: "paper", w: 3 },
    {
      d: "M14.6 11L24.2 10.8L24.4 20.2L14.8 20.4ZM14.6 27.4L24.2 27.2L24.4 36.6L14.8 36.8Z",
      tone: "warning",
      w: 3,
    },
    { d: "M29.4 16L33.8 16M29.4 32.4L33.8 32.4", tone: "sub", w: 3 },
  ]),
  /** A card for the estimate, and no number on it. */
  "no-points": draw("flag-no-points", [
    { d: "M10.4 4.6L37.4 4.2L37.8 43.4L10.6 43.8Z", fill: "paper", w: 3 },
    {
      d: "M18.2 18.8Q18.4 12 24.6 12.2Q30.8 12.8 29.8 18.6Q28.6 22.6 24.4 24.4L24.2 28.4",
      tone: "warning",
      w: 3.6,
    },
    { d: dot(24.2, 34.6), tone: "warning", w: 4.6 },
  ]),
  /** More than one sprint can lift. */
  "too-big": draw("flag-too-big", [
    { d: ring(24, 11.4, 7, 6.8, -2.2, 0.3), w: 3.4 },
    { d: "M13.6 17.8L34.4 17.6L43.6 43.2L4.6 43.6Z", fill: "warning", w: 3 },
    { d: "M16.6 31.4L31.6 31.2", w: 3 },
  ]),
  /** Left so long that something lives there. */
  stale: draw("flag-stale", [
    { d: "M5 5L43.4 4.6M5 5L4.6 43.4", w: 3.4 },
    { d: "M5 5L36.4 36.2", w: 2.6 },
    { d: "M20.6 5Q17.6 10.6 18.2 18.2Q10.6 17.6 4.8 20.6", w: 2.6 },
    { d: "M37.4 5Q30.8 16.6 31.4 31.4Q16.6 30.8 4.6 37.4", w: 2.6 },
    { d: "M41.6 5L41.6 14.8", tone: "sub", w: 2 },
    { d: dot(41, 18.6), w: 7 },
  ]),
};
