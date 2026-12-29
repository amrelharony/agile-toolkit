import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** A bug seen from above, for the pile. */
const bug = (x: number, y: number, fill: InkStroke["fill"]): InkStroke[] => [
  {
    d: `M${x - 6} ${y - 3}L${x - 10} ${y - 5.6}M${x - 7} ${y + 1.4}L${x - 11} ${y + 1.6}M${x - 6} ${y + 5}L${x - 9.4} ${y + 8}M${x + 6} ${y - 3}L${x + 10} ${y - 5.6}M${x + 7} ${y + 1.4}L${x + 11} ${y + 1.6}M${x + 6} ${y + 5}L${x + 9.4} ${y + 8}`,
    w: 1.8,
  },
  { d: ring(x, y + 1, 6.6, 7.6), fill },
  {
    d: `M${x} ${y - 2}L${x} ${y + 8}M${x - 5.6} ${y - 2.4}Q${x} ${y} ${x + 5.6} ${y - 2.4}`,
    w: 1.6,
  },
];

/** "What's the trouble?", one picture for each chip, by the trouble's id. */
export const TROUBLE_ART: Record<string, InkDrawing> = {
  /** One more parcel falls on a belt that is already running. */
  "mid-sprint-work": draw("work-dropped-on-the-belt", [
    {
      d: "M8 33.6L40 33.2Q45.6 33.6 45.4 38.6Q45 43.8 40 43.8L8.4 44Q2.8 43.6 2.8 38.8Q3 33.8 8 33.6Z",
      fill: "accent2",
    },
    { d: dot(9.4, 38.8) + dot(24, 38.6) + dot(38.8, 38.4), w: 4 },
    { d: "M5.4 22.4L17.4 22L17.6 33.2L5.8 33.4Z", fill: "wood" },
    { d: "M11.4 22.2L11.6 27", w: 1.8 },
    { d: "M24 10.4L38.4 8L40.6 22L26.2 24.4Z", fill: "danger" },
    { d: "M31.6 12.4L32.4 17.4" + dot(33, 20.4), w: 2.6 },
    { d: "M25.4 6.2L24.8 2.6M31.4 5.2L30.8 1.8M37.4 4.2L36.8 1.4", tone: "sub", w: 1.8 },
  ]),
  /** A crate with more in it than it holds. */
  "plan-too-much": draw("overfull-crate", [
    { d: "M9.6 27L6 12.4L15.8 10L19.6 27Z", fill: "accent" },
    { d: "M30 27L33.4 9L43 11.6L38 27Z", fill: "accent3" },
    { d: "M18 27L17.4 5.4L30.4 5L31 27Z", fill: "warning" },
    { d: "M21 10.6L27 10.4M21.2 15.4L25.4 15.2", w: 1.8 },
    { d: "M5.4 25.4L42.8 25L40.4 44L8.4 44.2Z", fill: "wood" },
    { d: "M6.8 34.6L41.4 34.4M15.4 25.4L16.6 44M32.8 25.2L31.8 44", w: 1.8 },
  ]),
  /** What the retro wrote, in the bin. */
  "retros-change-nothing": draw("notes-in-the-bin", [
    { d: "M12.4 23L8.4 9.6L20 6.4L24 23Z", fill: "warning" },
    { d: "M23.4 23L27.4 7L39 10L35 23Z", fill: "plum" },
    { d: "M13.4 12.4L18.4 11M14.6 16.4L18 15.4M30.6 12.6L35 13.8M29.8 16.6L33 17.4", w: 1.7 },
    { d: "M10.4 21.4L37.6 21L34.8 44.2L13.4 44.4Z", fill: "info" },
    { d: "M8 21.4L40 21", w: 3 },
    { d: "M18.4 27L19.6 39.4M24 27L24 39.4M29.8 26.8L28.6 39.2", w: 1.8 },
  ]),
  /** A flag with nothing on it but the question. */
  "no-sprint-goal": draw("flag-without-a-goal", [
    {
      d: "M9.6 6.4Q18.6 2.6 26.6 6.6Q34.4 10 43.4 6.4L43.8 28.2Q34.8 31.6 26.8 28.2Q18.8 24.6 10 28.4Z",
      fill: "accent",
    },
    { d: "M21.4 13.2Q22 9.6 26.4 10Q31 10.6 30.6 14.4Q30 17.4 26.6 18.2L26.4 20.4", w: 2.8 },
    { d: dot(26.2, 24.4), w: 3.6 },
    { d: "M9.4 3.4L10 44.2", w: 3 },
    { d: "M3.4 44.4L21 44.2", w: 2.6 },
  ]),
  /** A parcel in front of a barrier that stays down. */
  "waiting-on-others": draw("closed-barrier", [
    { d: "M22.6 29L41 28.8L41.2 44L22.8 44.2Z", fill: "accent2" },
    { d: "M31.6 29L31.8 35", w: 1.8 },
    { d: "M4.4 10.4L13.4 10.2L13.8 44.2L4 44.4Z", fill: "wood" },
    { d: "M8.8 14.6L45.4 14.2L45.6 23L9 23.4Z", fill: "paper" },
    {
      d: "M20 14.6L26.6 14.4L22.6 23.2L16 23.2ZM34 14.4L40.6 14.2L36.6 23L30 23.2Z",
      fill: "danger",
      w: 1.6,
    },
    { d: disc(8.8, 6.6, 3.4), fill: "danger", w: 2 },
  ]),
  /** Five balls in the air and two hands. */
  "too-much-wip": draw("juggling-too-much", [
    { d: "M14.6 44.2Q14.8 31.4 24 31Q33.4 31.4 33.6 44Z", fill: "accent" },
    { d: "M16.6 36.4Q9.4 35 7.4 28.6M31.6 36.2Q38.8 34.8 40.8 28.4", w: 3 },
    { d: ring(24, 23.6, 6, 6.2), fill: "paper" },
    { d: "M21.8 25.6Q24 24 26.4 25.4" + dot(21.6, 21.8) + dot(26.6, 21.6), w: 1.8 },
    { d: ring(6.4, 20.4, 4, 4), fill: "danger" },
    { d: ring(12.4, 9, 4, 4), fill: "warning" },
    { d: ring(24.4, 6, 4, 4), fill: "accent2" },
    { d: ring(36.4, 9.4, 4, 4), fill: "plum" },
    { d: ring(41.8, 20.6, 4, 4), fill: "success" },
  ]),
  /** The increment on the screen, and nobody on the chairs. */
  "review-skipped": draw("empty-chairs", [
    { d: "M8.6 3.6L39.4 3.2L39.6 19.6L8.8 19.8Z", fill: "paper" },
    {
      d: "M14 16.4L14 11.6M20.6 16.4L20.6 8.8M27.2 16.2L27.2 12.6M33.8 16.2L33.8 7",
      tone: "accent2",
      w: 3.2,
    },
    {
      d: "M5 37L4 44.4M13 37L14 44.4M20 37L19 44.4M28 37L29 44.4M35 37L34 44.4M43 37L44 44.4",
      w: 2,
    },
    { d: "M3.6 26L14.2 25.8L14.6 37.4L3.4 37.6Z", fill: "wood" },
    { d: "M18.6 26L29.2 25.8L29.6 37.4L18.4 37.6Z", fill: "wood" },
    { d: "M33.6 26L44.2 25.8L44.6 37.4L33.4 37.6Z", fill: "wood" },
  ]),
  /** A list that rolls on past the table, with a star for the wishes. */
  "wish-list-backlog": draw("endless-list", [
    { d: "M8.6 3.4L31.4 3L31.8 36L9 36.2Z", fill: "paper" },
    {
      d: "M13.4 9.6L25 9.4M13.4 15.4L27 15.2M13.4 21.2L23.6 21M13.4 27L27 26.8M13.6 32L21 31.8",
      tone: "sub",
      w: 1.9,
    },
    {
      d: "M5.4 35.6L36.4 35.2Q41 35.8 41 39.8Q40.8 44 36.4 44.2L6.6 44.4Q10.4 42.8 10.2 39.8Q9.8 36.6 5.4 35.6Z",
      fill: "warning",
    },
    { d: "M36.4 35.4Q32.6 36.2 33 39.8Q33.6 42 36 41.4", w: 1.8 },
    {
      d: "M35.6 6L38 11.4L43.8 12L39.4 15.8L40.8 21.6L35.6 18.4L30.4 21.6L31.8 15.8L27.4 12L33.2 11.4Z",
      fill: "warning",
      w: 2,
    },
  ]),
  /** Three of them, one on top of the other two. */
  "bugs-pile-up": draw("pile-of-bugs", [
    ...bug(12.4, 33, "warning"),
    ...bug(35.6, 33, "moss"),
    ...bug(24, 13.6, "danger"),
  ]),
  /** One tick in a ring, another in a box: not the same thing. */
  "done-unclear": draw("two-kinds-of-done", [
    { d: ring(12.8, 15.4, 10, 10.2), fill: "success" },
    { d: "M7.6 15.6L11.6 19.8L18.4 10.6", w: 3 },
    { d: "M26.6 5.4L45.2 5L45.6 25.2L27 25.6Z", fill: "warning" },
    { d: "M31 15.6Q33.4 17.8 34.4 20.8Q37 13.4 41.8 9.6", tone: "danger", w: 2.6 },
    { d: "M15.4 34L33 33.8M15.4 41L33 40.8", w: 3 },
    { d: "M29.4 29.8L19 45", w: 2.6 },
  ]),
  /** Two people change places, again. */
  "teams-reshuffled": draw("people-swapped", [
    { d: "M3.6 37Q3.8 28 12 27.8Q20.2 28 20.4 37Z", fill: "accent2" },
    { d: ring(12, 20.6, 5, 5.2), fill: "paper" },
    { d: "M27.6 37Q27.8 28 36 27.8Q44.2 28 44.4 37Z", fill: "plum" },
    { d: ring(36, 20.6, 5, 5.2), fill: "paper" },
    { d: "M12.4 11Q23.4 1.4 34.6 10M35.6 3.8L35.4 10.8L28.4 10.4", w: 2.6 },
    { d: "M35.6 40.4Q24.4 47.6 13.4 41M12.6 46.4L12.6 40.2L19 40.4", w: 2.6 },
  ]),
  /** The calendar slides downhill. */
  "dates-slip": draw("calendar-sliding", [
    { d: "M2.6 27.4L45.6 44.2L2.8 44.4Z", fill: "wood" },
    { d: "M22.6 9.6L44 18L35.4 39.8L14 31.4Z", fill: "paper" },
    { d: "M22.6 9.6L44 18L41.4 24.6L20 16.2Z", fill: "danger" },
    { d: "M27 14.2L28.8 9.6M36.6 18L38.4 13.4", w: 2.6 },
    { d: "M24.4 24L31.4 32M32.6 25.4L23.4 30.6", w: 2.4 },
    { d: "M4 11.4L13.4 15M3.6 17.8L10.4 20.4", tone: "sub", w: 2 },
  ]),
};

