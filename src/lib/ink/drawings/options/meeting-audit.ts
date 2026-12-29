import type { MeetingCadence, MeetingVerdict } from "@/lib/stores/workspace-types";
import type { AuditQuestionId } from "@/lib/meeting-audit/model";
import { r1 } from "../../rng";
import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person } from "../people";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* ---- How often: a calendar's working days, the meeting's own painted ---- */

const box = (x: number, y: number, w: number, h: number) =>
  `M${r1(x)} ${r1(y + 0.3)}L${r1(x + w)} ${r1(y)}L${r1(x + w + 0.2)} ${r1(y + h)}L${r1(x - 0.1)} ${r1(y + h + 0.2)}Z`;

/** `weeks` rows of five days under the calendar's binding, with the meeting on `on` of them. */
function weeks(name: string, rows: number, on: readonly number[]): InkDrawing {
  const h = 26 / rows;
  const at = (i: number) => box(5.2 + (i % 5) * 7.6, 16.6 + Math.floor(i / 5) * h, 7.2, h - 0.6);
  const middle = (i: number) => dot(9 + (i % 5) * 7.6, 16.2 + (Math.floor(i / 5) + 0.5) * h);
  const days = Array.from({ length: rows * 5 }, (_, i) => i);
  return draw(name, [
    { d: "M4.4 9.2Q4.4 6.6 7 6.6L41 6.2Q43.6 6.2 43.6 8.8L43.8 15.6L4.4 16Z", fill: "accent" },
    { d: "M14 3.6L14.2 9.4M34 3.4L34.2 9.2", w: 2.6 },
    {
      d:
        days
          .filter((i) => !on.includes(i))
          .map(at)
          .join("") || at(0),
      w: 1.3,
      tone: "sub",
    },
    { d: on.map(at).join(""), fill: "warning", w: rows > 2 ? 1.6 : 2 },
    // A dot on the day too: high contrast shows no paint.
    { d: on.map(middle).join(""), w: rows > 2 ? 2.4 : 3.6 },
  ]);
}

/** Three months' pages, the meeting on one of them. */
const QUARTER = draw("meets-quarterly", [
  { d: box(17.4, 5.4, 26, 26), fill: "paper" },
  { d: box(11, 10.8, 26, 26), fill: "paper" },
  { d: box(4.6, 16.4, 26, 27), fill: "paper" },
  { d: box(4.6, 16.4, 26, 6.4), fill: "accent" },
  { d: box(12.6, 28, 9.6, 9), fill: "warning", w: 2 },
  { d: dot(17.4, 32.6), w: 3.6 },
]);

export const RHYTHM_ART: Record<MeetingCadence, InkDrawing> = {
  daily: weeks("meets-daily", 1, [0, 1, 2, 3, 4]),
  weekly: weeks("meets-weekly", 1, [2]),
  fortnightly: weeks("meets-fortnightly", 2, [2]),
  monthly: weeks("meets-monthly", 4, [7]),
  quarterly: QUARTER,
};

/* ---- The five questions ---- */

