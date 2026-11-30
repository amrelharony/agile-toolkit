/**
 * Feedback Studio's stored data (`agile-toolkit:feedback-studio`, a tool
 * store synced like the others for the signed-in owner, never for a
 * visitor): the notes people write, and the asks, each the round about
 * someone (who it is about, the role, how many were asked, when it was
 * asked, what you'll try). Results are the assessment engine's
 * `AssessmentRound` rows, totals only, tied to an ask by `pairId`; who a
 * round is about and the plan stay here, never in a row.
 *
 * Not a workspace entity on purpose: notes name colleagues and an ask
 * names who a round is about, and an entity would get generic list verbs
 * that return them. Only this tool's own verbs read the blob, and they
 * return no note text, For, plan or colleague's name.
 *
 * Every field is rebuilt on the way out (`normalizeFeedbackStudioState`),
 * because a synced, imported or agent-written value can hold anything.
 * Pure and server-safe: Amr's verbs patch the user's synced row through it.
 */

import { instrumentMeta } from "@/lib/assessments/catalog";
import { USER_STATE_BLOB_MAX_BYTES } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { jsonBytes } from "@/lib/utils/json-bytes";
import {
  FEEDBACK_FOR_MAX,
  FEEDBACK_MODEL_DEFS,
  FEEDBACK_NOTES_MAX,
  FEEDBACK_PART_MAX,
  isFeedbackKind,
  isFeedbackModel,
  type FeedbackKind,
  type FeedbackModel,
} from "./models";

export const FEEDBACK_STUDIO_STORE = "feedback-studio";
/** Where the store lives: the browser's key, and the synced row's store_key. */
export const FEEDBACK_STUDIO_STORE_KEY = `agile-toolkit:${FEEDBACK_STUDIO_STORE}`;

/** The roles a round can be about; each picks one statement set. */
export const FEEDBACK_ROLES = [
  "scrum-master",
  "product-owner",
  "lead",
  "teammate",
  "general",
] as const;
export type FeedbackRole = (typeof FEEDBACK_ROLES)[number];

export const FEEDBACK_ROLE_LABELS: Readonly<Record<FeedbackRole, string>> = {
  "scrum-master": "Scrum Master",
  "product-owner": "Product Owner",
  lead: "Lead",
  teammate: "Teammate",
  general: "Any role",
};

/** Each role's statement set (an instrument of the assessment catalog). */
export const FEEDBACK_ROLE_INSTRUMENT: Readonly<Record<FeedbackRole, string>> = {
  "scrum-master": "feedback-scrum-master",
  "product-owner": "feedback-product-owner",
  lead: "feedback-lead",
  teammate: "feedback-teammate",
  general: "feedback-any-role",
};

export const FEEDBACK_ABOUT = ["me", "colleague"] as const;
export type FeedbackAbout = (typeof FEEDBACK_ABOUT)[number];

export const FEEDBACK_NOTE_STATUSES = ["draft", "given"] as const;
export type FeedbackNoteStatus = (typeof FEEDBACK_NOTE_STATUSES)[number];

/** The store's caps (notes' text caps are the models'). */
export const FEEDBACK_LIMITS = {
  /** Notes kept: the newest. */
  notes: FEEDBACK_NOTES_MAX,
  /** Asks kept: the newest. */
  asks: 30,
  /** Who a round is about, as the room sees them. */
  subject: 120,
  /** What you'll try. */
  plan: 400,
  /** How many people an ask goes to. */
  invitedMin: 5,
  invitedMax: 50,
  /** Ids the page and Amr mint. */
  id: 64,
  /** An ask's id is a round's pairId (ASSESSMENT_ROUND_MAX.pairId). */
  askId: 40,
} as const;

export const NOTE_ID_PREFIX = "fbn_";
export const ASK_ID_PREFIX = "fbask_";

