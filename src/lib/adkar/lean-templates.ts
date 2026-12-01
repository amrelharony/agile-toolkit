/**
 * The Lean Change suggestions without AI (the tools plan's phase 3, P3.10):
 * options and experiments keyed by what holds a change. adkar.lean_options'
 * fallback reads them (src/lib/ai/tasks/adkar.lite.ts), so they load with
 * the Lean Change tab's Ask Amr, never with the page. All our own words.
 */

import type { AdkarElement, ChangeCurveStage, KotterStep } from "@/lib/stores/workspace-types";

/** One suggestion: an option or an experiment to try. */
export interface LeanTemplate {
  kind: "option" | "experiment";
  text: string;
  expect?: string;
}

const option = (text: string): LeanTemplate => ({ kind: "option", text });
const experiment = (text: string, expect: string): LeanTemplate => ({
  kind: "experiment",
  text,
  expect,
});

/**
 * What to try, keyed by what the change is held by: a group's barrier
 * element, the first Kotter step not done, a group's latest place on the
 * change curve; and lines that fit any change.
 */
export const LEAN_TEMPLATES: {
  barrier: Record<AdkarElement, readonly LeanTemplate[]>;
  kotter: Record<KotterStep, LeanTemplate>;
  curve: Record<ChangeCurveStage, LeanTemplate>;
  general: readonly LeanTemplate[];
} = {
  barrier: {
    awareness: [
      option("Explain why the change matters, in the group's own words"),
      experiment(
        "Share one real story of what goes wrong without the change at the next team meeting",
        "People can say in one sentence why it matters"
      ),
    ],
    desire: [
      option("Ask the group what they would lose, and what would make it worth it"),
      experiment(
        "Let two volunteers try it for a week and tell the others how it went",
        "More people ask to try it"
      ),
    ],
    knowledge: [
      option("Short hands-on sessions instead of one long training"),
      experiment(
        "Pair someone who knows the new way with someone who doesn't for three days",
        "The pair can do the main steps without help"
      ),
    ],
    ability: [
      option("Keep a helper close by in the first weeks of real work"),
      experiment(
        "Run the new way on one small piece of real work, with support on hand",
        "It gets done the new way without going back"
      ),
    ],
    reinforcement: [
      option("Thank people in public when they use the new way"),
      experiment(
        "Look at one number that shows the change working, every week for a month",
        "The number holds steady or improves"
      ),
    ],
  },
  kotter: {
    urgency: option("Show what it costs to wait, with one number people trust"),
    coalition: option("Ask two respected people outside the leads to help steer it"),
    vision: option("Write the change as one sentence anyone can repeat"),
    volunteers: experiment(
      "Ask openly for volunteers to try it first",
      "At least a few people say yes"
    ),
    barriers: option("List what blocks people and remove the easiest one this week"),
    wins: experiment(
      "Pick one early win and show it to everyone at the next review",
      "People see that it works"
    ),
    momentum: option("Plan the next step before celebrating the first one"),
    anchor: option("Add the new way to how new joiners learn the work"),
  },
  curve: {
    surprised: option("Give people time to ask questions before asking anything of them"),
    resisting: experiment(
      "Hold a short listening session where people say what worries them",
      "We hear the real worries, not guesses"
    ),
    frustrated: option("Remove one daily annoyance the change caused"),
    low: experiment(
      "Check in one to one with a few people this week",
      "We know what would help them most"
    ),
    trying: option("Make it safe to get it wrong while people try it"),
    deciding: experiment(
      "Ask the group what to keep and what to change in how it's done",
      "The group shapes the next step"
    ),
    owning: option("Let the group show the new way to the next team"),
  },
  general: [
    experiment(
      "Try the change with one team for two weeks, then look back together",
      "We learn what to keep before going wider"
    ),
    option("Ask the people affected what one thing would help most"),
    experiment(
      "Agree on one sign that the change is working and check it in two weeks",
      "We can tell whether it's working"
    ),
  ],
};
