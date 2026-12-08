/**
 * Feedback Studio's notes and asks as plans the page and Amr's verbs both
 * run, so a note or round is checked by the same rules wherever it is made:
 * `validateNote`/`planNote` and `validateAsk`/`planAsk`, with what a round
 * is called on the phones (`roundTitle`) and in the saved row
 * (`roundNameFor`, neutral, never a person), the ways a round can still be
 * run (`waysFor`), where it stands (`askStatus`) and the warning for asking
 * the same people again too soon (`recentAskFor`).
 *
 * Pure and server-safe: no store, no React, no "use client" module.
 */

import { nanoid } from "nanoid";
import { instrumentMeta } from "@/lib/assessments/catalog";
import { QUESTIONNAIRE_TITLE_MAX } from "@/lib/assessments/questionnaire";
import { nameKey } from "@/lib/team/names";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { unitAfter } from "@/lib/utils/unit-after";
import { FEEDBACK_SETUP_LINES } from "@/lib/site/feedback-disclosure";
import {
  FEEDBACK_FOR_MAX,
  FEEDBACK_MODEL_DEFS,
  FEEDBACK_PART_MAX,
  type FeedbackKind,
  type FeedbackModel,
} from "./models";
import {
  ASK_ID_PREFIX,
  FEEDBACK_LIMITS,
  FEEDBACK_ROLE_INSTRUMENT,
  FEEDBACK_ROLE_LABELS,
  FEEDBACK_ROLES,
  NOTE_ID_PREFIX,
  type FeedbackAbout,
  type FeedbackAsk,
  type FeedbackNote,
  type FeedbackRole,
  type FeedbackStudioState,
} from "./state";

/** A new note's id: "fbn_" + nanoid(8). */
export function newNoteId(): string {
  return `${NOTE_ID_PREFIX}${nanoid(8)}`;
}

/** A new ask's id: "fbask_" + nanoid(8) (the rounds' pairId). */
export function newAskId(): string {
  return `${ASK_ID_PREFIX}${nanoid(8)}`;
}

/* ── Notes ───────────────────────────────────────────────────────────── */

export interface NoteDraft {
  model: FeedbackModel;
  kind: FeedbackKind;
  for?: string;
  forMemberId?: string;
  parts: Readonly<Record<string, string | undefined>>;
}

/** Said when the notes are full. */
export const NOTES_FULL = `You have ${FEEDBACK_LIMITS.notes} notes, the most this keeps. Remove one you've given to make room.`;

/** What's wrong with a note before it is saved, by field ("for" or a part id); {} when it can be. */
export function validateNote(d: NoteDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const part of FEEDBACK_MODEL_DEFS[d.model].parts) {
    const text = d.parts[part.id] ?? "";
    if (text.length > FEEDBACK_PART_MAX) {
      errors[part.id] = `Keep it to ${FEEDBACK_PART_MAX} characters.`;
    } else if (part.required && !text.trim()) {
      errors[part.id] = `Fill in ${part.label}.`;
    }
  }
  if ((d.for ?? "").trim().length > FEEDBACK_FOR_MAX) {
    errors.for = `Keep the name to ${FEEDBACK_FOR_MAX} characters.`;
  }
  return errors;
}

export type NotePlan =
  | { ok: true; state: FeedbackStudioState; note: FeedbackNote; created: boolean }
  | { ok: false; code: "missing" | "full" | "not_found"; reason: string };

/** The parts of `d` its model has, trimmed at the ends, empty ones left out. */
function cleanParts(d: NoteDraft): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of FEEDBACK_MODEL_DEFS[d.model].parts) {
    const text = (d.parts[part.id] ?? "").trim();
    if (text) out[part.id] = text;
  }
  return out;
}

/**
 * `state` with a note saved: a new one at the top (`id` given, not in the
 * list yet), or an existing one changed (keeping its status and the day
 * it was given). Refused: a required part empty or a cap passed
 * ("missing"), a new note past the cap ("full"), an id that is gone.
 */
export function planNote(
  state: FeedbackStudioState,
  d: NoteDraft,
  id: string,
  now: string,
  opts: { create: boolean }
): NotePlan {
  const errors = validateNote(d);
  const first = Object.values(errors)[0];
  if (first) return { ok: false, code: "missing", reason: first };
  const current = state.notes.find((n) => n.id === id);
  if (!opts.create && !current) {
    return { ok: false, code: "not_found", reason: "That note isn't there any more." };
  }
  if (opts.create && state.notes.length >= FEEDBACK_LIMITS.notes) {
    return { ok: false, code: "full", reason: NOTES_FULL };
  }
  const forText = (d.for ?? "").trim();
  const note: FeedbackNote = {
    id,
    model: d.model,
    kind: d.kind,
    ...(forText ? { for: forText } : {}),
    ...(forText && d.forMemberId ? { forMemberId: d.forMemberId } : {}),
    parts: cleanParts(d),
    status: current?.status ?? "draft",
    ...(current?.givenOn ? { givenOn: current.givenOn } : {}),
    createdAt: current?.createdAt || now,
    updatedAt: now,
  };
  const notes = current ? state.notes.map((n) => (n.id === id ? note : n)) : [note, ...state.notes];
  return { ok: true, state: { ...state, notes }, note, created: !current };
}

