/**
 * "Vote in Quick Vote": a poll of a community's open topics, opened in Quick
 * Vote through its link (lib/quick-vote/link: the poll rides after the #, so
 * it never reaches a server). The options are up to 12 open topics in vote
 * order, numbered ("1. …"): the link cuts each option to LINK_OPTION_CHARS
 * and keeps each once, so the numbers keep two cut titles apart.
 *
 * Pure.
 */

import { LINK_OPTION_CHARS, pollLinkHref } from "@/lib/quick-vote/link";
import type { PracticeCommunity } from "@/lib/stores/workspace-types";
import { openTopics } from "./model";

/** The most topics a poll offers. */
export const POLL_TOPICS_MAX = 12;
/** The poll's question. */
export const POLL_QUESTION = "Which should we talk about next?";
/** The line beside the link, so nobody wonders why titles look cut. */
export const POLL_SHORTENED_LINE = `Topic titles are shortened to ${LINK_OPTION_CHARS} characters in the poll.`;

/** The poll's options: the open topics in vote order, numbered. */
export function pollOptions(c: Pick<PracticeCommunity, "topics">): string[] {
  return openTopics(c)
    .slice(0, POLL_TOPICS_MAX)
    .map((t, i) => `${i + 1}. ${t.title.replace(/\s+/g, " ").trim()}`);
}

/** The Quick Vote link for the poll; null with fewer than two open topics to pick from. */
export function topicPollHref(c: Pick<PracticeCommunity, "topics">): string | null {
  const options = pollOptions(c);
  return options.length >= 2 ? pollLinkHref(POLL_QUESTION, options) : null;
}
