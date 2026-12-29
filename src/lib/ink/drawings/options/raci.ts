import type { ActivityIssueKind, LoadWarningKind } from "@/lib/raci/model";
import type { RaciLetter } from "@/lib/stores/workspace-types";
import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What each letter asks of somebody, what the checks find, and a role held by a group. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

export const LETTER_ART: Record<RaciLetter, InkDrawing> = {
  /** Responsible: sleeve rolled up, spanner in the fist. */
  R: draw("raci-does-it", [
    {
      d: "M30 10.6L17.8 10.2Q13.6 3.4 4.8 5.6L10.4 11.2L10 17.8L4.4 22.2Q13 25.4 17.4 18.8L44.2 19.4L44.4 11Z",
      fill: "info",
    },
    { d: "M22.6 24L23.4 35.4L36 35.4L37.2 24Z", fill: "paper" },
    {
      d: "M20.6 8.4Q29.6 5 38.4 8Q41.6 16 38.8 25Q29.8 28.2 21 25.4Q18 17 20.6 8.4Z",
      fill: "paper",
    },
    { d: "M25.8 7.2L26 16.8M30.4 6.6L30.6 16.8M35 7.2L35 16.8", w: 1.9 },
    { d: "M20.4 21.6Q28 18.4 33.6 21.2", w: 1.9 },
    { d: "M21.6 37.4L20 45L40.8 45L38.4 37.2Z", fill: "accent" },
    { d: "M19.4 31.6Q29.8 30.2 40 31.4L40.4 37.6Q29.8 39 19 37.8Z", fill: "accent" },
  ]),
  /** Accountable: the one whose stamp is on it. */
  A: draw("raci-signs-for-it", [
    {
      d: "M4 20.4Q24 19.4 44 20Q44.8 32 44.2 44Q24 45 4.2 44.2Q3.4 32 4 20.4Z",
      fill: "paper",
    },
    {
      d: "M8 27.2L13.4 25L18.8 26.8Q19.6 36 13.6 39.4Q7.2 36 8 27.2Z",
      fill: "plum",
      w: 2,
    },
    { d: "M28.4 11.6L26.8 22.6L36.6 22.4L34.6 11.4Z", fill: "wood" },
    { d: ring(31.5, 8.4, 6, 5.4, -2.2, 0.3), fill: "wood" },
    { d: "M22.4 22.6Q31.6 21.2 41 22.2L41.4 31.4Q31.6 32.6 21.8 31.8Z", fill: "plum" },
    { d: "M22 38.4L38.6 38", tone: "sub", w: 2.2 },
  ]),
  /** Consulted: asked, and answering. */
  C: draw("raci-asked", [
    {
      d: "M29.6 15.4Q44.8 15.4 44.6 26.4Q44.4 32.4 39.8 35L41.6 42.6L33.4 37Q15.4 38.4 15.2 26.4Q15.4 15.8 29.6 15.4Z",
      fill: "moss",
    },
    {
      d: "M18.4 4.8Q33.4 4.8 33.2 14.8Q33 24.4 18 24.4L9.4 31.4L10 22.8Q3.4 20.4 3.6 14.4Q4 5 18.4 4.8Z",
      fill: "paper",
    },
    { d: `${dot(12, 14.8)}${dot(18.4, 14.6)}${dot(24.8, 14.8)}`, w: 3.4 },
    { d: "M25 30.4L37 30", tone: "sub", w: 2.2 },
  ]),
  /** Informed: the letter tells them. */
  I: draw("raci-told", [
    { d: "M4.6 20.6L24 6.2L43.6 20.4L43.4 30L4.8 30Z", fill: "wood" },
    { d: "M10.4 33L10 10.6Q24 9.6 38 10.4L37.8 33Z", fill: "paper" },
    { d: "M15.8 16.6L32 16.2M15.8 22L27.6 21.8", tone: "sub", w: 2.2 },
    {
      d: "M4.6 20.6L20.4 32.4L24 30.2L27.8 32.4L43.6 20.4Q44.4 32 43.8 43Q24 44.2 4.2 43.2Q3.6 32 4.6 20.6Z",
      fill: "wood",
    },
    { d: "M4.6 42.8L20.4 32.4M43.4 42.6L27.8 32.4", w: 2 },
  ]),
};

/** Three heads for one column: a team, a department, a board. */
export const GROUP_OF_PEOPLE = draw("raci-group", [
  { d: "M3.4 38Q4 25.6 13 25.4Q21.4 25.6 22.4 38Z", fill: "accent2" },
  { d: ring(13, 17.4, 6.4, 6.6, -2.2, 0.3), fill: "accent2" },
  { d: "M25.8 38Q26.6 25.6 35.2 25.4Q44 25.6 44.8 38Z", fill: "wood" },
  { d: ring(35, 17.4, 6.4, 6.6, -1.6, 0.3), fill: "wood" },
  { d: "M11.4 43.6Q12 29 24 28.8Q36.2 29 36.8 43.4Z", fill: "accent3" },
  { d: ring(24, 19.6, 8, 8.2, -2, 0.3), fill: "accent3" },
]);

const SHIELD = "M8 11.4L19 7.2L30 11Q31.6 29.4 19.2 36.4Q6.4 29.6 8 11.4Z";

