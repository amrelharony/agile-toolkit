/**
 * The PI confidence vote, as the board keeps it: totals per point of the
 * 1–5 scale (never anyone's answer), for the whole train or one team. The
 * question each scope asks, the average, and the usual rule for reading it:
 * below 3 on average, rework the plan and vote again; at 3 or more, hear
 * every vote under 3 first.
 *
 * Pure and server-safe: the page, its Markdown, the round's results in the
 * vote kit and Amr's `tool.pi_planning.list_state` all read a vote with it,
 * so they say the same.
 */

import { NO_VALUE, plural } from "@/lib/charts/chart-text";
import { CONFIDENCE_POINTS, type PiConfidenceVote, type PiState } from "./model";

/** The scope of a vote by the whole train (any other scope is a team id). */
export const TRAIN_SCOPE = "train";
export const TRAIN_SCOPE_NAME = "Whole train";

/** Marks a PI round, and its scope, in the round's questionnaire id: "qv:confidence:pi-train". */
export const SCOPE_MARK = ":pi-";

/** Whether a confidence round's questionnaire id is a PI's, not Quick Vote's own. */
export const isPiRoundId = (id: string): boolean => id.includes(SCOPE_MARK);

const TRAIN_QUESTION = "How confident are you that we'll meet this PI's objectives?";
const TEAM_BEFORE = "How confident are you that ";
const TEAM_AFTER = " will meet its PI objectives?";
/** Characters the team question takes besides the team's name. */
const TEAM_WORDS = Array.from(TEAM_BEFORE + TEAM_AFTER).length;

/**
 * The question a vote asks, for the train or one team, in at most
 * `maxChars` characters, counted by code point as the vote kit counts its
 * titles (the page passes the kit's cap). A team name too long for the
 * sentence is shortened with "…", so the question never stops mid-word.
 */
export function confidenceQuestion(
  teamName?: string,
  maxChars: number = Number.POSITIVE_INFINITY
): string {
  const name = teamName?.replace(/\s+/g, " ").trim();
  if (!name) return TRAIN_QUESTION;
  const room = maxChars - TEAM_WORDS;
  const chars = Array.from(name);
  const fitted =
    chars.length <= room
      ? name
      : `${chars
          .slice(0, Math.max(0, room - 1))
          .join("")
          .trimEnd()}…`;
  return `${TEAM_BEFORE}${fitted}${TEAM_AFTER}`;
}

/** What a scope is called now: the train, the team's name, or the name it was saved under. */
export function scopeLabel(
  state: Pick<PiState, "teams">,
  scope: string,
  savedName?: string
): string {
  if (scope === TRAIN_SCOPE) return TRAIN_SCOPE_NAME;
  return state.teams.find((t) => t.id === scope)?.name || savedName || "A team";
}

/**
 * What a scope is called inside a sentence: "the whole train" (the label
 * "Whole train" is for a list or a table cell), or the team's name.
 */
export function scopeInText(
  state: Pick<PiState, "teams">,
  scope: string,
  savedName?: string
): string {
  return scope === TRAIN_SCOPE ? "the whole train" : scopeLabel(state, scope, savedName);
}

/** The average answer, 1 to 5; null for no votes. */
export function voteAverage(counts: readonly number[]): number | null {
  const n = counts.reduce((a, c) => a + c, 0);
  if (n === 0) return null;
  return counts.reduce((a, c, i) => a + c * (i + 1), 0) / n;
}

/** The usual line: below it on average, the plan is reworked and voted on again. */
export const CONFIDENCE_LINE = 3;

/** More decimals than any vote needs, so the search for enough of them ends. */
const MAX_DECIMALS = 12;

/**
 * The average as it's shown: one decimal, or as many as it takes not to
 * read as the line of 3 when it isn't. 2.96 stays 2.96: "3" beside "Below 3
 * on average" would contradict it.
 */
export function shownAverage(counts: readonly number[]): number | null {
  const avg = voteAverage(counts);
  if (avg === null) return null;
  const to = (decimals: number) => Math.round(avg * 10 ** decimals) / 10 ** decimals;
  let decimals = 1;
  while (avg !== CONFIDENCE_LINE && to(decimals) === CONFIDENCE_LINE && decimals < MAX_DECIMALS) {
    decimals++;
  }
  return to(decimals);
}

/** The shown average as text, for the page and Markdown. */
export const averageText = (counts: readonly number[]): string =>
  String(shownAverage(counts) ?? NO_VALUE);

/** Votes of 1 or 2. */
export const votesUnderThree = (counts: readonly number[]): number =>
  (counts[0] ?? 0) + (counts[1] ?? 0);

/**
 * What a vote means by the usual rule, decided from the unrounded average.
 * Below 3, the plan is reworked and voted on again. At 3 or more, it says so
 * and has the votes under 3 heard first; it never calls the plan accepted,
 * which is for the train to say.
 */
export function confidenceRule(counts: readonly number[]): string {
  const avg = voteAverage(counts);
  if (avg === null) return "No votes yet.";
  if (avg < CONFIDENCE_LINE) {
    return `Below ${CONFIDENCE_LINE} on average: rework the plan and vote again.`;
  }
  const side = avg === CONFIDENCE_LINE ? "at" : "above";
  const low = votesUnderThree(counts);
  return `The average is ${side} the usual line of ${CONFIDENCE_LINE}, ${
    low === 0 ? "and nobody voted under 3" : `but hear the ${plural(low, "vote")} under 3 first`
  }.`;
}

/** The board's votes, newest last (as stored). */
export const confidenceVotes = (state: Pick<PiState, "confidence">): PiConfidenceVote[] =>
  state.confidence ?? [];

/** The latest vote, for one scope or any. */
export function latestVote(
  state: Pick<PiState, "confidence">,
  scope?: string
): PiConfidenceVote | undefined {
  const votes = confidenceVotes(state).filter((v) => scope === undefined || v.scope === scope);
  return votes[votes.length - 1];
}

/** The totals a saved round gives (its first question's), or null when they were withheld. */
export function countsFrom(result: {
  questions: readonly { distribution: readonly number[] | null }[];
}): number[] | null {
  const dist = result.questions[0]?.distribution;
  if (!dist || dist.length !== CONFIDENCE_POINTS) return null;
  if (dist.some((c) => !Number.isInteger(c) || c < 0)) return null;
  if (dist.reduce((a, c) => a + c, 0) === 0) return null;
  return [...dist];
}
