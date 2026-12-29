import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What a platform gives its teams, one picture a dimension. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** A made road, and a sign that says where it goes. */
const GOLDEN_PATHS = draw("golden-paths", [
  {
    d: "M12.4 44.6Q19.4 37.4 27.6 34Q34.4 30.8 29.8 26.6Q25.4 22.8 30.4 17.4L37.6 17.6Q33.4 22 39 26.2Q46 33 38.4 38.6Q34.2 41.6 33.4 44.4Z",
    fill: "warning",
  },
  { d: "M23.6 41.6L27.4 38.8M33.6 34.6L36.4 31.4M34.4 25.4L32.6 22.4", tone: "sub", w: 1.8 },
  { d: "M9.6 42.4L9 4.4", w: 2.8 },
  { d: "M4 7L21 6.4L27 11.6L21.4 17L4.2 17.6Z", fill: "accent" },
  { d: "M3.2 43.4Q6.4 42 12 42.8", tone: "sub", w: 1.7 },
]);

/** Everything needed, in one box. */
const INTERNAL_PLATFORM = draw("internal-platform", [
  { d: "M10.6 18.4L8.8 5.6L13.4 4.8L16.4 18", fill: "sub" },
  { d: "M22 18.2L22.4 7.8Q19.4 5.6 20.8 2.8L25 6L29 2.6Q30.8 6.2 27.4 8.2L27.8 18", fill: "paper" },
  { d: "M34.6 18.2L36.4 9.2M33.6 9.6L39.4 8.6L40.2 4L33.2 4.6Z", fill: "wood" },
  { d: "M4.4 25.6L43.6 25L43.2 43.4L4.8 43.8Z", fill: "danger" },
  { d: "M2.8 18.4L45.2 17.8L45 25.4L3 26Z", fill: "danger" },
  { d: "M19.6 23.2L28.6 23L28.8 30.8L19.8 31Z", fill: "paper", w: 2 },
]);

/** The steps to take at three in the morning, up to date and ticked. */
const RUNBOOK_HYGIENE = draw("runbook-hygiene", [
  { d: "M4 10L24 8.6L44 9.4L44.4 42.4L24.2 41.4L4.4 43Z", fill: "accent2" },
  { d: "M7 6.4Q16 4.4 24 8.4L24.2 39.4Q16 36 7.4 38Z", fill: "paper" },
  { d: "M24 8.4Q32 4.2 41 5.8L41.2 37.4Q32 35.8 24.2 39.4Z", fill: "paper" },
  {
    d: "M10.4 14.4L12.4 16.6L16.4 11.6M10.6 23.2L12.6 25.4L16.6 20.4M10.8 32L12.8 34L16.8 29.2",
    w: 2.2,
  },
  {
    d: "M28.6 14.6Q32.6 12.6 37 12.8M28.6 22.4Q32.6 20.4 37 20.6M28.6 30.2Q31.6 28.6 34.4 28.6",
    tone: "sub",
    w: 1.9,
  },
]);

/** The bell that wakes somebody. */
const ON_CALL = draw("on-call-bell", [
  { d: ring(24, 7.4, 3.2, 3.2, -2, 0.3), fill: "paper", w: 2 },
  { d: ring(24, 39.8, 4.4, 4, -2, 0.3), fill: "wood" },
  {
    d: "M8.4 37.4Q12.6 33.4 12.4 24Q12.6 11.4 24 10.6Q35.6 11.2 35.8 23.8Q35.6 33 39.8 37Z",
    fill: "warning",
  },
  { d: "M17.6 17.4Q16.6 21 16.8 25.4", w: 1.8 },
  { d: "M7.4 10.4Q3.6 15 3.8 21.4M40.4 10.2Q44.4 14.8 44.2 21.2", tone: "sub", w: 2 },
]);

