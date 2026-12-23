import { disc, dot, ring } from "../pen";
import type { InkDrawing, InkStroke, InkTone } from "../types";

/**
 * The eight jobs on home ("What do you need to do?"), a small scene each, keyed
 * by job id. Every one names a `part` or two that moves while a mouse is over
 * its card, and what moves is the job itself: a vote goes up, a card
 * is dealt, a bar climbs past another. Drawn on 160 × 96, wider than spot art,
 * to fill the top of a card.
 *
 * JobLauncher fetches them as one file when its cards come near the screen.
 */
const VIEWBOX = "0 0 160 96";
const PEN = 2.3;

function scene(name: string, tone: InkTone, seed: number, strokes: InkStroke[]): InkDrawing {
  return {
    name: `job-${name}`,
    viewBox: VIEWBOX,
    pen: PEN,
    opaque: true,
    washes: [{ cx: 80, cy: 52, rx: 66, ry: 38, seed, tone }],
    strokes,
  };
}

/** Three voices and the notes they leave: what went well, what didn't. */
const RETROSPECTIVE = scene("retrospective", "accent3", 611, [
  { d: "M44.4 26.6L116 25.4L116.8 82.6L45 83.4Z", fill: "paper", w: 2.8 },
  { d: "M80.4 32L80.8 77", tone: "sub", w: 1.7 },
  { d: "M52 35L69.4 34.4L69.8 48.4L52.4 49Z", fill: "success" },
  { d: "M56 42L59.4 45.2L65.6 38.6", tone: "success", w: 2.4 },
  { d: "M57.4 57L74.6 56.4L75 70.6L57.8 71Z", fill: "warning", part: "tilt" },
  { d: "M61.4 61.8L70.4 61.4M61.6 66L67.4 65.8", w: 1.6, part: "tilt" },
  { d: "M88.4 35.4L105.6 35L106 49L88.8 49.4Z", fill: "plum" },
  { d: "M92.4 40.4L101.6 40M92.6 44.6L98.4 44.4", w: 1.6 },
  { d: "M92.4 58L109.6 57.6L110 71.6L92.8 72Z", fill: "accent2" },
  { d: "M96.4 63L105.4 62.6M96.6 67.2L102.4 67", w: 1.6 },
  {
    d: "M12.4 24.4Q12 14.6 23 14.4L36.6 14.2Q46.4 14.6 46.6 24Q46.4 33.4 36 34L28 34.4L20.6 41.6L21.4 34Q12.8 33 12.4 24.4Z",
    fill: "paper",
    part: "lift",
  },
  {
    d: "M21.4 22.4Q24.6 17.4 29.4 22Q34.4 17.6 37.4 22.6Q36.8 27.4 29.4 30.6Q22 27 21.4 22.4Z",
    fill: "danger",
    w: 1.7,
    part: "lift",
  },
  {
    d: "M112.6 17.4Q113 8.4 123 8.2L137.4 8.4Q147.6 9 147.4 18.4Q147 27.4 138 27.6L137.4 35L129.4 27.8L122 27.6Q112.6 26.8 112.6 17.4Z",
    fill: "paper",
    part: "drop",
  },
  { d: `${dot(122.4, 18)}${dot(130, 18)}${dot(137.6, 18)}`, tone: "accent3", w: 3.6, part: "drop" },
]);

/** A hand of planning poker, the 5 played first. */
const ESTIMATE = scene("estimate", "accent2", 623, [
  { d: "M33 38.4L58.4 28.6L75.6 72L50 82Z", fill: "accent2", part: "slide-back" },
  { d: "M41.4 42.4L54.4 37.4L64.4 63.2", tone: "paper", w: 1.8, part: "slide-back" },
  { d: "M101.8 28.4L127.4 38L110.6 82L85 72.4Z", fill: "accent", part: "slide" },
  {
    d: "M112.6 43.6Q105.6 42.6 105.2 48.6Q106 53.4 110.4 54.4Q114.6 56.6 111.4 61.4Q105.6 65.4 102 60.4Q100.6 55.6 106.8 54.4Q115.6 52 115.6 47.2Q115 44.2 112.6 43.6",
    tone: "paper",
    w: 2,
    part: "slide",
  },
  { d: "M65.4 20.6L95.4 20L96.2 72.4L66 73Z", fill: "paper", w: 2.8, part: "lift" },
  {
    d: "M88 32.8L75.4 33.2L74.6 45.6Q86.6 40.8 88.4 50.6Q88.4 61.6 73.4 59.2",
    tone: "accent2",
    w: 3.6,
    part: "lift",
  },
  { d: "M70.2 26.4L73.2 26.2M88.4 67.6L91.4 67.4", tone: "sub", w: 1.8, part: "lift" },
  { d: "M22 87.6L138.6 86.6", w: 2.6 },
  { d: `${dot(24, 24)}${dot(139, 26)}${dot(146, 62)}`, tone: "accent2", w: 3.2 },
]);

