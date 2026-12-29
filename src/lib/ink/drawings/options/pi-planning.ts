import type { PiItemKind } from "@/lib/pi-planning/model";
import type { RoamGroup } from "@/lib/pi-planning/roam";
import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * The slips on a PI board by their kind, and what a train does with a risk
 * (ROAM). A risk is the same cracked sign wherever it turns up.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Something to hand over: a box with a ribbon round it. */
const FEATURE_BOX = draw("feature-box", [
  { d: "M6 18.4L42.2 17.8L41 43.2L7.4 43.8Z", fill: "accent2" },
  { d: "M3.2 10.4L44.6 9.6L44.8 18.8L3.6 19.6Z", fill: "accent2" },
  { d: "M20 10.2L28 10L28.2 43.4L20.4 43.6Z", fill: "warning", w: 2 },
  {
    d: "M23.8 9.8Q16.2 9 14.6 5.4Q15.6 2.8 19 4.2Q22.4 6 23.8 9.8Q25.6 5.8 29 4Q32.4 2.8 33.4 5.2Q31.6 9 23.8 9.8Z",
    fill: "warning",
    w: 2,
  },
]);

/** One team's link goes through another's. */
const CHAIN_LINKS = draw("chain-links", [
  {
    d: "M4.1 33.6A14.6 9.6 -42 0 1 28.7 28.8A14.6 9.6 -42 0 1 4.1 33.6ZM13.7 28.5A8.4 3.8 -42 0 1 19.1 33.9A8.4 3.8 -42 0 1 13.7 28.5Z",
    fill: "warning",
    fillD:
      "M4.1 33.6A14.6 9.6 -42 0 1 28.7 28.8A14.6 9.6 -42 0 1 4.1 33.6ZM13.7 28.5A8.4 3.8 -42 0 0 19.1 33.9A8.4 3.8 -42 0 0 13.7 28.5Z",
    w: 2,
  },
  {
    d: "M44.2 12.8A14.6 9.6 -42 0 1 19.0 20.8A14.6 9.6 -42 0 1 44.2 12.8ZM35.2 18.6A8.4 3.8 -42 0 1 28.0 15.0A8.4 3.8 -42 0 1 35.2 18.6Z",
    fill: "accent2",
    fillD:
      "M44.2 12.8A14.6 9.6 -42 0 1 19.0 20.8A14.6 9.6 -42 0 1 44.2 12.8ZM35.2 18.6A8.4 3.8 -42 0 0 28.0 15.0A8.4 3.8 -42 0 0 35.2 18.6Z",
    w: 2,
  },
  // The first link again, where it comes out over the second.
  {
    d: "M28.3 23.0A14.6 9.6 -42 0 1 25.0 36.0M20.2 32.7A8.4 3.8 -42 0 0 23.0 26.3",
    fill: "warning",
    fillD: "M28.3 23.0A14.6 9.6 -42 0 1 25.0 36.0L20.2 32.7A8.4 3.8 -42 0 0 23.0 26.3Z",
    w: 2,
  },
]);

const SIGN =
  "M24 5Q26 4.4 27.2 6.6L44.2 37.6Q45.4 40.6 42.2 41L5.8 41.6Q2.8 41.4 4 38.2L21 7Q22.2 5 24 5Z";

/** A warning sign with a crack through it. */
const CRACKED_SIGN = draw("cracked-sign", [
  { d: SIGN, fill: "danger" },
  { d: "M20.8 17.4L21.2 28.6", w: 3.6 },
  { d: dot(21.2, 34.8), w: 4 },
  { d: "M34.6 20.4L30.2 26.4L35 30.2L31 34.8L33.4 41", w: 2 },
]);

export const KIND_ART: Record<PiItemKind, InkDrawing> = {
  feature: FEATURE_BOX,
  dependency: CHAIN_LINKS,
  risk: CRACKED_SIGN,
};

/** Not looked at yet: signs in a heap. */
const SIGN_HEAP = draw("roam-to-sort", [
  { d: "M12.8 6.6L27.6 22.8L4.6 26.4Z", fill: "danger" },
  { d: "M14 13.6L14.8 18.4M36.2 15.6L35.4 20.4", w: 2.2 },
  { d: "M37.6 8.4L44.6 29.6L22.6 25.4Z", fill: "warning" },
  { d: "M36.4 15.6L35.6 20.4", w: 2.2 },
  { d: `${dot(15.4, 22)}${dot(35, 23.8)}`, w: 2.6 },
  { d: "M23.6 17.4L40.4 43.2L7.4 44Z", fill: "danger" },
  { d: "M23.8 26L23.9 34.2", w: 3 },
  { d: dot(23.9, 38.8), w: 3.2 },
]);

/** Ticked off: no risk any more. */
const SIGN_TICKED = draw("roam-resolved", [
  { d: SIGN, fill: "paper", tone: "sub" },
  { d: "M23.8 15L23.9 21.4", tone: "sub", w: 2.6 },
  {
    d: "M12.4 27.4L17.4 23.6Q20.8 26.6 22.8 30.8Q30 18.6 41.4 10.4L44.6 14.4Q31.2 25.6 24.4 40.6L20.2 40.4Q17.2 32.6 12.4 27.4Z",
    fill: "success",
  },
]);

