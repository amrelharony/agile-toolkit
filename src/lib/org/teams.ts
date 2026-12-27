/**
 * The team map's teams and links (Team Types) as everything reads them:
 * Team Types itself, Reteaming's "Apply to the team map", the Team Structure
 * Game's "Put on the team map", multi-team Refinement and the next steps.
 * Synced rows skip importJSON, so every reader of orgTeams and
 * teamInteractions goes through readOrgTeams and readInteractions.
 *
 * A contract module of the tools plan's phase 3 base: pure, server-safe,
 * no React, zod or store import, and frozen. Its exports and their shapes
 * never change.
 */

import { nanoid } from "nanoid";
import {
  ORG_AREA_COMPLEXITY,
  ORG_TEAM_TYPES,
  TEAM_INTERACTION_MODES,
  TEAM_INTERACTION_STATUSES,
  TEAM_TOPOLOGY_MAX,
  type OrgTeam,
  type OrgTeamArea,
  type OrgTeamWatch,
  type TeamInteraction,
} from "@/lib/stores/workspace-types";
import { nameKey } from "@/lib/team/names";
import { cutText } from "@/lib/utils/cut-text";
import type { TeamMove } from "./moves";

/** Team Types' load check: the assessment instrument its rounds use (subject = the OrgTeam id). */
export const TEAM_LOAD_INSTRUMENT_ID = "team-load";

type Row = Record<string, unknown>;

const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);

const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (list as readonly string[]).includes(v);

/** A string cut to `max`, or undefined when it isn't one with something in it. */
const text = (v: unknown, max: number): string | undefined =>
  typeof v === "string" && v.trim() !== "" ? cutText(v, max) : undefined;

const isId = (v: unknown): v is string => typeof v === "string" && v !== "" && v.length <= 64;

const isDay = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
};

const stamps = (raw: Row) => ({
  createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
  updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
});

/** `name`, or "name 2", "name 3" … (within the name cap) when another team has it already. */
function uniqueName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(nameKey(name))) return name;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const candidate = `${cutText(name, TEAM_TOPOLOGY_MAX.name - suffix.length).trimEnd()}${suffix}`;
    if (!taken.has(nameKey(candidate))) return candidate;
  }
}

/** Member names, trimmed and cut, each once ignoring case (the first spelling wins), at most the cap. */
function onceEach(raw: readonly unknown[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const m of raw) {
    if (out.length >= TEAM_TOPOLOGY_MAX.members) break;
    if (typeof m !== "string" || m.trim() === "") continue;
    const name = cutText(m.trim(), TEAM_TOPOLOGY_MAX.member);
    if (seen.has(nameKey(name))) continue;
    seen.add(nameKey(name));
    out.push(name);
  }
  return out;
}

function readTeam(raw: unknown): OrgTeam | null {
  if (!isRow(raw) || !isId(raw.id)) return null;
  const name = text(raw.name, TEAM_TOPOLOGY_MAX.name)?.trim();
  if (!name) return null;
  const members = Array.isArray(raw.members) ? onceEach(raw.members) : undefined;
  const areas: OrgTeamArea[] | undefined = Array.isArray(raw.areas)
    ? raw.areas
        .filter((a): a is Row => isRow(a) && isId(a.id) && text(a.name, 1) !== undefined)
        .map((a) => ({
          id: a.id as string,
          name: cutText(a.name as string, TEAM_TOPOLOGY_MAX.area),
          ...(oneOf(ORG_AREA_COMPLEXITY, a.complexity) ? { complexity: a.complexity } : {}),
        }))
        .slice(0, TEAM_TOPOLOGY_MAX.areas)
    : undefined;
  const watch: OrgTeamWatch[] | undefined = Array.isArray(raw.watch)
    ? raw.watch
        .filter(
          (w): w is Row =>
            isRow(w) &&
            isId(w.id) &&
            text(w.text, 1) !== undefined &&
            typeof w.addedAt === "string" &&
            (w.from === "ai" || w.from === "rules")
        )
        .map((w) => ({
          id: w.id as string,
          text: cutText(w.text as string, TEAM_TOPOLOGY_MAX.watchText),
          addedAt: w.addedAt as string,
          from: w.from as OrgTeamWatch["from"],
        }))
        .slice(0, TEAM_TOPOLOGY_MAX.watch)
    : undefined;
  const purpose = text(raw.purpose, TEAM_TOPOLOGY_MAX.purpose);
  const offers = text(raw.offers, TEAM_TOPOLOGY_MAX.offers);
  const contact = text(raw.contact, TEAM_TOPOLOGY_MAX.contact);
  const size =
    Number.isInteger(raw.size) && (raw.size as number) >= 1 && (raw.size as number) <= 99;
  return {
    id: raw.id,
    name,
    ...(oneOf(ORG_TEAM_TYPES, raw.type) ? { type: raw.type } : {}),
    ...(purpose ? { purpose } : {}),
    ...(members ? { members } : {}),
    ...(size ? { size: raw.size as number } : {}),
    ...(areas ? { areas } : {}),
    ...(offers ? { offers } : {}),
    ...(contact ? { contact } : {}),
    ...(raw.ours === true ? { ours: true as const } : {}),
    ...(watch ? { watch } : {}),
    ...stamps(raw),
  };
}

