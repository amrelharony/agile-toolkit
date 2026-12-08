/**
 * What Feedback Studio says about notes, rounds and Amr's AI (the tools
 * plan's phase 3, P3.3 Wording 1–9). lib/site/disclosures re-exports them
 * for the privacy page; components import them from here, never through
 * disclosures.ts.
 *
 * A module of its own so the text ships only with Feedback Studio's page.
 * No imports.
 *
 * Each line is true for a visitor (saved in this browser only) and for the
 * signed-in owner (notes and asks sync to the account; a round keeps totals
 * only), and is a draft the owner approves (D10, D14). `{subject}`, `{n}`,
 * `{date}`, `{responses}` and `{invited}` are put in by the page.
 */

/** The notes line, for a visitor. */
export const FEEDBACK_NOTES_SAVED_VISITOR =
  "Notes are saved in this browser only. Amr's chat can add a note when you ask, but never reads your notes. Ask Amr to reword sends only the note in the boxes.";

/** The notes line, for the signed-in owner (the house form, correction 15). */
export const FEEDBACK_NOTES_SAVED_OWNER =
  "Notes are saved in this browser and synced to your own account. Amr's chat can add a note when you ask, but never reads your notes. Ask Amr to reword sends only the note in the boxes.";

/** Beside Ask Amr to reword, shown only while it will send. */
export const FEEDBACK_REWRITE_AI_SENDS =
  "Sends what you wrote in the boxes, the model, whether it's something to keep or to change, and the tone you picked to the AI service. The name in For and your team members' names are swapped for placeholders first; check the boxes for any other names.";

/** Under the rounds. */
export const FEEDBACK_ROUNDS_LINE =
  "Saved results hold totals only, under a name such as “Upward feedback (Scrum Master)”. Who a round is about and what you plan to try stay with your notes. Amr can read the totals, never those names.";

/** The tick on a round about a colleague. */
export const FEEDBACK_COLLEAGUE_TICK =
  "{subject} asked for this feedback, and knows everyone who answers will see the totals.";

/** Under that tick. */
export const FEEDBACK_COLLEAGUE_HELP =
  "Only run a round about someone who asked for it. When you reveal, every phone in the room shows the totals, and anyone there can download them.";

/** On a round about you. */
export const FEEDBACK_HOSTING_LINE =
  "Best: step out and let a teammate run it on this device, or have them collect and count paper slips.";

/** Beside Answer too, on a round about you. */
export const FEEDBACK_ANSWER_TOO_LINE =
  "If the round is about you, don't press Answer too: add your own view instead.";

/** Beside the count entry. */
export const FEEDBACK_PAPER_LINE =
  "Ask someone else to collect, shuffle and count the slips, then type in only the totals.";

/** Under the round's title. */
export const FEEDBACK_TITLE_LINE =
  "Phones show this title. Like anything typed into a room, it passes through our realtime provider.";

/** The setup and read lines. */
export const FEEDBACK_SETUP_LINES = Object.freeze({
  askAtLeast: "Ask at least 5 people: with fewer, one person's answers could show in the totals.",
  roomSize:
    "A live room holds 20 people, you included. For more, pass one phone round or count paper slips.",
  askedRecently:
    "You asked about {subject} {n} days ago. Asking the same people again so soon can show how one person answered.",
  askedOn: "This round was asked on {date}. Set up a new round to ask again.",
  answeredTwice:
    "{responses} answers from {invited} people asked: someone may have answered twice.",
  ownView: "Answer as you think the people you asked would.",
  hiddenWhilePresenting: "Notes are hidden while you present.",
});

// Chains append their own constants below this line.
