/**
 * Open Space (tools plan, phase 3, P3.8b): a big group sets its own agenda.
 * People propose sessions (typed on the page, or posted on a live board
 * from their phones), say how many are going, and the host places each
 * session in a space and a time slot. The agenda is a view on the cell
 * board (lib/boards): the spaces are its columns, the slots its rows, and
 * each cell holds one session (every space lane has `max: 1`).
 *
 * A session is a board card: `text` the title, `note` the detail, `owner`
 * the convener, `col` the space and `row` the slot (both null: not placed
 * yet), plus `interest` (how many are going), its notes and its actions.
 *
 * This module reads, checks and changes events. Every reader (the page,
 * Amr's verbs, the next steps) goes through `readOpenSpaceEvent(s)`, which
 * repairs an old or malformed row rather than dropping it.
 *
 * Pure and server-safe: no zod, no React, no "use client" import.
 */

import { nanoid } from "nanoid";
import {
  BOARD_LANE_ID_RE,
  ENTITY_ROW_MAX_BYTES,
  HANDOFF_ROUTE_IDS,
  OPEN_SPACE_NOTE_MAX,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type HandoffLink,
  type HandoffRouteId,
  type OpenSpaceAction,
  type OpenSpaceEvent,
  type OpenSpaceSession,
  type OpenSpaceSlot,
  type OpenSpaceSpace,
  type OpenSpaceStatus,
} from "@/lib/stores/workspace-types";
import {
  TRAY_CELL,
  cardCell,
  cardsIn,
  cellKey,
  cellName,
  cleanBoardCards,
  moveCard,
  removeCards,
  type BoardCell,
  type BoardLayout,
} from "@/lib/boards/model";
import { lineFromPost } from "@/lib/realtime/wall-room/collect";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { unitAfter } from "@/lib/utils/unit-after";

export type { OpenSpaceAction, OpenSpaceEvent, OpenSpaceSession, OpenSpaceSlot, OpenSpaceSpace };

/** The tool's id, as hand-offs and history name it. */
export const OPEN_SPACE_TOOL_ID = "open-space";

/** The caps the page, the CRUD and Amr's verbs share. */
export const OPEN_SPACE_MAX = {
  title: TOOL_TEXT_MAX.short,
  theme: TOOL_TEXT_MAX.short,
  spaceName: 40,
  slotLabel: 40,
  seats: 999,
  minutesMin: 15,
  minutesMax: 240,
  going: 999,
  detail: OPEN_SPACE_NOTE_MAX,
  note: OPEN_SPACE_NOTE_MAX,
  action: TOOL_TEXT_MAX.short,
  owner: TOOL_TEXT_MAX.short,
  proceedings: TOOL_TEXT_MAX.text,
  spaces: TOOL_LIST_MAX.openSpaceSpaces,
  slots: TOOL_LIST_MAX.openSpaceSlots,
  sessions: TOOL_LIST_MAX.openSpaceSessions,
  notes: TOOL_LIST_MAX.openSpaceNotes,
  actions: TOOL_LIST_MAX.openSpaceActions,
} as const;

/** What a write that would pass the row's size says. */
export const OPEN_SPACE_TOO_BIG =
  "This open space is too big to save. Shorten or remove some lines. Nothing was saved.";

/** Where sessions wait until they're placed. */
export const TRAY_LABEL = "Not placed yet";

/** The principles card, in our own words (P3.8 Wording 9). */
export const OPEN_SPACE_PRINCIPLES: readonly string[] = [
  "Start with whoever turns up: they're the ones who care.",
  "Let the session go where the people in it take it.",
  "Begin when the group is ready, not when the clock says.",
  "Finish when it's done, even with time left.",
  "If you're not learning or adding anything, go where you can: people call this the law of two feet.",
];

/** The method's credit (Decision D5). */
export const OPEN_SPACE_CREDIT = "Open Space Technology was developed by Harrison Owen.";

/** The kind of wall Amr's room_status reports for the live board. */
export const OPEN_SPACE_ROOM_KIND = "open-space";

const EPOCH = "1970-01-01T00:00:00.000Z";

/* ── Small helpers ───────────────────────────────────────────────── */

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** One line, trimmed: line breaks and runs of spaces become one space. */
export const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** A line's text for comparing: case and spaces ignored (lib/sectioned's `lineKey`, copied). */
export const lineKey = (text: string): string => oneLine(text).toLowerCase();

/** One line cut to `max`, never splitting a character. */
export const cutLine = (text: string, max: number): string => cutText(oneLine(text), max).trimEnd();