/* ── Asks ────────────────────────────────────────────────────────────── */

export interface AskDraft {
  about: FeedbackAbout;
  subject: string;
  subjectMemberId?: string;
  role: FeedbackRole;
  invited: number;
  /** The colleague asked for it (required for a colleague). */
  asked?: boolean;
}

/** Said when the asks are full. */
export const ASKS_FULL = `You have ${FEEDBACK_LIMITS.asks} rounds, the most this keeps. Remove an old one to make room.`;

/** The tick's own refusal: "Tick that Priya asked for this." */
export const notAskedText = (subject: string) =>
  `Tick that ${subject.trim() || "they"} asked for this.`;

/** The setup refusals, by code: what the page shows and the verbs answer. */
export type AskProblem =
  | "subject"
  | "not_asked"
  | "too_few_invited"
  | "too_many_invited"
  | "unknown_role";

/** An ask's form fields that can be wrong. */
export type AskField = "subject" | "role" | "invited" | "asked";

/** What's wrong with an ask before it is set up: by field, and the codes in that order. */
export function validateAsk(d: AskDraft): {
  errors: Partial<Record<AskField, string>>;
  codes: AskProblem[];
} {
  const errors: Partial<Record<AskField, string>> = {};
  const codes: AskProblem[] = [];
  const subject = d.subject.trim();
  if (!subject) {
    errors.subject =
      d.about === "me" ? "Say how the room will see you." : "Name the colleague who asked.";
    codes.push("subject");
  } else if (subject.length > FEEDBACK_LIMITS.subject) {
    errors.subject = `Keep it to ${FEEDBACK_LIMITS.subject} characters.`;
    codes.push("subject");
  }
  if (!(FEEDBACK_ROLES as readonly string[]).includes(d.role)) {
    errors.role = "Pick a role.";
    codes.push("unknown_role");
  }
  if (!Number.isInteger(d.invited) || d.invited < FEEDBACK_LIMITS.invitedMin) {
    errors.invited = FEEDBACK_SETUP_LINES.askAtLeast;
    codes.push("too_few_invited");
  } else if (d.invited > FEEDBACK_LIMITS.invitedMax) {
    errors.invited = `A round asks ${FEEDBACK_LIMITS.invitedMax} people at most.`;
    codes.push("too_many_invited");
  }
  if (d.about === "colleague" && d.asked !== true) {
    errors.asked = notAskedText(subject);
    codes.push("not_asked");
  }
  return { errors, codes };
}

const FIELD_OF: Readonly<Record<AskProblem, AskField>> = {
  subject: "subject",
  not_asked: "asked",
  too_few_invited: "invited",
  too_many_invited: "invited",
  unknown_role: "role",
};

export type AskPlan =
  | { ok: true; state: FeedbackStudioState; ask: FeedbackAsk }
  | { ok: false; code: AskProblem | "full"; reason: string };

/** `state` with a new ask at the top, or why it can't be set up. */
export function planAsk(state: FeedbackStudioState, d: AskDraft, id: string, now: string): AskPlan {
  const v = validateAsk(d);
  if (v.codes.length > 0) {
    const code = v.codes[0];
    return { ok: false, code, reason: v.errors[FIELD_OF[code]] ?? "That round can't be set up." };
  }
  if (state.asks.length >= FEEDBACK_LIMITS.asks)
    return { ok: false, code: "full", reason: ASKS_FULL };
  const instrumentId = FEEDBACK_ROLE_INSTRUMENT[d.role];
  const meta = instrumentMeta(instrumentId);
  if (!meta) return { ok: false, code: "unknown_role", reason: "Pick a role." };
  const subject = d.subject.trim();
  const ask: FeedbackAsk = {
    id,
    about: d.about,
    subject,
    ...(d.subjectMemberId ? { subjectMemberId: d.subjectMemberId } : {}),
    role: d.role,
    instrumentId,
    version: meta.version,
    ...(d.about === "colleague" ? { asked: true as const } : {}),
    invited: d.invited,
    createdAt: now,
    updatedAt: now,
  };
  return { ok: true, state: { ...state, asks: [ask, ...state.asks] }, ask };
}