/**
 * The map's teams that read, in order, at most TEAM_TOPOLOGY_MAX.teams: a
 * row with no id or no name is dropped; unknown types, complexities and
 * watch sources are dropped; lists are cut to their caps (a member listed
 * twice, ignoring case, counts once); a name another team has already
 * (ignoring case) gets a number ("Payments 2"); only the first team marked
 * `ours` keeps the mark.
 */
export function readOrgTeams(raw: unknown): OrgTeam[] {
  const out: OrgTeam[] = [];
  const taken = new Set<string>();
  let ours = false;
  for (const row of Array.isArray(raw) ? raw : []) {
    if (out.length >= TEAM_TOPOLOGY_MAX.teams) break;
    const team = readTeam(row);
    if (!team || out.some((t) => t.id === team.id)) continue;
    const name = uniqueName(team.name, taken);
    taken.add(nameKey(name));
    const { ours: mark, ...rest } = team;
    out.push({ ...rest, name, ...(mark && !ours ? { ours: true as const } : {}) });
    if (mark) ours = true;
  }
  return out;
}

/**
 * The links that read, in order, at most TEAM_TOPOLOGY_MAX.interactions: a
 * row whose `from` or `to` isn't among `teamIds`, or that links a team to
 * itself, or has an unknown mode, is dropped; an unknown status reads
 * "planned"; text is cut to its caps and `until` kept only as a day.
 */
export function readInteractions(raw: unknown, teamIds: Iterable<string>): TeamInteraction[] {
  const ids = new Set(teamIds);
  const out: TeamInteraction[] = [];
  for (const row of Array.isArray(raw) ? raw : []) {
    if (out.length >= TEAM_TOPOLOGY_MAX.interactions) break;
    if (!isRow(row) || !isId(row.id) || out.some((l) => l.id === row.id)) continue;
    if (typeof row.from !== "string" || typeof row.to !== "string") continue;
    if (!ids.has(row.from) || !ids.has(row.to) || row.from === row.to) continue;
    if (!oneOf(TEAM_INTERACTION_MODES, row.mode)) continue;
    const purpose = text(row.purpose, TEAM_TOPOLOGY_MAX.interactionPurpose);
    const note = text(row.note, TEAM_TOPOLOGY_MAX.note);
    out.push({
      id: row.id,
      from: row.from,
      to: row.to,
      mode: row.mode,
      status: oneOf(TEAM_INTERACTION_STATUSES, row.status) ? row.status : "planned",
      ...(purpose ? { purpose } : {}),
      ...(isDay(row.until) ? { until: row.until } : {}),
      ...(note ? { note } : {}),
      ...stamps(row),
    });
  }
  return out;
}

/**
 * What's wrong with a team the page or a verb would save, one plain
 * sentence each (empty when nothing is): no name, a name past its cap or
 * another team's (ignoring case), a second team marked as yours, too many or
 * repeated members, repeated areas, a size that isn't 1–99. `others` are the
 * map's other teams.
 */
