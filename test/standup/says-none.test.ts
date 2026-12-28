// @vitest-environment node
/**
 * How people say that nothing is in the way (lib/standup/no-blocker): in a
 * whole answer, and of a word inside a sentence, as the SM Notebook reads a
 * coach's notes.
 */

import { describe, expect, it } from "vitest";
import { saysNoBlocker, saysNone } from "@/lib/standup/no-blocker";

describe("saysNoBlocker", () => {
  it.each([
    "None",
    "n/a",
    "No blockers, thanks",
    "No. Nothing today!",
    "No blockers again",
    "No unresolved blockers",
    "zero blockers",
    "0 blockers",
    "No more blockers",
    "Nothing blocked",
    "Nobody is blocking me",
    "No longer blocked",
    "I don’t have any blockers",
  ])("%j says nothing is in the way", (text) => {
    expect(saysNoBlocker(text)).toBe(true);
  });

  it.each([
    "No access to staging",
    "None. Waiting on the review",
    "No blockers for me, Ana is stuck on the API",
    "No other blockers than the API",
    "No, blocked by legal",
    "Not only blocked by legal",
    "No one owns the blocker",
    // worse than ever, or nothing done about it
    "Couldn’t be more blocked",
    "Never been so stuck",
    "No blockers were removed",
    "Not sure",
    "",
  ])("%j doesn’t", (text) => {
    expect(saysNoBlocker(text)).toBe(false);
  });
});

describe("saysNone", () => {
  /** Whether the sentence says there was none of the word in [brackets]. */
  const none = (marked: string) => {
    const start = marked.indexOf("[");
    const end = marked.indexOf("]") - 1;
    return saysNone(marked.replace(/[[\]]/g, ""), start, end);
  };

  it.each([
    "No [blockers] today, quick and focused.",
    "The team was not [blocked] by the sandbox any more.",
    "The team isn’t [stressed].",
    "Nobody on the team was [stuck].",
    "No one is [blocked].",
    "None of us was [blocked].",
    "Finished without any [incidents].",
    "No new blockers or [impediments].",
    "No impediments and no [dependencies] left.",
    "[Blockers]: none today. The team is tired.",
    "[Blockers]:\n- none",
    "[Bugs]: 0",
    "[Blockers]? No.",
    "[Blockers] - none.",
    "- Open [blockers]: none",
    "Quick standup, [blockers]: none.",
    "Any new [blockers]? None.",
    "Is anyone [stuck]? No.",
    "0 [bugs] this sprint.",
    "No more [blockers].",
    "Nobody got [blocked] this week.",
    "No [bugs] were found.",
    "No bugs and a week without [incidents].",
    "No [bugs] had to be fixed.",
    "No [blockers] for me, resolved the API one.",
    // what follows belongs to the trouble itself
    "No [flaky] tests this week.",
    "No [blocked] tickets on the board.",
    // still at work, not still blocked
    "No [blockers], still working on the login page.",
    "No [blockers] today, the demo is still on for Friday.",
    "No new [blockers], still on track.",
  ])("%j says there was none", (marked) => {
    expect(none(marked)).toBe(true);
  });

  it.each([
    "Sandbox access still [blocked].",
    "No one owns the [blocker].",
    "Nobody has picked up the [impediment] yet.",
    "Not only [blocked] by legal.",
    "No answer from ops, so we are still [blocked].",
    "No, [blocked] again.",
    "Yesterday: none\n[Stuck] on the API.",
    "No fix for the flaky [tests] yet.",
    "Not all [bugs] are fixed.",
    "[Blockers]: no access to staging.",
    "[Blockers]: none for me, Ana is stuck.",
    "[Blockers] and two late starts.",
    // worse than ever
    "The team has never been so [stressed].",
    "We couldn’t be more [stretched].",
    "We have never had a more serious [incident].",
    // nothing was done about it
    "No [blockers] were removed this week.",
    "No [bugs] fixed since Monday.",
    "Not one [bug] from the last retro is fixed.",
    "No [flaky] tests were fixed.",
    "Didn’t get [stuck] tickets moving.",
    // what is missing is named after the trouble
    "We had no [incident] review after the outage.",
    "We have no [regression] tests.",
    "No [conflict] resolution in place.",
    // still waiting for an answer about it
    "Asked ops about the [blocker] - nothing yet.",
    "The [blocker] - nothing yet.",
    "We are [blocked]: nothing yet.",
    "Did ops fix the [blocker]? No.",
    // not a "no" to it at all
    "The release was not without [incidents].",
    "Not a day without an [incident].",
    "We shouldn’t be [blocked] by ops every week.",
    "Release 2.0 [bugs] kept us busy.",
    // none but this one, or the old one is still there
    "No [blockers] except the staging server, which has been down since Monday.",
    "Nobody is [blocked] except Ana: staging again.",
    "No [bugs] apart from the two in checkout.",
    "No [conflict] except between Ana and Ben.",
    "No [blockers] other than the VPN.",
    "No new [blockers], the staging server is still down.",
    "No new [impediments], still blocked by legal.",
    "The team has never been [blocked] for this long.",
  ])("%j still names one", (marked) => {
    expect(none(marked)).toBe(false);
  });
});
