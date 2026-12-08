/**
 * What the tools plan's phase 3 scaling and org work says beside its AI
 * buttons, rooms and screen (P3.10 Wording 1–14, verbatim): Team Types,
 * Reteaming and the Team Structure Game, and the additions to ADKAR, Retro,
 * Refinement and Kudos. lib/site/disclosures re-exports them for the
 * privacy page; components import them from here, never through
 * disclosures.ts.
 *
 * A module of its own so the text ships only with the pages that show it.
 * No imports. None of these lines mentions saving or sync, so each is true
 * for a visitor and for the signed-in owner alike. Each AI line names
 * everything its task's input holds and shows only while the button will
 * send. Drafts the owner approves (D4, D14).
 */

/** Team Types, beside Ask Amr to review. */
export const TEAM_TYPES_AI_SENDS =
  "Ask Amr sends each team's name, type, purpose, size and areas, its latest load check's date and scores, and how teams work together, to the AI service. It doesn't send who is on each team, but anything you typed in a name or purpose is sent.";

/** Reteaming, beside the checklist's Ask Amr. */
export const RETEAMING_AI_SENDS =
  "Ask Amr sends the change's title, pattern and reason, the teams' names and sizes, how many people move, and the checklist so far, to the AI service. It doesn't send the people list, but anything you typed in the title, reason or checklist is sent.";

/** The Team Structure Game, beside the challenges' Ask Amr. */
export const MEDDLERS_AI_SENDS =
  "Ask Amr sends the game's title, your context note, each structure's name, its teams' names, types and sizes, and the challenges so far, to the AI service. It doesn't send the people's names or labels, but anything you typed in those other fields is sent.";

/** The Team Structure Game, under the people's source. */
export const MEDDLERS_LABELS_NOTE =
  "A role only one person has still names them. Use placeholders if names or roles would make people feel exposed.";

/** The Team Structure Game's live rating. */
export const MEDDLERS_ROOM_NOTE =
  "Each person rates on their own phone. Only totals show, from 3 answers; nothing per person is kept.";

/** ADKAR, beside its Ask Amr. */
export const ADKAR_AI_SENDS =
  "Ask Amr sends the change's name, description and stage, each group's name with its barrier and its place on the change curve, the Kotter steps not done yet, and your insights, options and experiments with what you learned, to the AI service. It doesn't send the owner, notes or dates.";

/** ADKAR's change curve check on phones. */
export const ADKAR_CURVE_ROOM_NOTE =
  "Each person picks where they are on their own phone. Only totals show, from 5 answers; nothing per person is kept.";

/** The overall retro, beside its Ask Amr. */
export const OVERALL_RETRO_AI_SENDS =
  "Ask Amr sends the teams' names and the most-voted cards' text, with which team raised each, to the AI service.";

/** Added for the signed-in owner only: a visitor host's AI is off while the room is open. */
export const OVERALL_RETRO_AI_ROOM_OWNER =
  "In a live room, nothing reaches the room until you accept it.";

/** The overall retro, beside the room. */
export const OVERALL_RETRO_ROOM_NOTE =
  "Team tags stay on your board. Phones in the room don't see them.";

/** The overall retro's top 3. */
export const TOP_ITEMS_ROOM_NOTE = "These cards will show to everyone in the room.";

/** Refinement with several teams, beside its Ask Amr. */
export const REFINEMENT_TEAMS_AI_SENDS =
  "Ask Amr sends the stories' titles and tags, and the teams' names, purposes and areas, to the AI service. It doesn't send owners, notes or acceptance criteria.";

/** Kudos, beside Show on a screen. */
export const KUDOS_SCREEN_NOTE =
  "Only the kudos you tick go on the screen, and who sent each one stays hidden unless you show it. The screen is drawn on this device, so nothing is sent anywhere.";

/** Kudos, before the screen. */
export const KUDOS_SCREEN_ASK = "Ask people first if their kudos is personal.";

/** Kudos, when only examples are ticked. */
export const KUDOS_SCREEN_EXAMPLES = "Example kudos don't go on the screen. Send a real one first.";

// Chains append their own constants below this line.