export function orgTeamProblems(team: OrgTeam, others: readonly OrgTeam[]): string[] {
  const problems: string[] = [];
  const name = team.name.trim();
  const rest = others.filter((t) => t.id !== team.id);
  if (!name) problems.push("Give the team a name.");
  else if (name.length > TEAM_TOPOLOGY_MAX.name) {
    problems.push(`A team's name is ${TEAM_TOPOLOGY_MAX.name} characters at most.`);
  } else {
    const twin = rest.find((t) => nameKey(t.name) === nameKey(name));
    if (twin)
      problems.push(`${twin.name} is already on the team map. Give this team another name.`);
  }
  if (team.ours) {
    const other = rest.find((t) => t.ours);
    if (other) problems.push(`${other.name} is already marked as your team. Only one team can be.`);
  }
  const members = team.members ?? [];
  if (members.length > TEAM_TOPOLOGY_MAX.members) {
    problems.push(`A team lists ${TEAM_TOPOLOGY_MAX.members} people at most.`);
  }
  const seen = new Set<string>();
  for (const m of members) {
    const k = nameKey(m);
    if (k && seen.has(k)) problems.push(`${m.trim()} is in the team twice.`);
    seen.add(k);
  }
  const areaNames = new Set<string>();
  for (const a of team.areas ?? []) {
    const k = nameKey(a.name);
    if (k && areaNames.has(k)) problems.push(`The area ${a.name.trim()} is listed twice.`);
    areaNames.add(k);
  }
  if (
    team.size !== undefined &&
    !(Number.isInteger(team.size) && team.size >= 1 && team.size <= 99)
  ) {
    problems.push("A team's size is a whole number from 1 to 99.");
  }
  return problems;
}

/** The team with this name (ignoring case and spacing at the ends), if the map has one. */
export function teamByName(teams: readonly OrgTeam[], name: string): OrgTeam | undefined {
  const k = nameKey(name);
  return k ? teams.find((t) => nameKey(t.name) === k) : undefined;
}

/** A new team for the map with only a name (no type yet), stamped `at` (default now). */
export function newOrgTeam(
  name: string,
  id: string,
  at: string = new Date().toISOString()
): OrgTeam {
  return { id, name: cutText(name.trim(), TEAM_TOPOLOGY_MAX.name), createdAt: at, updatedAt: at };
}

/**
 * The map after a set of moves, for "Apply to the team map" and its Undo:
 * each person leaves their `from` team's members and joins their `to`
 * team's (names matched ignoring case); a `to` team the map doesn't have is
 * added, without a type, with its members. A team counted by `size`, with no
 * names listed, stays that way: only its size changes, one for each person
 * (a list started with one name would read as a team of one). Its size stays
 * at 99 at most, and goes once nobody is left. Teams nothing touched are the
 * same objects as before; changed and added ones are stamped `at`. The other
 * caps aren't applied here: orgTeamProblems names a team that passes one.
 * `added` lists the new teams, in the order they were made.
 */
export function withPeopleMoved(
  teams: readonly OrgTeam[],
  moves: readonly TeamMove[],
  opts: { newId?: () => string; at?: string } = {}
): { teams: OrgTeam[]; added: OrgTeam[] } {
  const at = opts.at ?? new Date().toISOString();
  const newId = opts.newId ?? (() => `orgteam_${nanoid(8)}`);
  const out = [...teams];
  const indexOf = (name: string | null) => {
    const k = nameKey(name);
    return k ? out.findIndex((t) => nameKey(t.name) === k) : -1;
  };
  const edit = (i: number, members: string[]) => {
    out[i] = { ...out[i], members, updatedAt: at };
  };
  // The teams counted by size as they were, and how many join or leave each.
  const counted = new Map<string, number>();
  for (const t of teams) if (!t.members?.length && t.size) counted.set(t.id, 0);
  const count = (i: number, by: number) => {
    const n = counted.get(out[i].id);
    if (n === undefined) return false;
    counted.set(out[i].id, n + by);
    return true;
  };
  for (const move of moves) {
    const person = move.person.trim();
    const who = nameKey(person);
    if (!who || nameKey(move.from) === nameKey(move.to)) continue;
    const from = indexOf(move.from);
    if (from >= 0 && !count(from, -1)) {
      const members = (out[from].members ?? []).filter((m) => nameKey(m) !== who);
      if (members.length !== (out[from].members ?? []).length) edit(from, members);
    }
    if (!nameKey(move.to)) continue;
    let to = indexOf(move.to);
    if (to < 0) {
      const team = newOrgTeam(move.to ?? "", newId(), at);
      out.push({ ...team, members: [] });
      to = out.length - 1;
    }
    if (count(to, 1)) continue;
    const members = out[to].members ?? [];
    if (!members.some((m) => nameKey(m) === who)) edit(to, [...members, person]);
  }
  teams.forEach((t, i) => {
    const by = counted.get(t.id);
    if (!by) return;
    const size = Math.min(99, (t.size ?? 0) + by);
    out[i] = { ...t, size, updatedAt: at };
    if (size < 1) delete out[i].size;
  });
  // New teams go at the end, so `added` holds them as they ended up.
  return { teams: out, added: out.slice(teams.length) };
}
