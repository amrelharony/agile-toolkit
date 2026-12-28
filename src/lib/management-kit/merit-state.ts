/**
 * Merit Money's round as the page holds it: in page state only, above the
 * kit's tabs, so changing tabs keeps it and a reload clears it. Nothing here
 * is ever stored, synced or sent. Types and the empty round only, so the
 * kit's shell holds the round without loading the counting code.
 */

import type { AllocationTally } from "@/lib/realtime/vote-room/allocation";
import type { MeritRound } from "./merit";

export type MeritMode = "slips" | "totals";

export interface MeritState {
  /** The set-up form: who shares the points, how many each splits, and the unit. */
  recipients: string[];
  budget: string;
  unit: string;
  /** The round being counted; null while setting up. */
  round: MeritRound | null;
  mode: MeritMode;
  /** The totals so far (never a slip once it's added). */
  tally: AllocationTally | null;
  /** The totals before the last slip, for "Undo last slip". */
  previous: AllocationTally | null;
  /** Who handed in a slip, ticked when fewer came in than people: who, never what they gave. */
  writers: string[];
  /** The totals are showing. */
  shown: boolean;
  /** A pool to split by the points ("" for none). */
  pool: string;
  /** Load example's round: never logged, cleared by Clear example. */
  example: boolean;
  /** The round's totals have been logged once. */
  logged: boolean;
}

/** No round yet: 100 points, "pts". */
export const EMPTY_MERIT: MeritState = {
  recipients: [],
  budget: "100",
  unit: "pts",
  round: null,
  mode: "slips",
  tally: null,
  previous: null,
  writers: [],
  shown: false,
  pool: "",
  example: false,
  logged: false,
};
