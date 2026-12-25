/**
 * The Management Kit's model: the readers and the CRUDs' rules (from
 * rows.ts, re-exported), and the delegation board's own rules, which the
 * page and Amr's verbs share: a board's form, adding, editing and removing
 * decision areas, agreeing a level (the old one goes into the area's
 * history, twelve at most), the check-again day and when it's overdue, a
 * round's spread and "talk about this first", the size check before a write
 * that grows a board, and what an agreed area sends to the Working
 * Agreement.
 *
 * Writes stamp `updatedAt` with the `now` they're given, as the page does;
 * the store stamps nothing. Pure and server-safe: no store, no React, no
 * "use client" module.
 */

import { nanoid } from "nanoid";
import {
  ENTITY_ROW_MAX_BYTES,
  MANAGEMENT_KIT_MAX,
  TOOL_TEXT_MAX,
  type DelegationArea,
  type DelegationBoard,
  type DelegationLevel,
  type DelegationRound,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { editedOver } from "@/lib/utils/edited-over";
import { isExampleId } from "@/lib/utils/example-id";
import type { Validation } from "@/lib/utils/form";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { levelDef } from "./decks";

export * from "./rows";

/** A board's leader and team when nobody names them. */
export const BOARD_DEFAULTS = { leader: "Manager", team: "Team" } as const;

/** "1 area", "3 areas". */
export const areasText = (n: number) => `${n} ${n === 1 ? "area" : "areas"}`;

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** An area's text as the board compares it: one line, case ignored. */
export const areaKey = (text: string) => oneLine(text).toLowerCase();

export const newBoardId = () => `dlg_${nanoid(8)}`;
export const newAreaId = () => `area_${nanoid(8)}`;

/* ── The board's form ─────────────────────────────────────────────── */

export interface BoardDraft {
  title: string;
  note: string;
  leader: string;
  team: string;
}

export type BoardField = keyof BoardDraft;

/** A board's form, as one plain sentence per field it refuses. */
export function validateBoard(d: BoardDraft): Validation<BoardDraft, BoardField> {
  const v: BoardDraft = {
    title: oneLine(d.title),
    note: d.note.trim(),
    leader: oneLine(d.leader),
    team: oneLine(d.team),
  };
  const errors: Partial<Record<BoardField, string>> = {};
  if (!v.title) errors.title = "Give the board a title.";
  else if (v.title.length > TOOL_TEXT_MAX.short) errors.title = "Keep the title to 200 characters.";
  if (v.note.length > MANAGEMENT_KIT_MAX.boardNote) {
    errors.note = "Keep the note to 1,000 characters.";
  }
  if (!v.leader) errors.leader = "Name the leader's role.";
  else if (v.leader.length > MANAGEMENT_KIT_MAX.party) errors.leader = "Keep it to 60 characters.";
  if (!v.team) errors.team = "Name the team.";
  else if (v.team.length > MANAGEMENT_KIT_MAX.party) errors.team = "Keep it to 60 characters.";
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, values: v };
}