/** The important block climbs past the others. */
const PRIORITIZE = scene("prioritize", "warning", 631, [
  { d: "M20.6 86.8L140 85.8", w: 2.6 },
  { d: "M31 60.4L57.4 60L57.8 85.6L31.4 86Z", fill: "accent2" },
  {
    d: "M39.6 66.6Q44 63.4 47 66.8Q47.6 70.8 42.8 71.8Q48.6 72.4 47.8 76.8Q45 81.2 39.4 78.2",
    w: 2,
  },
  { d: "M64 46.4L91.4 46L92 85.4L64.4 85.8Z", fill: "accent" },
  { d: "M73.4 59.4Q78.4 54.4 82 59.4Q83 64.4 73.6 72.6L83.4 72.2", w: 2.2 },
  { d: "M98.4 28.6L126.6 28L127.2 85.2L98.8 85.6Z", fill: "warning", part: "lift" },
  { d: "M107.4 47L113.4 42.6L113.8 63.4M107.6 63.8L119.8 63.2", w: 2.6, part: "lift" },
  { d: "M30 42.4Q38 18.4 84.4 17.6", tone: "danger", w: 3 },
  { d: "M74.4 10L86.4 17.4L75.6 25", tone: "danger", w: 3 },
  {
    d: "M112.4 21.4L112 7.4M112.2 7.4L126 11.4L112.4 16.4",
    fill: "danger",
    fillD: "M112.2 7.4L126 11.4L112.4 16.4Z",
    w: 2,
    part: "lift",
  },
]);

/** The sprint on a calendar, and the flag its goal flies. */
const PLAN = scene("plan-sprint", "accent2", 641, [
  { d: "M36.4 20.6L117 19.4L118 83L37 84Z", fill: "paper", w: 2.8 },
  { d: "M36.4 20.6L117 19.4L117.4 34.4L36.8 35.4Z", fill: "accent" },
  { d: "M52.4 13.6L52.8 26M76.6 13.2L77 25.6M100.8 12.8L101.2 25.4", w: 2.8 },
  {
    d: "M44 47L50.4 46.8M60 46.8L66.4 46.6M76 46.4L82.4 46.2M92 46.2L98.4 46M108 46L111 45.8M44.4 59.8L50.8 59.6M60.4 59.6L66.8 59.4M44.8 72.4L51.2 72.2",
    tone: "sub",
    w: 3,
  },
  { d: "M58.4 73.4Q70.4 77.4 78.4 68.4Q84.4 59.4 99.4 63.6", tone: "danger", w: 2.6 },
  { d: ring(56.4, 72.6, 3.6), fill: "danger", fillD: disc(56.4, 72.6, 3.6), w: 1.8 },
  { d: "M104.4 77.4L103.4 36.4", w: 2.8, part: "sway" },
  {
    d: "M103.6 37.4Q114.4 31.4 122.6 37Q130 41.8 138.4 36.6L138 54.4Q129.6 59.4 122 54.4Q113.6 49.4 104 55Z",
    fill: "warning",
    part: "sway",
  },
  { d: "M115.4 45.4L119.6 49.4L127.4 41.4", tone: "success", w: 2.6, part: "sway" },
]);

/** Work burning down to the line. */
const TRACK = scene("track", "accent", 653, [
  { d: "M30.4 13.4L130.6 12.4L131.4 71.4L31 72.4Z", fill: "paper", w: 2.8 },
  { d: "M26 13.6L135 12.2", w: 3.6 },
  { d: "M54.4 72.4L47.4 89M107 72L114.4 88.4M80.6 72.4L80.8 84", w: 2.6 },
  { d: "M42 21.4L42.6 62.6L120.6 61.8", tone: "sub", w: 2 },
  {
    d: "M54.4 20.8L60 23M66 25.4L71.6 27.6M77.6 30L83.2 32.2M89.2 34.6L94.8 36.8M100.8 39.2L106.4 41.4M112.4 43.8L118 46",
    tone: "sub",
    w: 1.7,
  },
  {
    d: "M46.6 24.4L56.4 30.4L64.4 42.4L77.4 43L86.4 51.4L97 52L107.6 58.4",
    tone: "accent",
    w: 3.4,
  },
  {
    d: ring(108.8, 58.4, 3.8),
    fill: "accent",
    fillD: disc(108.8, 58.4, 3.8),
    w: 1.8,
    part: "pulse",
  },
  { d: "M106.6 22.4Q117.4 21.4 119 31.4", tone: "success", w: 2.4, part: "drop" },
  { d: "M114.6 28.4L119.2 33.4L123.6 27.6", tone: "success", w: 2.4, part: "drop" },
]);

