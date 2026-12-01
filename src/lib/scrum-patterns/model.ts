/**
 * Scrum Guide & Patterns' pattern marks: the team's one pattern log
 * (`ScrumPatternLog`, id SCRUM_PATTERN_LOG_ID), read and changed as plain
 * data, so the page, Amr's verbs (in the tab and over MCP), the next steps
 * and the export all read it the same way. Pure: no store, no React, no
 * "use client" module.
 *
 * `readPatternLog` is the one reader. It drops marks for patterns the
 * toolkit doesn't name, unknown statuses and any link that isn't a Retro
 * Actions one; keeps one mark per pattern (a real mark over an example one,
 * else the newest); cuts notes to TOOL_TEXT_MAX.capture; and repairs bad
 * days and times rather than losing a mark.
 *
 * Example marks (example ids) share the log with real ones: a real mark
 * replaces its pattern's example mark, and example marks are never counted
 * or sent.
 */

import {
  ENTITY_ROW_MAX_BYTES,
  SCRUM_PATTERN_LOG_ID,
  SCRUM_PATTERN_STATUSES,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type HandoffLink,
  type RetroBoard,
  type RetroCard,
  type ScrumPatternLog,
  type ScrumPatternMark,
  type ScrumPatternStatus,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { jsonBytes } from "@/lib/utils/json-bytes";
import {
  SCRUM_PATTERNS_INDEX,
  isPatternId,
  type PatternId,
  type ScrumPatternEntry,
  type ScrumPatternLanguage,
} from "./ids";

/** A note's length at most. */
export const PATTERN_NOTE_MAX = TOOL_TEXT_MAX.capture;

/** Said when a change would make the log too big for one row. */
export const PATTERN_LOG_TOO_BIG =
  "The pattern log is too big to save. Shorten or clear some notes first.";

/** Each status as the page names it. */
export const PATTERN_STATUS_LABEL: Readonly<Record<ScrumPatternStatus, string>> = {
  using: "Using",
  trying: "Trying",
  "not-now": "Not now",
};

/** The one route a pattern is sent on. */
export const PATTERN_SEND_ROUTE = "retro-action" as const;

/** The days a pattern is tried before the next step asks to look back. */
export const LOOK_BACK_DAYS = 28;

const EPOCH = "1970-01-01T00:00:00.000Z";

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);

/** Whether `v` is a YYYY-MM-DD day the calendar has. */
export function isPatternDay(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const at = new Date(Date.UTC(y, m - 1, d));
  return at.getUTCFullYear() === y && at.getUTCMonth() === m - 1 && at.getUTCDate() === d;
}

/** A time as an ISO string, or null when `v` isn't one. */
function isoTime(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(v)) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

function isRetroLink(v: unknown): v is HandoffLink {
  return (
    isObject(v) &&
    v.route === PATTERN_SEND_ROUTE &&
    typeof v.targetId === "string" &&
    v.targetId.length > 0 &&
    typeof v.at === "string"
  );
}

function readMark(raw: unknown, fallbackAt: string): ScrumPatternMark | null {
  if (!isObject(raw) || !isPatternId(raw.patternId)) return null;
  const status = raw.status;
  if (!(SCRUM_PATTERN_STATUSES as readonly unknown[]).includes(status)) return null;
  const updatedAt = isoTime(raw.updatedAt) ?? fallbackAt;
  const since = isPatternDay(raw.since)
    ? raw.since
    : isPatternDay(updatedAt.slice(0, 10))
      ? updatedAt.slice(0, 10)
      : null;
  if (!since) return null;
  const id =
    typeof raw.id === "string" && raw.id.trim() && raw.id.length <= 64
      ? raw.id
      : `smark_${raw.patternId}`;
  const note = typeof raw.note === "string" && raw.note.trim() ? raw.note : "";
  const sentTo = Array.isArray(raw.sentTo) ? raw.sentTo.filter(isRetroLink).slice(-1) : [];
  return {
    id,
    patternId: raw.patternId,
    status: status as ScrumPatternStatus,
    since,
    ...(note ? { note: cutText(note, PATTERN_NOTE_MAX) } : {}),
    ...(isPatternDay(raw.reviewedAt) ? { reviewedAt: raw.reviewedAt } : {}),
    ...(sentTo.length > 0 ? { sentTo: sentTo.map((l) => ({ ...l })) } : {}),
    updatedAt,
  };
}