/** Somebody has it on a leash. */
const ON_A_LEASH = draw("roam-owned", [
  { d: "M18.6 17.8Q26.6 33.4 33.6 23.4", tone: "accent2", w: 3 },
  { d: "M33.6 20.4L45 43L22.6 43.6Z", fill: "danger" },
  { d: "M33.8 28.4L33.9 35.2", w: 2.6 },
  { d: dot(33.9, 39.4), w: 3 },
  { d: "M3.2 5.8L9.4 3.6L13.6 15.2L7.2 17.6Z", fill: "accent2" },
  {
    d: "M10 5.4Q14.4 3.4 18.6 4.8Q23.4 6.8 23.6 11.4Q23.4 16.8 18.6 18.4Q15.4 19 12.8 16.4Z",
    fill: "paper",
  },
  { d: "M16.4 9.4L23 9.2M16.8 13.4L22.8 13.6", w: 1.8 },
]);

/** It rains, and we go out all the same. */
const UMBRELLA = draw("roam-accepted", [
  { d: "M24.2 20.6L24.4 38Q24.6 43.6 29 43.4Q32.6 43 32.6 38.8", w: 2.8 },
  {
    d: "M4.6 23.4Q6.4 9.2 24 8.6Q41.6 9 43.6 23Q38.6 19.4 34 23.2Q29 19.2 24.2 23.2Q19.4 19.6 14.2 23.6Q9.4 19.8 4.6 23.4Z",
    fill: "accent3",
  },
  { d: "M24 8.6L24 4.4M14.2 23.2Q14.8 13.6 24 8.8Q33.4 13.4 34 22.8", w: 1.8 },
  {
    d: "M7 3.6L5.4 8M15.6 3.2L14.2 6.4M34.4 3.4L32.8 6.8M42.6 5L41 9.2M8 31L6.4 35.6M14.6 34L13 38.6M41 30.4L39.4 35",
    tone: "info",
    w: 2,
  },
]);

/** If it falls, it falls less far. */
const SAFETY_NET = draw("roam-mitigated", [
  { d: "M23.8 3.4L32.6 18.4L15.2 19Z", fill: "danger" },
  { d: "M23.8 9L23.9 12.6", w: 2.2 },
  { d: dot(23.9, 15.6), w: 2.6 },
  { d: "M10.6 6L10.8 15.6M37.4 5.6L37.6 15.4", tone: "sub", w: 1.8 },
  { d: "M7 36.4L6.2 44.6M41 36.2L42 44.4", w: 2.6 },
  { d: ring(24, 32.6, 20.4, 8.8, -2.4, 0.2), fill: "accent2" },
  {
    d: "M9.6 27.8L30.4 40.6M19 24.8L40.4 37.6M31 24.6L44 32.2M38.6 27.6L17.8 40.6M29 24.4L7.8 37.6M17 24.8L4.2 32.4",
    w: 1.5,
  },
]);

export const ROAM_ART: Record<RoamGroup, InkDrawing> = {
  unsorted: SIGN_HEAP,
  resolved: SIGN_TICKED,
  owned: ON_A_LEASH,
  accepted: UMBRELLA,
  mitigated: SAFETY_NET,
};

/** Planned for, not promised: only the outline of a flag. */
export const FLAG_HOPED = draw("flag-hoped", [
  { d: "M3 43.8Q11.6 41 16.6 33.2Q23.6 23.8 30.6 33Q36.4 41.4 45.2 43.4Z", fill: "paper" },
  { d: "M23.4 29.4L23 4.2", w: 2.6 },
  {
    d: "M23.4 5.2L30.8 7.4M34.2 8.4L42.6 11L35.4 13.8M32 15.2L23.6 18.4",
    w: 2.3,
  },
]);

/** How likely: is it going to rain? */
export const RAIN_CLOUD = draw("rain-cloud", [
  {
    d: "M12.4 29Q4 28.6 4 21.8Q4.4 15.6 11 15.4Q13.4 6.4 23 6.2Q32.4 6.6 34.6 14.4Q43.8 14.6 44 21.8Q43.4 28.6 35.4 28.8Z",
    fill: "info",
  },
  { d: "M14.6 34.4L12.4 41M24 34.8L21.6 43M33.6 34.2L31.4 40.8", w: 2.6 },
]);

/** How hard it would hit. */
export const IMPACT_BURST = draw("impact-burst", [
  {
    d: "M23.6 3.6L28.4 14L38.8 7.6L35 18.8L45 23L35.2 27.6L39.8 39L28.6 33.4L24.6 44.4L19.8 33.6L8.6 39.6L12.8 27.8L3.4 23.6L12.8 18.6L8.2 7.8L19 13.8Z",
    fill: "warning",
  },
  { d: "M24 17L21.4 22.4L26 24.6L23.6 30.6M21.4 22.4L16.4 24M26 24.6L31.4 22.4", w: 2 },
]);

/** What it is worth: coins in piles that grow. */
export const COIN_PILES = draw("coin-piles", [
  { d: "M3.4 38Q9.4 35.4 15.4 37.8L15.4 42.6Q9.4 45.4 3.4 42.8Z", fill: "warning" },
  { d: "M17.6 27.4Q24 24.6 30 27.2L30.2 42.4Q24 45.4 17.8 42.6Z", fill: "warning" },
  { d: "M32.2 11Q38.4 8.2 44.6 10.8L44.8 42.2Q38.6 45.2 32.4 42.4Z", fill: "warning" },
  {
    d: "M3.4 38Q9.4 40.8 15.4 37.8M17.6 27.4Q24 30.4 30 27.2M17.8 32.6Q24 35.6 30 32.4M17.8 37.6Q24 40.6 30.2 37.4M32.2 11Q38.4 14 44.6 10.8M32.4 16.4Q38.4 19.4 44.6 16.2M32.4 21.6Q38.4 24.6 44.6 21.4M32.4 26.8Q38.4 29.8 44.8 26.6M32.4 32Q38.4 35 44.8 31.8M32.4 37.2Q38.4 40.2 44.8 37",
    w: 1.7,
  },
]);
