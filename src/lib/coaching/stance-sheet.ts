/**
 * The Stances tab's team round: its choice sheet, "Where does our Scrum
 * Master's time go?", where each person spreads up to 10 dots over the
 * twelve stances.
 *
 * Apart from stances.ts, which Amr's verbs import, because the sheet's type
 * is the vote room's: the action files reach no realtime module, not even
 * for a type (test/agent/actions-visitor-safe.test.ts). Only the round's
 * page and its tests load this.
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
