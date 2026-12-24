/**
 * What to say when an answer isn't whole. The vendors report it in a field of
 * a normal, successful reply, so without this half an answer passes for all of
 * it, and a run that spent its whole limit on thinking shows nothing at all.
 */

import { cutText } from "@/lib/utils/cut-text";
import { MAX_OUTPUT_TOKENS } from "./limits";
import type { AnswerEnding } from "./types";

export interface EndingNote {
  /** What happened, as a sentence of its own: a tool can keep it with the text. */
  fact: string;
  /** What to do about it, if anything helps. */
  advice?: string;
  /** The advice is in AI settings. */
  inSettings?: boolean;
  /** For the screen reader, in place of "Response ready". */
  announce: string;
}

interface Run {
  hasText: boolean;
  /** Who answered, e.g. "Claude". */
  provider: string;
  /** The output limit the run got, and the one the user set. */
  limit: number;
  userLimit: number;
}

/** null for a whole answer. `ending` is undefined when the provider's reason is unknown to us. */
export function endingNote(ending: AnswerEnding | undefined, run: Run): EndingNote | null {
  const { hasText, provider } = run;
  switch (ending) {
    case "cut_off":
      return cutOffNote(run);
    case "refused":
      return stopNote(
        hasText,
        hasText
          ? `${provider} declined to go on, so the answer stops here.`
          : `${provider} declined to answer this prompt.`
      );
    case "blocked":
      return stopNote(
        hasText,
        hasText
          ? `${provider}'s content filter stopped the answer here.`
          : `${provider}'s content filter blocked the answer.`
      );
  }
  if (!hasText) return { ...stopNote(false, "The model sent no answer."), advice: "Run it again." };
  if (ending !== "stopped") return null;
  return {
    fact: "The answer stopped early.",
    advice: "Run it again for the rest.",
    announce: "Response stopped early.",
  };
}

function stopNote(hasText: boolean, fact: string): EndingNote {
  return { fact, announce: `${hasText ? "Response stopped" : "No response"}. ${fact}` };
}

function cutOffNote({ hasText, limit, userLimit }: Run): EndingNote {
  const tokens = `${limit.toLocaleString("en-US")} tokens`;
  const byModel = limit < userLimit;
  const canRaise = !byModel && userLimit < MAX_OUTPUT_TOKENS;
  const at = byModel ? `at ${tokens}, the most this model writes` : `at your limit of ${tokens}`;
  const empty = `The model used all ${tokens} for thinking and wrote no answer.`;
  return {
    fact: hasText ? `Cut off ${at}.` : empty,
    advice: canRaise
      ? `Raise ${hasText ? "it" : "the limit"} in AI settings and run again.`
      : `Ask for a shorter answer${byModel ? ", or pick another model in AI settings" : ""}.`,
    inSettings: canRaise || byModel,
    announce: hasText ? `Response cut off ${at}.` : `No response. ${empty}`,
  };
}

/** The fact for a log that keeps only `max` characters: that cut isn't the model's either. */
export function cutToFit(max: number, fact: string | undefined): string {
  const to = `to ${max.toLocaleString("en-US")} characters to fit this log.`;
  return fact ? `${fact} Then cut ${to}` : `Cut ${to}`;
}

/**
 * The text with what cut it short in brackets, for a record that outlives the
 * panel. `shared` is for one that colleagues read: the limit isn't theirs.
 */
export function withEndingMark(text: string, fact: string | undefined, shared = false): string {
  if (!fact) return text;
  const mark = shared ? fact.replace("at your limit", "at the output limit") : fact;
  return `${text}\n\n[${mark}]`;
}

/** The text with its mark, in at most `max` characters: a cut made here is in the mark too. */
export function markedToFit(text: string, max: number, fact?: string): string {
  let mark = withEndingMark("", fact);
  if (text.length + mark.length > max) mark = withEndingMark("", cutToFit(max, fact));
  return cutText(text, max - mark.length) + mark;
}
