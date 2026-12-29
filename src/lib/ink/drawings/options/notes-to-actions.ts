import type { MeetingNoteItemKind } from "@/lib/stores/workspace-types";
import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What a meeting's notes can hold: something to do, decided, in the way, wanted, broken or asked. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** A box just ticked, the pencil still at the end of the tick. */
const ACTION = draw("note-action", [
  {
    d: "M8 16Q8 12.8 11 12.8L29.6 12.4Q32.8 12.4 32.8 15.6L33.2 40Q33.2 43.2 30 43.2L11 43.6Q7.8 43.6 7.8 40.4Z",
    fill: "paper",
  },
  { d: "M13.6 27.6L19.6 34.2L31 17.6", tone: "success", w: 4.6 },
  { d: "M30.6 18.6L32 12.6L39 3.8L44 7.8L37 16.4Z", fill: "warning", w: 2 },
  { d: "M36.4 7L41.4 11", w: 1.8 },
]);

/** A rubber stamp coming down on a sheet. */
const DECISION = draw("note-decision", [
  { d: "M6.6 25.4L41.2 25L43.6 43.4L4.2 43.8Z", fill: "paper" },
  { d: "M10.6 38.6L20 38.4", w: 1.8 },
  {
    d: "M17 20.6Q21.2 17.6 20.4 12.4Q17.4 9.8 18.4 6.6Q20 3.6 24.2 3.6Q28.6 3.6 30 6.6Q31 9.8 28 12.4Q27.2 17.6 31.4 20.4Z",
    fill: "wood",
  },
  { d: "M13.4 20.8L35 20.4L35.4 27.8L13.2 28.2Z", fill: "danger" },
  { d: "M14.6 33.2L34.2 32.8", tone: "danger", w: 2.6 },
]);

/** A road barrier across the way. */
const BLOCKER = draw("note-blocker", [
  { d: "M11.4 24L10.6 43M36.8 23.6L37.8 42.8", w: 2.6 },
  { d: "M5.4 43.8L16.4 43.4M32 43.4L43 43", w: 2.6 },
  { d: "M3.6 10L16.6 9.8L11.8 23.6L3.9 23.8Z", fill: "danger" },
  { d: "M16.6 9.8L26.6 9.5L21.8 23.4L11.8 23.6Z", fill: "paper" },
  { d: "M26.6 9.5L36.6 9.2L31.8 23.2L21.8 23.4Z", fill: "danger" },
  { d: "M36.6 9.2L44.3 9L44.6 23L31.8 23.2Z", fill: "paper" },
  { d: "M9.8 30.4L38.6 29.8", w: 2.4 },
]);

/** A story card with its corner turned. */
const STORY = draw("note-story", [
  {
    d: "M4.4 10.4Q4.4 7.6 7.2 7.6L34 7L43.8 16.2L44 38.4Q44 41.2 41.2 41.2L7.4 41.8Q4.6 41.8 4.6 39Z",
    fill: "accent2",
  },
  { d: "M34 7L34.4 16.4L43.8 16.2Z", fill: "paper", w: 2 },
  { d: "M10.6 16L26.4 15.6M10.8 23.4L37 23M10.8 30.6L30 30.2", w: 2.2 },
]);

/** A beetle under a magnifying glass. */
const BUG = draw("note-bug", [
  { d: "M31.4 32.4L43.4 43.6", w: 5 },
  { d: ring(20.4, 20.8, 16.4, 16.4, -2.1, 0.25), fill: "paper" },
  {
    d: "M13 14.4L16.4 17.2M28 14.2L24.6 17M10.8 21.6L15.4 21.6M30.2 21.4L25.6 21.6M13 28.8L16.2 25.8M28 28.6L24.8 25.6",
    w: 1.9,
  },
  {
    d: "M20.4 14.8Q26 15.2 26 21.8Q25.8 28.8 20.6 29Q15 28.8 15 21.8Q15 15.2 20.4 14.8Z",
    fill: "danger",
  },
  { d: "M20.4 15.4L20.6 28.6", w: 1.7 },
  {
    d: "M16.8 13.8Q17.6 10.6 20.4 10.6Q23.4 10.6 24.2 13.6Q20.4 15.8 16.8 13.8Z",
    fill: "sub",
    w: 1.8,
  },
]);

/** Somebody's question, in their balloon. */
const QUESTION = draw("note-question", [
  {
    d: "M9 5L39 4.4Q43.8 4.4 43.8 9.2L44 28.2Q44 33 39.2 33L23.6 33.4L13.4 43.2L14 33.6L9.2 33.6Q4.4 33.6 4.4 28.8L4.2 9.8Q4.2 5 9 5Z",
    fill: "accent3",
  },
  {
    d: "M17.4 14.4Q18 9.6 24 9.6Q30.4 9.8 30.2 14.8Q29.8 18.4 25.8 19.8Q24.2 20.8 24.2 23.4",
    w: 3,
  },
  { d: dot(24.4, 28.4), w: 3.8 },
]);

export const KIND_ART: Record<MeetingNoteItemKind, InkDrawing> = {
  action: ACTION,
  decision: DECISION,
  impediment: BLOCKER,
  story: STORY,
  bug: BUG,
  question: QUESTION,
};
