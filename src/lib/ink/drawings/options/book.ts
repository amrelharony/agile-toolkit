import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import type { PrintThemeName } from "@/lib/comics/print-themes";

/**
 * The habit each of the book's stories is about. A mark stands on its poster's
 * printed colour, so it has the one ink and the colour of what it stands on
 * (`paper`), no paint of its own. Few lines and heavy ones: it is drawn at 24 px.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

export const HABIT_MARK: Record<PrintThemeName, InkDrawing> = {
  /** A target. */
  Focus: draw("habit-focus", [
    { d: ring(24, 24, 19, 18.8, -2.2, 0.25), w: 4 },
    { d: ring(24, 24, 10, 9.8, -1.4, 0.25), w: 4 },
    { d: dot(23.8, 24), w: 6.4 },
  ]),
  /** A hand up: I'll take it. */
  Ownership: draw("habit-ownership", [
    {
      d: "M14.6 44L14.4 36.4Q8.4 31.8 5.8 25.4Q4.8 21.4 7.8 20.8Q10.8 20.6 13.4 25.4L14.6 10.4Q14.8 7 17.6 7.2Q20.4 7.4 20.4 10.8L21.2 6.4Q21.8 3.4 24.4 3.8Q27 4.2 26.8 7.6L27.2 9.2Q28.4 6.4 31 7Q33.4 7.8 33 11L32.8 16Q34.4 13.4 36.8 14.4Q39 15.6 38.2 19.2L36.4 30Q35.6 34.6 32.8 37L32.6 44Z",
      w: 3.6,
    },
    { d: "M20.4 11L20.8 22M26.8 8.6L26.8 22M33 12L31.8 23", w: 3 },
  ]),
  /** An ear: what do they need? */
  "Real needs": draw("habit-real-needs", [
    {
      d: "M10.6 20.6Q9.6 4.6 24.6 4.2Q38.8 4.6 38.2 19Q37.6 26 32 30.4Q28.6 33.4 28 37.4Q26.8 44.4 20.4 44Q14.2 43.2 13.8 36.6",
      w: 4,
    },
    {
      d: "M17.4 21.4Q17 11.6 24.8 11.4Q32 11.8 31.4 18.8Q30.8 22.6 26.6 23.4Q22 24.6 24.2 30.4",
      w: 3.6,
    },
  ]),
  /** Two people's words, side by side. */
  Trust: draw("habit-trust", [
    {
      d: "M20.8 18.6L40 18.2Q44.4 18.4 44.4 22.8L44.2 31.4Q44.2 35.8 40 35.8L39.4 43.6L31.4 36L20.8 36.2Q16.4 36.2 16.4 31.8L16.4 23Q16.4 18.6 20.8 18.6Z",
      w: 3.6,
    },
    {
      d: "M8 4.6L26.6 4.2Q31 4.4 31 8.6L30.8 17.2Q30.8 21.4 26.6 21.6L16.4 21.8L8.8 29.4L8.6 21.8Q3.8 21.6 3.8 17.4L3.6 9Q3.6 4.6 8 4.6Z",
      fill: "paper",
      w: 3.6,
    },
  ]),
};
