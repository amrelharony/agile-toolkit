import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import type { CardHabit } from "@/lib/kudos/card-designs";

/**
 * What each kind of kudos card thanks, for the picker, and the wall's bell. A
 * habit's drawing goes on its card's printed colour, so it has the one ink and the
 * colour of what it stands on (`paper`), no paint of its own.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** An arrow in the middle of a target. */
const FOCUS = draw("kudos-focus", [
  { d: ring(21.6, 26, 17.4, 17.2, -2.2, 0.25) },
  { d: ring(21.8, 26, 10.4, 10.2, -1.4, 0.25) },
  { d: dot(21.8, 26), w: 6 },
  { d: "M22 25.8L38.4 9.8", w: 3 },
  { d: "M35.4 12.8L35.6 6.4L41 3.6L41 8.4L45 8.6L42.2 13.4Z", fill: "ink", w: 1.6 },
]);

/** A hand up: I'll take it. */
const OWNERSHIP = draw("kudos-ownership", [
  {
    d: "M15.2 43.6L15 37.4Q10.6 33.4 8.2 27.6Q6.8 24 9.4 23Q11.8 22.4 13.6 25.6L16 29.2L15.4 12.4Q15.4 9.2 18 9.2Q20.6 9.2 20.8 12.4L21 7Q21.2 3.8 23.8 3.8Q26.4 3.8 26.4 7L26.6 9.6Q27 6.8 29.4 7Q32 7.2 32 10.4L31.8 15Q32.4 12.6 34.6 12.8Q37 13.2 36.8 16.4L36 29Q35.6 34.4 32.6 37.6L32.4 43.4",
  },
  { d: "M20.8 12.4L21.2 22.6M26.6 9.6L26.4 22.4M31.8 15L31.2 23.4", w: 2.2 },
  { d: "M12.6 43.8L35 43.2", w: 3 },
]);

/** Somebody real under the glass. */
const REAL_NEEDS = draw("kudos-real-needs", [
  { d: "M32 32.6L43 43.6", w: 5.4 },
  { d: ring(20.8, 20.8, 17, 16.8, -2.1, 0.25), fill: "paper" },
  { d: ring(20.8, 15.6, 4.6, 4.8, -1.8, 0.25), fill: "ink", w: 2 },
  { d: "M11.8 31Q12 23 20.8 23Q29.6 23 29.8 30.8Q21 36.8 11.8 31Z", fill: "ink", w: 2 },
]);

/** Two people's words, side by side. */
const TRUST = draw("kudos-trust", [
  {
    d: "M20.4 17.4L40.2 17Q44.4 17 44.4 21.2L44.4 32Q44.4 36.2 40.4 36.2L39.8 43.8L32 36.4L20.6 36.6Q16.4 36.6 16.4 32.4L16.2 21.6Q16.2 17.4 20.4 17.4Z",
  },
  {
    d: "M7.4 4.4L26.8 4Q31 4 31 8.2L31.2 19.2Q31.2 23.4 27 23.4L16 23.6L8.8 30.6L8.6 23.8Q3.8 23.8 3.8 19.6L3.6 8.6Q3.6 4.4 7.4 4.4Z",
    fill: "paper",
  },
  { d: "M10.6 11.2L24.4 10.8M10.8 16.8L20.6 16.6", w: 2.4 },
]);

/** A heart, for whatever has no card of its own. */
const OPEN = draw("kudos-open", [
  {
    d: "M24.2 40.4Q8.4 30.2 7.6 20.4Q7.4 12 15 11.4Q21.2 11.4 24 18Q26.6 11.2 33 11.2Q40.8 11.8 40.4 20.4Q39.6 30.4 24.2 40.4Z",
    fill: "ink",
  },
  { d: "M24 3.6L24 6.6M10.4 4.4L12.4 7M37.8 4.2L35.8 6.8", w: 2.4 },
]);

export const HABIT_ART: Record<CardHabit, InkDrawing> = {
  Focus: FOCUS,
  Ownership: OWNERSHIP,
  "Real needs": REAL_NEEDS,
  Trust: TRUST,
  Open: OPEN,
};

const HAND_BELL: InkStroke[] = [
  { d: "M27.6 14.4L32.8 5.4Q34.4 3.6 36.4 4.8Q38.4 6.2 37.4 8.4L32 17.2Z", fill: "wood", w: 2.4 },
  { d: ring(17.4, 36.2, 3.6, 3.6, -1.6, 0.25), fill: "ink", w: 1.6 },
  {
    d: "M8.4 27.8Q15.6 24.6 18.6 18.4Q22 11.4 28.6 12.8Q36 16.4 34.8 23Q31.8 30.2 33.6 38Q34 41.2 31 40.8Q19.4 36.8 8.6 31.8Q5.8 29.8 8.4 27.8Z",
    fill: "accent3",
  },
];

/** A hand bell, for the page's corner. */
export const BELL = draw("kudos-bell", HAND_BELL);
export const BELL_RINGING = draw("kudos-bell-ringing", [
  ...HAND_BELL,
  { d: "M4.4 17.6Q6 12.8 10.2 10.4M41.8 30Q43.8 34.6 42.2 39.4", w: 2.6 },
]);
