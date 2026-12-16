/**
 * The User Interviews page's checks: an interview needs who it was with
 * (a pseudonym is fine) and a day that has happened; a quote needs its
 * words. Nothing is saved until these pass, and an interview's day can be
 * moved back to when the session took place. The caps and the tag rule
 * are lib/interviews', which tool.user_interviews applies too.
 */

import type { Interview, InterviewQuote } from "@/lib/stores/workspace-types";
import { isDay } from "@/lib/hypotheses/model";
import {
  CONTEXT_MAX,
  PARTICIPANT_MAX,
  QUOTE_TEXT_MAX,
  normTags,
  renameInLog,
  type RenameChoice,
  type Renamed,
  type TagRename,
} from "@/lib/interviews/model";
import type { FormErrors, Validation } from "@/lib/utils/form";

export interface InterviewDraft {
  participant: string;
  /** YYYY-MM-DD; can be backdated. */
  date: string;
  context: string;
}

export type InterviewField = keyof InterviewDraft;

export interface InterviewValues {
  participant: string;
  date: string;
  /** Undefined when blank: the key is removed. */
  context: string | undefined;
}

export const emptyInterviewDraft = (today: string): InterviewDraft => ({
  participant: "",
  date: today,
  context: "",
});

export const interviewDraftFrom = (i: Interview): InterviewDraft => ({
  participant: i.participant ?? "",
  date: (i.date ?? "").slice(0, 10),
  context: i.context ?? "",
});

/** Why a typed day can't be the interview's, or null. A saved day left as it is stays valid. */
export function interviewDayError(day: string, today: string, kept?: string): string | null {
  if (kept !== undefined && day === kept) return null;
  if (!day.trim()) return "Pick the day of the interview.";
  if (!isDay(day)) return "Pick a date from the calendar.";
  if (day > today) return "It can't be on a day that hasn't happened yet.";
  return null;
}

export const PARTICIPANT_REQUIRED = "Say who it was with: a pseudonym like “Customer 3” is fine.";

/**
 * Check an interview's details. `stored` is the saved interview when
 * editing: a context longer than the cap that is left as it is stays, and
 * so does its day (an agent over MCP may have stamped the user's today,
 * the server's tomorrow). A saved interview with no participant (the old
 * page's "New Interview" saved them blank) keeps that blank while another
 * field is edited, so its context and day can still be saved; the page's
 * participant field asks for a name whenever it is itself edited.
 */
