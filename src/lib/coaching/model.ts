/**
 * Coaching Studio's records as the page and Amr's verbs use them: ids, the
 * format-aware readers over lib/coaching/rows.ts, the form checks, the
 * writes (each returns the next row; the page stamps `updatedAt`, store
 * writes stamp nothing), the row-size guard, the due-day helpers and what
 * a session's line takes with it when it is sent on.
 *
 * A session reads against its model's format (lib/coaching/models): steps
 * it doesn't have go, each step keeps its own cap, items are cut to
 * COACHING_MAX.item, and `due` stays only as a real day on the action step.
 * An agreement reads against AGREEMENT_FORMAT the same way.
 *
 * Pure and server-safe: no React, no store, no "use client" module.
 */

import { nanoid } from "nanoid";
import { cleanSections } from "@/lib/sectioned/model";
import type { HandoffSource } from "@/lib/handoffs/types";
import {
  COACH_MODELS,
  COACHING_MAX,
  ENTITY_ROW_MAX_BYTES,
  type AgreementPartyRole,
  type CoachingAgreement,
  type CoachingAgreementParty,
  type CoachingAgreementStatus,
  type CoachingItem,
  type CoachingSession,
  type CoachingSessionStatus,
  type CoachModel,
  type HandoffLink,
  type SectionItem,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import type { Validation } from "@/lib/utils/form";
import { todayLocalISO } from "@/lib/utils/formatters";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { AGREEMENT_FORMAT, canAgree, partyProblems } from "./agreement";
import { COACH_FORMATS, SEND_STEPS, modelName } from "./models";
import { readCoachingAgreements, readCoachingSessions } from "./rows";
import { situationById } from "./situations";

/** The tool's id, as a sent line's back-link names it. */
const COACHING_TOOL = "coaching-studio";

/* ── Ids ──────────────────────────────────────────────────────────── */

export const newSessionId = (): string => `csession_${nanoid(10)}`;
export const newAgreementId = (): string => `cagree_${nanoid(10)}`;
export const newReadingId = (): string => `stance_${nanoid(10)}`;
export const newPlanId = (): string => `practice_${nanoid(10)}`;
export const newCoachingItemId = (): string => nanoid(8);

/* ── Small text and day helpers ───────────────────────────────────── */

/** One line, trimmed: line breaks and runs of spaces become one space. */
export const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Text as one line, cut to `max` characters, ending in "…" when it was cut. */
export function shortText(text: string, max = 60): string {
  const t = oneLine(text);
  return t.length > max ? `${cutText(t, max - 1).trimEnd()}…` : t;
}

/** A YYYY-MM-DD day the calendar has. */
export function isDay(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

/** Why a day typed into an action or a review can't be saved, or null. None is fine: it clears the day. */
export function dayProblem(day: string): string | null {
  return !day || isDay(day) ? null : "Pick a real day, or clear it.";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A day as people read it here ("12 Dec 2026"); "" for anything that isn't a day. */
export function dayLabel(day: string | undefined): string {
  if (!isDay(day)) return "";
  const [y, m, d] = day.split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}

/**
 * The UTC day of an ISO time, as a stored stamp gives it ("" when it isn't
 * one). For labels made away from the person, such as list_state's; the
 * page and its export use localStampDay.
 */
export function stampDay(iso: string | undefined): string {
  if (!iso || Number.isNaN(Date.parse(iso))) return "";
  return new Date(iso).toISOString().slice(0, 10);
}

/**
 * The day an ISO time fell on where this runs: in the browser, the person's
 * own day ("" when it isn't a time). For the page (which shows stamps only
 * once it has hydrated) and its export, so "Done on" matches the session's
 * own local day.
 */
export function localStampDay(iso: string | undefined): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : todayLocalISO(new Date(t));
}

/* ── Size ─────────────────────────────────────────────────────────── */

/** What a page and a verb say when a write would make a record too big to save. */
export const COACHING_TOO_BIG =
  "This record is too big to save. Shorten or remove some lines. Nothing was saved.";

/** A record fits one workspace row. */
export const fitsRow = (row: unknown): boolean => jsonBytes(row) <= ENTITY_ROW_MAX_BYTES;

/* ── Reading ──────────────────────────────────────────────────────── */

const CAPS = { itemMax: COACHING_MAX.item, longMax: COACHING_MAX.long };

/** A session's lines read against its model's format: each step's cap, `due` only on the action step. */
function sessionSections(s: CoachingSession): Record<string, CoachingItem[]> {
  const format = COACH_FORMATS[s.model];
  const clean = cleanSections<CoachingItem>(s.sections, format, CAPS);
  const out: Record<string, CoachingItem[]> = {};
  for (const def of format.sections) {
    const items = clean[def.id];
    if (!items) continue;
    out[def.id] = items.map((i) => ({
      id: i.id,
      text: i.text,
      ...(i.owner ? { owner: i.owner } : {}),
      ...(i.sentTo ? { sentTo: i.sentTo } : {}),
      ...(def.commitment && isDay(i.due) ? { due: i.due } : {}),
    }));
  }
  return out;
}

/** A session (already through the rows reader) read against its model's format. */
export function cleanSession(s: CoachingSession): CoachingSession {
  const { kind, ...rest } = s;
  return {
    ...rest,
    ...(kind && situationById(kind) ? { kind } : {}),
    sections: sessionSections(s),
  };
}

/** An agreement (already through the rows reader) read against its format. */
export function cleanAgreement(a: CoachingAgreement): CoachingAgreement {
  return { ...a, sections: cleanSections<SectionItem>(a.sections, AGREEMENT_FORMAT, CAPS) };
}

/** The stored sessions every page and verb reads: shape, then format. */
export const readSessions = (raw: unknown): CoachingSession[] =>
  readCoachingSessions(raw).map(cleanSession);

/** The stored agreements every page and verb reads: shape, then format. */
export const readAgreements = (raw: unknown): CoachingAgreement[] =>
  readCoachingAgreements(raw).map(cleanAgreement);

/** One stored session by id, read; null when it isn't there or doesn't read. */
export function findSession(raw: unknown, id: string): CoachingSession | null {
  if (!Array.isArray(raw)) return null;
  const row = raw.find((r) => (r as { id?: unknown } | null)?.id === id);
  return row ? (readSessions([row])[0] ?? null) : null;
}

/** One stored agreement by id, read; null when it isn't there or doesn't read. */
export function findAgreement(raw: unknown, id: string): CoachingAgreement | null {
  if (!Array.isArray(raw)) return null;
  const row = raw.find((r) => (r as { id?: unknown } | null)?.id === id);
  return row ? (readAgreements([row])[0] ?? null) : null;
}

/** A step's lines in a session. */
export const stepItems = (s: CoachingSession, stepId: string): CoachingItem[] =>
  Object.prototype.hasOwnProperty.call(s.sections, stepId) ? s.sections[stepId] : [];

/** A section's lines in an agreement. */
export const agreementItems = (a: CoachingAgreement, sectionId: string): SectionItem[] =>
  Object.prototype.hasOwnProperty.call(a.sections, sectionId) ? a.sections[sectionId] : [];

/* ── Due days ─────────────────────────────────────────────────────── */

/** An action past its day on `today` ("" while the page hydrates: never). */
export const isPastDue = (item: Pick<CoachingItem, "due">, today: string): boolean =>
  Boolean(today && item.due && item.due < today);

/** An open session's actions past their day, oldest day first. */
export function dueActions(s: CoachingSession, today: string): CoachingItem[] {
  if (s.status !== "open" || !today) return [];
  const step = COACH_FORMATS[s.model].sections.find((d) => d.commitment);
  if (!step) return [];
  return stepItems(s, step.id)
    .filter((i) => isPastDue(i, today))
    .sort((a, b) => (a.due as string).localeCompare(b.due as string));
}

/* ── Labels ───────────────────────────────────────────────────────── */

/** A session's made label, with no words of its own: "GROW session · 3 Dec 2026". */
export const sessionLabel = (s: Pick<CoachingSession, "model" | "date">): string =>
  `${modelName(s.model)} session · ${dayLabel(s.date)}`;

/** An agreement's made label, with no words of its own: "Coaching agreement · agreed 3 Dec 2026". */
export function agreementLabel(
  a: Pick<CoachingAgreement, "status" | "agreedAt" | "endedAt">
): string {
  if (a.status === "ended" && a.endedAt)
    return `Coaching agreement · ended ${dayLabel(stampDay(a.endedAt))}`;
  if (a.status === "agreed" && a.agreedAt) {
    return `Coaching agreement · agreed ${dayLabel(stampDay(a.agreedAt))}`;
  }
  return a.status === "draft" ? "Coaching agreement · draft" : `Coaching agreement · ${a.status}`;
}

/** What a session's person is called on the page: "About me", or "With Noor". */
export const sessionWho = (s: Pick<CoachingSession, "self" | "who">): string =>
  s.self ? "About me" : `With ${s.who?.trim() || "someone you coach"}`;

/* ── The session form ─────────────────────────────────────────────── */

export interface SessionDraft {
  model: CoachModel;
  title: string;
  /** About my own situation; null until picked. */
  self: boolean | null;
  who: string;
  agreementId: string;
  about: string;
  kind: string;
  /** YYYY-MM-DD, or "" for today. */
  date: string;
}

export type SessionField =
  | "model"
  | "title"
  | "self"
  | "who"
  | "agreementId"
  | "about"
  | "kind"
  | "date";

export interface SessionValues {
  model: CoachModel;
  title: string;
  self: boolean;
  who?: string;
  agreementId?: string;
  about?: string;
  kind?: string;
  date?: string;
}

export const EMPTY_SESSION: SessionDraft = {
  model: "grow",
  title: "",
  self: null,
  who: "",
  agreementId: "",
  about: "",
  kind: "",
  date: "",
};

/** The new-session form checked: a model, a title, who it's about, and every field within its cap. */
export function validateSession(draft: SessionDraft): Validation<SessionValues, SessionField> {
  const errors: Partial<Record<SessionField, string>> = {};
  const title = oneLine(draft.title);
  const who = oneLine(draft.who);
  const about = draft.about.trim();
  if (!(COACH_MODELS as readonly string[]).includes(draft.model))
    errors.model = "Pick GROW, OSKAR or Clean Language.";
  if (!title) errors.title = "Give the session a title.";
  else if (title.length > COACHING_MAX.title) {
    errors.title = `Keep the title to ${COACHING_MAX.title} characters.`;
  }
  if (draft.self === null) errors.self = "Say who it's about.";
  if (draft.self === false) {
    if (!who) errors.who = "Name the person you coach.";
    else if (who.length > COACHING_MAX.who)
      errors.who = `Keep the name to ${COACHING_MAX.who} characters.`;
  }
  if (draft.self === true && about.length > COACHING_MAX.about) {
    errors.about = `Keep this to ${COACHING_MAX.about} characters.`;
  }
  if (draft.self === true && draft.kind && !situationById(draft.kind)) {
    errors.kind = "Pick one of the starters, or none.";
  }
  if (draft.date && !isDay(draft.date)) errors.date = "Pick a date, or leave it empty for today.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const self = draft.self === true;
  return {
    ok: true,
    values: {
      model: draft.model,
      title,
      self,
      ...(!self && who ? { who } : {}),
      ...(!self && draft.agreementId ? { agreementId: draft.agreementId } : {}),
      ...(self && about ? { about } : {}),
      ...(self && draft.kind ? { kind: draft.kind } : {}),
      ...(draft.date ? { date: draft.date } : {}),
    },
  };
}

/** A new session, open, with no lines yet. */
export function blankSession(input: {
  id: string;
  model: CoachModel;
  title: string;
  self: boolean;
  who?: string;
  whoMemberId?: string;
  agreementId?: string;
  about?: string;
  kind?: string;
  date: string;
  now: string;
}): CoachingSession {
  const { self } = input;
  return {
    id: input.id,
    model: input.model,
    title: cutText(oneLine(input.title), COACHING_MAX.title),
    self,
    ...(!self && input.who ? { who: cutText(oneLine(input.who), COACHING_MAX.who) } : {}),
    ...(!self && input.whoMemberId ? { whoMemberId: input.whoMemberId } : {}),
    ...(!self && input.agreementId ? { agreementId: input.agreementId } : {}),
    ...(self && input.about ? { about: cutText(input.about.trim(), COACHING_MAX.about) } : {}),
    ...(self && input.kind && situationById(input.kind) ? { kind: input.kind } : {}),
    date: input.date,
    sections: {},
    status: "open",
    createdAt: input.now,
    updatedAt: input.now,
  };
}

/* ── Session writes ───────────────────────────────────────────────── */

/** The session with one step's lines replaced, stamped `now`. */
export function withStepItems(
  s: CoachingSession,
  stepId: string,
  items: readonly CoachingItem[],
  now: string
): CoachingSession {
  return { ...s, sections: { ...s.sections, [stepId]: [...items] }, updatedAt: now };
}

/** One line changed by `fn`, wherever it is; stamped `now` unless `stamp` is false (a link isn't a change to the words). */
export function withItemPatch(
  s: CoachingSession,
  itemId: string,
  fn: (item: CoachingItem) => CoachingItem,
  now: string,
  opts: { stamp?: boolean } = {}
): CoachingSession | null {
  for (const [stepId, items] of Object.entries(s.sections)) {
    const at = items.findIndex((i) => i.id === itemId);
    if (at < 0) continue;
    const next = [...items];
    next[at] = fn(items[at]);
    return {
      ...s,
      sections: { ...s.sections, [stepId]: next },
      ...(opts.stamp === false ? {} : { updatedAt: now }),
    };
  }
  return null;
}

/** A line's links as `change` leaves them (no stamp: where a line went isn't a change to its words). */
export function withItemLinks(
  s: CoachingSession,
  itemId: string,
  change: (links: readonly HandoffLink[] | undefined) => HandoffLink[],
  now: string
): CoachingSession | null {
  return withItemPatch(
    s,
    itemId,
    (i) => {
      const sentTo = change(i.sentTo);
      const { sentTo: _old, ...rest } = i;
      void _old;
      return sentTo.length > 0 ? { ...rest, sentTo } : rest;
    },
    now,
    { stamp: false }
  );
}

/** An action's due day set (a day) or cleared (null). */
export function withDue(s: CoachingSession, itemId: string, due: string | null, now: string) {
  return withItemPatch(
    s,
    itemId,
    (i) => {
      const { due: _old, ...rest } = i;
      void _old;
      return due && isDay(due) ? { ...rest, due } : rest;
    },
    now
  );
}

/** Mark a session done (with when) or open again. */
export function withSessionStatus(
  s: CoachingSession,
  status: CoachingSessionStatus,
  now: string
): CoachingSession {
  const { doneAt: _old, ...rest } = s;
  void _old;
  return status === "done"
    ? { ...rest, status, doneAt: now, updatedAt: now }
    : { ...rest, status, updatedAt: now };
}

/** OSKAR's scale: today's number or the one they'd be happy at, set (0–10) or cleared. */
export function withScale(
  s: CoachingSession,
  which: "now" | "wanted",
  value: number | null,
  now: string
): CoachingSession {
  const scale = { ...(s.scale ?? {}) };
  if (value === null || !Number.isInteger(value) || value < 0 || value > 10) delete scale[which];
  else scale[which] = value;
  const { scale: _old, ...rest } = s;
  void _old;
  return Object.keys(scale).length > 0
    ? { ...rest, scale, updatedAt: now }
    : { ...rest, updatedAt: now };
}

/** Clean Language's words, each one line within its cap, blanks and repeats dropped, at most COACHING_MAX.words. */
export function cleanWords(words: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const w of words) {
    const word = cutText(oneLine(w), COACHING_MAX.word);
    const key = word.toLowerCase();
    if (!word || seen.has(key)) continue;
    seen.add(key);
    out.push(word);
    if (out.length >= COACHING_MAX.words) break;
  }
  return out;
}

/** The session with Clean Language's words replaced. */
export function withWords(
  s: CoachingSession,
  words: readonly string[],
  now: string
): CoachingSession {
  const kept = cleanWords(words);
  const { words: _old, ...rest } = s;
  void _old;
  return kept.length > 0 ? { ...rest, words: kept, updatedAt: now } : { ...rest, updatedAt: now };
}

/** A self session's "What's going on" (and its starter) changed. */
export function withAbout(
  s: CoachingSession,
  patch: { about?: string; kind?: string },
  now: string
): CoachingSession | null {
  if (!s.self) return null;
  const { about: oldAbout, kind: oldKind, ...rest } = s;
  const about =
    patch.about !== undefined ? cutText(patch.about.trim(), COACHING_MAX.about) : oldAbout;
  const kind = patch.kind !== undefined ? patch.kind : oldKind;
  return {
    ...rest,
    ...(about ? { about } : {}),
    ...(kind && situationById(kind) ? { kind } : {}),
    updatedAt: now,
  };
}

/* ── Sending a line on ────────────────────────────────────────────── */

/** Why a session's lines aren't sent anywhere: an example. */
export const COACHING_EXAMPLE_NO_SEND = "Example lines aren't sent anywhere.";

/** Whether a session's step sends its lines on: only a session about your own situation, on its sending steps. */
export const stepSends = (s: Pick<CoachingSession, "self" | "model">, stepId: string): boolean =>
  s.self && SEND_STEPS[s.model].includes(stepId);

/** Why a line can't be sent yet, or null: the example, or no words. */
export function lineSendProblem(s: CoachingSession, item: CoachingItem): string | null {
  if (isExampleId(s.id)) return COACHING_EXAMPLE_NO_SEND;
  if (!item.text.trim()) return "Write the line first.";
  return null;
}

/** A line as it goes to an impediment or a retro topic: its words only, with where it came from. */
export function lineSource(s: CoachingSession, item: CoachingItem): HandoffSource {
  return {
    title: cutText(oneLine(item.text), COACHING_MAX.item),
    sourceRef: { tool: COACHING_TOOL, id: item.id, doc: s.id },
  };
}

/* ── The agreement form ───────────────────────────────────────────── */

export interface AgreementDraft {
  title: string;
  coach: string;
  coachee: string;
  sponsor: string;
}

export type AgreementField = "title" | "coach" | "coachee" | "sponsor";

export interface AgreementValues {
  title: string;
  coach: string;
  coachee: string;
  sponsor?: string;
}

export const EMPTY_AGREEMENT: AgreementDraft = { title: "", coach: "Me", coachee: "", sponsor: "" };

/** The new-agreement form checked: a title, the coach and the person coached, each person once. */
export function validateAgreement(
  draft: AgreementDraft
): Validation<AgreementValues, AgreementField> {
  const errors: Partial<Record<AgreementField, string>> = {};
  const title = oneLine(draft.title);
  const coach = oneLine(draft.coach);
  const coachee = oneLine(draft.coachee);
  const sponsor = oneLine(draft.sponsor);
  if (!title) errors.title = "Give the agreement a title.";
  else if (title.length > COACHING_MAX.title) {
    errors.title = `Keep the title to ${COACHING_MAX.title} characters.`;
  }
  const tooLong = `Keep the name to ${COACHING_MAX.who} characters.`;
  if (!coach) errors.coach = "Name the coach.";
  else if (coach.length > COACHING_MAX.who) errors.coach = tooLong;
  if (!coachee) errors.coachee = "Name the person you coach.";
  else if (coachee.length > COACHING_MAX.who) errors.coachee = tooLong;
  if (sponsor.length > COACHING_MAX.who) errors.sponsor = tooLong;
  if (Object.keys(errors).length === 0) {
    const twice = partyProblems(partiesFrom({ coach, coachee, sponsor })).find((p) =>
      p.startsWith("Each person")
    );
    if (twice) {
      if (coachee.toLowerCase() === coach.toLowerCase()) errors.coachee = twice;
      else errors.sponsor = twice;
    }
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: { title, coach, coachee, ...(sponsor ? { sponsor } : {}) } };
}

/** The parties from the form's names (a sponsor only when named); member ids from `memberIdOf`. */
export function partiesFrom(
  names: { coach: string; coachee: string; sponsor?: string },
  memberIdOf: (name: string) => string | undefined = () => undefined
): CoachingAgreementParty[] {
  const party = (role: AgreementPartyRole, name: string): CoachingAgreementParty => {
    const memberId = role === "coach" ? undefined : memberIdOf(name);
    return { role, name, ...(memberId ? { memberId } : {}) };
  };
  return [
    party("coach", names.coach),
    party("coachee", names.coachee),
    ...(names.sponsor ? [party("sponsor", names.sponsor)] : []),
  ];
}

/** A new agreement, in draft, with nobody's tick yet. */
export function blankAgreement(input: {
  id: string;
  title: string;
  parties: CoachingAgreementParty[];
  now: string;
}): CoachingAgreement {
  return {
    id: input.id,
    title: cutText(oneLine(input.title), COACHING_MAX.title),
    parties: input.parties,
    sections: {},
    reviews: [],
    status: "draft",
    createdAt: input.now,
    updatedAt: input.now,
  };
}

/* ── Agreement writes ─────────────────────────────────────────────── */

/**
 * The agreement with one section's lines replaced, stamped `now`; a draft
 * only (null otherwise), so an agreed agreement's wording stays what each
 * person ticked Agreed to: Back to draft first, which clears the ticks.
 */
export function withAgreementItems(
  a: CoachingAgreement,
  sectionId: string,
  items: readonly SectionItem[],
  now: string
): CoachingAgreement | null {
  if (a.status !== "draft") return null;
  return { ...a, sections: { ...a.sections, [sectionId]: [...items] }, updatedAt: now };
}

/** One party's Agreed tick set or cleared (a draft only). */
export function withPartyAgreed(
  a: CoachingAgreement,
  role: AgreementPartyRole,
  agreed: boolean,
  now: string
): CoachingAgreement | null {
  if (a.status !== "draft" || !a.parties.some((p) => p.role === role)) return null;
  const parties = a.parties.map((p) => {
    if (p.role !== role) return p;
    const { agreedAt: _old, ...rest } = p;
    void _old;
    return agreed ? { ...rest, agreedAt: now } : rest;
  });
  return { ...a, parties, updatedAt: now };
}

/** One party's name changed (a draft only); an empty name is refused for the coach and the person coached. */
export function withPartyName(
  a: CoachingAgreement,
  role: AgreementPartyRole,
  name: string,
  memberId: string | undefined,
  now: string
): CoachingAgreement | null {
  const clean = cutText(oneLine(name), COACHING_MAX.who);
  if (a.status !== "draft" || (!clean && role !== "sponsor")) return null;
  const others = a.parties.filter((p) => p.role !== role);
  const was = a.parties.find((p) => p.role === role);
  if (!clean) return { ...a, parties: others, updatedAt: now };
  const next: CoachingAgreementParty = {
    role,
    name: clean,
    ...(memberId && role !== "coach" ? { memberId } : {}),
    ...(was?.agreedAt && oneLine(was.name ?? "") === clean ? { agreedAt: was.agreedAt } : {}),
  };
  const order: AgreementPartyRole[] = ["coach", "coachee", "sponsor"];
  const parties = [...others, next].sort((x, y) => order.indexOf(x.role) - order.indexOf(y.role));
  if (partyProblems(parties).length > 0) return null;
  return { ...a, parties, updatedAt: now };
}

/**
 * The agreement moved to `to`, or null when that move isn't open from where
 * it is: a draft is agreed once everyone ticked Agreed; an agreed one ends,
 * or goes back to draft (clearing the ticks); an ended one is reopened
 * (back to agreed).
 */
export function withAgreementStatus(
  a: CoachingAgreement,
  to: CoachingAgreementStatus,
  now: string
): CoachingAgreement | null {
  const { agreedAt, endedAt: _ended, ...rest } = a;
  void _ended;
  if (a.status === "draft" && to === "agreed") {
    return canAgree(a) ? { ...rest, status: "agreed", agreedAt: now, updatedAt: now } : null;
  }
  if (a.status === "agreed" && to === "ended") {
    return { ...a, status: "ended", endedAt: now, updatedAt: now };
  }
  if (a.status === "agreed" && to === "draft") {
    const parties = a.parties.map((p) => {
      const { agreedAt: _t, ...p2 } = p;
      void _t;
      return p2;
    });
    return { ...rest, parties, status: "draft", updatedAt: now };
  }
  if (a.status === "ended" && to === "agreed") {
    return { ...rest, ...(agreedAt ? { agreedAt } : {}), status: "agreed", updatedAt: now };
  }
  return null;
}

/**
 * A review logged now, with an optional note; the oldest goes past
 * COACHING_MAX.reviews. Logged on or after the review day (`today`, the
 * person's own YYYY-MM-DD), it is that day's review: the day is cleared, so
 * the page asks for the next one rather than keep a past day as "Next
 * review". An early review, or "" for today, leaves the day as it is.
 */
export function withReview(
  a: CoachingAgreement,
  note: string,
  now: string,
  today = ""
): CoachingAgreement {
  const text = cutText(note.trim(), COACHING_MAX.note);
  const reviews = [...a.reviews, { at: now, ...(text ? { note: text } : {}) }].slice(
    -COACHING_MAX.reviews
  );
  const { reviewOn, ...rest } = a;
  const held = reviewOn && !(today && reviewOn <= today) ? { reviewOn } : {};
  return { ...rest, ...held, reviews, updatedAt: now };
}

/** The next review day set (a day) or cleared (null). */
export function withReviewOn(
  a: CoachingAgreement,
  day: string | null,
  now: string
): CoachingAgreement {
  const { reviewOn: _old, ...rest } = a;
  void _old;
  return day && isDay(day)
    ? { ...rest, reviewOn: day, updatedAt: now }
    : { ...rest, updatedAt: now };
}
