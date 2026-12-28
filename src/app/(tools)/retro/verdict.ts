import { listAnd, plural } from "@/lib/charts/chart-text";
import { retroVotes } from "@/lib/retro/board";
import { votesWithGroup } from "@/lib/retro/cards";
import type { RetroFacts } from "@/lib/retro/facts";
import {
  currentTopic,
  doneTopics,
  isLeanCoffee,
  leanTopics,
  topicQueue,
  topicsByVotes,
} from "@/lib/retro/lean-coffee";
import { isOverallRetro } from "@/lib/retro/overall-format";
import { goalClause } from "./facts-text";
import { shortText } from "./helpers";
import type { BoardState, RetroCard } from "./types";

const NOBODY_VOTED = "Nobody voted, so discuss the cards in the order the team picks.";

type Ranked = Pick<RetroCard, "text" | "votes">;

const quote = (card: Pick<RetroCard, "text">) => `“${shortText(card.text)}”`;

/**
 * The top-level cards with the most votes, each with its group's (several on
 * a tie), and that count. On a Lean Coffee board, its topics, as the runner
 * below the sentence orders them.
 */
function leaders(state: Pick<BoardState, "cards" | "format">): { top: Ranked[]; votes: number } {
  const votesOf = votesWithGroup(state.cards);
  const tops: Ranked[] = isLeanCoffee(state)
    ? topicsByVotes(state.cards)
    : state.cards
        .filter((c) => c.groupedWith === null)
        .map((c) => ({ text: c.text, votes: votesOf(c) }));
  const votes = Math.max(0, ...tops.map((c) => c.votes));
  return { top: votes > 0 ? tops.filter((c) => c.votes === votes) : [], votes };
}

/** "“A” and “B”", or "“A”, “B” and 2 more" past three. */
function names(cards: readonly Ranked[]): string {
  const shown = cards.slice(0, 3).map((c) => quote(c));
  const rest = cards.length - shown.length;
  return listAnd(rest > 0 ? [...shown, `${rest} more`] : shown);
}

/**
 * A Lean Coffee's Discuss sentence, saying what its runner says: the topic
 * being discussed, else the one its button starts, else that all are done.
 */
function leanDiscussVerdict(cards: readonly RetroCard[]): string {
  const now = currentTopic(cards);
  if (now) return `Now discussing ${quote(now)}.`;
  const [next] = topicQueue(cards);
  const discussed = doneTopics(cards).length > 0;
  if (!next) return discussed ? "Every topic has been discussed." : "No topics to discuss yet.";
  if (next.votes > 0) {
    return `Discuss ${quote(next)} ${discussed ? "next" : "first"} (${plural(next.votes, "vote")}).`;
  }
  return leanTopics(cards).some((t) => t.votes > 0) ? `Discuss ${quote(next)} next.` : NOBODY_VOTED;
}

/**
 * The one sentence above the columns: where the retro stands in its phase.
 *
 *   Write    "12 cards in 3 columns; Sprint 12 partly met its goal."
 *   Vote     "9 votes cast; “Flaky tests” leads with 4."
 *   Discuss  "Discuss “Flaky tests” first (4 votes)."
 *            (Lean Coffee, once it runs: "Now discussing “Flaky tests”.")
 *   Actions  "3 actions agreed, 1 without an owner."
 */
export function retroVerdict(
  state: Pick<BoardState, "phase" | "cards" | "format" | "votesPerPerson">,
  facts?: Pick<RetroFacts, "sprintName" | "goalOutcome"> | null
): string {
  const tops = state.cards.filter((c) => c.groupedWith === null);
  switch (state.phase) {
    case "write": {
      if (tops.length === 0) {
        if (isOverallRetro(state)) return "No cards yet: add each team's top items.";
        return facts
          ? `No cards yet: start with what happened in ${facts.sprintName}.`
          : "No cards yet: start with what happened since the last retro.";
      }
      const keys = new Set(state.format.columns.map((c) => c.key));
      const used = new Set(tops.map((c) => c.columnKey).filter((k) => keys.has(k))).size;
      const lead = `${plural(tops.length, "card")} in ${plural(used, "column")}`;
      const goal = facts ? goalClause(facts.sprintName, facts.goalOutcome) : null;
      return goal ? `${lead}; ${goal}.` : `${lead}.`;
    }
    case "vote": {
      const cast = state.cards.reduce((sum, c) => sum + Math.max(0, c.votes), 0);
      if (cast === 0) {
        return `No votes yet: each person has ${retroVotes(state)} votes for the cards that matter most.`;
      }
      const { top, votes } = leaders(state);
      if (top.length === 0) return `${plural(cast, "vote")} cast.`;
      return top.length === 1
        ? `${plural(cast, "vote")} cast; ${names(top)} leads with ${votes}.`
        : `${plural(cast, "vote")} cast; ${names(top)} lead with ${votes} each.`;
    }
    case "discuss": {
      if (tops.length === 0) return "No cards to discuss.";
      if (isLeanCoffee(state)) return leanDiscussVerdict(state.cards);
      const { top, votes } = leaders(state);
      if (top.length === 0) return NOBODY_VOTED;
      return top.length === 1
        ? `Discuss ${names(top)} first (${plural(votes, "vote")}).`
        : `${names(top)} tie at ${plural(votes, "vote")}: start with ${top.length === 2 ? "either" : "any of them"}.`;
    }
    case "actions": {
      const actions = state.cards.filter((c) => c.isActionItem);
      if (actions.length === 0) {
        return "No actions agreed yet: mark the cards the team will act on.";
      }
      const unowned = actions.filter((c) => !(c.assignee ?? "").trim()).length;
      if (unowned === 0) return `${plural(actions.length, "action")} agreed, each with an owner.`;
      return `${plural(actions.length, "action")} agreed, ${unowned} without an owner.`;
    }
    default:
      // A phase this version doesn't know (a newer client's board): just count.
      return `${plural(tops.length, "card")} on the board.`;
  }
}
