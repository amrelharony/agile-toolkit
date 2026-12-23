/**
 * What the site tells people about their data, in the words they are shown at
 * the moment it matters: the "Your data" dialog, the consent step before a
 * live room or a vote round, the card before Amr's AI and the notice before
 * a visitor's first dictation in its chat, the note under the
 * comics and kudos pages, the AI settings dialog, and the line under the
 * licence and guestbook forms.
 *
 * Each of those components shows its text from here, and so does the privacy
 * page (/privacy), which quotes them. The page is rendered on the server, and
 * a server component can't read a string out of a "use client" module, so the
 * wording lives in this plain one. Change a sentence here and the dialog and
 * the page change together.
 *
 * Some texts live in modules of their own and are re-exported here: the voice
 * notice's (./voice-disclosure), and the tools plan's phase 3 lines, one leaf
 * per tool or family (./quiz-disclosure, ./assessment-disclosure and the
 * others below). Several chunks carry this module, the comics pages' first
 * load among them, and a bundler keeps in it every text some chunk uses, so
 * a text only a lazily loaded part shows stays apart. Components import a
 * leaf's text from the leaf, never through this module.
 *
 * No other imports and no browser or server APIs: safe in either bundle.
 */

// ── "Your data" (components/data/your-data-dialog.tsx) ────────────────────

/** The dialog's opening claim, without its full stop: the dialog goes on after it. */
export const YOUR_DATA_SAVED_HERE =
  "Everything you make in the toolkit is saved in this browser only";

export const YOUR_DATA_COUNTS =
  "The comics and kudos pages do send anonymous counts: which printed piece brought you there, if any, and on a weekly story whether you opened and finished it, roughly how long you read, and your answers, love, share, retro hand-off or click on its tool.";

export const YOUR_DATA_ROOMS =
  "If you start or join a live room, what you type there passes through our realtime provider (Supabase) to everyone with the link, and we don't store it.";

export const YOUR_DATA_AI =
  "If you choose to chat with Amr's AI or press Ask Amr in a tool, what you type and the tool content you choose or Amr reads to answer are sent to write the reply, and the site keeps only a daily count of AI uses. A tool sends nothing until you press Ask Amr.";

// ── Live rooms and vote rounds (components/collab/visitor-room-consent.tsx) ─
// Every room has emoji reactions, and each one carries its sender's room id
// on the channel (lib/realtime/room-reactions.ts), so all three notices say
// so in the same sentence, without promising anything about anonymity.

/** What the dialog tells people before any channel opens. */
export const VISITOR_ROOM_CONSENT_TEXT =
  "What you type passes through our realtime provider (Supabase) to everyone with the link. " +
  "We don't store it; the room disappears when everyone leaves. " +
  "The host may send the room's answers, without names, to an AI service for a summary. " +
  "Emoji reactions carry your room id, so others in the room could tell who sent one. " +
  "Share the link only with your team.";

/**
 * The vote-round variant: answers are numbers, encrypted to the host's
 * browser, and only totals are kept and shown. It promises no more than
 * that: the totals of a unanimous question show everyone's answer. A number
 * round is the exception it names, from its first sentence on: the host
 * keeps the numbers (sorted, with no sender) until Reveal, and the median,
 * lowest and highest it shows are each someone's exact answer
 * (lib/realtime/vote-room/number.ts).
 */
export const VOTE_ROOM_CONSENT_TEXT =
  "Answers are encrypted in each person's browser, so only the host's browser can read them, " +
  "and, outside a number round, it keeps the totals only. " +
  "They pass through our realtime provider (Supabase). " +
  "Others in the room see your name and whether you've answered, not what. " +
  "After the host reveals the results, everyone in the room sees the totals, for questions " +
  "with enough answers; if everyone gives the same answer, the totals show it. " +
  "In a number round the host's browser keeps the numbers without names, and the results show " +
  "the median, lowest and highest answers as they are. " +
  "The host may send the room's answers, without names, to an AI service for a summary. " +
  "Emoji reactions carry your room id, so others in the room could tell who sent one. " +
  "Share the link only with your team.";