/** What the phones show as the round's title: "Feedback for Alex: 7 people asked" (at most 120 characters). */
export function roundTitle(ask: Pick<FeedbackAsk, "subject" | "invited">): string {
  const tail = `: ${ask.invited} people asked`;
  const room = QUESTIONNAIRE_TITLE_MAX - "Feedback for ".length - tail.length;
  return `Feedback for ${cutText(ask.subject.trim(), Math.max(1, room)).trimEnd()}${tail}`;
}

/** A saved row's name: neutral, from the role, never a person. */
export function roundNameFor(
  ask: Pick<FeedbackAsk, "about" | "role">,
  part: "others" | "own"
): string {
  const role = FEEDBACK_ROLE_LABELS[ask.role];
  if (part === "own") return `Own view (${role})`;
  return ask.about === "me" ? `Upward feedback (${role})` : `360 feedback (${role})`;
}

/** The saved rows' audience for each part. */
export const audienceFor = (ask: Pick<FeedbackAsk, "about">, part: "others" | "own") =>
  part === "own" ? ("self" as const) : ask.about === "me" ? ("team" as const) : ("others" as const);

/**
 * The ways a round can still be run: before it was asked, everyone's
 * phones, one passed phone and your own view; after, only an own view
 * while there is none.
 */
export function waysFor(
  ask: Pick<FeedbackAsk, "askedAt">,
  hasOwnView: boolean
): ("room" | "device" | "self")[] {
  if (!ask.askedAt) return ["room", "device", "self"];
  return hasOwnView ? [] : ["self"];
}

export type AskStatus = "setup" | "asked" | "saved" | "shared";

export const ASK_STATUS_LABELS: Readonly<Record<AskStatus, string>> = {
  setup: "Set up",
  asked: "Asked",
  saved: "Results saved",
  shared: "Told the group",
};

/** Where an ask stands: set up, asked (results shown, none saved), saved, or told the group. */
export function askStatus(
  ask: Pick<FeedbackAsk, "askedAt" | "sharedAt">,
  hasOthers: boolean
): AskStatus {
  if (ask.sharedAt && hasOthers) return "shared";
  if (hasOthers) return "saved";
  if (ask.askedAt) return "asked";
  return "setup";
}

/** Days within which asking the same people again warns. */
export const RECENT_ASK_DAYS = 14;

/**
 * The day a stored time falls on in this runtime's zone, for a `today` that
 * is the local day (the page's useClientToday, the browser verbs'
 * todayLocalISO): a UTC slice would count an ask made in a local evening, or
 * just after local midnight, one day off.
 */
export function localDayOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** The UTC day a stored time falls on, for a `today` that is a UTC day (Amr's verbs over MCP). */
export const utcDayOf = (iso: string): string => iso.slice(0, 10);

/** Whole days from `from` (YYYY-MM-DD) to `to` (YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.NaN;
  return Math.round((b - a) / 86_400_000);
}

/**
 * The ask that makes a new one too soon, and how many days ago it was
 * asked, or null: an ask (never an example) asked within RECENT_ASK_DAYS,
 * about you for a round about you whatever its subject text, or the same
 * colleague (by team member, else by name) for a round about a colleague.
 * `dayOf` reads an ask's day in the same zone as `today`: the local day by
 * default, `utcDayOf` for a UTC `today`.
 */
export function recentAskFor(
  asks: readonly FeedbackAsk[],
  d: Pick<AskDraft, "about" | "subject" | "subjectMemberId">,
  today: string,
  exceptId?: string,
  dayOf: (iso: string) => string = localDayOf
): { ask: FeedbackAsk; days: number } | null {
  if (!today) return null;
  let best: { ask: FeedbackAsk; days: number } | null = null;
  for (const ask of asks) {
    if (ask.id === exceptId || isExampleId(ask.id) || !ask.askedAt) continue;
    if (ask.about !== d.about) continue;
    if (d.about === "colleague") {
      const same =
        d.subjectMemberId && ask.subjectMemberId
          ? d.subjectMemberId === ask.subjectMemberId
          : nameKey(ask.subject) === nameKey(d.subject) && nameKey(d.subject) !== "";
      if (!same) continue;
    }
    const days = daysBetween(dayOf(ask.askedAt), today);
    if (!Number.isFinite(days) || days < 0 || days > RECENT_ASK_DAYS) continue;
    if (!best || days < best.days) best = { ask, days };
  }
  return best;
}

/** The recent warning, in its approved words ("1 day ago", and "today" for 0 days). */
export function askedRecentlyText(subject: string, days: number): string {
  const when = days === 0 ? "today" : `${days} ${unitAfter(days, "days")} ago`;
  return FEEDBACK_SETUP_LINES.askedRecently
    .replace("{subject}", subject)
    .replace("{n} days ago", when);
}
