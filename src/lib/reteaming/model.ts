/**
 * Reteaming's model: a planned change to who is in which team. Before and
 * after are the people's two placements (`from` and `to`, team names among
 * the change's `teams`), so a move is a person whose `to` differs from
 * their `from` and no separate list of moves is kept.
 *
 * `readReteamings` is the one reader the page, Amr's verbs and the next
 * steps share (synced and imported rows skip the store's import, so every
 * read goes through it). The rest are pure steps the page and the verbs
 * both take, so a change made either way reads the same.
 *
 * Pure and server-safe: no React, zod or store import, no "use client"
 * module. It reads the team map through the base's lib/org modules.
 */

import { nanoid } from "nanoid";
import { movesBetween, type Placement, type TeamMove } from "@/lib/org/moves";
import { teamByName } from "@/lib/org/teams";
import {
  ENTITY_ROW_MAX_BYTES,
  HANDOFF_ROUTE_IDS,
  RETEAMING_MAX,
  RETEAMING_PATTERNS,
  RETEAMING_STATUSES,
  RETEAMING_WHEN,
  TOOL_TEXT_MAX,
  type HandoffLink,
  type OrgTeam,
  type Reteaming,
  type ReteamingCheck,
  type ReteamingPattern,
  type ReteamingPerson,
  type ReteamingStatus,
  type ReteamingWhen,
} from "@/lib/stores/workspace-types";
import type { BoardCard, BoardLayout } from "@/lib/boards/model";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { lineKey, patternOf, suggestedLines, type PatternLine } from "./patterns";

export { lineKey };

/** The tool's id, as the history, the cheer and every send's `sourceRef` name it. */
export const RETEAMING_TOOL = "reteaming";

/** The check-in day is this many days after the change, unless one is set. */
export const CHECK_IN_DAYS = 28;
/** Someone moved in another done change within this many days is warned about. */
export const REPEAT_MOVE_DAYS = 90;
/** A team over this many people after the change is warned about. */
export const TEAM_SIZE_LIMIT = 9;
/** A planned change within this many days counts as getting close. */
export const CLOSE_DAYS = 7;

/** Said when a write would push the row past what the workspace saves. */
export const RETEAMING_TOO_BIG =
  "This change is too big to save. Shorten or remove some lines. Nothing was saved.";
/** Said when a person's team or a line has gone since the page showed it. */
export const RETEAMING_GONE = "This change isn't here any more.";

/**
 * Why nothing goes on the team map while Team Types' example is there: its
 * teams would mix with yours (a real team named like an example one reads
 * as "Payments 2", and the map's cap counts both). The Team Structure
 * Game's Put on the team map says the same.
 */
export const EXAMPLE_ON_MAP = "Team Types' example is on the team map: clear it there first.";

/** Whether any row of the stored team map is an example (raw rows: read before the reader). */
export const mapHasExample = (rows: readonly ({ id?: unknown } | null)[] | null | undefined) =>
  (rows ?? []).some((t) => typeof t?.id === "string" && isExampleId(t.id));

/** The status names, in the order the page offers them. */
export const STATUS_LABELS: Readonly<Record<ReteamingStatus, string>> = {
  idea: "Idea",
  planned: "Planned",
  done: "Done",
  dropped: "Dropped",
};

/** Where a person isn't in any of the change's teams: the board's tray and the export say it. */
export const NOT_IN_TEAMS = "Not in these teams";

/* ── Ids ──────────────────────────────────────────────────────────── */

export const newReteamingId = () => `reteam_${nanoid(8)}`;
export const newPersonId = () => `rp_${nanoid(8)}`;
export const newCheckId = () => `rc_${nanoid(8)}`;

/* ── Small readers ────────────────────────────────────────────────── */

type Row = Record<string, unknown>;

const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);

const isId = (v: unknown): v is string => typeof v === "string" && v !== "" && v.length <= 64;

/** One line: line breaks and runs of spaces become one space, trimmed. */
export const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** Text with something in it, cut to `max` (one line when `single`), else undefined. */
function text(v: unknown, max: number, single = true): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = single ? oneLine(v) : v.trim();
  return t ? cutText(t, max).trimEnd() : undefined;
}

/** A calendar day, YYYY-MM-DD. */
export function isDay(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

/** What's wrong with a day someone typed, or null. A year typed in part ("0202") reads as a day too. */
export function typedDayProblem(day: string): string | null {
  if (!day) return null;
  if (!isDay(day)) return "Pick a day.";
  return day < "2000-01-01" ? "Check the year." : null;
}

/** `day` moved by `n` days (UTC calendar arithmetic, so no clock shift). */
export function addDays(day: string, n: number): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  return new Date(t + n * 86_400_000).toISOString().slice(0, 10);
}

