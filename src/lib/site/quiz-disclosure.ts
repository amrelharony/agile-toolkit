/**
 * What the site says before a live quiz room, and the quiz lines beside it
 * (the tools plan's phase 3: Quiz, Know Each Other's Guess the teammate and
 * Ice Breaker's games). lib/site/disclosures re-exports them with the site's
 * other words about data, and the privacy page quotes the consent from there.
 * Components import them from here, never through disclosures.ts.
 *
 * A module of its own so the text ships only with what shows it: the quiz
 * consent loads with the room's dialog, and disclosures.ts rides in several
 * chunks (see its header). No imports.
 *
 * Why the consent is true (P3.0 §2.5): a saved quiz result holds no player
 * names or ids, and Guess the teammate, whose options are names, saves
 * nothing; counts are per option, so a poll's picks wait for 3 answers and
 * graded questions say they show at any size; the final board stays on the
 * host's screen until the room ends or the page closes; no file of the quiz
 * room imports the AI kit (test/quiz/no-ai-in-room.test.ts), the room's
 * status for Amr carries counts only, and the draft task's input holds only
 * the topic and the quiz's own questions. The wording is a draft the owner
 * approves (D1, D3, D7).
 */

/** The quiz room's notice, before a name is given (components/collab/visitor-room-consent). */
export const QUIZ_ROOM_CONSENT_TEXT =
  "Your answers travel encrypted to the host's browser, which scores them under the name you give here; a nickname is fine. " +
  "Others in the room see your name and whether you've answered, not what you picked. " +
  "After each question everyone sees how many picked each answer; in a small room that can show who picked what, so a poll's picks stay hidden until 3 people have answered. " +
  "If the host shows a leaderboard, everyone sees names and points, so they can tell who got a question right. " +
  "The host's browser forgets who answered what when the room ends or the host closes the page. " +
  "The host can save how many got each question right, without player names. " +
  "Nothing anyone sends in the room goes to an AI service. " +
  "It all passes through our realtime provider (Supabase), and we don't store it. " +
  "Emoji reactions carry your room id, so others in the room could tell who sent one. " +
  "Share the link only with your team.";

/** The box people tick before a quiz room. */
export const QUIZ_ROOM_CHECKBOX =
  "I understand that everyone in the room sees my name, and my points if the host shows a leaderboard.";

/** Beside Quiz's draft button, shown only while it will send. */
export const QUIZ_DRAFT_AI_SENDS =
  "Sends the topic and the questions already in this quiz to the AI service.";

/** Under Guess the teammate's facts (Know Each Other). */
export const GUESS_FACT_LINE = "Only add a fact its owner gave you for this game.";

// Chains append their own constants below this line.
