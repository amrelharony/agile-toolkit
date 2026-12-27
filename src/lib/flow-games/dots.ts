/**
 * The dot game: each station adds its own dots to a sticky note and passes
 * it on, under one of three rules a round, and the team counts what got
 * done. The rules and the lines here are in our own words.
 *
 * Pure: no store, no React.
 */

import { fmt, listAnd, plural } from "@/lib/charts/chart-text";
import type { Validation } from "@/lib/utils/form";
import {
  DOT_DEFAULTS,
  DOT_RULES,
  FLOW_GAMES_LIMITS,
  wholeIn,
  type DotRound,
  type DotRule,
} from "./state";

/** How a round of the dot game is played, in a few words each. */
export const DOT_HOW_TO: readonly string[] = [
  "Each station has its own colour and adds two dots to every note, in a corner of its own.",
  "The last station checks each note: a note with a dot missing or out of place is rejected.",
  "Play a round under one rule, count the notes, then try the next rule.",
];

export const DOT_RULE_NAMES: Readonly<Record<DotRule, string>> = {
  push: "Push in batches",
  single: "One at a time",
  pull: "Pull with a limit",
};

/** A rule as the page says it, with the round's batch or limit filled in. */
export function dotRuleText(r: Pick<DotRound, "rule" | "batch" | "wip">): string {
  switch (r.rule) {
    case "push":
      return `Push in batches: each station finishes a batch of ${r.batch ?? DOT_DEFAULTS.batch} notes, then passes them on`;
    case "single":
      return "One at a time: pass each note on as soon as it's done";
    case "pull":
      return `Pull with a limit: start a note only when the next station has room, at most ${r.wip ?? DOT_DEFAULTS.wip} waiting`;
  }
}

/** "Round 2: one at a time": the rule's fixed name, never a typed word. */
export const dotRoundLabel = (r: Pick<DotRound, "n" | "rule">) =>
  `Round ${r.n}: ${DOT_RULE_NAMES[r.rule].toLowerCase()}`;

/** Notes finished a minute, to a tenth. */
export const notesAMinute = (r: Pick<DotRound, "done" | "minutes">) =>
  Math.round((r.done / Math.max(1, r.minutes)) * 10) / 10;

/** "4.3 notes a minute, 3 left in progress, 1 rejected" */
export function dotRoundLine(r: DotRound): string {
  return `${fmt(notesAMinute(r))} ${notesAMinute(r) === 1 ? "note" : "notes"} a minute, ${fmt(r.inProgress)} left in progress, ${fmt(r.rejected)} rejected`;
}

/**
 * What changed, in a sentence: the round that finished most a minute
 * against round 1, or every round that ties for it. Empty with fewer than
 * two rounds.
 */
export function dotsTakeaway(rounds: readonly DotRound[]): string {
  if (rounds.length < 2) return "";
  const first = rounds[0];
  const best = rounds.reduce((a, b) => (notesAMinute(b) > notesAMinute(a) ? b : a));
  const most = notesAMinute(best);
  if (most === 0) return "No round has finished a note yet.";
  const tied = rounds.filter((r) => notesAMinute(r) === most);
  if (tied.length > 1) {
    const against = best === first ? "" : `, against ${fmt(notesAMinute(first))} in round 1`;
    return `Rounds ${listAnd(tied.map((r) => String(r.n)))} finished the most: ${plural(most, "note")} a minute each${against}.`;
  }
  if (best === first) {
    return `Round 1 (${DOT_RULE_NAMES[first.rule].toLowerCase()}) still finished the most: ${plural(notesAMinute(first), "note")} a minute.`;
  }
  return `Round ${best.n} (${DOT_RULE_NAMES[best.rule].toLowerCase()}) finished ${plural(notesAMinute(best), "note")} a minute against ${fmt(notesAMinute(first))} in round 1, and left ${fmt(best.inProgress)} in progress instead of ${fmt(first.inProgress)}.`;
}

/* ── The round form ──────────────────────────────────────────────────── */

export interface DotRoundDraft {
  rule: DotRule;
  batch: string;
  wip: string;
  minutes: string;
  done: string;
  inProgress: string;
  rejected: string;
  note: string;
}

export const emptyDotDraft = (rule: DotRule = "push"): DotRoundDraft => ({
  rule,
  batch: String(DOT_DEFAULTS.batch),
  wip: String(DOT_DEFAULTS.wip),
  minutes: String(DOT_DEFAULTS.minutes),
  done: "",
  inProgress: "",
  rejected: "",
  note: "",
});

export type DotRoundValues = Omit<DotRound, "n">;
type DotField = "rule" | "batch" | "wip" | "minutes" | "done" | "inProgress" | "rejected" | "note";

const typed = (s: string) => (s.trim() === "" ? undefined : Number(s.trim()));

/**
 * A round, checked as the page and Amr's `record_round` check it: a known
 * rule, a batch of 1–20 notes to push or a limit of 1–10 to pull, 1–10
 * minutes, the three counts from 0 to 999, a note of up to 140 characters.
 */
export function validateDotRound(d: DotRoundDraft): Validation<DotRoundValues, DotField> {
  const errors: Partial<Record<DotField, string>> = {};
  if (!(DOT_RULES as readonly string[]).includes(d.rule))
    errors.rule = "Choose how the round is played.";
  const batch = wholeIn(typed(d.batch), 1, 20);
  if (d.rule === "push" && batch === undefined) errors.batch = "A batch is 1 to 20 notes.";
  const wip = wholeIn(typed(d.wip), 1, 10);
  if (d.rule === "pull" && wip === undefined) errors.wip = "The limit is 1 to 10 notes.";
  const minutes = wholeIn(typed(d.minutes), 1, 10);
  if (minutes === undefined) errors.minutes = "A round is 1 to 10 minutes.";
  const count = (s: string, field: "done" | "inProgress" | "rejected", what: string) => {
    const n = wholeIn(typed(s), 0, FLOW_GAMES_LIMITS.count);
    if (n === undefined)
      errors[field] = `Count the notes ${what}: 0 to ${FLOW_GAMES_LIMITS.count}.`;
    return n;
  };
  const done = count(d.done, "done", "done");
  const inProgress = count(d.inProgress, "inProgress", "still in progress");
  const rejected = count(d.rejected, "rejected", "rejected");
  const note = d.note.replace(/\s+/g, " ").trim();
  if (note.length > FLOW_GAMES_LIMITS.note)
    errors.note = `Keep the note to ${FLOW_GAMES_LIMITS.note} characters.`;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      rule: d.rule,
      ...(d.rule === "push" ? { batch } : {}),
      ...(d.rule === "pull" ? { wip } : {}),
      minutes: minutes!,
      done: done!,
      inProgress: inProgress!,
      rejected: rejected!,
      ...(note ? { note } : {}),
    },
  };
}