/** Whole days from `a` to `b` (both days). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** "16 Nov 2026" for a day; "" for anything else. */
export function dayLabel(day: string | undefined): string {
  if (!isDay(day)) return "";
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** A team's name for comparing: trimmed, lower case. */
export const teamKey = (name: string | null | undefined) => (name ?? "").trim().toLowerCase();

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "N people", "1 person". */
export const peopleCount = (n: number) => plural(n, "person", "people");

function readLinks(raw: unknown): HandoffLink[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: HandoffLink[] = [];
  for (const l of raw) {
    if (!isRow(l)) continue;
    if (!(HANDOFF_ROUTE_IDS as readonly unknown[]).includes(l.route)) continue;
    if (!isId(l.targetId) || typeof l.at !== "string") continue;
    if (out.some((x) => x.route === l.route)) continue;
    out.push({ route: l.route as HandoffLink["route"], targetId: l.targetId, at: l.at });
  }
  return out.length > 0 ? out : undefined;
}

/* ── The reader ───────────────────────────────────────────────────── */

/** The change's teams: names trimmed and cut, each once ignoring case, at most the cap. */
function readTeams(raw: unknown): string[] {
  const out: string[] = [];
  for (const t of Array.isArray(raw) ? raw : []) {
    if (out.length >= RETEAMING_MAX.teams) break;
    const name = text(t, RETEAMING_MAX.team);
    if (name && !out.some((x) => teamKey(x) === teamKey(name))) out.push(name);
  }
  return out;
}

/**
 * One reteaming as the page shows it, or null when it has no id. A missing
 * title reads "Untitled change"; an unknown pattern or status reads the
 * first; a team, person or line past its cap is dropped; a person whose
 * label is another's (ignoring case) is dropped; a `from` or `to` that
 * isn't one of the teams is dropped (team names are matched ignoring case
 * and take the team's spelling); `appliedAt` is kept only while done.
 */
export function normalizeReteaming(raw: unknown): Reteaming | null {
  if (!isRow(raw) || !isId(raw.id)) return null;
  const teams = readTeams(raw.teams);
  const teamOf = (v: unknown): string | undefined =>
    typeof v === "string" ? teams.find((t) => teamKey(t) === teamKey(v)) : undefined;

  const people: ReteamingPerson[] = [];
  for (const p of Array.isArray(raw.people) ? raw.people : []) {
    if (people.length >= RETEAMING_MAX.people) break;
    if (!isRow(p) || !isId(p.id) || people.some((x) => x.id === p.id)) continue;
    const label = text(p.label, RETEAMING_MAX.label);
    if (!label || people.some((x) => teamKey(x.label) === teamKey(label))) continue;
    const from = teamOf(p.from);
    const to = teamOf(p.to);
    const role = text(p.role, RETEAMING_MAX.role);
    people.push({
      id: p.id,
      label,
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      ...(role ? { role } : {}),
    });
  }

  const checklist: ReteamingCheck[] = [];
  for (const c of Array.isArray(raw.checklist) ? raw.checklist : []) {
    if (checklist.length >= RETEAMING_MAX.checklist) break;
    if (!isRow(c) || !isId(c.id) || checklist.some((x) => x.id === c.id)) continue;
    const line = text(c.text, RETEAMING_MAX.item);
    if (!line) continue;
    const owner = text(c.owner, TOOL_TEXT_MAX.short);
    checklist.push({
      id: c.id,
      text: line,
      when: (RETEAMING_WHEN as readonly unknown[]).includes(c.when)
        ? (c.when as ReteamingWhen)
        : "before",
      ...(c.done === true ? { done: true as const } : {}),
      ...(owner ? { owner } : {}),
      ...(isDay(c.due) ? { due: c.due } : {}),
    });
  }

  const status: ReteamingStatus = (RETEAMING_STATUSES as readonly unknown[]).includes(raw.status)
    ? (raw.status as ReteamingStatus)
    : "idea";
  const why = text(raw.why, RETEAMING_MAX.why, false);
  const notes = text(raw.notes, RETEAMING_MAX.notes, false);
  const sentTo = readLinks(raw.sentTo);
  return {
    id: raw.id,
    title: text(raw.title, RETEAMING_MAX.title) ?? "Untitled change",
    pattern: (RETEAMING_PATTERNS as readonly unknown[]).includes(raw.pattern)
      ? (raw.pattern as ReteamingPattern)
      : RETEAMING_PATTERNS[0],
    status,
    ...(why ? { why } : {}),
    ...(isDay(raw.date) ? { date: raw.date } : {}),
    teams,
    people,
    checklist,
    ...(notes ? { notes } : {}),
    ...(status === "done" && typeof raw.appliedAt === "string" && raw.appliedAt
      ? { appliedAt: raw.appliedAt }
      : {}),
    ...(status === "done" && isRow(raw.dayMoved) && isDay(raw.dayMoved.to)
      ? {
          dayMoved: {
            ...(isDay(raw.dayMoved.from) ? { from: raw.dayMoved.from } : {}),
            to: raw.dayMoved.to,
          },
        }
      : {}),
    ...(isDay(raw.checkInOn) ? { checkInOn: raw.checkInOn } : {}),
    ...(sentTo ? { sentTo } : {}),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
  };
}

/** Every reteaming that reads, each id once, newest change first. */
export function readReteamings(raw: unknown): Reteaming[] {
  const out: Reteaming[] = [];
  for (const row of Array.isArray(raw) ? raw : []) {
    const r = normalizeReteaming(row);
    if (r && !out.some((x) => x.id === r.id)) out.push(r);
  }
  return out
    .map((r, i) => ({ r, i }))
    .sort(
      (a, b) =>
        b.r.updatedAt.localeCompare(a.r.updatedAt) ||
        b.r.createdAt.localeCompare(a.r.createdAt) ||
        a.i - b.i
    )
    .map((x) => x.r);
}

/** Whether the row stays under what the workspace saves. */
export const fitsRow = (r: Reteaming) => jsonBytes(r) <= ENTITY_ROW_MAX_BYTES;

/* ── Moves and sizes ──────────────────────────────────────────────── */

/** Before and after, by each person's label. */
export function placements(r: Reteaming): { before: Placement; after: Placement } {
  const before = new Map<string, string | null>();
  const after = new Map<string, string | null>();
  for (const p of r.people) {
    before.set(p.label, p.from ?? null);
    after.set(p.label, p.to ?? null);
  }
  return { before, after };
}

/** Everyone whose team changes, by label. */
export function movesOf(r: Reteaming): TeamMove[] {
  const { before, after } = placements(r);
  return movesBetween(before, after);
}

/** Whether a person changes team. */
export const moves = (p: ReteamingPerson) => teamKey(p.from) !== teamKey(p.to);

export interface TeamSize {
  team: string;
  before: number;
  after: number;
}

/** Each team's size before and after, counted from the people listed. */
export function teamSizes(r: Reteaming): TeamSize[] {
  return r.teams.map((team) => ({
    team,
    before: r.people.filter((p) => teamKey(p.from) === teamKey(team)).length,
    after: r.people.filter((p) => teamKey(p.to) === teamKey(team)).length,
  }));
}

/** The map's real teams (examples left out). */
export const realTeams = (orgTeams: readonly OrgTeam[]) =>
  orgTeams.filter((t) => !isExampleId(t.id));

/** How many people the map says a team has: its members, else its size. */
const mapSize = (t: OrgTeam) => (t.members?.length ? t.members.length : (t.size ?? 0));

/**
 * A line for each of the change's teams the map says has more people than
 * are listed here as starting in it ("The map says Checkout has 7 people;
 * 3 are listed here.").
 */
export function mapNote(r: Reteaming, orgTeams: readonly OrgTeam[]): string[] {
  const out: string[] = [];
  const map = realTeams(orgTeams);
  for (const size of teamSizes(r)) {
    const team = teamByName(map, size.team);
    if (!team) continue;
    const onMap = mapSize(team);
    if (onMap > size.before) {
      out.push(
        `The map says ${team.name} has ${peopleCount(onMap)}; ${size.before} ${
          size.before === 1 ? "is" : "are"
        } listed here.`
      );
    }
  }
  return out;
}

/** The day to check in on the new teams: the one set, else 28 days after the change's day. */
export function checkInDay(r: Reteaming): string | undefined {
  if (r.checkInOn) return r.checkInOn;
  return r.date ? addDays(r.date, CHECK_IN_DAYS) : undefined;
}

/** Done, and its check-in day has come. */
export function checkInDue(r: Reteaming, today: string): boolean {
  const day = checkInDay(r);
  return r.status === "done" && Boolean(day) && Boolean(today) && (day as string) <= today;
}

/**
 * What to look at before the change goes ahead, one plain sentence each:
 * - a team over TEAM_SIZE_LIMIT people after the change;
 * - a team losing more than half its people;
 * - someone who also moved in another done change within REPEAT_MOVE_DAYS;
 * - a team someone moves into that isn't on the team map (while the map has teams).
 */
export function reteamingWarnings(
  r: Reteaming,
  all: readonly Reteaming[],
  orgTeams: readonly OrgTeam[],
  today: string
): string[] {
  const out: string[] = [];
  for (const size of teamSizes(r)) {
    if (size.after > TEAM_SIZE_LIMIT) {
      out.push(
        `${size.team} would have ${peopleCount(size.after)} after the change. Nine is a common upper limit for one team.`
      );
    }
    const stayed = r.people.filter(
      (p) => teamKey(p.from) === teamKey(size.team) && teamKey(p.to) === teamKey(size.team)
    ).length;
    const lost = size.before - stayed;
    if (size.before > 0 && lost * 2 > size.before) {
      out.push(`${size.team} loses ${lost} of its ${peopleCount(size.before)}.`);
    }
  }
  if (isDay(today)) {
    const recent = all.filter(
      (o) =>
        o.id !== r.id &&
        !isExampleId(o.id) &&
        o.status === "done" &&
        isDay(o.date) &&
        o.date <= today &&
        daysBetween(o.date, today) <= REPEAT_MOVE_DAYS
    );
    for (const p of r.people.filter(moves)) {
      const before = recent.find((o) =>
        o.people.some((q) => teamKey(q.label) === teamKey(p.label) && moves(q))
      );
      if (before) {
        const days = daysBetween(before.date as string, today);
        out.push(
          `${p.label} also moved in “${before.title}” ${
            days === 0 ? "today" : `${plural(days, "day")} ago`
          }.`
        );
      }
    }
  }
  const map = realTeams(orgTeams);
  if (map.length > 0) {
    const into = new Set(r.people.filter(moves).map((p) => teamKey(p.to)));
    for (const team of r.teams) {
      if (into.has(teamKey(team)) && !teamByName(map, team)) {
        out.push(
          `${team} isn't on the team map. It will be added to the map when you apply the change.`
        );
      }
    }
  }
  return out;
}

/* ── The board ────────────────────────────────────────────────────── */

/** A team's lane on the board: its place in `teams`. */
export const laneId = (index: number) => `team-${index + 1}`;

/** A board lane's label: the name cut to 40 characters with "…". */
function laneLabel(name: string): string {
  return name.length > 40 ? `${name.slice(0, 39).trimEnd()}…` : name;
}

/** The people board: the change's teams as columns, and a tray for anyone not in them. */
export function boardLayout(r: Reteaming): BoardLayout {
  return {
    id: "reteaming",
    name: "Who is in which team after the change",
    columns: r.teams.map((name, i) => ({
      id: laneId(i),
      label: laneLabel(name),
      ...(name.length > 40 ? { hint: name } : {}),
    })),
    tray: { label: NOT_IN_TEAMS },
    cardMax: RETEAMING_MAX.people,
  };
}

/** Each person as a card, where they'll be after the change (`to`), in the list's order. */
export function boardCards(r: Reteaming): BoardCard[] {
  const counts = new Map<string, number>();
  return r.people.map((p) => {
    const index = r.teams.findIndex((t) => teamKey(t) === teamKey(p.to));
    const col = index >= 0 ? laneId(index) : null;
    const key = col ?? "";
    const order = counts.get(key) ?? 0;
    counts.set(key, order + 1);
    return { id: p.id, text: p.label, col, order };
  });
}

/** The person's `to` from the card's column (the tray: not in these teams after). */
export function withCardPlaced(r: Reteaming, cards: readonly BoardCard[], id: string): Reteaming {
  const card = cards.find((c) => c.id === id);
  if (!card) return r;
  const index = card.col ? Number(card.col.replace(/^team-/, "")) - 1 : -1;
  const to = index >= 0 ? r.teams[index] : undefined;
  return withPersonTo(r, id, to);
}

/** The person's team after the change set (undefined: not in these teams after). */
export function withPersonTo(r: Reteaming, id: string, to: string | undefined): Reteaming {
  let changed = false;
  const people = r.people.map((p): ReteamingPerson => {
    if (p.id !== id || teamKey(p.to) === teamKey(to)) return p;
    changed = true;
    return {
      id: p.id,
      label: p.label,
      ...(p.from ? { from: p.from } : {}),
      ...(to ? { to } : {}),
      ...(p.role ? { role: p.role } : {}),
    };
  });
  return changed ? { ...r, people } : r;
}

/* ── Teams ────────────────────────────────────────────────────────── */

/** Why `name` can't be one of the change's teams (at `index` when renaming), or null. */
export function teamProblem(r: Reteaming, name: string, index = -1): string | null {
  const n = oneLine(name);
  if (!n) return "Name the team.";
  if (n.length > RETEAMING_MAX.team)
    return `A team's name is ${RETEAMING_MAX.team} characters at most.`;
  if (r.teams.some((t, i) => i !== index && teamKey(t) === teamKey(n))) {
    return `${n} is already one of this change's teams.`;
  }
  if (index < 0 && r.teams.length >= RETEAMING_MAX.teams) {
    return `A change holds ${RETEAMING_MAX.teams} teams at most.`;
  }
  return null;
}

export const withTeamAdded = (r: Reteaming, name: string): Reteaming => ({
  ...r,
  teams: [...r.teams, oneLine(name)],
});

/** The team renamed, and every person's `from` and `to` with it, in one write. */
export function withTeamRenamed(r: Reteaming, index: number, name: string): Reteaming {
  const old = r.teams[index];
  if (old === undefined) return r;
  const next = oneLine(name);
  const rename = (t: string | undefined) => (teamKey(t) === teamKey(old) ? next : t);
  return {
    ...r,
    teams: r.teams.map((t, i) => (i === index ? next : t)),
    people: r.people.map((p) => {
      const from = rename(p.from);
      const to = rename(p.to);
      return { ...p, ...(from ? { from } : {}), ...(to ? { to } : {}) };
    }),
  };
}

/** The team gone, and anyone in it before or after with no team there instead. */
export function withTeamRemoved(r: Reteaming, index: number): Reteaming {
  const old = r.teams[index];
  if (old === undefined) return r;
  return {
    ...r,
    teams: r.teams.filter((_, i) => i !== index),
    people: r.people.map((p) => {
      const { from, to, ...rest } = p;
      return {
        ...rest,
        ...(from && teamKey(from) !== teamKey(old) ? { from } : {}),
        ...(to && teamKey(to) !== teamKey(old) ? { to } : {}),
      };
    }),
  };
}

/* ── People ───────────────────────────────────────────────────────── */

/** A person to add: a label, a team before (none: joining) and a role. */
export interface PersonDraft {
  label: string;
  from?: string;
  role?: string;
}

/**
 * The people added, each starting where they are now (`to` = `from`), at
 * the end of the list; a label already listed (ignoring case) or past the
 * cap is skipped, and a `from` that isn't one of the teams is left out.
 */
export function withPeopleAdded(
  r: Reteaming,
  drafts: readonly PersonDraft[],
  makeId: () => string = newPersonId
): { reteaming: Reteaming; added: string[]; skipped: number } {
  const people = [...r.people];
  const added: string[] = [];
  let skipped = 0;
  for (const d of drafts) {
    const label = text(d.label, RETEAMING_MAX.label);
    if (
      !label ||
      people.length >= RETEAMING_MAX.people ||
      people.some((p) => teamKey(p.label) === teamKey(label))
    ) {
      skipped++;
      continue;
    }
    const from = r.teams.find((t) => teamKey(t) === teamKey(d.from));
    const role = text(d.role, RETEAMING_MAX.role);
    const id = makeId();
    people.push({
      id,
      label,
      ...(from ? { from, to: from } : {}),
      ...(role ? { role } : {}),
    });
    added.push(id);
  }
  return { reteaming: added.length > 0 ? { ...r, people } : r, added, skipped };
}

/**
 * The map's people in the change's teams (each team's members, the team as
 * before and after), once each, named as the change keeps them: the map
 * takes longer names, and those come with `cut`.
 */
export function peopleFromMap(
  r: Reteaming,
  orgTeams: readonly OrgTeam[]
): (PersonDraft & { cut?: true })[] {
  const map = realTeams(orgTeams);
  const out: (PersonDraft & { cut?: true })[] = [];
  const seen = new Set<string>();
  for (const team of r.teams) {
    const onMap = teamByName(map, team);
    for (const m of onMap?.members ?? []) {
      const label = text(m, RETEAMING_MAX.label);
      if (!label || seen.has(teamKey(label))) continue;
      seen.add(teamKey(label));
      out.push({ label, from: team, ...(label.length < oneLine(m).length ? { cut: true } : {}) });
    }
  }
  return out;
}

/* ── The checklist ────────────────────────────────────────────────── */

/**
 * The lines added at the end of the checklist, in order: a line whose text
 * is already there (ignoring case and spacing) is skipped, and so is one
 * past the cap (`skipped` counts those that didn't fit).
 */
export function withChecklistLines(
  r: Reteaming,
  lines: readonly PatternLine[],
  makeId: () => string = newCheckId
): { reteaming: Reteaming; added: string[]; skipped: number } {
  const checklist = [...r.checklist];
  const seen = new Set(checklist.map((c) => lineKey(c.text)));
  const added: string[] = [];
  let skipped = 0;
  for (const line of lines) {
    const t = text(line.text, RETEAMING_MAX.item);
    if (!t || seen.has(lineKey(t))) continue;
    if (checklist.length >= RETEAMING_MAX.checklist) {
      skipped++;
      continue;
    }
    seen.add(lineKey(t));
    const id = makeId();
    checklist.push({ id, text: t, when: line.when });
    added.push(id);
  }
  return { reteaming: added.length > 0 ? { ...r, checklist } : r, added, skipped };
}

/** The pattern's starter lines and the common lines not on the checklist yet. */
export const patternLinesFor = (r: Reteaming): PatternLine[] =>
  suggestedLines(r.pattern, r.checklist, RETEAMING_MAX.checklist);

/** The checklist without the lines with these ids. */
export const withoutLines = (r: Reteaming, ids: readonly string[]): Reteaming => {
  const drop = new Set(ids);
  return { ...r, checklist: r.checklist.filter((c) => !drop.has(c.id)) };
};

/** One line changed; a line that isn't there leaves the change as it is. */
export function withLine(
  r: Reteaming,
  id: string,
  patch: Partial<Omit<ReteamingCheck, "id">> & { done?: true | undefined }
): Reteaming {
  if (!r.checklist.some((c) => c.id === id)) return r;
  return {
    ...r,
    checklist: r.checklist.map((c) => {
      if (c.id !== id) return c;
      const next: ReteamingCheck = { ...c, ...patch };
      for (const key of ["done", "owner", "due"] as const) {
        if (next[key] === undefined || next[key] === "") delete next[key];
      }
      return next;
    }),
  };
}

/* ── Status ───────────────────────────────────────────────────────── */

/** Why a done change can't have this day, or null. */
export function doneDateProblem(date: string | undefined, today: string): string | null {
  if (date && today && date > today) return "A change that's done can't be dated after today.";
  return null;
}

/** Whether a done change's check-in is the one done worked out: four weeks on from its day. */
const ownCheckIn = (r: Reteaming) =>
  r.status === "done" && !!r.date && r.checkInOn === addDays(r.date, CHECK_IN_DAYS);

/**
 * The change with its new status, or why not. Done takes `date` (or the
 * change's own day, or today) and refuses a day after today; it sets the
 * check-in day (28 days on) unless one is set, and done again on another day
 * moves the one it worked out. Leaving done drops the team map stamp and takes
 * back what done worked out: the day it moved (while it's still that day) and
 * its own check-in. So picking Done by mistake, or passing it with the arrow
 * keys on the way to Dropped, keeps the plan.
 */
export function withStatus(
  r: Reteaming,
  status: ReteamingStatus,
  today: string,
  date?: string
): { reteaming: Reteaming } | { problem: string } {
  if (status === "done") {
    const problem = date ? doneDateProblem(date, today) : null;
    if (problem) return { problem };
    // A day still to come was the plan: it happened today.
    const planned = date ?? r.date;
    const when = planned && (!today || planned <= today) ? planned : today;
    // Done again, on another day: the plan it had before done stays noted.
    const was = r.status === "done" ? r.dayMoved : r.date ? { from: r.date } : {};
    return {
      reteaming: {
        ...r,
        status,
        ...(when ? { date: when } : {}),
        ...(was && when && when !== r.date ? { dayMoved: { ...was, to: when } } : {}),
        ...((r.checkInOn && !ownCheckIn(r)) || !when
          ? {}
          : { checkInOn: addDays(when, CHECK_IN_DAYS) }),
      },
    };
  }
  const next: Reteaming = { ...r, status };
  delete next.appliedAt;
  delete next.dayMoved;
  if (ownCheckIn(r)) delete next.checkInOn;
  if (r.status === "done" && r.dayMoved && r.dayMoved.to === r.date) {
    if (r.dayMoved.from) next.date = r.dayMoved.from;
    else delete next.date;
  }
  if (date) next.date = date;
  return { reteaming: next };
}

/**
 * For a change that slipped out of done and is done again (the arrow keys
 * change the status at each press): `r` with the day it happened, its check-in
 * and its team map stamp from `was`, as it was done. Null when its days, teams
 * or people aren't as they were when it left done (`left`): then it's a new plan.
 */
export function withDoneBack(r: Reteaming, was: Reteaming, left: Reteaming): Reteaming | null {
  const plan = (x: Reteaming) => JSON.stringify([x.date, x.checkInOn, x.teams, x.people]);
  if (plan(r) !== plan(left)) return null;
  return {
    ...r,
    status: "done",
    ...(was.date ? { date: was.date } : {}),
    ...(was.dayMoved ? { dayMoved: was.dayMoved } : {}),
    ...(was.checkInOn ? { checkInOn: was.checkInOn } : {}),
    ...(was.appliedAt ? { appliedAt: was.appliedAt } : {}),
  };
}

/* ── Starting one ─────────────────────────────────────────────────── */

export interface ReteamingDraft {
  title: string;
  why: string;
  date: string;
  teams: string[];
}

export type ReteamingField = "title" | "why" | "date" | "teams";

export interface ReteamingValues {
  title: string;
  why?: string;
  date?: string;
  teams: string[];
}

/** The start form's check: a title, a day if given, and 1 to 10 teams each named once. */
export function validateReteaming(
  draft: ReteamingDraft
):
  | { ok: true; values: ReteamingValues }
  | { ok: false; errors: Partial<Record<ReteamingField, string>> } {
  const errors: Partial<Record<ReteamingField, string>> = {};
  const title = oneLine(draft.title);
  const why = draft.why.trim();
  const date = draft.date.trim();
  const teams = draft.teams.map(oneLine).filter(Boolean);
  if (!title) errors.title = "Give the change a title, such as “Payments splits in two”.";
  else if (title.length > RETEAMING_MAX.title) {
    errors.title = `The title is ${RETEAMING_MAX.title} characters at most.`;
  }
  if (why.length > RETEAMING_MAX.why) {
    errors.why = `Why is ${RETEAMING_MAX.why} characters at most.`;
  }
  const dateProblem = typedDayProblem(date);
  if (dateProblem) errors.date = dateProblem;
  if (teams.length === 0) errors.teams = "Add at least one team the change is about.";
  else if (teams.length > RETEAMING_MAX.teams) {
    errors.teams = `A change holds ${RETEAMING_MAX.teams} teams at most.`;
  } else if (teams.some((t) => t.length > RETEAMING_MAX.team)) {
    errors.teams = `A team's name is ${RETEAMING_MAX.team} characters at most.`;
  } else if (new Set(teams.map(teamKey)).size !== teams.length) {
    errors.teams = "Each team once.";
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: { title, ...(why ? { why } : {}), ...(date ? { date } : {}), teams },
  };
}

/** A new change: an idea, or planned when it has a day, with its pattern's starter checklist. */
export function blankReteaming(opts: {
  id: string;
  pattern: ReteamingPattern;
  values: ReteamingValues;
  now: string;
  people?: readonly PersonDraft[];
  makeId?: () => string;
}): Reteaming {
  const { values } = opts;
  const base: Reteaming = {
    id: opts.id,
    title: values.title,
    pattern: opts.pattern,
    status: values.date ? "planned" : "idea",
    ...(values.why ? { why: values.why } : {}),
    ...(values.date ? { date: values.date } : {}),
    teams: values.teams,
    people: [],
    checklist: [],
    createdAt: opts.now,
    updatedAt: opts.now,
  };
  const withPeople = withPeopleAdded(base, opts.people ?? [], opts.makeId ?? newPersonId).reteaming;
  return withChecklistLines(withPeople, patternOf(opts.pattern).lines, opts.makeId ?? newCheckId)
    .reteaming;
}

/* ── Suggest a split ──────────────────────────────────────────────── */

/**
 * For a grow-and-split change: the team with 4 or more people before and
 * two of the change's teams that start empty, which a split can fill; null
 * when there are none.
 */
export function splitTargets(
  r: Reteaming
): { from: string; people: ReteamingPerson[]; into: [string, string] } | null {
  if (r.pattern !== "grow-and-split") return null;
  const sizes = teamSizes(r);
  const big = sizes.find((s) => s.before >= 4);
  const empty = sizes.filter((s) => s.before === 0).map((s) => s.team);
  if (!big || empty.length < 2) return null;
  return {
    from: big.team,
    people: r.people.filter((p) => teamKey(p.from) === teamKey(big.team)),
    into: [empty[0], empty[1]],
  };
}

/** The people of each group (by label) moved into the two teams, in order. */
export function withSplit(
  r: Reteaming,
  groups: readonly (readonly string[])[],
  into: readonly [string, string]
): Reteaming {
  const teamOf = new Map<string, string>();
  groups.slice(0, 2).forEach((group, i) => {
    for (const label of group) teamOf.set(teamKey(label), into[i]);
  });
  return {
    ...r,
    people: r.people.map((p) => {
      const to = teamOf.get(teamKey(p.label));
      return to ? { ...p, to } : p;
    }),
  };
}

/* ── Hand-offs and history ────────────────────────────────────────── */

/** The decision record's title and description: "<title> (<pattern name>)", the reason and how many move. */
export function decisionText(r: Reteaming): { title: string; description: string } {
  const n = movesOf(r).length;
  const title = cutText(`${r.title} (${patternOf(r.pattern).name})`, TOOL_TEXT_MAX.short);
  const movesLine = `${peopleCount(n)} ${n === 1 ? "moves" : "move"}.`;
  return { title, description: [r.why?.trim(), movesLine].filter(Boolean).join("\n\n") };
}

/** "2026 Q4" for a day. */
export function quarterOf(day: string): string {
  return `${day.slice(0, 4)} Q${Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1}`;
}

/** Done changes by quarter, newest quarter first (examples left out). */
export function doneByQuarter(all: readonly Reteaming[]): { quarter: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of all) {
    if (r.status !== "done" || !r.date || isExampleId(r.id)) continue;
    const q = quarterOf(r.date);
    counts.set(q, (counts.get(q) ?? 0) + 1);
  }
  return Array.from(counts, ([quarter, count]) => ({ quarter, count })).sort((a, b) =>
    b.quarter.localeCompare(a.quarter)
  );
}