/**
 * The pattern log as stored, normalised, or null when `raw` isn't a log.
 * The id is always SCRUM_PATTERN_LOG_ID.
 */
export function readPatternLog(raw: unknown): ScrumPatternLog | null {
  if (!isObject(raw)) return null;
  const updatedAt = isoTime(raw.updatedAt) ?? EPOCH;
  const createdAt = isoTime(raw.createdAt) ?? updatedAt;
  const byPattern = new Map<string, ScrumPatternMark>();
  for (const item of Array.isArray(raw.marks) ? raw.marks : []) {
    const mark = readMark(item, updatedAt);
    if (!mark) continue;
    const kept = byPattern.get(mark.patternId);
    if (!kept) {
      byPattern.set(mark.patternId, mark);
      continue;
    }
    const keptExample = isExampleId(kept.id);
    const markExample = isExampleId(mark.id);
    // A real mark over an example one; else the newest.
    if (keptExample !== markExample) {
      if (keptExample) byPattern.set(mark.patternId, mark);
    } else if (mark.updatedAt > kept.updatedAt) {
      byPattern.set(mark.patternId, mark);
    }
  }
  const seen = new Set<string>();
  const marks = Array.from(byPattern.values())
    .slice(0, TOOL_LIST_MAX.patternMarks)
    .map((m) => {
      const id = seen.has(m.id) ? `smark_${m.patternId}` : m.id;
      seen.add(id);
      return id === m.id ? m : { ...m, id };
    });
  return { id: SCRUM_PATTERN_LOG_ID, marks, createdAt, updatedAt };
}

/** The team's log among the workspace's rows (`ws.scrumPatternLogs`), read, or null. */
export function findPatternLog(rows: readonly unknown[] | undefined): ScrumPatternLog | null {
  const raw = (rows ?? []).find((r) => isObject(r) && r.id === SCRUM_PATTERN_LOG_ID);
  return readPatternLog(raw);
}

/** A new, empty log. */
export function emptyPatternLog(now: string): ScrumPatternLog {
  return { id: SCRUM_PATTERN_LOG_ID, marks: [], createdAt: now, updatedAt: now };
}

/** The pattern's mark, if it has one. */
export function markFor(
  log: ScrumPatternLog | null,
  patternId: string
): ScrumPatternMark | undefined {
  return log?.marks.find((m) => m.patternId === patternId);
}

/** Marks that count: example marks left out. */
export function realMarks(log: ScrumPatternLog | null): ScrumPatternMark[] {
  return (log?.marks ?? []).filter((m) => !isExampleId(m.id));
}

/** Whether the log holds any example mark. */
export function hasExampleMarks(log: ScrumPatternLog | null): boolean {
  return (log?.marks ?? []).some((m) => isExampleId(m.id));
}