export const CHECK_ART: Record<ActivityIssueKind | LoadWarningKind, InkDrawing> = {
  /** Nobody in the seat of the one who answers for it. */
  no_a: draw("raci-empty-seat", [
    { d: "M13.4 27L11.8 44.4M36.4 27.2L37.6 44.4M18.4 33L18 40M30.8 33L31 40", w: 2.6 },
    { d: "M13 5.4Q24 4 35.2 5.2Q36.4 16 35 27.4L13.2 27.6Q12 16 13 5.4Z", fill: "danger" },
    {
      d: "M18.6 11.6L24 9.6L29.6 11.4Q30.4 19 24.2 22.4Q17.8 19.2 18.6 11.6Z",
      fill: "paper",
      w: 2,
    },
    { d: "M9.6 27.6Q24 26.4 38.8 27.4L40.2 33.2Q24 34.4 8.2 33.4Z", fill: "danger" },
    { d: "M4 45Q24 46 44 44.8", tone: "sub", w: 1.6 },
  ]),
  /** Two answer for it, so nobody does. */
  many_a: draw("raci-two-shields", [
    { d: SHIELD, fill: "paper" },
    { d: "M18.6 17.4L29.2 13.4L40.4 17.2Q41.8 35.4 29.6 42.6Q17 35.8 18.6 17.4Z", fill: "danger" },
    { d: "M13.8 15.4L14.2 23.4", tone: "sub", w: 2.2 },
    { d: "M35.6 6L38.4 3.4M39.2 9.8L43.4 8.2M5.4 38.2L3.4 41.4M10.8 41L10.6 45", w: 2 },
  ]),
  /** The tool on the floor, and no hand for it. */
  no_r: draw("raci-spanner-down", [
    {
      d: "M13.2 24.6L33 23.8Q36.4 15.8 45 18.6L40 24L40.2 31L45 35.6Q36.6 38.8 33 31.4L13.4 32.2Q9.4 36.8 4.6 33.8Q2.4 28.2 4.8 23.4Q9.6 20.4 13.2 24.6Z",
      fill: "danger",
    },
    { d: ring(9, 28.6, 2.2, 2.2, -2, 0.2), fill: "paper", w: 1.9 },
    { d: "M17 28.4L28.6 27.8", tone: "sub", w: 1.9 },
    { d: "M4 42.2Q24 43.4 44.4 42", tone: "sub", w: 1.6 },
    {
      d: `M18.4 9.6Q18.8 3.4 24.4 3.6Q30.2 4 29.6 8.6Q29 11.8 24.8 12.8L24.6 14.4${dot(24.4, 18.6)}`,
      w: 2.6,
    },
  ]),
  /** One shelf carries nearly all of them. */
  accountable_load: draw("raci-bowed-shelf", [
    { d: "M8 30.2L16 27.6L16.8 20.4L9.2 19.6Z", fill: "plum", w: 2 },
    { d: "M17.4 33L27.4 33.2L27.6 23.6L17.2 23.4Z", fill: "warning", w: 2 },
    { d: "M29 32L38.8 28.6L37.4 19L28.4 21.4Z", fill: "plum", w: 2 },
    { d: "M14.4 21.6L23.4 22.8L24.4 13.8L15.2 12.8Z", fill: "warning", w: 2 },
    { d: "M25.8 21.8L35 19.6L33.2 10.4L24.8 12Z", fill: "paper", w: 2 },
    { d: "M3.2 27.4Q24 41.6 44.8 26.8L45 31.8Q24 46.2 3 32.2Z", fill: "wood" },
    { d: "M4.6 32.6L4.8 43.6M43.4 32.4L43.2 43.6", w: 2.6 },
  ]),
  /** Everybody has something to say about it. */
  consulted_load: draw("raci-many-voices", [
    {
      d: "M5 7.6Q13 5.8 21.6 7.2Q23.2 13 21.8 18.2L14.6 18.6L11.4 23.4L10.4 18.6L5 18.2Q3.4 13 5 7.6Z",
      fill: "warning",
      w: 2,
    },
    {
      d: "M27 4.8Q35.6 3.4 43.4 4.6Q45 10 43.6 15.4L37 15.8L33 20.6L32.4 15.8L27 15.4Q25.6 10 27 4.8Z",
      fill: "paper",
      w: 2,
    },
    {
      d: "M4.6 27.4Q12 26 19.6 27.2Q21 32.2 19.8 37.2L14 37.6L10.4 42.8L9.8 37.6L4.6 37.2Q3.2 32.2 4.6 27.4Z",
      fill: "paper",
      w: 2,
    },
    {
      d: "M24.8 22.8Q34.6 21.4 43.6 22.6Q45.2 29 43.8 35.4L36 35.8L31.4 42.2L30.6 35.8L25 35.4Q23.2 29 24.8 22.8Z",
      fill: "warning",
      w: 2,
    },
    {
      d: `${dot(9.6, 12.6)}${dot(13.6, 12.6)}${dot(17.4, 12.6)}${dot(31.4, 10)}${dot(35.4, 10)}${dot(39.2, 10)}${dot(8.6, 32.2)}${dot(12.2, 32.2)}${dot(15.8, 32.2)}${dot(30, 29)}${dot(34.4, 29)}${dot(38.8, 29)}`,
      w: 2.6,
    },
  ]),
};
