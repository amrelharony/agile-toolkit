/**
 * What Coaching Studio says about its records, its talks and Amr's AI (the
 * tools plan's phase 3, P3.2 Wording 1–8). lib/site/disclosures re-exports
 * them for the privacy page; components import them from here, never
 * through disclosures.ts.
 *
 * A module of its own so the text ships only with Coaching Studio's page.
 * No imports.
 *
 * Each line is true for a visitor (saved in this browser only) and for the
 * signed-in owner (sessions, agreements, practice plans and readings sync
 * to the account; a talk and a practice never do), and is a draft the owner
 * approves (D14).
 */

/** Under the page's tabs. */
export const COACHING_RECORDS_NOTICE =
  "Your sessions, agreements, practice plans and stance readings are saved with the rest of your toolkit. Amr's chat, and any AI agent you connect, see what kind each one is, its dates and counts, the titles of sessions about your own situation, and your own stance split; never what's written in them. A line you send to another tool is copied there.";

/** On the Talk it through card. */
export const COACHING_TALK_NOTICE =
  "This talk isn't saved. It stays in this tab until you close the tab or start another, and each Ask Amr sends it to the AI service.";

/** Under Talk it through, shown only while Ask Amr will send. */
export const COACH_TALK_AI_LINE =
  "Ask Amr sends what's going on and the starter you picked, the guide and step you're on, and this talk to the AI service. Names on your team list become 'Teammate A', 'Teammate B' and so on, and emails and phone numbers we can spot are taken out. Other names aren't caught, so use roles, and leave out health, family and other private details. Each answer counts as one AI use.";

/** Under Say it and the debrief, shown only while Ask Amr will send. */
export const PRACTICE_AI_LINE =
  "Say it and Ask Amr to debrief send your setup (the scene, who they are, what it's about, what you want, what you're worried about, how they may react and how hard they push) and this practice to the AI service. Names on your team list become 'Teammate A', 'Teammate B' and so on, and emails and phone numbers we can spot are taken out; other names aren't caught, so describe people by their role. Each reply counts as one AI use.";

/** On a session with a person you coach. */
export const COACH_SELF_ONLY_LINE =
  "Amr's AI only joins talks about your own situation, so nothing from a session with someone you coach goes to it from this page. Use the guide's questions here.";

/** Where a talk or a practice may touch safety. */
export const COACHING_SUPPORT_LINE =
  "If you or someone else may be in danger, contact your local emergency services. For harassment, safety, health or legal worries, talk to HR, your people team or someone you trust.";

/** Before Ask the team, the stance round. */
export const STANCE_ROUND_LINE =
  "Your team spreads up to 10 dots over the stances they see you in. Results show once 5 people have answered, only the totals are kept, and no AI reads them. Someone using the host's browser tools could see single answers before they join the totals, so if that worries the team, use paper slips.";

/** When a talk's AI pauses. */
export const COACHING_AI_PAUSED_LINE =
  "Amr's AI is paused for this talk. The guide's questions carry on.";

/** When a practice's AI pauses (C05, for owner approval): its scripted replies carry on. */
export const PRACTICE_AI_PAUSED_LINE =
  "Amr's AI is paused for this practice. The guide's replies carry on.";

// Chains append their own constants below this line.