const isWhole = (n: unknown, min: number, max: number): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day, YYYY-MM-DD. */
export function isDay(v: unknown): v is string {
  if (typeof v !== "string" || !DAY_RE.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/**
 * A day or a time in the British style, "27 Nov 2026": a day as it is, a
 * time as its local day. "" for nothing readable.
 */
export function dayLabel(value: string | undefined): string {
  if (!value) return "";
  const day = DAY_RE.test(value);
  const d = new Date(day ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(day ? { timeZone: "UTC" } : {}),
  });
}

/** A time of day, "HH:MM" (00:00 to 23:59). */
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Minutes after midnight of "HH:MM". */
export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** "HH:MM" of minutes after midnight (wrapping past midnight). */
export function clockOf(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** A title in curly quotes, cut so a sentence stays readable. */
export const quoted = (text: string, max = 60): string => {
  const t = oneLine(text) || "Untitled session";
  return `“${t.length > max ? `${cutText(t, max - 1).trimEnd()}…` : t}”`;
};

/** "“A”", "“A” and “B”", "“A”, “B” and “C”". */
export function quotedList(titles: readonly string[]): string {
  const q = titles.map((t) => quoted(t));
  if (q.length <= 1) return q.join("");
  return `${q.slice(0, -1).join(", ")} and ${q[q.length - 1]}`;
}

/** "1 session", "3 sessions". */
export const sessionsText = (n: number): string => `${n} ${unitAfter(n, "sessions")}`;

/** New ids. Sessions and actions are random; spaces and slots are lane ids (`space-1`). */
export const newOpenSpaceEventId = (): string => `ospace_${nanoid(8)}`;
export const newSessionId = (): string => `oss_${nanoid(8)}`;
export const newActionId = (): string => `osa_${nanoid(8)}`;

/** The first `${prefix}-n` (n from 1) no lane in `taken` has. */
export function nextLaneId(prefix: "space" | "slot", taken: ReadonlySet<string>): string {
  for (let n = 1; ; n += 1) {
    const id = `${prefix}-${n}`;
    if (!taken.has(id)) return id;
  }
}

/** Whether the row stays under the database's limit. */
export function fitsRow(event: OpenSpaceEvent): boolean {
  return jsonBytes(event) <= ENTITY_ROW_MAX_BYTES;
}

/* ── The agenda's board ───────────────────────────────────────────── */

/** Whether sessions can be placed: the event has a space and a slot. */
export const agendaReady = (e: Pick<OpenSpaceEvent, "spaces" | "slots">): boolean =>
  e.spaces.length > 0 && e.slots.length > 0;

/**
 * The agenda as a cell board: the spaces as columns (one session a cell),
 * the slots as rows, and a tray for the sessions not placed yet. An event
 * without a space or a slot has no cells: every session is in the tray.
 */
export function layoutOf(e: Pick<OpenSpaceEvent, "spaces" | "slots">): BoardLayout {
  const ready = agendaReady(e);
  return {
    id: "agenda",
    name: "Agenda",
    columns: ready ? e.spaces.map((s) => ({ id: s.id, label: s.name, max: 1 })) : [],
    rows: ready ? e.slots.map((s) => ({ id: s.id, label: s.label })) : [],
    tray: { label: TRAY_LABEL },
    cardMax: OPEN_SPACE_MAX.sessions,
  };
}

/** Where a session is on the agenda (the tray: `col` null). */
export const sessionCell = (e: OpenSpaceEvent, s: OpenSpaceSession): BoardCell =>
  cardCell(s, layoutOf(e));

/** Whether a session has a space and a slot. */
export const isPlaced = (e: OpenSpaceEvent, s: OpenSpaceSession): boolean =>
  sessionCell(e, s).col !== null;

/** How many are going (0 when nobody counted). */
export const goingOf = (s: OpenSpaceSession): number => s.interest ?? 0;

/** The space a session is in, or undefined. */
export const spaceOf = (e: OpenSpaceEvent, s: OpenSpaceSession): OpenSpaceSpace | undefined => {
  const cell = sessionCell(e, s);
  return cell.col === null ? undefined : e.spaces.find((x) => x.id === cell.col);
};

/** The slot a session is in, or undefined. */
export const slotOf = (e: OpenSpaceEvent, s: OpenSpaceSession): OpenSpaceSlot | undefined => {
  const cell = sessionCell(e, s);
  return cell.col === null ? undefined : e.slots.find((x) => x.id === cell.row);
};

/** Where a session is, for people: "Garden, 10:00", or "Not placed yet". */
export const placeName = (e: OpenSpaceEvent, s: OpenSpaceSession): string =>
  cellName(layoutOf(e), sessionCell(e, s));

/** The sessions not placed yet, in the tray's order. */
export const unplacedSessions = (e: OpenSpaceEvent): OpenSpaceSession[] =>
  e.sessions.filter((s) => !isPlaced(e, s));

/** A slot's times, when it has a start: "10:00–10:45", or "10:00". */
export function slotTimes(slot: OpenSpaceSlot): string | null {
  if (!slot.start) return null;
  return slot.minutes
    ? `${slot.start}–${clockOf(minutesOf(slot.start) + slot.minutes)}`
    : slot.start;
}

/* ── Reading rows ─────────────────────────────────────────────────── */

const ROUTES: ReadonlySet<string> = new Set(HANDOFF_ROUTE_IDS);

/** Valid hand-off links only, one per route (the last one wins); undefined when none is left. */
export function cleanLinks(raw: unknown): HandoffLink[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const byRoute = new Map<string, HandoffLink>();
  for (const l of raw) {
    if (!isRecord(l)) continue;
    const { route, targetId, at } = l;
    if (typeof route !== "string" || !ROUTES.has(route)) continue;
    if (typeof targetId !== "string" || !targetId || typeof at !== "string" || !at) continue;
    byRoute.delete(route);
    byRoute.set(route, { route: route as HandoffRouteId, targetId, at });
  }
  return byRoute.size > 0 ? Array.from(byRoute.values()) : undefined;
}

function readSpaces(raw: unknown): OpenSpaceSpace[] {
  if (!Array.isArray(raw)) return [];
  const out: OpenSpaceSpace[] = [];
  const seen = new Set<string>();
  for (const s of raw) {
    if (out.length >= OPEN_SPACE_MAX.spaces) break;
    if (!isRecord(s)) continue;
    const { id, name, seats } = s;
    if (typeof id !== "string" || !BOARD_LANE_ID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    // A space without a name keeps its id as its name, so its sessions stay placed.
    const space: OpenSpaceSpace = {
      id,
      name: (typeof name === "string" && cutLine(name, OPEN_SPACE_MAX.spaceName)) || id,
    };
    if (isWhole(seats, 1, OPEN_SPACE_MAX.seats)) space.seats = seats;
    out.push(space);
  }
  return out;
}

function readSlots(raw: unknown): OpenSpaceSlot[] {
  if (!Array.isArray(raw)) return [];
  const out: OpenSpaceSlot[] = [];
  const seen = new Set<string>();
  for (const s of raw) {
    if (out.length >= OPEN_SPACE_MAX.slots) break;
    if (!isRecord(s)) continue;
    const { id, label, start, minutes } = s;
    if (typeof id !== "string" || !BOARD_LANE_ID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    const startOk = typeof start === "string" && TIME_RE.test(start) ? start : undefined;
    const slot: OpenSpaceSlot = {
      id,
      label:
        (typeof label === "string" && cutLine(label, OPEN_SPACE_MAX.slotLabel)) || startOk || id,
    };
    if (startOk) slot.start = startOk;
    if (isWhole(minutes, OPEN_SPACE_MAX.minutesMin, OPEN_SPACE_MAX.minutesMax)) {
      slot.minutes = minutes;
    }
    out.push(slot);
  }
  return out;
}

function readActions(raw: unknown): OpenSpaceAction[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: OpenSpaceAction[] = [];
  const seen = new Set<string>();
  for (const a of raw) {
    if (out.length >= OPEN_SPACE_MAX.actions) break;
    if (!isRecord(a)) continue;
    const { id, text, owner, sentTo } = a;
    if (typeof id !== "string" || !id || id.length > 64 || seen.has(id)) continue;
    const t = typeof text === "string" ? cutLine(text, OPEN_SPACE_MAX.action) : "";
    if (!t) continue;
    seen.add(id);
    const action: OpenSpaceAction = { id, text: t };
    const o = typeof owner === "string" ? cutLine(owner, OPEN_SPACE_MAX.owner) : "";
    if (o) action.owner = o;
    const links = cleanLinks(sentTo);
    if (links) action.sentTo = links;
    out.push(action);
  }
  return out.length > 0 ? out : undefined;
}

function readNotes(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw
    .filter((n): n is string => typeof n === "string" && n.trim() !== "")
    .map((n) => cutText(n.trim(), OPEN_SPACE_MAX.note).trimEnd())
    .slice(0, OPEN_SPACE_MAX.notes);
  return out.length > 0 ? out : undefined;
}

/** A board card read as a session: its own fields checked, every other one as the board left it. */
function readSession(card: OpenSpaceSession): OpenSpaceSession {
  const { interest, notes, actions, ...rest } = card as OpenSpaceSession & Record<string, unknown>;
  const out: OpenSpaceSession = { ...rest };
  if (typeof interest === "number" && Number.isFinite(interest)) {
    out.interest = Math.min(OPEN_SPACE_MAX.going, Math.max(0, Math.round(interest)));
  }
  const n = readNotes(notes);
  if (n) out.notes = n;
  const a = readActions(actions);
  if (a) out.actions = a;
  return out;
}

/** Sessions read against the event's spaces and slots (unknown ones go to the tray). */
export function readSessions(
  raw: unknown,
  e: Pick<OpenSpaceEvent, "spaces" | "slots">
): OpenSpaceSession[] {
  return cleanBoardCards<OpenSpaceSession>(raw, layoutOf(e), {
    max: OPEN_SPACE_MAX.sessions,
    textMax: OPEN_SPACE_MAX.title,
    noteMax: OPEN_SPACE_MAX.detail,
  }).map(readSession);
}

/**
 * A stored or received event, repaired: spaces and slots with lane ids,
 * unique and capped (a nameless one is named by its id); sessions through
 * the board's reader (an unknown space or slot sends a session to the tray,
 * ids are de-duplicated, orders made dense), then each session's Going (a
 * whole number 0–999), notes (6 of 280) and actions (5, unique ids, each
 * `sentTo` cleaned); the status open unless closed. Null when it has no id.
 */
export function readOpenSpaceEvent(raw: unknown): OpenSpaceEvent | null {
  if (!isRecord(raw)) return null;
  const { id } = raw;
  if (typeof id !== "string" || !id) return null;
  const spaces = readSpaces(raw.spaces);
  const slots = readSlots(raw.slots);
  const status: OpenSpaceStatus = raw.status === "closed" ? "closed" : "open";
  const str = (v: unknown) => (typeof v === "string" && v ? v : "");
  const createdAt = str(raw.createdAt) || str(raw.updatedAt) || EPOCH;
  const event: OpenSpaceEvent = {
    id,
    title:
      (typeof raw.title === "string" && cutLine(raw.title, OPEN_SPACE_MAX.title)) ||
      "Untitled open space",
    theme: typeof raw.theme === "string" ? cutLine(raw.theme, OPEN_SPACE_MAX.theme) : "",
    spaces,
    slots,
    sessions: readSessions(raw.sessions, { spaces, slots }),
    status,
    createdAt,
    updatedAt: str(raw.updatedAt) || createdAt,
  };
  if (isDay(raw.date)) event.date = raw.date;
  if (typeof raw.proceedings === "string" && raw.proceedings.trim()) {
    event.proceedings = cutText(raw.proceedings.trim(), OPEN_SPACE_MAX.proceedings).trimEnd();
  }
  if (status === "closed" && str(raw.closedAt)) event.closedAt = str(raw.closedAt);
  return event;
}

/** Every readable event, each id once (the first wins), newest first. */
export function readOpenSpaceEvents(raw: unknown): OpenSpaceEvent[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: OpenSpaceEvent[] = [];
  for (const r of raw) {
    const e = readOpenSpaceEvent(r);
    if (!e || seen.has(e.id)) continue;
    seen.add(e.id);
    out.push(e);
  }
  return out.sort((a, b) =>
    a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : a.createdAt < b.createdAt ? 1 : -1
  );
}

/** The events the team made: no example. */
export const realEvents = (events: readonly OpenSpaceEvent[]): OpenSpaceEvent[] =>
  events.filter((e) => !isExampleId(e.id));

/* ── Making events ────────────────────────────────────────────────── */

/** The four spaces a new event starts with. */
export const DEFAULT_SPACE_NAMES: readonly string[] = ["Space A", "Space B", "Space C", "Space D"];

/** The three slots a new event starts with. */
export const DEFAULT_SLOTS: readonly { label: string; start: string; minutes: number }[] = [
  { label: "10:00", start: "10:00", minutes: 45 },
  { label: "11:00", start: "11:00", minutes: 45 },
  { label: "13:30", start: "13:30", minutes: 45 },
];

/** Spaces from names (and seats), each with a new lane id; blanks and repeats left out, capped. */
export function spacesFrom(list: readonly { name: string; seats?: number }[]): OpenSpaceSpace[] {
  const taken = new Set<string>();
  const names = new Set<string>();
  const out: OpenSpaceSpace[] = [];
  for (const s of list) {
    if (out.length >= OPEN_SPACE_MAX.spaces) break;
    const name = cutLine(s.name, OPEN_SPACE_MAX.spaceName);
    if (!name || names.has(lineKey(name))) continue;
    names.add(lineKey(name));
    const id = nextLaneId("space", taken);
    taken.add(id);
    out.push({
      id,
      name,
      ...(isWhole(s.seats, 1, OPEN_SPACE_MAX.seats) ? { seats: s.seats } : {}),
    });
  }
  return out;
}

/** Slots from labels (a label "HH:MM" is its start too), each with a new lane id; capped. */
export function slotsFrom(
  list: readonly { label: string; start?: string; minutes?: number }[]
): OpenSpaceSlot[] {
  const taken = new Set<string>();
  const labels = new Set<string>();
  const out: OpenSpaceSlot[] = [];
  for (const s of list) {
    if (out.length >= OPEN_SPACE_MAX.slots) break;
    const label = cutLine(s.label, OPEN_SPACE_MAX.slotLabel);
    if (!label || labels.has(lineKey(label))) continue;
    labels.add(lineKey(label));
    const id = nextLaneId("slot", taken);
    taken.add(id);
    const start = s.start && TIME_RE.test(s.start) ? s.start : TIME_RE.test(label) ? label : "";
    out.push({
      id,
      label,
      ...(start ? { start } : {}),
      ...(isWhole(s.minutes, OPEN_SPACE_MAX.minutesMin, OPEN_SPACE_MAX.minutesMax)
        ? { minutes: s.minutes }
        : {}),
    });
  }
  return out;
}

/** A new, open event with no sessions yet. */
export function blankOpenSpace(opts: {
  id: string;
  title: string;
  theme: string;
  date?: string;
  spaces: OpenSpaceSpace[];
  slots: OpenSpaceSlot[];
  now: string;
}): OpenSpaceEvent {
  return {
    id: opts.id,
    title: cutLine(opts.title, OPEN_SPACE_MAX.title),
    theme: cutLine(opts.theme, OPEN_SPACE_MAX.theme),
    ...(isDay(opts.date) ? { date: opts.date } : {}),
    spaces: opts.spaces,
    slots: opts.slots,
    sessions: [],
    status: "open",
    createdAt: opts.now,
    updatedAt: opts.now,
  };
}

/** A session not placed yet, last in the tray. */
export function newSession(
  e: Pick<OpenSpaceEvent, "spaces" | "slots" | "sessions">,
  fields: { id: string; title: string; convener?: string; detail?: string; going?: number }
): OpenSpaceSession {
  const owner = cutLine(fields.convener ?? "", OPEN_SPACE_MAX.owner);
  const note = cutText((fields.detail ?? "").trim(), OPEN_SPACE_MAX.detail).trimEnd();
  const going = fields.going;
  return {
    id: fields.id,
    text: cutLine(fields.title, OPEN_SPACE_MAX.title),
    col: null,
    row: null,
    order: cardsIn(e.sessions, TRAY_CELL).length,
    ...(owner ? { owner } : {}),
    ...(note ? { note } : {}),
    ...(isWhole(going, 0, OPEN_SPACE_MAX.going) ? { interest: going } : {}),
  };
}

/** Whether the event already holds a session with this title (case and spaces ignored). */
export function hasTitle(e: OpenSpaceEvent, title: string, exceptId?: string): boolean {
  const key = lineKey(title);
  return e.sessions.some((s) => s.id !== exceptId && lineKey(s.text) === key);
}

/** The event with its status set: closing stamps `closedAt`, reopening drops it. */
export function withStatus(
  e: OpenSpaceEvent,
  status: OpenSpaceStatus,
  now: string
): OpenSpaceEvent {
  if (status === "open") {
    const { closedAt: _gone, ...rest } = e;
    void _gone;
    return { ...rest, status: "open", updatedAt: now };
  }
  return { ...e, status: "closed", closedAt: now, updatedAt: now };
}

/* ── Checking the agenda ─────────────────────────────────────────── */

export type AgendaProblemKind = "shared" | "convener" | "seats" | "unplaced";

export interface AgendaProblem {
  kind: AgendaProblemKind;
  text: string;
  sessionIds: string[];
}

/**
 * What to look at on the agenda, as plain sentences: two sessions in one
 * cell (from an import or an older row), a convener in two sessions of one
 * slot, more going than a space seats, and sessions not placed yet.
 */
export function agendaProblems(e: OpenSpaceEvent): AgendaProblem[] {
  const layout = layoutOf(e);
  const out: AgendaProblem[] = [];
  const placed = e.sessions.filter((s) => cardCell(s, layout).col !== null);

  const byCell = new Map<string, OpenSpaceSession[]>();
  for (const s of placed) {
    const key = cellKey(cardCell(s, layout));
    byCell.set(key, [...(byCell.get(key) ?? []), s]);
  }
  for (const list of Array.from(byCell.values())) {
    if (list.length < 2) continue;
    out.push({
      kind: "shared",
      text: `${quotedList(list.map((s) => s.text))} share ${cellName(layout, cardCell(list[0], layout))}.`,
      sessionIds: list.map((s) => s.id),
    });
  }

  for (const slot of e.slots) {
    const byConvener = new Map<string, OpenSpaceSession[]>();
    for (const s of placed) {
      if (cardCell(s, layout).row !== slot.id) continue;
      const key = lineKey(s.owner ?? "");
      if (!key) continue;
      byConvener.set(key, [...(byConvener.get(key) ?? []), s]);
    }
    for (const list of Array.from(byConvener.values())) {
      if (list.length < 2) continue;
      out.push({
        kind: "convener",
        text: `${oneLine(list[0].owner ?? "")} convenes ${list.length} sessions at ${slot.label}: ${quotedList(list.map((s) => s.text))}.`,
        sessionIds: list.map((s) => s.id),
      });
    }
  }

  for (const s of placed) {
    const space = spaceOf(e, s);
    if (!space?.seats || goingOf(s) <= space.seats) continue;
    out.push({
      kind: "seats",
      text: `${quoted(s.text)} has ${goingOf(s)} going, and ${space.name} seats ${space.seats}.`,
      sessionIds: [s.id],
    });
  }

  const waiting = e.sessions.filter((s) => cardCell(s, layout).col === null);
  if (waiting.length > 0) {
    out.push({
      kind: "unplaced",
      text: `${sessionsText(waiting.length)} ${waiting.length === 1 ? "isn't" : "aren't"} placed yet.`,
      sessionIds: waiting.map((s) => s.id),
    });
  }
  return out;
}

/* ── Suggesting a layout ─────────────────────────────────────────── */

export interface LayoutPlacement {
  sessionId: string;
  slot: string;
  space: string;
}

export interface LayoutSuggestion {
  /** Each placed session's slot and space ids, in the order they were placed. */
  placements: LayoutPlacement[];
  /** The ids of the sessions with no free cell left. */
  unplaced: string[];
  /** Plain sentences on what didn't fit well. */
  notes: string[];
}

/**
 * A layout for the sessions not placed yet, around the ones the host
 * placed. Pure and deterministic:
 *   1. the unplaced sessions ranked by Going, high first, ties by id;
 *   2. session i prefers slot (i mod S) of the S slots, then the next
 *      slots in order, wrapping, so the most wanted spread one per slot;
 *   3. a slot where its convener already has a session is skipped;
 *   4. in a slot it takes the free space with the fewest seats that still
 *      fit its Going (a space without seats fits anyone, after the ones
 *      with seats); with none that fit, the biggest free one;
 *   5. a session with no free cell left stays unplaced.
 * It writes nothing.
 */
export function suggestLayout(e: OpenSpaceEvent): LayoutSuggestion {
  const layout = layoutOf(e);
  const waiting = e.sessions.filter((s) => cardCell(s, layout).col === null);
  if (!agendaReady(e)) {
    return {
      placements: [],
      unplaced: waiting.map((s) => s.id),
      notes: waiting.length > 0 ? ["Add a space and a time slot in Set up first."] : [],
    };
  }
  const taken = new Set<string>();
  const conveners = new Map<string, Set<string>>();
  const holds = (slot: string, key: string) => {
    const set = conveners.get(slot) ?? new Set<string>();
    set.add(key);
    conveners.set(slot, set);
  };
  for (const s of e.sessions) {
    const cell = cardCell(s, layout);
    if (cell.col === null) continue;
    taken.add(cellKey(cell));
    const key = lineKey(s.owner ?? "");
    if (key && cell.row) holds(cell.row, key);
  }
  const queue = [...waiting].sort((a, b) => goingOf(b) - goingOf(a) || a.id.localeCompare(b.id));
  const placements: LayoutPlacement[] = [];
  const unplaced: string[] = [];
  const notes: string[] = [];
  const S = e.slots.length;
  queue.forEach((s, i) => {
    const key = lineKey(s.owner ?? "");
    const going = goingOf(s);
    for (let k = 0; k < S; k += 1) {
      const slot = e.slots[(i + k) % S];
      if (key && conveners.get(slot.id)?.has(key)) continue;
      const free = e.spaces.filter((sp) => !taken.has(cellKey({ col: sp.id, row: slot.id })));
      if (free.length === 0) continue;
      const fits = free.filter((sp) => sp.seats === undefined || sp.seats >= going);
      let pick: OpenSpaceSpace;
      if (fits.length > 0) {
        pick = fits.reduce((best, sp) =>
          (sp.seats ?? Infinity) < (best.seats ?? Infinity) ? sp : best
        );
      } else {
        pick = free.reduce((best, sp) => ((sp.seats ?? 0) > (best.seats ?? 0) ? sp : best));
        notes.push(
          `${quoted(s.text)} has ${going} going, and the biggest free space at ${slot.label}, ${pick.name}, seats ${pick.seats ?? 0}.`
        );
      }
      taken.add(cellKey({ col: pick.id, row: slot.id }));
      if (key) holds(slot.id, key);
      placements.push({ sessionId: s.id, slot: slot.id, space: pick.id });
      return;
    }
    unplaced.push(s.id);
    notes.push(`${quoted(s.text)} has no free place left.`);
  });
  return { placements, unplaced, notes };
}

/** The sessions with a suggested layout applied (a cell taken since is skipped), and how many it placed. */
export function applyLayout(
  e: OpenSpaceEvent,
  placements: readonly LayoutPlacement[]
): { sessions: OpenSpaceSession[]; placed: number } {
  const layout = layoutOf(e);
  let sessions = e.sessions;
  let placed = 0;
  for (const p of placements) {
    const moved = moveCard(sessions, p.sessionId, { col: p.space, row: p.slot }, layout);
    if (moved.refused || moved.cards === sessions) continue;
    sessions = moved.cards;
    placed += 1;
  }
  return { sessions, placed };
}

/* ── Changing sessions ───────────────────────────────────────────── */

/**
 * `fromId` merged into `intoId`: the higher Going stays, "(also: …)" with
 * the merged title joins the detail (cut to its cap), and the merged one's
 * notes and actions follow while they fit. Null when either is missing.
 */
export function mergeSessions(
  e: OpenSpaceEvent,
  intoId: string,
  fromId: string
): OpenSpaceSession[] | null {
  const into = e.sessions.find((s) => s.id === intoId);
  const from = e.sessions.find((s) => s.id === fromId);
  if (!into || !from || into === from) return null;
  const going = Math.max(goingOf(into), goingOf(from));
  const also = `(also: ${oneLine(from.text) || "Untitled session"})`;
  const note = cutText(
    [into.note?.trim(), also].filter(Boolean).join(" "),
    OPEN_SPACE_MAX.detail
  ).trimEnd();
  const notes = [...(into.notes ?? []), ...(from.notes ?? [])].slice(0, OPEN_SPACE_MAX.notes);
  const ids = new Set<string>();
  const actions: OpenSpaceAction[] = [];
  for (const a of [...(into.actions ?? []), ...(from.actions ?? [])]) {
    if (ids.has(a.id) || actions.length >= OPEN_SPACE_MAX.actions) continue;
    ids.add(a.id);
    actions.push(a);
  }
  const merged: OpenSpaceSession = {
    ...into,
    note,
    ...(going > 0 || into.interest !== undefined || from.interest !== undefined
      ? { interest: going }
      : {}),
  };
  if (notes.length > 0) merged.notes = notes;
  if (actions.length > 0) merged.actions = actions;
  return removeCards(
    e.sessions.map((s) => (s === into ? merged : s)),
    [fromId],
    layoutOf(e)
  );
}

/** The sessions without `id`, every cell's order made dense. */
export const withoutSession = (e: OpenSpaceEvent, id: string): OpenSpaceSession[] =>
  removeCards(e.sessions, [id], layoutOf(e));

/** One session changed by `fn` (the same array when it isn't there). */
export function withSession(
  e: OpenSpaceEvent,
  id: string,
  fn: (s: OpenSpaceSession) => OpenSpaceSession
): OpenSpaceSession[] {
  return e.sessions.map((s) => (s.id === id ? fn(s) : s));
}

/* ── The live board ──────────────────────────────────────────────── */

/** What phones see as the board's prompt (P3.8 Wording 5): at most 277 characters. */
export function boardPrompt(theme: string): string {
  const t = cutLine(theme, OPEN_SPACE_MAX.theme) || "this event";
  return `Propose a session on “${t}”: one title per post. Upvote the ones you would go to.`;
}

/** Going for a session from a post: its upvotes plus the proposer (who can't upvote their own). */
export const goingFromVotes = (votes: number): number =>
  Math.min(OPEN_SPACE_MAX.going, Math.max(0, Math.trunc(Number.isFinite(votes) ? votes : 0)) + 1);

/** A post as the board shares it (a live post has an id; a saved round's doesn't). */
export interface BoardPost {
  id?: string;
  text: string;
  votes: number;
  merged: readonly string[];
}

/** A post's session title: its text as one line, cut to the title's cap. */
export const titleFromPost = (p: Pick<BoardPost, "text">): string =>
  lineFromPost({ text: p.text, merged: [] }, OPEN_SPACE_MAX.title);

/** The merged duplicates as a session's detail. */
const alsoProposed = (merged: readonly string[]): string | undefined =>
  merged.length > 0
    ? cutLine(`Also proposed: ${merged.map(oneLine).join("; ")}`, OPEN_SPACE_MAX.detail)
    : undefined;

/**
 * Posts not on the agenda yet as new sessions, in the posts' order: each
 * post whose title the event doesn't hold yet (case and spaces ignored)
 * becomes a session in the tray, Going its upvotes + 1, the merged
 * duplicates in its detail, while the event has room. `added` pairs each
 * new session with its post (a live post's id), `left` counts the posts
 * that didn't fit.
 */
export function sessionsFromPosts(
  e: OpenSpaceEvent,
  posts: readonly BoardPost[],
  makeId: () => string = newSessionId
): {
  sessions: OpenSpaceSession[];
  added: { sessionId: string; postId?: string }[];
  left: number;
} {
  const keys = new Set(e.sessions.map((s) => lineKey(s.text)));
  let room = OPEN_SPACE_MAX.sessions - e.sessions.length;
  let order = cardsIn(e.sessions, TRAY_CELL).length;
  const fresh: OpenSpaceSession[] = [];
  const added: { sessionId: string; postId?: string }[] = [];
  let left = 0;
  for (const p of posts) {
    const text = titleFromPost(p);
    const key = lineKey(text);
    if (!text || keys.has(key)) continue;
    keys.add(key);
    if (room <= 0) {
      left += 1;
      continue;
    }
    const id = makeId();
    const note = alsoProposed(p.merged);
    fresh.push({
      id,
      text,
      col: null,
      row: null,
      order,
      interest: goingFromVotes(p.votes),
      ...(note ? { note } : {}),
    });
    added.push({ sessionId: id, ...(p.id ? { postId: p.id } : {}) });
    order += 1;
    room -= 1;
  }
  return { sessions: fresh.length > 0 ? [...e.sessions, ...fresh] : e.sessions, added, left };
}

/**
 * Going refreshed from the live board: each session made from a post that
 * is still on the board (`map`: post id → session id) gets that post's
 * upvotes + 1. A post merged away or hidden keeps its session's last Going.
 */
export function goingFromBoard(
  e: OpenSpaceEvent,
  map: ReadonlyMap<string, string>,
  posts: readonly { id: string; votes: number }[]
): { sessions: OpenSpaceSession[]; changed: number } {
  const going = new Map<string, number>();
  for (const p of posts) {
    const sessionId = map.get(p.id);
    if (sessionId) going.set(sessionId, goingFromVotes(p.votes));
  }
  let changed = 0;
  const sessions = e.sessions.map((s) => {
    const next = going.get(s.id);
    if (next === undefined || next === s.interest) return s;
    changed += 1;
    return { ...s, interest: next };
  });
  return { sessions: changed > 0 ? sessions : e.sessions, changed };
}

/**
 * A saved round on the agenda, matched by text (a saved round carries no
 * post ids): a post whose title a session holds refreshes that session's
 * Going; any other becomes a new session, while the event has room.
 */
export function sessionsFromRound(
  e: OpenSpaceEvent,
  posts: readonly BoardPost[],
  makeId: () => string = newSessionId
): { sessions: OpenSpaceSession[]; added: string[]; updated: number; left: number } {
  const byKey = new Map(e.sessions.map((s) => [lineKey(s.text), s.id] as const));
  const going = new Map<string, number>();
  for (const p of posts) {
    const id = byKey.get(lineKey(titleFromPost(p)));
    if (id && !going.has(id)) going.set(id, goingFromVotes(p.votes));
  }
  let updated = 0;
  const refreshed = e.sessions.map((s) => {
    const next = going.get(s.id);
    if (next === undefined || next === s.interest) return s;
    updated += 1;
    return { ...s, interest: next };
  });
  const base = updated > 0 ? { ...e, sessions: refreshed } : e;
  const { sessions, added, left } = sessionsFromPosts(base, posts, makeId);
  return { sessions, added: added.map((a) => a.sessionId), updated, left };
}

/* ── Now and next ────────────────────────────────────────────────── */

/**
 * The slot on now and the next one, by the clock (minutes after midnight):
 * a slot runs from its start for its minutes, or until the next slot
 * starts when it has none. Slots without a start are left out.
 */
export function nowAndNext(
  e: Pick<OpenSpaceEvent, "slots">,
  nowMinutes: number
): { now: OpenSpaceSlot | null; next: OpenSpaceSlot | null } {
  const timed = e.slots
    .filter((s): s is OpenSpaceSlot & { start: string } => Boolean(s.start))
    .sort((a, b) => minutesOf(a.start) - minutesOf(b.start));
  let now: OpenSpaceSlot | null = null;
  let next: OpenSpaceSlot | null = null;
  for (let i = 0; i < timed.length; i += 1) {
    const slot = timed[i];
    const start = minutesOf(slot.start);
    const following = timed[i + 1];
    const end = slot.minutes
      ? start + slot.minutes
      : following
        ? minutesOf(following.start)
        : start + 60;
    if (start <= nowMinutes && nowMinutes < end) now = slot;
    if (!next && start > nowMinutes) next = slot;
  }
  return { now, next };
}

/** The sessions placed in a slot, in its spaces' order (each cell's first). */
export function sessionsInSlot(e: OpenSpaceEvent, slotId: string): OpenSpaceSession[] {
  return e.spaces.flatMap((sp) => cardsIn(e.sessions, { col: sp.id, row: slotId }).slice(0, 1));
}

/* ── Proceedings ─────────────────────────────────────────────────── */

/** Every action of the event, with its session. */
export function actionsOf(
  e: OpenSpaceEvent
): { session: OpenSpaceSession; action: OpenSpaceAction }[] {
  return e.sessions.flatMap((session) =>
    (session.actions ?? []).map((action) => ({ session, action }))
  );
}

/** One action changed by `fn`, in its session. */
export function withAction(
  e: OpenSpaceEvent,
  sessionId: string,
  actionId: string,
  fn: (a: OpenSpaceAction) => OpenSpaceAction
): OpenSpaceSession[] {
  return withSession(e, sessionId, (s) => ({
    ...s,
    actions: (s.actions ?? []).map((a) => (a.id === actionId ? fn(a) : a)),
  }));
}

/** How many notes and actions the event's sessions hold. */
export function proceedingsCounts(e: OpenSpaceEvent): { notes: number; actions: number } {
  let notes = 0;
  let actions = 0;
  for (const s of e.sessions) {
    notes += s.notes?.length ?? 0;
    actions += s.actions?.length ?? 0;
  }
  return { notes, actions };
}
