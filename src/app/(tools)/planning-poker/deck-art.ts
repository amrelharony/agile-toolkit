import { BLANK_CARD, NUMBER_CARDS, SHIRT_ON_LINE } from "@/lib/ink/drawings/options/planning-poker";
import type { InkDrawing } from "@/lib/ink/types";
import type { ScaleType } from "./types";

/** Each deck's picture, where one is chosen (the lobby, a round without a meeting). */
export const DECK_ART: Record<ScaleType, InkDrawing> = {
  fibonacci: NUMBER_CARDS,
  tshirt: SHIRT_ON_LINE,
  custom: BLANK_CARD,
};