/* ── Undo: taking back one change, against the change as it is now ── */

/*
 * Each Undo takes back only its own edit, against the change as it is when
 * Undo is pressed: a removed line, person or team goes back at its old
 * place, an added one goes, and every other edit made in between (a line
 * ticked, a person moved) stays. A list that's full since, or a name taken
 * since, says why (shown by the page); an edit that's already gone is
 * nothing to take back.
 */

/** What removing a checklist line takes: the line and where it stood. */
export interface RemovedLine {
  line: ReteamingCheck;
  index: number;
}

/** The line `withoutLines` would take, read before it runs (null: not on the checklist). */
export function removedLine(r: Reteaming, id: string): RemovedLine | null {
  const index = r.checklist.findIndex((c) => c.id === id);
  return index < 0 ? null : { line: r.checklist[index], index };
}

/** The line back at its place, ticked or not as it was; why not when it's there again or the list is full. */
export function withLineBack(r: Reteaming, removed: RemovedLine): Reteaming | string {
  const key = lineKey(removed.line.text);
  if (r.checklist.some((c) => c.id === removed.line.id || lineKey(c.text) === key)) {
    return "That line is already on the checklist.";
  }
  if (r.checklist.length >= RETEAMING_MAX.checklist) {
    return `A checklist holds ${RETEAMING_MAX.checklist} lines, so this one can't come back.`;
  }
  const checklist = [...r.checklist];
  checklist.splice(Math.min(removed.index, checklist.length), 0, removed.line);
  return { ...r, checklist };
}