/**
 * The wall-room variant (Audience Wall): people post short text, which the
 * host's browser puts on the wall without a name, and the host may save
 * the posts and their votes as anonymous text. A raised hand is named: it
 * is a queue to speak. The AI sentence says what the host may do with the
 * posts (Audience Wall groups them); keep it in step with the AI line the
 * room and vote texts carry. A post or an upvote that shows the moment it
 * arrives (a live round, or one the host opened again after Reveal) can be
 * matched to its sender's request on the channel, so the text says so
 * (lib/realtime/wall-room/protocol.ts, "What it doesn't cover").
 */
export const WALL_ROOM_CONSENT_TEXT =
  "Your posts travel encrypted to the host's browser, which puts them on the wall without your name. " +
  "When the host shows posts as they arrive, others in the room could tell who sent a post or an upvote. " +
  "Everyone in the room sees the wall, and the host can save the posts and their votes as anonymous text; no names are kept. " +
  "Others in the room see your name, and see it in the queue if you raise your hand. " +
  "It all passes through our realtime provider (Supabase), and we don't store it. " +
  "The host may send the posts, without names, to an AI service, for example to group them. " +
  "Emoji reactions carry your room id, so others in the room could tell who sent one. " +
  "Share the link only with your team.";

// ── Estimate without a meeting (app/(tools)/planning-poker/async/estimate-view.tsx)

/**
 * The header of the estimator's page, /planning-poker/estimate. `{name}` is
 * the facilitator's name from the link (the page puts "the facilitator" when
 * the link has none). Copy reply, Copy link and Share each carry the reply
 * off the page. Closing a round drops its names and notes and keeps the
 * cards, unnamed; a round left open is closed that way the first time the
 * facilitator's toolkit loads more than 14 days after its due day, or after
 * the day it was made when it has none (lib/estimation/async-rounds
 * `keepUntil`, POKER_ASYNC_MAX.keepDays; lib/estimation/async-expiry writes
 * it, and sync carries it to the facilitator's account). The wording is a
 * draft the owner approves.
 */
export const ASYNC_ESTIMATE_NOTICE =
  "Made in Planning Poker by {name}. Nothing you pick leaves this page until you copy or share your reply. If you send it, {name}'s toolkit keeps your name and notes until the round closes, or until {name} next opens it more than 14 days after it's due (or made, if it has no due day). Your cards stay, without your name.";

// ── Amr's AI for visitors ──────────────────────────────────────────────────
// The card in the mascot panel (components/agent/mascot/visitor-ai-consent.tsx)
// and the compact one before a tool's first Ask Amr
// (components/ai/ai-consent-compact.tsx). One agreement covers both (v2 of
// the card, lib/visitor-ai/consent.ts); the wording below is a draft the owner
// approves.

/**
 * The daily allowance the card names: AI uses, shared by the chat and the Ask
 * Amr buttons (the server's config row, visitor_ai_config.turns_per_visitor,
 * is what counts).
 */
export const VISITOR_AI_DAILY_MESSAGES = 100;

/** The card's first point: what is sent, and to whom. */
export const VISITOR_AI_SENT =
  "When you chat with Amr's AI or press Ask Amr in a tool, what you type, the tool you're on, and the tool content you choose or Amr reads to answer are sent through this site and Amr's own AI server to Z.AI, the AI provider, to write a reply.";

/** The card's second point: what the site keeps. */
export const VISITOR_AI_KEPT =
  "The site keeps none of it. It keeps only a count of today's AI uses, under a code made from your IP address that changes every day and is deleted the next day.";

/** What the visitor agrees to, one point per line. */
export const VISITOR_AI_CONSENT_TEXT: readonly string[] = [
  VISITOR_AI_SENT,
  VISITOR_AI_KEPT,
  "Amr never changes your work without you accepting it.",
  "Don't share personal or confidential information.",
  `You get ${VISITOR_AI_DAILY_MESSAGES} AI uses a day, shared by the chat and the Ask Amr buttons (fewer during busy hours). The tools and the tool finder always work without AI.`,
];

// ── Dictation in Amr's AI chat (components/agent/mascot/voice-notice.tsx) ──

// What the chat's voice notice says before a visitor's first dictation, kept
// in ./voice-disclosure: only the notice, loaded on the mic's first press,
// shows it (see the file comment).
export { VOICE_INPUT_DISCLOSURE } from "./voice-disclosure";

// ── The tools plan's phase 3: each tool's own lines, kept in its leaf ─────
// For the privacy page and the tests. A chain's constant appended to a leaf
// after the base is re-exported here only when it belongs on the privacy
// page (the lead's follow-up).

