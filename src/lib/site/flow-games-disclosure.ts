/**
 * What Flow Games says beside its debrief's Ask Amr (the tools plan's phase
 * 3, P3.9 Wording GM-W4). lib/site/disclosures re-exports it for the
 * privacy page; components import it from here, never through
 * disclosures.ts.
 *
 * A module of its own so the text ships only with Flow Games' page. No
 * imports. The debrief's input is built from numbers and the notes the
 * person typed: labels never carry a player's or a team's name. A draft
 * the owner approves (D14).
 */

/** Beside the debrief's Ask Amr, shown only while it will send. */
export const FLOW_GAMES_AI_LINE =
  "Sends the game, the numbers of each round or team and any round notes you typed to the AI service. The page leaves out the players' and teams' names.";

// Chains append their own constants below this line.