export function validateInterview(
  d: InterviewDraft,
  today: string,
  stored?: Interview
): Validation<InterviewValues, InterviewField> {
  const errors: FormErrors<InterviewField> = {};
  const participant = d.participant.trim();
  const context = d.context.trim();
  const blankKept = stored !== undefined && !(stored.participant ?? "").trim();
  if (!participant) {
    if (!blankKept) errors.participant = PARTICIPANT_REQUIRED;
  } else if (participant.length > PARTICIPANT_MAX && participant !== stored?.participant?.trim()) {
    errors.participant = `Keep it to ${PARTICIPANT_MAX} characters or fewer.`;
  }
  const dayError = interviewDayError(
    d.date,
    today,
    stored ? (stored.date ?? "").slice(0, 10) : undefined
  );
  if (dayError) errors.date = dayError;
  if (context.length > CONTEXT_MAX && context !== (stored?.context ?? "").trim()) {
    errors.context = `Keep it to ${CONTEXT_MAX} characters or fewer.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: { participant, date: d.date, context: context || undefined } };
}

/** The interview saved with checked values; other keys (its quotes) are kept. */
export function applyInterviewValues(i: Interview, v: InterviewValues): Interview {
  const next: Interview = { ...i, participant: v.participant, date: v.date };
  if (v.context === undefined) delete next.context;
  else next.context = v.context;
  return next;
}

/**
 * The log `list` with interview `i` saved with checked values
 * (applyInterviewValues), and what its rename changed. A new participant
 * also replaces the old name in its context and quotes and in the tags
 * that hold it, in any interview (renameInLog), unless `choice` keeps
 * either as typed, so the anonymiser, which looks for the current names
 * only, never meets the old one: the page's two "Also" boxes, ticked by
 * default.
 */
export function saveInterviewInLog(
  list: readonly Interview[],
  i: Interview,
  v: InterviewValues,
  choice: RenameChoice = {}
): Renamed {
  const next = applyInterviewValues(i, v);
  const edited = list.map((x) => (x.id === i.id ? next : x));
  return renameInLog(edited, i.id, i.participant, choice);
}

/** What renaming an interview's participant would change, before it is saved. */
export interface RenamePreview {
  /** Mentions of the saved name in its context and quotes. */
  text: number;
  /** The tags that hold it, in any interview, and what each would read. */
  tags: TagRename[];
  /** Whether its own tags hold it. */
  ownTags: boolean;
  /** How many other interviews' tags hold it. */
  otherInterviews: number;
}

/** What a rename of interview `i` to `participant` would change in `list` (renameInLog). */
export function renamePreview(
  list: readonly Interview[],
  i: Interview,
  participant: string
): RenamePreview {
  const r = renameInLog(
    list.map((x) => (x.id === i.id ? { ...i, participant: participant.trim() } : x)),
    i.id,
    i.participant
  );
  return {
    text: r.text,
    tags: r.tags,
    ownTags: r.tagged.includes(i.id),
    otherInterviews: r.tagged.filter((id) => id !== i.id).length,
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * `now` with each of `keys` that a save changed (`was` before it, `saved`
 * after) as it was before, where `now` still has it as saved; a field
 * edited since stays as it is.
 */
function putBack<T extends object>(now: T, was: T, saved: T, keys: readonly (keyof T)[]): T {
  const out: Partial<T> = { ...now };
  let changed = false;
  for (const k of keys) {
    if (same(was[k], saved[k]) || !same(now[k], saved[k])) continue;
    changed = true;
    if (was[k] === undefined) delete out[k];
    else out[k] = was[k];
  }
  return changed ? (out as T) : now;
}

/**
 * The log `list` with a save undone (Undo after a rename): each field the
 * save changed from `before` to `after` (an interview's participant, day
 * and context, a quote's words and tags) as it was, wherever it still
 * reads as the save left it. An edit made since, and a quote added since,
 * stay.
 *
 * All or nothing for the interview `renamed`: null, with nothing put back,
 * once it is gone or its participant no longer reads as the save left it.
 * Otherwise the old name would go back into the notes and the tags while
 * the participant keeps a newer name, and the anonymised outputs, which
 * look for the participant's name as it is, would carry the old one.
 */
export function undoSave(
  list: readonly Interview[],
  before: readonly Interview[],
  after: readonly Interview[],
  renamed: string
): Interview[] | null {
  const now = list.find((i) => i.id === renamed);
  const left = after.find((i) => i.id === renamed);
  if (!now || !left || !same(now.participant, left.participant)) return null;
  const was = new Map(before.map((i) => [i.id, i]));
  const saved = new Map(after.map((i) => [i.id, i]));
  return list.map((i) => {
    const b = was.get(i.id);
    const a = saved.get(i.id);
    if (!b || !a || a === b) return i;
    const top = putBack(i, b, a, ["participant", "date", "context"]);
    const quotesWas = new Map((b.quotes ?? []).map((q) => [q.id, q]));
    const quotesSaved = new Map((a.quotes ?? []).map((q) => [q.id, q]));
    let touched = false;
    const quotes = (i.quotes ?? []).map((q) => {
      const qb = quotesWas.get(q.id);
      const qa = quotesSaved.get(q.id);
      if (!qb || !qa || qa === qb) return q;
      const back = putBack(q, qb, qa, ["text", "tags"]);
      if (back !== q) touched = true;
      return back;
    });
    return touched ? { ...top, quotes } : top;
  });
}

/* ── Quotes ──────────────────────────────────────────────────────────── */

export interface QuoteDraft {
  text: string;
  /** "pricing, onboarding", as typed. */
  tags: string;
}

export type QuoteField = keyof QuoteDraft;

export interface QuoteValues {
  text: string;
  tags: string[];
}

export const emptyQuoteDraft = (): QuoteDraft => ({ text: "", tags: "" });

export const quoteDraftFrom = (q: InterviewQuote): QuoteDraft => ({
  text: q.text ?? "",
  tags: (q.tags ?? []).join(", "),
});

/** "Pricing,  UX , pricing" → ["pricing", "ux"]: lower-case, each once, as an agent's tags are stored. */
export const parseTags = (input: string): string[] => normTags(input.split(","));

/** Check a quote. A longer text saved before is kept while it is unchanged. */
export function validateQuote(
  d: QuoteDraft,
  stored?: InterviewQuote
): Validation<QuoteValues, QuoteField> {
  const text = d.text.trim();
  if (!text) return { ok: false, errors: { text: "Type what they said." } };
  if (text.length > QUOTE_TEXT_MAX && text !== (stored?.text ?? "").trim()) {
    return { ok: false, errors: { text: `Keep it to ${QUOTE_TEXT_MAX} characters or fewer.` } };
  }
  return { ok: true, values: { text, tags: parseTags(d.tags) } };
}
