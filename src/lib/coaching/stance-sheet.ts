/**
 * The Stances tab's team round: its choice sheet, "Where does our Scrum
 * Master's time go?", where each person spreads up to 10 dots over the
 * twelve stances.
 *
 * Apart from stances.ts, which the action files import, because the sheet's
 * type is the vote room's and those files need no realtime module. Only the
 * round's page and its tests load this.
 */

import type { ChoiceSheet } from "@/lib/realtime/vote-room/choice";
import { STANCES, STANCE_SHEET_ID } from "./stances";

/** The team round's sheet: each person spreads up to 10 dots over the twelve stances. */
export function stanceSheet(): ChoiceSheet {
  return {
    id: STANCE_SHEET_ID,
    title: "Where does our Scrum Master's time go?",
    mode: "dots",
    limit: 10,
    options: STANCES.map((s) => ({ id: s.id, text: s.name, hint: s.meaning })),
  };
}
