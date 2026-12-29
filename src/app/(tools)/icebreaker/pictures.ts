import type { IceBreaker } from "@/lib/constants/icebreakers";
import {
  ACTIVITY,
  AGILE,
  CREATIVE,
  ENERGY_HIGH,
  ENERGY_LOW,
  ENERGY_MEDIUM,
  GAME,
  QUESTION,
} from "@/lib/ink/drawings/options/icebreaker";
import { outlined } from "@/lib/ink/unpainted";
import type { InkDrawing, InkTone } from "@/lib/ink/types";

/** What each kind of activity looks like, wherever it is shown: filters, cards, deck, history. */
export const CATEGORY_ART: Readonly<Record<IceBreaker["category"], InkDrawing>> = {
  question: QUESTION,
  activity: ACTIVITY,
  game: GAME,
  creative: CREATIVE,
  agile: AGILE,
};

const kinds = Object.entries(CATEGORY_ART) as [IceBreaker["category"], InkDrawing][];
/** The kinds in outline: an activity the team did longer ago. */
export const CATEGORY_OUTLINE = Object.fromEntries(
  kinds.map(([kind, art]) => [kind, outlined(art)])
) as Readonly<Record<IceBreaker["category"], InkDrawing>>;

/** Its paint: the ink of its badge's colour (CATEGORY_COLORS). */
export const CATEGORY_INK: Readonly<Record<IceBreaker["category"], InkTone>> = {
  question: "accent",
  activity: "moss",
  game: "plum",
  creative: "wood",
  agile: "info",
};

export const ENERGY_ART: Readonly<Record<IceBreaker["energyLevel"], InkDrawing>> = {
  low: ENERGY_LOW,
  medium: ENERGY_MEDIUM,
  high: ENERGY_HIGH,
};

/**
 * How many cards of the deck are drawn for `n` activities: each of the first
 * four by itself, then one more for every dozen, up to eight. The deck shrinks
 * as the filters narrow; the count itself is in words beside it.
 */
export function deckLayers(n: number): number {
  const count = Math.max(0, Math.floor(n));
  return count <= 4 ? count : Math.min(8, 4 + Math.round((count - 4) / 12));
}