/** The lines an add put on taken off again (those still there); null when none is. */
export function withoutAddedLines(r: Reteaming, ids: readonly string[]): Reteaming | null {
  const drop = new Set(ids);
  return r.checklist.some((c) => drop.has(c.id)) ? withoutLines(r, ids) : null;
}

/** The people an add put on the board taken off again (those still there); null when none is. */
export function withoutAddedPeople(r: Reteaming, ids: readonly string[]): Reteaming | null {
  const drop = new Set(ids);
  if (!r.people.some((p) => drop.has(p.id))) return null;
  return { ...r, people: r.people.filter((p) => !drop.has(p.id)) };
}

/** What taking a person off the board takes: the person and where they stood. */
export interface RemovedPerson {
  person: ReteamingPerson;
  index: number;
}

/** The person a removal would take, read before it runs (null: not on the board). */
export function removedPerson(r: Reteaming, id: string): RemovedPerson | null {
  const index = r.people.findIndex((p) => p.id === id);
  return index < 0 ? null : { person: r.people[index], index };
}

/**
 * The person back at their place, in their teams before and after where
 * those are still the change's teams; why not when someone of that name is
 * on the board again or it's full.
 */
export function withPersonBack(r: Reteaming, removed: RemovedPerson): Reteaming | string {
  const { from, to, ...rest } = removed.person;
  if (r.people.some((p) => p.id === rest.id || teamKey(p.label) === teamKey(rest.label))) {
    return `${rest.label} is already on the board.`;
  }
  if (r.people.length >= RETEAMING_MAX.people) {
    return `A change lists ${RETEAMING_MAX.people} people at most, so ${rest.label} can't come back.`;
  }
  const team = (name: string | undefined) => r.teams.find((t) => teamKey(t) === teamKey(name));
  const before = team(from);
  const after = team(to);
  const people = [...r.people];
  people.splice(Math.min(removed.index, people.length), 0, {
    ...rest,
    ...(before ? { from: before } : {}),
    ...(after ? { to: after } : {}),
  });
  return { ...r, people };
}