export interface FeedbackNote {
  id: string;
  model: FeedbackModel;
  kind: FeedbackKind;
  /** Who it is for, as typed or picked (at most FEEDBACK_FOR_MAX). */
  for?: string;
  /** The team member it is for, when picked from the team list. */
  forMemberId?: string;
  /** Part id → text (at most FEEDBACK_PART_MAX); the model's parts only. */
  parts: Record<string, string>;
  status: FeedbackNoteStatus;
  /** The day it was given (YYYY-MM-DD). */
  givenOn?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FeedbackAsk {
  /** "fbask_…": the rounds' pairId. */
  id: string;
  about: FeedbackAbout;
  /** How the room sees the person (on this page only, never in a row). */
  subject: string;
  /** The team member it is about, when picked from the team list. */
  subjectMemberId?: string;
  role: FeedbackRole;
  instrumentId: string;
  version: number;
  /** A colleague asked for this round (colleague asks only). */
  asked?: true;
  /** How many people are asked (FEEDBACK_LIMITS.invitedMin–invitedMax). */
  invited: number;
  /** When results first showed, or counts were saved: the ask can't be asked again. */
  askedAt?: string;
  /** What you'll try (at most FEEDBACK_LIMITS.plan). */
  plan?: string;
  /** When you told the group what you heard (rounds about you only). */
  sharedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FeedbackStudioState {
  notes: FeedbackNote[];
  asks: FeedbackAsk[];
}

export const FEEDBACK_STUDIO_INITIAL: FeedbackStudioState = { notes: [], asks: [] };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** An id as stored: a trimmed string within `max`, never cut (a cut id would point nowhere). */
function idOf(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t.length > 0 && t.length <= max ? t : undefined;
}

/** A trimmed, cut string, or undefined when there is none. */
function str(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = cutText(v.trim(), max);
  return t.length > 0 ? t : undefined;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Whether `day` is a real calendar day (YYYY-MM-DD). */
export function isRealDay(day: unknown): day is string {
  if (typeof day !== "string" || !DAY_RE.test(day)) return false;
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** An ISO time that parses, or undefined. */
function time(v: unknown): string | undefined {
  if (typeof v !== "string" || v.length > 40) return undefined;
  return Number.isNaN(Date.parse(v)) ? undefined : v;
}

/** Whether a catalog id is one of Feedback Studio's statement sets. */
export function isFeedbackInstrument(id: unknown): id is string {
  return instrumentMeta(typeof id === "string" ? id : null)?.toolId === "feedback-studio";
}

/** The role whose statement set this is, or undefined. */
export function roleOfInstrument(id: string): FeedbackRole | undefined {
  return FEEDBACK_ROLES.find((r) => FEEDBACK_ROLE_INSTRUMENT[r] === id);
}

/** Any stored or imported note, or null when it can't be one. */
export function readFeedbackNote(raw: unknown): FeedbackNote | null {
  if (!isRecord(raw)) return null;
  const id = idOf(raw.id, FEEDBACK_LIMITS.id);
  if (!id || !isFeedbackModel(raw.model)) return null;
  const model = raw.model;
  const kind: FeedbackKind = isFeedbackKind(raw.kind) ? raw.kind : "change";
  const parts: Record<string, string> = {};
  if (isRecord(raw.parts)) {
    for (const part of FEEDBACK_MODEL_DEFS[model].parts) {
      const v = raw.parts[part.id];
      if (typeof v !== "string") continue;
      const text = cutText(v, FEEDBACK_PART_MAX);
      if (text.trim()) parts[part.id] = text;
    }
  }
  const status: FeedbackNoteStatus = raw.status === "given" ? "given" : "draft";
  const forText = str(raw.for, FEEDBACK_FOR_MAX);
  const forMemberId = idOf(raw.forMemberId, FEEDBACK_LIMITS.id);
  const givenOn = status === "given" && isRealDay(raw.givenOn) ? raw.givenOn : undefined;
  return {
    id,
    model,
    kind,
    ...(forText ? { for: forText } : {}),
    ...(forMemberId ? { forMemberId } : {}),
    parts,
    status,
    ...(givenOn ? { givenOn } : {}),
    createdAt: time(raw.createdAt) ?? "",
    updatedAt: time(raw.updatedAt) ?? time(raw.createdAt) ?? "",
  };
}

/** Any stored or imported ask, or null when it can't be one. */
export function readFeedbackAsk(raw: unknown): FeedbackAsk | null {
  if (!isRecord(raw)) return null;
  const id = idOf(raw.id, FEEDBACK_LIMITS.askId);
  if (!id) return null;
  if (raw.about !== "me" && raw.about !== "colleague") return null;
  const about: FeedbackAbout = raw.about;
  if (!(FEEDBACK_ROLES as readonly unknown[]).includes(raw.role)) return null;
  const role = raw.role as FeedbackRole;
  if (!isFeedbackInstrument(raw.instrumentId)) return null;
  const meta = instrumentMeta(raw.instrumentId)!;
  const subject = str(raw.subject, FEEDBACK_LIMITS.subject);
  if (!subject) return null;
  const rawVersion = raw.version;
  const version =
    typeof rawVersion === "number" && Number.isInteger(rawVersion) && rawVersion >= 1
      ? Math.min(rawVersion, meta.version)
      : meta.version;
  const rawInvited = typeof raw.invited === "number" ? Math.round(raw.invited) : NaN;
  const invited = Number.isFinite(rawInvited)
    ? Math.min(FEEDBACK_LIMITS.invitedMax, Math.max(FEEDBACK_LIMITS.invitedMin, rawInvited))
    : FEEDBACK_LIMITS.invitedMin;
  const subjectMemberId = idOf(raw.subjectMemberId, FEEDBACK_LIMITS.id);
  const askedAt = time(raw.askedAt);
  const plan = str(raw.plan, FEEDBACK_LIMITS.plan);
  const sharedAt = about === "me" ? time(raw.sharedAt) : undefined;
  return {
    id,
    about,
    subject,
    ...(subjectMemberId ? { subjectMemberId } : {}),
    role,
    instrumentId: meta.id,
    version,
    ...(about === "colleague" && raw.asked === true ? { asked: true as const } : {}),
    invited,
    ...(askedAt ? { askedAt } : {}),
    ...(plan ? { plan } : {}),
    ...(sharedAt ? { sharedAt } : {}),
    createdAt: time(raw.createdAt) ?? "",
    updatedAt: time(raw.updatedAt) ?? time(raw.createdAt) ?? "",
  };
}

/** Newest first by when it was made, keeping the stored order on ties. */
function newestFirst<T extends { createdAt: string }>(rows: T[]): T[] {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) =>
      a.r.createdAt === b.r.createdAt ? a.i - b.i : a.r.createdAt < b.r.createdAt ? 1 : -1
    )
    .map(({ r }) => r);
}

/** Rows read by `read`, each id once (the first), in the stored order. */
function readRows<T extends { id: string }>(raw: unknown, read: (v: unknown) => T | null): T[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: T[] = [];
  for (const v of raw) {
    const row = read(v);
    if (!row || seen.has(row.id)) continue;
    seen.add(row.id);
    out.push(row);
  }
  return out;
}

/** Rows read by `read`, each id once (the first), newest first, the newest `max` kept. */
function readList<T extends { id: string; createdAt: string }>(
  raw: unknown,
  read: (v: unknown) => T | null,
  max: number
): T[] {
  return newestFirst(readRows(raw, read)).slice(0, max);
}

/**
 * Any stored, synced or imported value as the store's data: unknown rows
 * and fields dropped, texts cut to their caps, `invited` kept in 5–50,
 * `asked` kept on colleague asks only and `sharedAt` on asks about you
 * only, dates that aren't real dropped, and the newest 40 notes and 30
 * asks kept.
 */
export function normalizeFeedbackStudioState(raw: unknown): FeedbackStudioState {
  const r = isRecord(raw) ? raw : {};
  return {
    notes: readList(r.notes, readFeedbackNote, FEEDBACK_LIMITS.notes),
    asks: readList(r.asks, readFeedbackAsk, FEEDBACK_LIMITS.asks),
  };
}

/**
 * Whether `raw` holds more notes or asks than the store keeps (each
 * readable row, each id once). The reader would keep only the newest, so a
 * write that grows a list past its cap (an example loaded, an Undo) would
 * drop older rows without a word: the store refuses it instead.
 */
export function feedbackStudioOverCap(raw: unknown): boolean {
  const r = isRecord(raw) ? raw : {};
  return (
    readRows(r.notes, readFeedbackNote).length > FEEDBACK_LIMITS.notes ||
    readRows(r.asks, readFeedbackAsk).length > FEEDBACK_LIMITS.asks
  );
}

/**
 * `rows` put in front of `list` (those not in it already), or null when
 * that would hold more than `max`: an example or an Undo never pushes
 * someone's own rows out.
 */
export function prependWithin<T extends { id: string }>(
  list: readonly T[],
  rows: readonly T[],
  max: number
): T[] | null {
  const have = new Set(list.map((r) => r.id));
  const add = rows.filter((r) => !have.has(r.id));
  if (list.length + add.length > max) return null;
  return [...add, ...list];
}

/** Whether the data fits the synced row's cap (USER_STATE_BLOB_MAX_BYTES). */
export function feedbackStateFits(state: FeedbackStudioState): boolean {
  return jsonBytes(state) <= USER_STATE_BLOB_MAX_BYTES;
}

/** Said when a write would pass the row's cap. */
export const FEEDBACK_TOO_BIG =
  "Your feedback notes are too big to save. Shorten or remove some notes. Nothing was saved.";