/** Pick it and take it, without asking anybody. */
const SELF_SERVICE = draw("self-service", [
  { d: "M8.4 3.6L39.4 3.2L39.8 44L8.8 44.4Z", fill: "accent2" },
  { d: "M12.4 8L29.4 7.8L29.6 30.4L12.6 30.6Z", fill: "paper" },
  { d: "M14.8 11L19 10.9L19.1 17L14.9 17.1Z", fill: "warning", w: 1.7 },
  { d: "M22.8 11L27 10.9L27.1 17L22.9 17.1Z", fill: "accent", w: 1.7 },
  { d: "M14.9 21.6L19.1 21.5L19.2 27.8L15 27.9Z", fill: "accent", w: 1.7 },
  { d: "M22.9 21.6L27.1 21.5L27.2 27.8L23 27.9Z", fill: "danger", w: 1.7 },
  { d: "M12.6 18.9L29.5 18.7", w: 1.6 },
  { d: "M12.8 35L29.6 34.8L29.7 40.2L12.9 40.4Z", fill: "ink", w: 1.9 },
  { d: `${dot(34.4, 11.6)}${dot(34.5, 16.8)}${dot(34.6, 22)}`, w: 3.2 },
]);

/** How it is doing, on the wall from the first day. */
const OBSERVABILITY = draw("observability", [
  { d: "M3.4 6.4L44.4 5.8L44.8 36.8L3.8 37.4Z", fill: "paper" },
  { d: "M18.6 37.2L17.4 43.6M29.6 37L30.8 43.4M13.4 44.2L34.8 43.8", w: 2.4 },
  { d: "M7.6 23.6Q8 12.6 17 12.2Q26 12.4 26.4 23.4Z", fill: "accent" },
  { d: "M17 23.2L21.8 16.4", w: 2.6 },
  { d: "M30.6 21.4L33.6 16L36.6 18.8L40.8 11.4", w: 2.2 },
  { d: "M8.4 30.6L14 30.5L16.6 27.2L20.4 33.6L23 30.4L40.4 30.2", tone: "danger", w: 2.2 },
]);

/** What is ready rolls out by itself. */
const DEPLOYMENT = draw("deployment", [
  { d: "M13.6 11.4L30.2 11L30.6 27.6L14 28Z", fill: "warning" },
  { d: "M19.4 11.2L19.6 17.8L24.6 17.6L24.5 11.1", fill: "paper", w: 1.8 },
  {
    d: "M9.4 28.4L38.6 28Q44.8 28.4 44.8 34.6Q44.6 40.8 38.6 41L9.6 41.4Q3.4 41 3.4 35Q3.6 28.8 9.4 28.4Z",
    fill: "sub",
  },
  { d: ring(10.6, 34.9, 3, 3, -2, 0.3), fill: "paper", w: 1.9 },
  { d: ring(24, 34.7, 3, 3, -1.4, 0.3), fill: "paper", w: 1.9 },
  { d: ring(37.4, 34.5, 3, 3, -2.4, 0.3), fill: "paper", w: 1.9 },
  { d: "M34.4 19.4L44.4 19.2M40.4 14.8L44.8 19.2L40.6 23.4", w: 2.6 },
  { d: "M3.6 15.4L9.4 15.3M5.6 21.4L9.6 21.3", tone: "sub", w: 1.7 },
]);

/** A pack with the stones taken out of it. */
const COGNITIVE_LOAD = draw("cognitive-load", [
  { d: "M14 8.4Q14.4 3.4 19.4 3.4Q24.4 3.6 24.6 8.2", w: 2.6 },
  {
    d: "M6.4 42.6L5.6 18.6Q6.4 7.8 19.2 7.6Q32 8 32.6 18.4L32.4 42.4Q19 44.4 6.4 42.6Z",
    fill: "accent",
  },
  { d: "M10.4 27L28 26.6L28.2 37.8L10.8 38.2Z", fill: "paper", w: 2 },
  { d: "M6 20.4Q19.4 24.4 32.4 20.2", w: 2 },
  { d: "M31 44.2L32.2 36.4L37 31.8L42.8 34L45.2 44Z", fill: "sub" },
  { d: "M35.6 38.6L38.4 36", tone: "paper", w: 1.7 },
  { d: "M35.8 12.4Q41 14.6 40.8 24.4M37 20.8L40.8 25.4L44.4 20.4", tone: "sub", w: 2 },
]);

/** By the dimension's id. */
export const DIMENSION_ART = {
  goldenPaths: GOLDEN_PATHS,
  internalDevPlatform: INTERNAL_PLATFORM,
  runbookHygiene: RUNBOOK_HYGIENE,
  onCallMaturity: ON_CALL,
  selfServiceProvisioning: SELF_SERVICE,
  observabilityDefaults: OBSERVABILITY,
  deploymentAutomation: DEPLOYMENT,
  cognitiveLoadReduction: COGNITIVE_LOAD,
} as const satisfies Record<string, InkDrawing>;
