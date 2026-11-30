/**
 * What the Community of Practice Kit says beside its Ask Amr buttons and
 * before its pulse (the tools plan's phase 3, P3.6 Wording).
 * lib/site/disclosures re-exports them for the privacy page; components
 * import them from here, never through disclosures.ts.
 *
 * A module of its own so the text ships only with the kit's page. No
 * imports. Each AI line names everything its task's input holds and shows
 * only while the button will send; no input holds a pulse answer or count.
 * Drafts the owner approves (D14).
 */

/** Beside Ask Amr to draft the charter. */
export const COMMUNITY_CHARTER_AI_LINE =
  "Sends the community's name, kind and brief, and the charter lines already written, to the AI service. Members and coordinators aren't sent.";

/** Beside Ask Amr for topic ideas. */
export const COMMUNITY_TOPICS_AI_LINE =
  "Sends the community's name and kind, what it cares about and shares, and the titles of its topics and recent sessions, to the AI service. Who proposed a topic isn't sent.";

/** Before Take the pulse. */
export const COMMUNITY_PULSE_LINE =
  "Five questions. Answers stay anonymous: only the totals are kept, and they show once at least 3 people have answered.";

// Chains append their own constants below this line.
