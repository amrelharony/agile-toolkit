/**
 * Feedback Studio's rule checks and the composed note: plain sentences
 * that show under the boxes with no AI, and the note as the person will
 * say or send it.
 *
 * The cues come from the base's shared line checks (lib/conversation/
 * line-checks: `lineCues`, `wordCount`), one word list for every tool;
 * the sentences and where each cue counts are this tool's own:
 *   - a required part left empty: "Fill in Impact.";
 *   - a judgement word, or "you are…", in what was seen (the behaviour
 *     parts);
 *   - an absolute word ("always", "never") in any part;
 *   - a "but" after praise in a note about something to keep doing;
 *   - an impact that names none of you, the team or the work;
 *   - over FEEDBACK_WORDS_MAX words in all.
 *
 * Pure and server-safe: the rewrite's fallback runs these on the server.
 */

import { lineCues, wordCount } from "@/lib/conversation/line-checks";
import {
  FEEDBACK_MODEL_DEFS,
  FEEDBACK_WORDS_MAX,
  type FeedbackKind,
  type FeedbackModel,
} from "./models";

export { wordCount } from "@/lib/conversation/line-checks";

/** A note's parts: part id → text. */
export type FeedbackParts = Readonly<Record<string, string | undefined>>;

/** One check: the part it is about (none for the whole note) and what to do. */
export interface FeedbackCheck {
  partId?: string;
  text: string;
}

/** The words of every part, in the model's order. */
export function noteWords(model: FeedbackModel, parts: FeedbackParts): number {
  return FEEDBACK_MODEL_DEFS[model].parts.reduce((n, p) => n + wordCount(parts[p.id] ?? ""), 0);
}

const QUESTION_START =
  /^(how|what|why|when|where|who|which|could|would|can|will|shall|should|do|does|did|is|are|was|were|have|has)\b/i;

/** A link or an e-mail address at the start: its letters stay as they were typed. */
const ADDRESS_START = /^(https?:\/\/|www\.|[^\s@]+@[^\s@]+\.)/i;

/**
 * One part as a tidy sentence: spaces collapsed, trimmed, its first letter
 * a capital (a link's stays as typed), a lone "i" made "I", and a closing
 * mark added when it has none: a full stop, or a question mark for a part
 * meant as a question (`question`, the model's closing ask) that opens like
 * one. Only those parts: a Situation of "when we demoed…" or "Will spoke
 * over…" is no question.
 * "" stays "".
 */
export function tidyPart(text: string, opts: { question?: boolean } = {}): string {
  const t = (typeof text === "string" ? text : "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(^|\s)i(?=['’]|\s|$)/g, "$1I");
  if (!t) return "";
  const first = ADDRESS_START.test(t) ? t : t.charAt(0).toUpperCase() + t.slice(1);
  if (/[.!?…:;؟؛۔]["'”’)]*$/.test(first)) return first;
  return `${first}${opts.question && QUESTION_START.test(first) ? "?" : "."}`;
}

/** The note as the person will say or send it: its filled parts in order, each a tidy sentence. */
export function composeFeedback(note: { model: FeedbackModel; parts: FeedbackParts }): string {
  return FEEDBACK_MODEL_DEFS[note.model].parts
    .map((p) => tidyPart(note.parts[p.id] ?? "", { question: p.question }))
    .filter(Boolean)
    .join(" ");
}

/** The required parts left empty, by label. */
export function missingParts(model: FeedbackModel, parts: FeedbackParts): string[] {
  return FEEDBACK_MODEL_DEFS[model].parts
    .filter((p) => p.required && !(parts[p.id] ?? "").trim())
    .map((p) => p.label);
}

/**
 * The checks for a note, in the model's part order, then the length: one
 * sentence each, never shown twice. Always on, no AI.
 */
export function feedbackChecks(
  model: FeedbackModel,
  kind: FeedbackKind,
  parts: FeedbackParts
): FeedbackCheck[] {
  const out: FeedbackCheck[] = [];
  const seen = new Set<string>();
  const add = (check: FeedbackCheck) => {
    const key = `${check.partId ?? ""}\u0000${check.text}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(check);
  };
  for (const part of FEEDBACK_MODEL_DEFS[model].parts) {
    const text = (parts[part.id] ?? "").trim();
    if (!text) {
      if (part.required) add({ partId: part.id, text: `Fill in ${part.label}.` });
      continue;
    }
    const cues = lineCues(text);
    for (const cue of cues) {
      if (cue.id === "judgement" && part.check === "behaviour") {
        add({
          partId: part.id,
          text: `“${cue.match}” is a judgement. Say what you saw or heard instead.`,
        });
      } else if (cue.id === "you-are" && part.check === "behaviour") {
        add({
          partId: part.id,
          text: `“${cue.match}” describes the person, not what they did.`,
        });
      } else if (cue.id === "absolute") {
        add({
          partId: part.id,
          text: `“${cue.match}” is hard to agree with. Name one or two times instead.`,
        });
      } else if (cue.id === "but-after-praise" && kind === "keep") {
        add({
          partId: part.id,
          text: "A “but” can cancel the praise before it. Keep praise and asks apart.",
        });
      }
    }
    if (
      part.check === "impact" &&
      !cues.some((c) => c.id === "own-view" || c.id === "team-or-work")
    ) {
      add({ partId: part.id, text: "Say what it did to you, the team or the work." });
    }
  }
  const words = noteWords(model, parts);
  if (words > FEEDBACK_WORDS_MAX) {
    add({ text: `Shorter lands better: this is ${words} words.` });
  }
  return out;
}
