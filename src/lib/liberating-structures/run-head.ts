/**
 * A workshop run's head: what the runs list shows of a stored run (its
 * title, structure, date and status), read without its sections. The full
 * reader, `readWorkshopRun` (./runs), builds on this one, so the list and an
 * open run always agree on these fields; this module stays small, so the
 * page's first load carries neither the capture formats nor the sectioned
 * kit.
 *
 * A row is skipped when it has no id or its structure keeps no run (an
 * unknown or retired structure id). Pure and server-safe.
 */

import {
  TOOL_TEXT_MAX,
  WORKSHOP_RUN_STATUSES,
  type WorkshopRunStatus,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { lsStructure } from "./catalog";

export interface WorkshopRunHead {
  id: string;
  structureId: string;
  title: string;
  /** A day, YYYY-MM-DD. */
  date?: string;
  status: WorkshopRunStatus;
  doneAt?: string;
  createdAt: string;
  updatedAt: string;
}

/** A stamp a row is missing gets this, so it sorts last. */
export const NO_STAMP = "1970-01-01T00:00:00.000Z";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** One line, trimmed: line breaks and runs of spaces become one space. */
export const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Whether `d` is a real calendar day written YYYY-MM-DD. */
export function isRunDay(d: unknown): d is string {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
}

const stamp = (v: unknown, fallback: string): string =>
  typeof v === "string" && v.trim() && !Number.isNaN(Date.parse(v)) ? v : fallback;

/** A stored run's head, or null when the row can't be one. */
export function readRunHead(raw: unknown): WorkshopRunHead | null {
  if (!isRecord(raw)) return null;
  const { id, structureId } = raw;
  if (typeof id !== "string" || !id || id.length > 64) return null;
  const structure = typeof structureId === "string" ? lsStructure(structureId) : undefined;
  if (!structure || structure.capture !== true) return null;
  const title =
    typeof raw.title === "string" ? cutText(oneLine(raw.title), TOOL_TEXT_MAX.short) : "";
  const status: WorkshopRunStatus = (WORKSHOP_RUN_STATUSES as readonly unknown[]).includes(
    raw.status
  )
    ? (raw.status as WorkshopRunStatus)
    : "open";
  const updatedAt = stamp(raw.updatedAt, stamp(raw.createdAt, NO_STAMP));
  const createdAt = stamp(raw.createdAt, updatedAt);
  return {
    id,
    structureId: structure.id,
    // A run always has a title: a blank one reads as its structure's name.
    title: title || structure.name,
    ...(isRunDay(raw.date) ? { date: raw.date } : {}),
    status,
    ...(status === "done" ? { doneAt: stamp(raw.doneAt, updatedAt) } : {}),
    createdAt,
    updatedAt,
  };
}

/** Newest started first; the same start sorts by id, so the order never flickers. */
export function newestFirst(
  a: { createdAt: string; id: string },
  b: { createdAt: string; id: string }
): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The stored runs' heads, newest first, each id once (the first row with it). */
export function readRunHeads(raw: unknown): WorkshopRunHead[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: WorkshopRunHead[] = [];
  for (const row of raw) {
    const head = readRunHead(row);
    if (!head || seen.has(head.id)) continue;
    seen.add(head.id);
    out.push(head);
  }
  return out.sort(newestFirst);
}