/** The team's pulse. */
const HEALTH = scene("team-health", "plum", 661, [
  {
    d: "M80.4 84.6Q44.4 62.6 43.6 40.4Q44.4 21.4 60.6 20.6Q74.4 20.6 80.2 33.4Q86.8 20.4 100 20.4Q116.4 21.4 117.2 40Q116.4 62.4 80.4 84.6Z",
    fill: "plum",
    w: 2.8,
    part: "pulse",
  },
  { d: "M53.4 39.4Q53.8 31 61 29.4", tone: "paper", w: 3, part: "pulse" },
  { d: "M16.4 51.4L58.6 50.8L66.4 37.4L77 66.4L86.4 43.4L92.4 52L143.6 51", w: 3.2 },
  { d: ring(26, 26, 8.6), fill: "success", fillD: disc(26, 26, 8.6), w: 2 },
  { d: `${dot(23, 24)}${dot(29, 24)}`, w: 2.4 },
  { d: "M21.8 28Q26 32.4 30.4 27.8", w: 1.8 },
  { d: ring(135, 24.4, 8.6), fill: "warning", fillD: disc(135, 24.4, 8.6), w: 2 },
  { d: `${dot(132, 22.4)}${dot(138, 22.4)}`, w: 2.4 },
  { d: "M131.4 28L138.6 27.8", w: 1.8 },
]);

/** A minute each: three people round the clock. */
function person(x: number, tone: InkTone, part?: InkStroke["part"]): InkStroke[] {
  return [
    {
      d: `M${x - 13} 85.4Q${x - 13.6} 62.6 ${x} 62Q${x + 13.6} 62.4 ${x + 13.4} 85Z`,
      fill: tone,
      part,
    },
    { d: ring(x, 51.4, 9), fill: "paper", fillD: disc(x, 51.4, 9), part },
  ];
}
const STANDUP = scene("standup", "accent", 673, [
  ...person(38, "accent2"),
  ...person(122, "warning"),
  ...person(80, "accent"),
  { d: "M18 86.8L142.6 86", w: 2.6 },
  { d: ring(80.4, 21.4, 14.6), fill: "paper", fillD: disc(80.4, 21.4, 14.6), w: 2.8 },
  {
    d: "M80.4 10.4L80.4 13M91.4 21.2L88.8 21.2M80.4 32.4L80.4 29.8M69.4 21.6L72 21.6",
    tone: "sub",
    w: 1.8,
  },
  { d: "M80.4 21.4L80.6 14.4", w: 2.6 },
  { d: "M80.4 21.4L86.4 24.6", tone: "danger", w: 2.6, part: "tilt" },
  {
    d: "M12.4 26.4Q12.4 17.4 21.4 17.4L38 17.2Q46.4 17.6 46.4 25.6Q46.2 33.4 38.4 33.8L36.6 39.6L29.8 34.2L21 34.2Q12.6 33.8 12.4 26.4Z",
    fill: "paper",
    part: "lift",
  },
  { d: "M20.4 23.4L38 23M20.6 28.2L32 28", tone: "sub", w: 1.8, part: "lift" },
  {
    d: "M128 27.4L144.4 27M133 21L139.6 34.4M139.8 20.8L133.2 34.2",
    tone: "warning",
    w: 2.2,
    part: "pulse",
  },
]);

/** Two ways to go, and the one that gets picked. */
const DECISION = scene("decision", "warning", 683, [
  { d: "M20 86.6L140.6 85.8", w: 2.6 },
  { d: "M75.4 12.6L83.4 12.4L84.4 85.6L75.8 86Z", fill: "wood" },
  {
    d: "M85.4 20.4L124.4 19.6L136.4 29.6L125 39.6L85.8 40Z",
    fill: "success",
    part: "slide",
  },
  { d: "M100 29.8L105.4 35L115.4 24", w: 2.8, part: "slide" },
  {
    d: "M74.6 44.6L36.4 45L24.4 54.6L36.8 64.4L74.8 64Z",
    fill: "plum",
    part: "slide-back",
  },
  {
    d: "M55.4 48.6Q61.4 49 60.6 53.4Q59.4 55.6 56 57M55.6 60.4L55.8 60.8",
    w: 2.4,
    part: "slide-back",
  },
  { d: "M55.4 48.6Q50 48.8 49.4 53", w: 2.4, part: "slide-back" },
  {
    d: "M96.4 85.6Q95.4 74.4 90.4 70.4M99 85.6Q100.4 72.4 107.4 68M101.6 85.6Q105.4 78.4 113 77.4",
    tone: "success",
    w: 2.2,
  },
]);

/** Keyed by job id (lib/constants/jobs). Each wash is its tool's section tone. */
export const JOB_ART: Record<string, InkDrawing> = {
  "run-retro": RETROSPECTIVE,
  estimate: ESTIMATE,
  prioritize: PRIORITIZE,
  "plan-sprint": PLAN,
  "track-delivery": TRACK,
  "team-health": HEALTH,
  daily: STANDUP,
  decide: DECISION,
};
