/**
 * What the tools plan's phase 3 workshop tools say beside their AI buttons
 * and rooms: Liberating Structures & Workshops, Open Space, Buy-a-Feature's
 * future look-back and Quick Vote's own picture (P3.8 Wording 1, 2, 6, 7,
 * 8, 10, 11, 12 and 13). lib/site/disclosures re-exports them for the
 * privacy page; components import them from here, never through
 * disclosures.ts.
 *
 * A module of its own so the text ships only with the pages that show it.
 * No imports. Each AI line names everything its task's input holds and
 * shows only while the button will send. Drafts the owner approves (D14).
 */

/** Liberating Structures, beside Ask Amr for the question. */
export const LS_INVITE_AI_SENDS =
  "Sends the structure, what it's for, the number of people and what you wrote about the group to the AI service. Leave out names.";

/** Liberating Structures, beside Ask Amr to reframe. */
export const LS_REFRAME_AI_SENDS =
  "Sends the problems' text to the AI service, without owners. Take out names first.";

/** Open Space, beside the live board's buttons. */
export const OPEN_SPACE_BOARD_KEEPS = "The board keeps how many people upvoted each post, not who.";

/** Open Space, under the live board's limits line. */
export const OPEN_SPACE_BOARD_NOTE =
  "Bigger group? Take proposals on paper or out loud and add them here: the agenda works without the board. The event is saved, so you can open a new board after a break.";

/** Open Space, beside Ask Amr to draft the proceedings. */
export const OPEN_SPACE_AI_SENDS =
  "Sends the theme and each session's title, notes and actions to the AI service, without conveners or owners. Names typed in the notes go too.";

/** Buy-a-Feature's future look-back, beside Ask Amr to group. */
export const LOOK_BACK_AI_SENDS =
  "Sends the question and the answers' text to the AI service, without who wrote them. Take out names first.";

/** Quick Vote, on the host's own picture. */
export const QV_OWN_PICTURE_NOTE =
  "Your picture stays on this screen: it isn't saved or sent. Phones see the grid without it.";

/** Quick Vote, on phones, for a round on the host's own picture. */
export const QV_OWN_PICTURE_PHONE = "Look at the shared screen for the picture.";

/** Open Space, beside Going. */
export const OPEN_SPACE_GOING_NOTE =
  "From the board, Going counts the proposer and everyone who upvoted.";

/** Liberating Structures, STAR's rating room. */
export const STAR_ROOM_NOTE = "Ratings show from 5 answers, so nobody's rating stands out.";

/** Buy-a-Feature's feature tree and future look-back, beside Collect from the room (C26). */
export const PRODUCT_GAME_ROOM_NOTE =
  "People post from their phones without names. A round starts hidden until you reveal it, and nothing reaches the game until you press Save round.";

/** Quick Vote, under the own picture's note while no picture is chosen (C27; owner approval, D14). */
export const QV_OWN_PICTURE_AGAIN =
  "Choose your picture: it isn't saved, so it's asked for again after a reload.";

/** Quick Vote, announced once the host's own picture is chosen (C27; owner approval, D14). */
export const QV_OWN_PICTURE_ADDED = "Picture added. It stays on this screen.";

/**
 * Liberating Structures, the hint under "About the group" in the question
 * to ask: neither box is stored, but Start a run keeps the question shown
 * (which can hold the "What's it for?" words, or a picked wording echoing
 * either box) in the new run (C21, C24).
 */
export const LS_INVITE_NOT_SAVED =
  "Optional. Neither box is saved, but Start a run (where the card offers it) keeps the question below in the run.";

/**
 * Liberating Structures, beside Ask Amr for a run's question: the run's
 * input holds its structure, its "What it's about" title and its number of
 * people, never a group text (Phase 3 integration review; owner approval,
 * D14).
 */
export const LS_RUN_INVITE_AI_SENDS =
  "Sends the structure, what it's about and the number of people to the AI service. Leave out names.";

// Chains append their own constants below this line.
