/**
 * What Ice Breaker's games say (the tools plan's phase 3, P3.9 Wording
 * GM-W1 to GM-W3, GM-W5 and GM-W6): the play page's notices for bingo
 * cards and escape clues, the AI line beside each list's Ask Amr, the
 * tab-only line and the play link's line. lib/site/disclosures re-exports
 * them for the privacy page, which quotes the two play-page notices;
 * components import them from here, never through disclosures.ts.
 *
 * A module of its own so the text ships only with the game panel and the
 * play page. No imports. Drafts the owner approves (D17 d, D14).
 */

/**
 * The play page, /icebreaker/play, holding a bingo card. "From the link":
 * a card link carries the round's words, or names a built-in list the
 * phone holds its own copy of (so the link fits a QR code).
 */
export const ICEBREAKER_BINGO_NOTICE =
  "Your card is made on this device from the link. Nothing you tap leaves this device: your marks are kept in the page's address, so a reload keeps them.";

/** The play page holding a player's escape clues. */
export const ICEBREAKER_CLUES_NOTICE =
  "Your clues come from the link and stay on this device. Nothing you do on this page leaves it. Tell the others what you see; don't show them your screen.";

/** Beside each list's Ask Amr, shown only while it will send. */
export const ICEBREAKER_AI_LINE =
  "Sends the theme you type and the lines already in this list to the AI service.";

/** In the Two Truths, drawing, spectrum and bingo views, and the guide's tip. */
export const GAME_TAB_ONLY_LINE =
  "Names, statements and scores you type for a game stay in this tab, and go when you close it.";

/** Under Share cards. */
export const PLAY_LINK_LINE = "Anyone with this link can make a card. Send it only to the players.";

/**
 * The game lists' saving line (the pair lists, line-ups and statements), an
 * owner-aware pair shown once useOwnerState() is settled. C29, for owner
 * approval (D14 b).
 */
export const ICEBREAKER_SAVED_LINE: { readonly visitor: string; readonly owner: string } =
  Object.freeze({
    visitor: "Your game lists are saved in this browser only.",
    owner: "Your game lists are saved in this browser and synced to your own account.",
  });

/** Two Truths and a Lie's setup (P3.9 Wording 7). C29, for owner approval (D14 b). */
export const TWO_TRUTHS_PRIVATE_LINE =
  "Each teller tells you their statements and their lie in private; a chat message is fine.";

/**
 * Two Truths and a Lie's setup, beside the tab-only line: what Play on
 * everyone's phones sends. C29's fixer, for owner approval (D14 b).
 */
export const TWO_TRUTHS_LIVE_LINE =
  "Play on everyone's phones shows each teller's name and statements on every phone in the room.";

// Chains append their own constants below this line.