/**
 * What the team does with a pattern: it hangs up, it grows, or it goes in the drawer.
 * No tick on the card: it stands on every "Using" button, pressed or not.
 */
export const STATUS_ART: Record<"using" | "trying" | "not-now", InkDrawing> = {
  using: draw("pattern-pinned-up", [
    { d: "M8 11.4L40 10.8L40.6 43.6L8.6 44.2Z", fill: "warning" },
    { d: "M15 24L33.8 23.6M15.2 33.4L28 33.2", w: 3 },
    { d: ring(24, 9.4, 5.8, 5.8), fill: "danger" },
  ]),
  trying: draw("pattern-seedling", [
    { d: "M24 32Q23.4 23 24.4 14.4", w: 3 },
    { d: "M23.8 23.4Q10.6 24.4 6.8 11.6Q21 9.6 23.8 23.4Z", fill: "success" },
    { d: "M24.6 17.4Q25.6 4.6 41 4.2Q40.4 17.8 24.6 17.4Z", fill: "success" },
    { d: "M13.4 33L34.8 32.8L31.6 44.4L16.6 44.6Z", fill: "wood" },
    { d: "M10.6 32L37.4 31.8", w: 3.4 },
  ]),
  "not-now": draw("pattern-in-the-drawer", [
    { d: "M13.6 25L12.8 6.6L34.2 6L35 25Z", fill: "accent3" },
    { d: "M18.6 12.6L29 12.4M18.8 17.4L26 17.2", w: 1.8 },
    { d: "M3.6 23L44.4 22.6L44 43.6L4.2 44Z", fill: "wood" },
    { d: "M17.6 32Q24 35.6 30.4 31.8", w: 3 },
  ]),
};