export {
  QUIZ_ROOM_CONSENT_TEXT,
  QUIZ_ROOM_CHECKBOX,
  QUIZ_DRAFT_AI_SENDS,
  GUESS_FACT_LINE,
} from "./quiz-disclosure";
export {
  ASSESSMENT_AI_SENDS,
  PASS_DEVICE_NOTE,
  passDeviceNote,
  ASSESSMENT_SENSITIVE_HOST_NOTE,
  SELF_CHECK_SAVED_VISITOR,
  SELF_CHECK_SAVED_OWNER,
  TEAM_ASSESSMENT_HONESTY_LINE,
  teamAssessmentRoomNote,
  TEAM_ASSESSMENT_STAKEHOLDER_NOTE,
  CONFLICT_CHECK_NOTE,
} from "./assessment-disclosure";
export {
  COACHING_RECORDS_NOTICE,
  COACHING_TALK_NOTICE,
  COACH_TALK_AI_LINE,
  PRACTICE_AI_LINE,
  COACH_SELF_ONLY_LINE,
  COACHING_SUPPORT_LINE,
  STANCE_ROUND_LINE,
  COACHING_AI_PAUSED_LINE,
  PRACTICE_AI_PAUSED_LINE,
} from "./coaching-disclosure";
export {
  FEEDBACK_NOTES_SAVED_VISITOR,
  FEEDBACK_NOTES_SAVED_OWNER,
  FEEDBACK_REWRITE_AI_SENDS,
  FEEDBACK_ROUNDS_LINE,
  FEEDBACK_COLLEAGUE_TICK,
  FEEDBACK_COLLEAGUE_HELP,
  FEEDBACK_HOSTING_LINE,
  FEEDBACK_ANSWER_TOO_LINE,
  FEEDBACK_PAPER_LINE,
  FEEDBACK_TITLE_LINE,
  FEEDBACK_SETUP_LINES,
} from "./feedback-disclosure";
export {
  KNOW_KEPT_TEXT_VISITOR,
  KNOW_KEPT_TEXT_OWNER,
  KNOW_REMOVE_TEXT_VISITOR,
  KNOW_REMOVE_TEXT_OWNER,
  KNOW_REMOVE_ALL_TEXT_VISITOR,
  KNOW_REMOVE_ALL_TEXT_OWNER,
  KNOW_FILL_NOTICE,
  KNOW_REPLY_WARNING,
  KNOW_JOHARI_PASS_NOTE,
  KNOW_JOHARI_PAPER_NOTE,
  KNOW_GAME_LIVE_NOTE,
  KNOW_EXPORT_NOTE,
  KNOW_FILL_LINK_LINE,
  KNOW_FILL_KEPT_LINE,
  KNOW_ADD_HINT,
  KNOW_PROMPTS_AI_SENDS,
} from "./know-disclosure";
export {
  PATTERN_MATCH_AI_SENDS,
  SCRUM_GUIDE_SAVED_LINE,
  QUIZ_SAVED_LINE,
  QUIZ_LIVE_NAMES_LINE,
  SM_GROWTH_SAVED_LINE,
  QUIZ_SCREEN_TEAMS_LINE,
  type SavedLine,
} from "./learning-disclosure";
export { TRAINING_OUTLINE_AI_LINE, TRAINING_MODULE_AI_LINE } from "./training-disclosure";
export {
  COMMUNITY_CHARTER_AI_LINE,
  COMMUNITY_TOPICS_AI_LINE,
  COMMUNITY_PULSE_LINE,
} from "./community-disclosure";
export {
  HIRING_CANDIDATES_NOTICE,
  HIRING_CHECK_LIMITS_LINE,
  HIRING_FAIRNESS_NOTE,
  HIRING_PRACTICE_LINE,
  HIRING_QUESTIONS_AI_LINE,
  HIRING_REVIEW_AI_LINE,
  HIRING_CLOSE_OFFER_LINE,
  HIRING_REMOVED_ROLE_LINE,
  HIRING_REMOVE_PLAN_LINE,
} from "./hiring-disclosure";
export {
  AREAS_AI_LINE,
  BEHAVIOURS_AI_LINE,
  MERIT_POOL_NOTE,
  MERIT_SLIPS_NOTE,
  MERIT_WRITERS_NOTE,
  PERSON_SORT_NOTE,
  TEAM_VALUES_KICKOFF_NOTE,
  VALUES_SORT_NOTE,
} from "./management-kit-disclosure";
export {
  LS_INVITE_AI_SENDS,
  LS_REFRAME_AI_SENDS,
  OPEN_SPACE_BOARD_KEEPS,
  OPEN_SPACE_BOARD_NOTE,
  OPEN_SPACE_AI_SENDS,
  LOOK_BACK_AI_SENDS,
  QV_OWN_PICTURE_NOTE,
  QV_OWN_PICTURE_PHONE,
  QV_OWN_PICTURE_AGAIN,
  QV_OWN_PICTURE_ADDED,
  OPEN_SPACE_GOING_NOTE,
  STAR_ROOM_NOTE,
  PRODUCT_GAME_ROOM_NOTE,
  LS_INVITE_NOT_SAVED,
  LS_RUN_INVITE_AI_SENDS,
} from "./workshop-disclosure";
export {
  ICEBREAKER_BINGO_NOTICE,
  ICEBREAKER_CLUES_NOTICE,
  ICEBREAKER_AI_LINE,
  GAME_TAB_ONLY_LINE,
  PLAY_LINK_LINE,
  ICEBREAKER_SAVED_LINE,
  TWO_TRUTHS_PRIVATE_LINE,
  TWO_TRUTHS_LIVE_LINE,
} from "./icebreaker-disclosure";
export { FLOW_GAMES_AI_LINE } from "./flow-games-disclosure";
export {
  TEAM_TYPES_AI_SENDS,
  RETEAMING_AI_SENDS,
  MEDDLERS_AI_SENDS,
  MEDDLERS_LABELS_NOTE,
  MEDDLERS_ROOM_NOTE,
  ADKAR_AI_SENDS,
  ADKAR_CURVE_ROOM_NOTE,
  OVERALL_RETRO_AI_SENDS,
  OVERALL_RETRO_AI_ROOM_OWNER,
  OVERALL_RETRO_ROOM_NOTE,
  TOP_ITEMS_ROOM_NOTE,
  REFINEMENT_TEAMS_AI_SENDS,
  KUDOS_SCREEN_NOTE,
  KUDOS_SCREEN_ASK,
  KUDOS_SCREEN_EXAMPLES,
} from "./org-disclosure";

