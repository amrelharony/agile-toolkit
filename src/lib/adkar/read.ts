/**
 * Readers for ADKAR's lenses (the tools plan's phase 3, P3.10): an
 * initiative's Kotter check and Lean Change, and a group's change curve.
 *
 * Every field is optional, so an old document reads as it is. A reader
 * keeps what is valid and drops the rest, inside the caps the CRUD checks
 * (`ADKAR_ADD_MAX`, item ids of 1 to 64 characters), so an imported or
 * hand-edited row never crashes the page and never makes the next save
 * fail. `normalizeInitiative` (./model) calls them, so the page, Amr's
 * verbs and the next steps all read the same thing.
 *
 * Pure and server-safe, with no words of their own: the labels and the
 * templates live in ./kotter, ./lean-change and ./curve, so the next-step
 * table that every tool page loads doesn't carry them.
 */

import {
  ADKAR_ADD_MAX,
  CHANGE_CURVE_STAGES,
  KOTTER_STATUSES,
  KOTTER_STEPS,
  LEAN_CHANGE_DECISIONS,
  LEAN_CHANGE_STAGES,
  type AdkarKotterStep,
  type AdkarLeanChange,
  type ChangeCurveReading,
  type ChangeCurveStage,
  type KotterStep,
  type LeanChangeExperiment,
  type LeanChangeInsight,
  type LeanChangeOption,
} from "@/lib/stores/workspace-types";
import { isIsoDate } from "@/lib/sprints/calendar";
import { cutText } from "@/lib/utils/cut-text";

type Loose = Record<string, unknown>;
const isRecord = (v: unknown): v is Loose =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** An item id the CRUD takes: 1 to 64 characters. */
export const isItemId = (v: unknown): v is string =>
  typeof v === "string" && v.length >= 1 && v.length <= 64;

/** A line on one line, cut to `max` (never splitting a character); undefined when blank. */
export function cleanLine(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  const one = v.replace(/\s+/g, " ").trim();
  return one ? cutText(one, max).trimEnd() : undefined;
}

/** A real calendar day ("YYYY-MM-DD"), or undefined. */
export function cleanDay(v: unknown): string | undefined {
  return typeof v === "string" && isIsoDate(v) ? v.slice(0, 10) : undefined;
}

/** A whole number 1–5 (a Lean Change option's value or cost), or undefined. */
export function cleanScore(v: unknown): number | undefined {
  return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5 ? v : undefined;
}

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (list as readonly string[]).includes(v);

/* ── Kotter's steps ─────────────────────────────────────────────────── */

