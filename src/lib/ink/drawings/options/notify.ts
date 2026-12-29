import { dot, ring } from "../../pen";
import { OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What a line in Activity is about. Shown at about 32 px, so each is big and has few lines. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: 2.8,
  opaque: true,
  strokes,
});

/**
 * Paper under a painted shape that stands in front of another. Paint alone lets
 * the lines behind it through at this size (`opaque` is for rich art).
 */
const under = (d: string): InkStroke => ({ d, fill: "paper", cut: true, w: 1 });

const RIBBON = "M37.8 3.4L26.8 3.4L19.6 18.4L31.2 21.4Z";
const DISC = ring(24, 30.8, 13.4, 13.4, -2.2, 0.3);
const PIN = ring(24, 8.4, 4.4, 4.4, -2, 0.3);

/** Up a stair, with a flag on the step that was reached. */
export const LEVEL_UP = draw("activity-level", [
  {
    d: "M3.6 43.6L3.8 33.4L16.4 33L16.6 23.6L29.4 23.2L29.6 14L44 13.6L44.2 43.4Z",
    fill: "accent",
  },
  { d: "M4.8 21.6L18.6 7.8M9.4 7.2L19 7.2L19.2 16.8", w: 3 },
]);

/** A medal on its ribbon. */
export const BADGE = draw("activity-badge", [
  { d: "M10.4 3.6L21.6 3.2L28.6 18.4L17 21.4Z", fill: "paper" },
  under(RIBBON),
  { d: RIBBON, fill: "danger" },
  under(DISC),
  { d: DISC, fill: "warning" },
  { d: "M18 31.4L22.4 35.8L30.4 26.2" },
]);

/** The flag of a challenge, at the top of its pole. */
export const CHALLENGE = draw("activity-challenge", [
  { d: "M12 4.4L41.6 8L34.4 16.2L41 24.8L12.4 26Z", fill: "success" },
  { d: "M11.6 3.6L12.4 44", w: 3.2 },
  { d: "M4.4 44.2Q14 43 24 44.2", tone: "sub", w: 2 },
  { d: "M18.4 15L22.4 19L29 11.4" },
]);

export const PRESTIGE = draw("activity-prestige", [
  { d: "M8 39.6L4 13.4L15.8 22.8L24 6.6L32.2 22.6L44 13L40.2 39.4Z", fill: "warning" },
  { d: "M8 32.4L40.4 32.2" },
  { d: `${dot(24, 26)}`, w: 4 },
]);

/** A card with a heart on it. */
export const KUDOS = draw("activity-kudos", [
  { d: "M5 8.4L41.6 5.6L43.8 38.8L7.4 42Z", fill: "paper" },
  {
    d: "M24.8 34.4Q12.6 26.6 14 19.6Q17.6 12.4 24 18.6Q29.4 11.4 34.4 17.8Q36.8 25.2 24.8 34.4Z",
    fill: "danger",
  },
]);

/** A jar full to its lid. */
export const FULL = draw("activity-full", [
  {
    d: "M11 13.4Q6.6 16.6 6.8 21L7 39.6Q7.4 43.8 12 44L36.4 43.8Q41 43.4 41.2 39.2L41.4 20.6Q41.2 16.2 37.2 13.2Z",
    fill: "accent",
  },
  { d: "M10 5L38 4.6L38.2 12.8L10.2 13.2Z", fill: "warning" },
  { d: "M13.4 23.4L13.6 33.6", w: 2.6 },
]);

/** A box that came along to the new place. */
export const CARRIED = draw("activity-carried", [
  { d: "M5.6 18.8L42.4 18.2L41 43.2L7 43.6Z", fill: "wood" },
  { d: "M3.6 11L44.4 10.4L44.6 18.4L3.8 19Z", fill: "wood" },
  { d: "M18 27.2L30 27" },
]);

/** The page of what happened while nobody was told. */
export const RECAP = draw("activity-recap", [
  { d: "M8.6 4.6L38.6 4L39.8 43.2L9 43.8Z", fill: "paper" },
  { d: `${dot(15.6, 14)}${dot(15.8, 24)}${dot(16, 34)}`, tone: "accent", w: 5.4 },
  { d: "M22.4 14L32.6 13.8M22.6 24L30 23.8M22.8 34L33 33.8", w: 2.8 },
]);

/** A slip that was pinned up. */
export const NOTE = draw("activity-note", [
  { d: "M6 9.4L41.8 8.4L43 33.2L33.4 43.2L6.6 43.8Z", fill: "warning" },
  { d: "M43 33.2L32.8 33.6L33.4 43.2", w: 2.2 },
  { d: "M14 20.6L34.6 20M14.2 29.4L26 29", w: 2.6 },
  under(PIN),
  { d: PIN, fill: "danger" },
]);

/** By the row's kind; a kind this build doesn't know is a note. */
export const ACTIVITY_ART: Readonly<Record<string, InkDrawing>> = {
  "level-up": LEVEL_UP,
  achievement: BADGE,
  challenge: CHALLENGE,
  prestige: PRESTIGE,
  kudos: KUDOS,
  "xp-cap": FULL,
  "carried-over": CARRIED,
  recap: RECAP,
  note: NOTE,
};