/** A new board from its form's values, with no areas yet. */
export function newBoard(v: BoardDraft, id: string, now: string): DelegationBoard {
  return {
    id,
    title: v.title,
    ...(v.note ? { note: v.note } : {}),
    leader: v.leader || BOARD_DEFAULTS.leader,
    team: v.team || BOARD_DEFAULTS.team,
    areas: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** What the board's form opens on. */
export const boardDraftOf = (b: DelegationBoard): BoardDraft => ({
  title: b.title,
  note: b.note ?? "",
  leader: b.leader || BOARD_DEFAULTS.leader,
  team: b.team || BOARD_DEFAULTS.team,
});

/**
 * The board with its form's values: with `opened`, the board as the form
 * last read it, only those changed in it.
 */
export function withBoardDetails(
  b: DelegationBoard,
  values: BoardDraft,
  now: string,
  opened?: BoardDraft
): DelegationBoard {
  const v = opened ? editedOver(boardDraftOf(b), opened, values) : values;
  const { note: _old, ...rest } = b;
  void _old;
  return {
    ...rest,
    title: v.title,
    ...(v.note ? { note: v.note } : {}),
    leader: v.leader || BOARD_DEFAULTS.leader,
    team: v.team || BOARD_DEFAULTS.team,
    updatedAt: now,
  };
}

/* ── Decision areas ───────────────────────────────────────────────── */

/** "This board is full": 40 areas. */
export const BOARD_FULL = "This board is full.";

/** Why an area's text can't be saved on this board, or null (`except`: the area being edited). */
export function areaTextProblem(b: DelegationBoard, text: string, except?: string): string | null {
  const t = oneLine(text);
  if (!t) return "Name the decision area.";
  if (t.length > TOOL_TEXT_MAX.short) return "Keep it to 200 characters.";
  if (b.areas.some((a) => a.id !== except && areaKey(a.text) === areaKey(t))) {
    return "That decision area is on the board already.";
  }
  return null;
}

export interface AreaInput {
  text: string;
  situation?: string;
}

export interface AddAreasResult {
  board: DelegationBoard;
  added: DelegationArea[];
  /** Areas already on the board (or twice in the input), left out. */
  repeated: number;
  /** Areas that didn't fit the board's 40. */
  full: number;
}

/**
 * The board with these areas appended, in order: blank ones and ones the
 * board (or the list) already has are left out, and so are those past the
 * board's 40. Text is one line, cut to 200; a situation to 500.
 */
export function addAreas(
  b: DelegationBoard,
  items: readonly AreaInput[],
  makeId: () => string,
  now: string
): AddAreasResult {
  const seen = new Set(b.areas.map((a) => areaKey(a.text)));
  const added: DelegationArea[] = [];
  let repeated = 0;
  let full = 0;
  for (const item of items) {
    const text = cutText(oneLine(item.text), TOOL_TEXT_MAX.short).trim();
    if (!text) continue;
    if (seen.has(areaKey(text))) {
      repeated++;
      continue;
    }
    if (b.areas.length + added.length >= MANAGEMENT_KIT_MAX.areas) {
      full++;
      continue;
    }
    seen.add(areaKey(text));
    const situation = cutText(oneLine(item.situation ?? ""), MANAGEMENT_KIT_MAX.situation).trim();
    added.push({ id: makeId(), text, ...(situation ? { situation } : {}) });
  }
  const board = added.length > 0 ? { ...b, areas: [...b.areas, ...added], updatedAt: now } : b;
  return { board, added, repeated, full };
}

/** One area changed by `fn`; the board as it was when the area isn't there. */
function mapArea(
  b: DelegationBoard,
  areaId: string,
  fn: (a: DelegationArea) => DelegationArea,
  now: string
): DelegationBoard {
  let hit = false;
  const areas = b.areas.map((a) => {
    if (a.id !== areaId) return a;
    hit = true;
    return fn(a);
  });
  return hit ? { ...b, areas, updatedAt: now } : b;
}

export interface AreaEdit {
  text: string;
  situation: string;
  note: string;
}

/** What an area's form opens on. */
export const areaEditOf = (a: DelegationArea): AreaEdit => ({
  text: a.text,
  situation: a.situation ?? "",
  note: a.note ?? "",
});

/**
 * The area with its edited text, situation and note (blank ones dropped):
 * with `opened`, only those changed since the form opened on it.
 */
export function withAreaEdit(
  b: DelegationBoard,
  areaId: string,
  edit: AreaEdit,
  now: string,
  opened?: AreaEdit
): DelegationBoard {
  return mapArea(
    b,
    areaId,
    (a) => {
      const e = opened ? editedOver(areaEditOf(a), opened, edit) : edit;
      const { situation: _s, note: _n, ...rest } = a;
      void _s;
      void _n;
      const situation = cutText(oneLine(e.situation), MANAGEMENT_KIT_MAX.situation).trim();
      const note = cutText(e.note.trim(), TOOL_TEXT_MAX.text);
      return {
        ...rest,
        text: cutText(oneLine(e.text), TOOL_TEXT_MAX.short).trim() || a.text,
        ...(situation ? { situation } : {}),
        ...(note ? { note } : {}),
      };
    },
    now
  );
}

/** The board without that area. */
export function withoutArea(b: DelegationBoard, areaId: string, now: string): DelegationBoard {
  return b.areas.some((a) => a.id === areaId)
    ? { ...b, areas: b.areas.filter((a) => a.id !== areaId), updatedAt: now }
    : b;
}

/* ── Agreeing a level ─────────────────────────────────────────────── */

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Whether `v` is a day on the calendar (YYYY-MM-DD). */
export function isCalendarDay(v: unknown): v is string {
  if (typeof v !== "string" || !DAY.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

/** The area's level before it changes, kept in its history (the newest twelve). */
function pushHistory(a: DelegationArea, now: string): DelegationArea["history"] {
  if (a.level === undefined) return a.history;
  return [...(a.history ?? []), { at: a.agreedAt ?? now, level: a.level }].slice(
    -MANAGEMENT_KIT_MAX.areaHistory
  );
}

/**
 * The area agreed at `level` (dated now, the level before it kept in its
 * history), or with its level cleared (null: the level goes into the
 * history, and so does the check-again day). The same level again changes
 * nothing. `reviewBy`: undefined keeps the day, null removes it, a day sets
 * it.
 */
export function withLevel(
  b: DelegationBoard,
  areaId: string,
  level: DelegationLevel | null,
  now: string,
  reviewBy?: string | null
): DelegationBoard {
  return mapArea(
    b,
    areaId,
    (a) => {
      let next: DelegationArea = a;
      if (level === null) {
        if (a.level !== undefined) {
          const { level: _l, agreedAt: _at, reviewBy: _r, history: _h, ...rest } = a;
          void _l;
          void _at;
          void _r;
          void _h;
          const history = pushHistory(a, now);
          next = { ...rest, ...(history && history.length > 0 ? { history } : {}) };
        }
      } else if (level !== a.level) {
        const history = pushHistory(a, now);
        next = {
          ...a,
          level,
          agreedAt: now,
          ...(history && history.length > 0 ? { history } : {}),
        };
      }
      if (reviewBy === undefined || next.level === undefined) return next;
      const { reviewBy: _old, ...rest } = next;
      void _old;
      return reviewBy === null ? rest : { ...rest, reviewBy };
    },
    now
  );
}

/**
 * The board with one area's level, agreed time and history put back as
 * `from` had them, its other fields as they are now (the board as it was
 * when `from`'s area isn't on it). Several quick changes count as one
 * agreement by agreeing each from here, so only `from`'s level goes into
 * the history. Stamps nothing: the agreement that follows does.
 */
export function withLevelFrom(b: DelegationBoard, from: DelegationArea): DelegationBoard {
  if (!b.areas.some((a) => a.id === from.id)) return b;
  return {
    ...b,
    areas: b.areas.map((a) => {
      if (a.id !== from.id) return a;
      const { level: _l, agreedAt: _at, history: _h, ...rest } = a;
      void _l;
      void _at;
      void _h;
      return {
        ...rest,
        ...(from.level !== undefined ? { level: from.level } : {}),
        ...(from.agreedAt ? { agreedAt: from.agreedAt } : {}),
        ...(from.history ? { history: from.history } : {}),
      };
    }),
  };
}

/** `day` plus `months` calendar months (the 31st of a short month falls on its last day). */
export function reviewIn(day: string, months: number): string {
  if (!isCalendarDay(day)) return "";
  const [y, m, d] = day.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0));
  target.setUTCDate(Math.min(d, last.getUTCDate()));
  return target.toISOString().slice(0, 10);
}

/** "16 Nov 2026", from a day (YYYY-MM-DD) or an ISO time (in this browser's day); "" when neither. */
export function dayLabel(value: string | undefined): string {
  if (!value) return "";
  const day = DAY.test(value);
  const d = new Date(day ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(day ? { timeZone: "UTC" } : {}),
  });
}

/** An agreed area whose check-again day has passed (`today` "" while prerendering: never). */
export function isOverdue(a: DelegationArea, today: string): boolean {
  return Boolean(today && a.level !== undefined && a.reviewBy && a.reviewBy < today);
}

/** Areas with an agreed level. */
export const agreedCount = (b: DelegationBoard) => b.areas.filter((a) => a.level).length;

/** Every area on the board has a level (a board with none has nothing agreed). */
export const allAgreed = (b: DelegationBoard) =>
  b.areas.length > 0 && b.areas.every((a) => a.level !== undefined);

/* ── A round's totals ─────────────────────────────────────────────── */

/** The lowest and highest level anyone picked; null when nobody did. */
export function spreadOf(
  counts: readonly number[]
): { low: DelegationLevel; high: DelegationLevel } | null {
  let low = 0;
  let high = 0;
  counts.forEach((n, i) => {
    if (n <= 0 || i > 6) return;
    if (!low) low = i + 1;
    high = i + 1;
  });
  return low ? { low: low as DelegationLevel, high: high as DelegationLevel } : null;
}

/** Picks that span three levels or more: talk about it before agreeing (our own rule). */
export function talkAbout(counts: readonly number[]): boolean {
  const s = spreadOf(counts);
  return s !== null && s.high - s.low >= 2;
}

/**
 * The area's last round spanned three levels or more and the team hasn't
 * settled it since: no level, or a level agreed before that round (an
 * agreement with no date counts as before).
 */
export function stillToTalk(a: DelegationArea): boolean {
  if (!a.lastRound || !talkAbout(a.lastRound.counts)) return false;
  return a.level === undefined || (a.agreedAt ?? "") < a.lastRound.at;
}

/** The areas whose last round says "Talk about this first" and that aren't settled since, the widest spread first. */
export function talkFirst(b: DelegationBoard): DelegationArea[] {
  const width = (a: DelegationArea) => {
    const s = a.lastRound ? spreadOf(a.lastRound.counts) : null;
    return s ? s.high - s.low : -1;
  };
  return b.areas
    .filter(stillToTalk)
    .map((a, i) => ({ a, i, w: width(a) }))
    .sort((x, y) => y.w - x.w || x.i - y.i)
    .map((x) => x.a);
}

/** A round's counts as "1:0 2:1 3:3 4:1 5:0 6:0 7:0" (the Markdown's compact form). */
export const roundCounts = (r: DelegationRound) =>
  r.counts.map((n, i) => `${i + 1}:${n}`).join(" ");

/** The levels someone picked, in words: "1 picked 2, 3 picked 3, 1 picked 4". */
export const roundPicksText = (r: DelegationRound) =>
  r.counts
    .map((n, i) => (n > 0 ? `${n} picked ${i + 1}` : null))
    .filter((t): t is string => t !== null)
    .join(", ");

/* ── Saving and sending ───────────────────────────────────────────── */

/** Said when a write would take a board past the row limit. */
export const BOARD_TOO_BIG =
  "This board is too big to save. Remove some areas or notes. Nothing was saved.";

/** Whether the board fits one stored row. */
export const fitsBoardRow = (b: DelegationBoard) => jsonBytes(b) <= ENTITY_ROW_MAX_BYTES;

/** Why an area can't be sent, shown beside its Send to…. */
export const AREA_NEEDS_LEVEL = "Agree a level first.";
export const EXAMPLE_BOARD_NOT_SENT = "Example boards aren't sent.";

/** Why this area can't go to the Working Agreement, or null when it can. */
export function areaSendProblem(b: DelegationBoard, a: DelegationArea): string | null {
  if (isExampleId(b.id)) return EXAMPLE_BOARD_NOT_SENT;
  if (a.level === undefined) return AREA_NEEDS_LEVEL;
  return null;
}

/** The rule an agreed area proposes: "<area>: <meaning> (level N of 7)"; "" without a level. */
export function areaRuleTitle(a: DelegationArea): string {
  if (a.level === undefined) return "";
  return `${oneLine(a.text)}: ${levelDef(a.level).meaning.replace(/\.$/, "")} (level ${a.level} of 7)`;
}

/**
 * The rule's description: when it was agreed, the check-again day when set,
 * then the area's note. No practice's name: once sent it stays in the
 * team's data.
 */
export function areaRuleDescription(a: DelegationArea): string {
  const on = dayLabel(a.agreedAt);
  const parts = [on ? `Agreed as a delegation level on ${on}.` : "Agreed as a delegation level."];
  if (a.reviewBy) parts.push(`Check again by ${dayLabel(a.reviewBy)}.`);
  const note = a.note?.trim();
  if (note) parts.push(note);
  return parts.join(" ");
}