export const QUESTION_ART: Record<AuditQuestionId, InkDrawing> = {
  purpose: draw("audit-purpose", [
    { d: ring(21, 27, 17, 17, -2.1, 0.25), fill: "danger" },
    { d: ring(21, 27, 10.6, 10.6, -1.6, 0.25), fill: "paper", w: 2 },
    { d: ring(21, 27, 4.4, 4.4, -1, 0.3), fill: "danger", w: 2 },
    { d: "M21.4 26.6L38.6 9.6", w: 2.6 },
    { d: "M37.4 10.8L38 4.8L43.4 3.6L43 9.4L44.6 10.4L39.6 14.8Z", fill: "warning", w: 1.9 },
  ]),
  people: draw("audit-people", [
    ...person(11.6, 17.4, 0.92, "accent2", 2),
    ...person(36.4, 17.2, 0.92, "warning", 2),
    ...person(24, 21.4, 1.24, "accent", 2.4),
  ]),
  outcome: draw("audit-outcome", [
    {
      d: "M9.4 12Q9.4 8.6 12.8 8.6L34 8.2Q37.4 8.2 37.4 11.6L37.8 39Q37.8 42.4 34.4 42.6L12.6 43Q9.2 43 9.2 39.6Z",
      fill: "paper",
    },
    { d: "M15.4 24.4L22.8 33L42 9.6", tone: "success", w: 5 },
  ]),
  length: draw("audit-length", [
    { d: ring(24, 25.4, 17.6, 17.6, -2.1, 0.25), fill: "paper" },
    { d: "M24 25.4L24 7.8Q41 9 41.6 25Z", fill: "accent2", w: 1.8 },
    { d: "M24 13.6L24 25.4L34.4 25.2", w: 3 },
    { d: "M24 38.4L24 40.6M8.8 25.4L11 25.4M37 25.4L39.2 25.4", w: 2 },
    { d: "M19.8 4.2L28.2 4", w: 3 },
  ]),
  energy: draw("audit-energy", [
    { d: "M39.4 19.4L43 19.4Q44.4 19.4 44.4 21L44.4 28.6Q44.4 30 43 30L39.6 30.2Z", fill: "sub" },
    {
      d: "M7 12.4L35.6 12Q39.4 12 39.4 15.8L39.6 33.6Q39.6 37.2 36 37.2L7.2 37.6Q3.8 37.6 3.8 34L3.6 16Q3.6 12.4 7 12.4Z",
      fill: "success",
    },
    { d: "M24.2 15.6L14.8 26.4L21 26.4L18.8 34L28.6 22.6L22.2 22.8Z", fill: "warning", w: 2 },
  ]),
};

/* ---- Keep, change or drop ---- */

export const VERDICT_ART: Record<MeetingVerdict, InkDrawing> = {
  keep: draw("verdict-keep", [
    { d: ring(24, 24, 19.6, 19.6, -2.1, 0.25), fill: "success" },
    { d: "M14.4 24.8L21.6 32.4L34.4 15.8", w: 5 },
  ]),
  change: draw("verdict-change", [
    {
      d: "M43.6 11.6Q46.4 19.4 40.4 24.4Q35.4 28.2 29.4 26L15.2 42Q11.2 45.6 6.8 42.2Q3 38.2 6.4 33.8L22.6 19.8Q20.6 13.4 24.8 8.6Q29.8 3.2 37.4 5.6L30.4 12.8L31.4 18L36.6 18.8Z",
      fill: "warning",
    },
    { d: ring(11, 37.8, 2.1, 2.1, -2, 0.3), w: 1.8 },
  ]),
  drop: draw("verdict-drop", [
    { d: "M9.6 15.4L38.4 14.8L35.4 41Q35 44 32 44L16 44.4Q13 44.4 12.8 41.4Z", fill: "danger" },
    { d: "M6 15.6L42 14.8", w: 3.8 },
    { d: "M18.8 14.6L19.4 7.6Q19.6 5.6 21.6 5.6L27 5.4Q29 5.4 29.2 7.4L29.6 14.2", w: 2.6 },
    { d: "M18.6 22.4L20 37M24.2 22.2L24.2 37M29.8 22.2L28.4 36.8", w: 2.2 },
  ]),
};

/** Nobody has said yet: a card with a question on it. */
export const NO_VERDICT = draw("verdict-none", [
  {
    d: "M10 8Q10 4.8 13.2 4.8L34.8 4.4Q38 4.4 38 7.6L38.6 40Q38.6 43.4 35.2 43.4L13 43.8Q9.8 43.8 9.8 40.6Z",
    fill: "paper",
  },
  { d: "M18.4 17.8Q18.8 12 24.4 12Q30.2 12.2 30 17.4Q29.6 21.4 25.4 23.4Q24 24.4 24.2 28", w: 3 },
  { d: dot(24.4, 34.4), w: 4 },
]);