/** A rename taken back: the team now called `now` called `was` again, with its people; null when it's gone or renamed since. */
export function withRenameUndone(
  r: Reteaming,
  now: string,
  was: string
): Reteaming | string | null {
  const index = r.teams.findIndex((t) => teamKey(t) === teamKey(now));
  if (index < 0) return null;
  if (r.teams.some((t, i) => i !== index && teamKey(t) === teamKey(was))) {
    return `${was} is already one of this change's teams.`;
  }
  return withTeamRenamed(r, index, was);
}

/** What removing a team takes: its name, its place, and who was in it before and after. */
export interface RemovedTeam {
  name: string;
  index: number;
  /** The people whose team before was this one. */
  from: string[];
  /** The people whose team after was this one. */
  to: string[];
}

/** The team `withTeamRemoved` would take, read before it runs (null: no team there). */
export function removedTeam(r: Reteaming, index: number): RemovedTeam | null {
  const name = r.teams[index];
  if (name === undefined) return null;
  const inIt = (t: string | undefined) => teamKey(t) === teamKey(name);
  return {
    name,
    index,
    from: r.people.filter((p) => inIt(p.from)).map((p) => p.id),
    to: r.people.filter((p) => inIt(p.to)).map((p) => p.id),
  };
}

/**
 * The team back at its place, and in it again each person still on the
 * board who has no team there since; why not when the name is taken again
 * or the change is full.
 */