/** A pattern's language: about the people, or about how the work flows. */
export const LANGUAGE_ART: Record<"po" | "vs", InkDrawing> = {
  po: draw("product-organization", [
    {
      d: "M2.8 40Q3 29.4 12 29Q18 29.4 19.4 34M45.2 40Q45 29.4 36 29Q30 29.4 28.6 34",
      fill: "accent3",
    },
    { d: ring(12, 21, 5.4, 5.6), fill: "paper" },
    { d: ring(36, 21, 5.4, 5.6), fill: "paper" },
    { d: "M13 44.2Q13.2 29.4 24 29Q34.8 29.4 35 44.2Z", fill: "accent2" },
    { d: ring(24, 18, 7, 7.2), fill: "paper" },
  ]),
  vs: draw("value-stream", [
    {
      d: "M3 21Q10.4 11.6 19 17.6Q26.6 22.8 32 16.4L28.6 11.6L45.4 12.4L41 28.6L37.4 23.8Q27.4 35 16.4 28.6Q9.4 24.4 3.4 32.6Z",
      fill: "info",
    },
    { d: "M9.6 22.4Q15.4 19.4 21 23.6Q26 26.4 30.6 23.4", tone: "accent2", w: 2 },
    { d: "M6 39.6Q12.4 34.8 19.4 38.4Q26 41.4 32 37", tone: "sub", w: 2 },
  ]),
};