/** A new mark's id. */
export function newMarkId(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let out = "";
  for (let i = 0; i < 8; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return `smark_${out}`;
}

/** The log with `marks` and its time stamped. */
const stamped = (log: ScrumPatternLog, marks: ScrumPatternMark[], now: string) => ({
  ...log,
  marks,
  updatedAt: now,
});

/**
 * The log with the pattern at `status`. A real mark keeps its id, note and
 * links; when its status changes it starts a new `since` and drops its
 * look-back day (that look back belonged to the status before, so a new
 * trial never reads as looked back). An example mark gives way to a new
 * real one. The same status again changes nothing (the same log back).
 */
export function withStatus(
  log: ScrumPatternLog,
  patternId: PatternId,
  status: ScrumPatternStatus,
  at: { today: string; now: string; id?: string }
): ScrumPatternLog {
  const current = markFor(log, patternId);
  if (current && !isExampleId(current.id)) {
    if (current.status === status) return log;
    const next: ScrumPatternMark = { ...current, status, since: at.today, updatedAt: at.now };
    delete next.reviewedAt;
    return stamped(
      log,
      log.marks.map((m) => (m.patternId === patternId ? next : m)),
      at.now
    );
  }
  const mark: ScrumPatternMark = {
    id: at.id ?? newMarkId(),
    patternId,
    status,
    since: at.today,
    updatedAt: at.now,
  };
  const rest = log.marks.filter((m) => m.patternId !== patternId);
  if (rest.length >= TOOL_LIST_MAX.patternMarks) return log;
  return stamped(
    log,
    current ? log.marks.map((m) => (m === current ? mark : m)) : [...rest, mark],
    at.now
  );
}

/** The log without the pattern's mark (the same log when it has none). */
export function withoutMark(log: ScrumPatternLog, patternId: string, now: string): ScrumPatternLog {
  if (!markFor(log, patternId)) return log;
  return stamped(
    log,
    log.marks.filter((m) => m.patternId !== patternId),
    now
  );
}

/** What a page or verb may change on a mark beside its status. */
export type PatternMarkPatch = {
  note?: string | null;
  reviewedAt?: string | null;
  sentTo?: HandoffLink[] | null;
};

/**
 * The log with the mark's note, look-back day or links changed (null
 * clears one). The same log when the pattern has no mark.
 */
export function withMarkPatch(
  log: ScrumPatternLog,
  patternId: string,
  patch: PatternMarkPatch,
  now: string
): ScrumPatternLog {
  const current = markFor(log, patternId);
  if (!current) return log;
  const next: ScrumPatternMark = { ...current, updatedAt: now };
  for (const key of ["note", "reviewedAt", "sentTo"] as const) {
    if (!(key in patch)) continue;
    const value = patch[key];
    const empty =
      value === null ||
      value === undefined ||
      (typeof value === "string" && !value.trim()) ||
      (Array.isArray(value) && value.length === 0);
    if (empty) delete next[key];
    else if (key === "note") next.note = cutText(String(value).trim(), PATTERN_NOTE_MAX);
    else if (key === "reviewedAt") next.reviewedAt = String(value);
    else next.sentTo = (value as HandoffLink[]).filter(isRetroLink);
  }
  return stamped(
    log,
    log.marks.map((m) => (m.patternId === patternId ? next : m)),
    now
  );
}

/** Whether the log fits one saved row. */
export function fitsPatternLog(log: ScrumPatternLog): boolean {
  return jsonBytes(log) <= ENTITY_ROW_MAX_BYTES;
}

/** Why a note can't be saved, or null. */
export function validatePatternNote(text: string): string | null {
  return text.trim().length > PATTERN_NOTE_MAX
    ? `Keep the note to ${PATTERN_NOTE_MAX} characters or fewer.`
    : null;
}

/** A day the British way: "3 Sep 2026" (the day itself when it isn't one). */
export function patternDay(day: string): string {
  if (!isPatternDay(day)) return day;
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Whole days from `from` to `to` (both days). */
export function daysBetween(from: string, to: string): number {
  if (!isPatternDay(from) || !isPatternDay(to)) return 0;
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** The mark's Retro Actions link, as stored. */
export function retroLinkOf(mark: ScrumPatternMark | undefined): HandoffLink | undefined {
  return (mark?.sentTo ?? []).find((l) => l.route === PATTERN_SEND_ROUTE);
}

/** The card a link points to, on any board (an archived retro keeps its cards' ids). */
export function retroCardOf(
  link: HandoffLink | undefined,
  boards: readonly RetroBoard[] | undefined
): RetroCard | undefined {
  if (!link) return undefined;
  for (const board of boards ?? []) {
    const card = (board.cards ?? []).find((c) => c.id === link.targetId);
    if (card) return card;
  }
  return undefined;
}

/** Whether the mark was sent to Retro Actions and that card is still there. */
export function sentToRetro(
  mark: ScrumPatternMark | undefined,
  boards: readonly RetroBoard[] | undefined
): boolean {
  return Boolean(retroCardOf(retroLinkOf(mark), boards));
}

const ENTRY_BY_ID = new Map<string, ScrumPatternEntry>(SCRUM_PATTERNS_INDEX.map((p) => [p.id, p]));

/** The pattern's name, language and address, or undefined for an id the toolkit doesn't name. */
export function patternEntry(id: string): ScrumPatternEntry | undefined {
  return ENTRY_BY_ID.get(id);
}

/** The pattern's name (the id itself when unknown). */
export function patternName(id: string): string {
  return ENTRY_BY_ID.get(id)?.name ?? id;
}

/** A pattern language as the page's chip says it. */
export function languageLabel(language: ScrumPatternLanguage): string {
  return language === "Value Stream Pattern Language" ? "Value stream" : "Product organization";
}
