/**
 * What Know Each Other says about people's own words, its fill-in links,
 * the Johari window and the game (the tools plan's phase 3, P3.4 Wording W1,
 * W3–W6, W8, W10 and W11). lib/site/disclosures re-exports them for the
 * privacy page, which quotes the fill-in page's notice; components import
 * them from here, never through disclosures.ts.
 *
 * A module of its own so the text ships only with the page and the fill-in
 * page that show it. No imports.
 *
 * Each line is true for a visitor (saved in this browser only) and for the
 * signed-in owner (profiles sync to the account), and is a draft the owner
 * approves (D7, D14). `{name}` and `{min}` are put in by the page.
 */

/** The People panel's kept line, for a visitor. */
export const KNOW_KEPT_TEXT_VISITOR =
  "What you add about people is saved in this browser only. Ask Amr sends only the prompt lists, never anyone's answers.";

/** The same, for the signed-in owner. */
export const KNOW_KEPT_TEXT_OWNER =
  "What you add about people is saved in this browser and synced to your own account. An AI agent you connect sees names and how much each person has filled in, not their answers. An answer you propose to the Working Agreement is copied there, where an agent can read it. Ask Amr sends only the prompt lists, never anyone's answers.";

/** Remove's Undo description, for a visitor. */
export const KNOW_REMOVE_TEXT_VISITOR =
  "Removed everything saved here about {name}: their manual, map, game facts and Johari words, from this browser. Rules already proposed to the Working Agreement stay there, and backup files you downloaded keep their copy. Share links you already sent can't be called back.";

/** The same, for the signed-in owner. */
export const KNOW_REMOVE_TEXT_OWNER =
  "Removed everything saved here about {name}: their manual, map, game facts and Johari words, from this browser and, when it next syncs, from your account. Rules already proposed to the Working Agreement stay there, and backup files you downloaded keep their copy. Share links you already sent can't be called back.";

/** The header of the fill-in page, /know-each-other/fill. */
export const KNOW_FILL_NOTICE =
  "Made in Know Each Other by {name}. Nothing you write leaves this page until you copy or share your reply. This tab keeps your draft until you close it or clear it. If you send your reply, {name}'s toolkit keeps it until you ask {name} to remove it. A line may be proposed as a team rule, and then it stays in the team's Working Agreement. Facts for the game are shown to everyone playing.";

/** Beside the fill-in page's Copy reply. */
export const KNOW_REPLY_WARNING =
  "Anyone who sees this code can read your answers. Send it to {name} only.";

/** Before the Johari picks, passing one phone. */
export const KNOW_JOHARI_PASS_NOTE =
  "Do this only with {name}'s yes. Each person picks in turn with the screen turned away, then taps Done: their picks join the totals and leave the screen. Nothing per person is kept. The window shows once {min} people have picked, and no more picks join after that.";

/** Before the Johari picks, on paper. */
export const KNOW_JOHARI_PAPER_NOTE =
  "Do this only with {name}'s yes. Each person ticks up to 4 words on a slip. Someone other than {name} counts the slips and types the totals here.";

/** Before a game on everyone's phones; the quiz leaf's GUESS_FACT_LINE follows it. */
export const KNOW_GAME_LIVE_NOTE =
  "Each fact, and the names to pick from, go to everyone in the room through our realtime provider (Supabase). After each question, every phone sees whose it was. Open the room only for the people playing.";

/** Beside Export. */
export const KNOW_EXPORT_NOTE =
  "The file holds what people wrote about themselves and the words the team picked for them, without game facts. Copy share link puts all of it in the link, so anyone holding the link can read it. Share it only with your team.";

/** The privacy page's line after the fill-in notice (W11). */
export const KNOW_FILL_LINK_LINE =
  "The link carries its questions after the # sign, which browsers never send to a server.";

/** What the privacy page says is kept from a fill-in page (W11). */
export const KNOW_FILL_KEPT_LINE =
  "Nothing on our side. Your reply goes wherever you send it; the facilitator's toolkit keeps it, as the notice says.";

/** Under Add a person (W2, C08). */
export const KNOW_ADD_HINT =
  "Add only what people chose to share. They can ask you to remove it at any time.";

/** Beside Ask Amr for prompts, shown only while it will send (W9, C08). */
export const KNOW_PROMPTS_AI_SENDS =
  "Sends the theme you type and the prompts already in this list to the AI service. Nobody's answers or names are sent.";

/** Remove everyone's Undo description, for a visitor (W3 for everyone, C08). `{people}` is "3 people". */
export const KNOW_REMOVE_ALL_TEXT_VISITOR =
  "Removed everything saved here about {people}: their manuals, maps, game facts and Johari words, from this browser. Rules already proposed to the Working Agreement stay there, and backup files you downloaded keep their copy. Share links you already sent can't be called back.";

/** The same, for the signed-in owner. */
export const KNOW_REMOVE_ALL_TEXT_OWNER =
  "Removed everything saved here about {people}: their manuals, maps, game facts and Johari words, from this browser and, when it next syncs, from your account. Rules already proposed to the Working Agreement stay there, and backup files you downloaded keep their copy. Share links you already sent can't be called back.";

/**
 * Beside "Show {name}'s window" (W7, C10; worded to open on a capital, as
 * the base's sentence rule for these lines asks).
 */
export const KNOW_JOHARI_WINDOW_NOTE =
  "The window shows {name}'s own words. Share your screen only if they're happy to.";

/** Before a game on this screen (W8, one screen, C10). */
export const KNOW_GAME_SCREEN_NOTE =
  "Each fact shows on this screen. Facts stay hidden everywhere else until you play them.";

/**
 * Under the fill-in page's reply: what a new reply does (C11). Using a reply
 * replaces only the parts it holds, so a part left empty keeps what was
 * there before; W4's "until you ask {name} to remove it" covers the rest.
 */
export const KNOW_NEW_REPLY_LINE =
  "Changed something? Make a new reply and send it: it replaces only the parts it holds. To take something out, ask {name} to remove it.";

// Chains append their own constants below this line.