export function withTeamBack(r: Reteaming, removed: RemovedTeam): Reteaming | string {
  const { name } = removed;
  if (r.teams.some((t) => teamKey(t) === teamKey(name))) {
    return `${name} is already one of this change's teams.`;
  }
  if (r.teams.length >= RETEAMING_MAX.teams) {
    return `A change holds ${RETEAMING_MAX.teams} teams at most, so ${name} can't come back.`;
  }
  const teams = [...r.teams];
  teams.splice(Math.min(removed.index, teams.length), 0, name);
  const people = r.people.map((p) => {
    const from = !p.from && removed.from.includes(p.id) ? name : p.from;
    const to = !p.to && removed.to.includes(p.id) ? name : p.to;
    if (from === p.from && to === p.to) return p;
    return { ...p, ...(from ? { from } : {}), ...(to ? { to } : {}) };
  });
  return { ...r, teams, people };
}

/** Whose team after a change moved: each person's `to` before and after it. */
export function toMoves(
  before: Reteaming,
  after: Reteaming
): { id: string; was?: string; now?: string }[] {
  return after.people.flatMap((p) => {
    const old = before.people.find((x) => x.id === p.id);
    if (!old || teamKey(old.to) === teamKey(p.to)) return [];
    return [{ id: p.id, ...(old.to ? { was: old.to } : {}), ...(p.to ? { now: p.to } : {}) }];
  });
}

/** Those moves taken back, for each person still where the move put them; null when none is. */
export function withMovesUndone(
  r: Reteaming,
  moved: readonly { id: string; was?: string; now?: string }[]
): Reteaming | null {
  let changed = false;
  const people = r.people.map((p) => {
    const m = moved.find((x) => x.id === p.id);
    if (!m || teamKey(p.to) !== teamKey(m.now)) return p;
    const was = r.teams.find((t) => teamKey(t) === teamKey(m.was));
    changed = true;
    const { to: _to, ...rest } = p;
    void _to;
    return { ...rest, ...(was ? { to: was } : {}) };
  });
  return changed ? { ...r, people } : null;
}
