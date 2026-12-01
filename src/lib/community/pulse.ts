/**
 * The community pulse: five statements on a 1–5 agreement scale, asked of the
 * members now and then, so the coordinators see how the community is going.
 * The statements and the scale's labels are our own words. Psych Safety's
 * instrument isn't imported for them.
 *
 * Pure: types only from the vote kit, so the page, the next steps, the
 * Markdown and Amr's verbs read it without loading the vote protocol.
 */

import type { CommunityPulseQuestionId } from "@/lib/stores/workspace-types";

/** The five pulse statements, by id, in the order they're asked. */
export const COMMUNITY_PULSE_QUESTIONS: Readonly<Record<CommunityPulseQuestionId, string>> = {
  value: "Our sessions are worth the time I give them.",
  voice: "I can bring a topic, and it gets heard.",
  use: "I've used something from here in my own team's work.",
  people: "I know who in the community to ask when I'm stuck.",
  invite: "I'd ask a colleague to join us.",
};

/** The agreement scale, 1 first: its labels are what each phone shows. */
export const PULSE_SCALE_LABELS = [
  "Strongly disagree",
  "Disagree",
  "Neither agree nor disagree",
  "Agree",
  "Strongly agree",
] as const;