// ── The count note (components/visits/visit-recorder.tsx) ─────────────────

/** Under /comics, a book episode's page and /kudos. */
export const COUNT_DISCLOSURE =
  "This page sends us one anonymous count when you arrive: which printed piece brought you here, if any, and the episode. It keeps nothing about you: no cookies and no IP address. The link is then tidied, so sharing it doesn't count again.";

/** Under a weekly story, which also counts its reading (lib/comics/stats). */
export const STORY_COUNT_DISCLOSURE =
  "This page sends us anonymous counts: that you arrived (and which printed piece brought you, if any), opened and finished this story, roughly how long you spent reading it, and your answers, love, share, retro hand-off or click on its tool. Nothing about you is kept: no cookies, no account and no IP address. What you've read and loved stays in this browser, for Your reading.";

// ── AI with your own key (components/ai/llm-settings-dialog.tsx) ──────────

/** The first two sentences under the dialog's settings. */
export const OWN_KEY_DISCLOSURE =
  "Your key is stored only in this browser. Requests go directly from your browser to the provider and never touch the toolkit's servers.";

// ── The comic licence page (app/(tools)/comics/license/page.tsx) ──────────

export const TOOLS_STAY_FREE = "The tools on this site stay free.";

// ── Under the two forms that keep what people type ─────────────────────────
// Nothing deletes either kind of row on a timer (no migration purges them),
// so each says it stays until the person asks; the forms add a link to the
// privacy page after it.

/** Under the comic licence form (app/(tools)/comics/license/licence-form.tsx). */
export const LICENCE_FORM_NOTE =
  "We keep what you send so Amr can reply, until you ask us to remove it. We don't keep your IP address.";

/** Under the guestbook form (app/(tools)/comics/guestbook/guestbook-form.tsx). */
export const GUESTBOOK_FORM_NOTE =
  "We keep your name and note until you ask us to remove them. We don't keep your IP address.";