/** An initiative's Kotter check: known steps with a known status; undefined when none. */
export function readKotter(raw: unknown): Partial<Record<KotterStep, AdkarKotterStep>> | undefined {
  if (!isRecord(raw)) return undefined;
  const out: Partial<Record<KotterStep, AdkarKotterStep>> = {};
  for (const step of KOTTER_STEPS) {
    const row = raw[step];
    if (!isRecord(row) || !isOneOf(KOTTER_STATUSES, row.status)) continue;
    const note = cleanLine(row.note, ADKAR_ADD_MAX.note);
    const on = cleanDay(row.on);
    out[step] = { status: row.status, ...(note ? { note } : {}), ...(on ? { on } : {}) };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/* ── Lean Change ────────────────────────────────────────────────────── */

/** Up to `max` rows `read` keeps, each id once. */
function readList<T extends { id: string }>(
  raw: unknown,
  max: number,
  read: (row: Loose) => T | null
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of Array.isArray(raw) ? raw : []) {
    if (out.length >= max) break;
    if (!isRecord(row) || !isItemId(row.id) || seen.has(row.id)) continue;
    const item = read(row);
    if (!item) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

function readInsight(row: Loose): LeanChangeInsight | null {
  const text = cleanLine(row.text, ADKAR_ADD_MAX.insight);
  if (!text) return null;
  const on = cleanDay(row.on);
  return { id: row.id as string, text, ...(on ? { on } : {}) };
}

function readOption(row: Loose): LeanChangeOption | null {
  const text = cleanLine(row.text, ADKAR_ADD_MAX.line);
  if (!text) return null;
  const value = cleanScore(row.value);
  const cost = cleanScore(row.cost);
  return {
    id: row.id as string,
    text,
    ...(value !== undefined ? { value } : {}),
    ...(cost !== undefined ? { cost } : {}),
  };
}

function readExperiment(row: Loose, optionIds: ReadonlySet<string>): LeanChangeExperiment | null {
  const text = cleanLine(row.text, ADKAR_ADD_MAX.line);
  if (!text) return null;
  const expect = cleanLine(row.expect, ADKAR_ADD_MAX.line);
  const learned = cleanLine(row.learned, ADKAR_ADD_MAX.note);
  const startedOn = cleanDay(row.startedOn);
  const reviewOn = cleanDay(row.reviewOn);
  // An option deleted since: the experiment stays, without the link.
  const optionId = isItemId(row.optionId) && optionIds.has(row.optionId) ? row.optionId : undefined;
  return {
    id: row.id as string,
    text,
    ...(optionId ? { optionId } : {}),
    ...(expect ? { expect } : {}),
    // An unknown stage reads as the first: it hasn't started.
    stage: isOneOf(LEAN_CHANGE_STAGES, row.stage) ? row.stage : "prepare",
    ...(startedOn ? { startedOn } : {}),
    ...(reviewOn ? { reviewOn } : {}),
    ...(learned ? { learned } : {}),
    ...(isOneOf(LEAN_CHANGE_DECISIONS, row.decision) ? { decision: row.decision } : {}),
  };
}

/** An initiative's Lean Change lists, within their caps; undefined when all three are empty. */
export function readLeanChange(raw: unknown): AdkarLeanChange | undefined {
  if (!isRecord(raw)) return undefined;
  const insights = readList(raw.insights, ADKAR_ADD_MAX.insights, readInsight);
  const options = readList(raw.options, ADKAR_ADD_MAX.options, readOption);
  const optionIds = new Set(options.map((o) => o.id));
  const experiments = readList(raw.experiments, ADKAR_ADD_MAX.experiments, (row) =>
    readExperiment(row, optionIds)
  );
  if (insights.length + options.length + experiments.length === 0) return undefined;
  return { insights, options, experiments };
}

/* ── The change curve ───────────────────────────────────────────────── */

/** A room's counts: seven whole numbers from 0, one per stage; else undefined. */
function readCounts(v: unknown): number[] | undefined {
  if (!Array.isArray(v) || v.length !== CHANGE_CURVE_STAGES.length) return undefined;
  return v.every((n) => typeof n === "number" && Number.isInteger(n) && n >= 0)
    ? (v as number[])
    : undefined;
}

/**
 * A group's change curve: readings with a known stage on a real day, oldest
 * first (a reading's order among the same day is kept), the latest
 * ADKAR_ADD_MAX.curve; undefined when none.
 */
export function readCurve(raw: unknown): ChangeCurveReading[] | undefined {
  const seen = new Set<string>();
  const rows: ChangeCurveReading[] = [];
  for (const row of Array.isArray(raw) ? raw : []) {
    if (!isRecord(row) || !isItemId(row.id) || seen.has(row.id)) continue;
    if (!isOneOf(CHANGE_CURVE_STAGES, row.stage)) continue;
    const on = cleanDay(row.on);
    if (!on) continue;
    const counts = readCounts(row.counts);
    const answers =
      typeof row.answers === "number" && Number.isInteger(row.answers) && row.answers >= 0
        ? row.answers
        : undefined;
    seen.add(row.id);
    rows.push({
      id: row.id,
      stage: row.stage as ChangeCurveStage,
      on,
      source: row.source === "room" ? "room" : "typed",
      ...(counts ? { counts } : {}),
      ...(answers !== undefined ? { answers } : {}),
    });
  }
  // A stable sort: same-day readings keep the order they were added in.
  const sorted = rows
    .map((r, k) => ({ r, k }))
    .sort((a, b) => (a.r.on < b.r.on ? -1 : a.r.on > b.r.on ? 1 : a.k - b.k))
    .map((x) => x.r);
  const kept = sorted.slice(-ADKAR_ADD_MAX.curve);
  return kept.length > 0 ? kept : undefined;
}

/* ── Days in words ──────────────────────────────────────────────────── */

/** "12 Nov 2026" for a day, British style; "" for anything else. */
export function dayText(day: string | undefined): string {
  if (!day || !isIsoDate(day)) return "";
  return new Date(`${day.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
