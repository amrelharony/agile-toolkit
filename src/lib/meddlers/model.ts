/**
 * The Team Structure Game's model: a game holds its people (by name, by
 * role, typed or as placeholders), up to four structures (ways to set up
 * the teams, each person in one team at most), the challenges they're tried
 * against, and a rating for each structure and challenge.
 *
 * `readMeddlersGames` is the one reader the page, Amr's verbs and the next
 * steps share. Every other export is a pure step the page and the verbs
 * both take. The chosen structure becomes a reteaming plan here
 * (`planFromChoice`) without loading Reteaming's model: only the base's
 * lib/org modules are shared.
 *
 * Pure and server-safe: no React, zod or store import, no "use client"
 * module.
 */

import { nanoid } from "nanoid";
import { suggestPattern, type Placement } from "@/lib/org/moves";
import { newOrgTeam, teamByName } from "@/lib/org/teams";
import {
  ENTITY_ROW_MAX_BYTES,
  MEDDLERS_MAX,
  MEDDLERS_PEOPLE_SOURCES,
  ORG_TEAM_TYPES,
  RETEAMING_MAX,
  type MeddlersChallenge,
  type MeddlersGame,
  type MeddlersPeopleSource,
  type MeddlersPerson,
  type MeddlersRating,
  type MeddlersStructure,
  type MeddlersTeam,
  type OrgTeam,
  type OrgTeamType,
  type Reteaming,
  type TeamMember,
} from "@/lib/stores/workspace-types";
import type { BoardCard, BoardLayout } from "@/lib/boards/model";
import { listAnd } from "@/lib/charts/chart-text";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { cardKey } from "./deck";

/** The tool's id, as the history and the cheer name it. */
export const MEDDLERS_TOOL = "meddlers";

/** A team over this many people is pointed out. */
export const TEAM_SIZE_LIMIT = 9;
/** A structure's and a team's name, at most this many characters. */
export const NAME_MAX = 60;

export const MEDDLERS_TOO_BIG =
  "This game is too big to save. Shorten or remove some lines. Nothing was saved.";
export const MEDDLERS_GONE = "This game isn't here any more.";

/**
 * Why nothing goes on the team map while Team Types' example is there: its
 * teams would mix with yours (a real team named like an example one reads
 * as "Payments 2", and the map's cap counts both). Reteaming's Apply says
 * the same.
 */
export const EXAMPLE_ON_MAP = "Team Types' example is on the team map: clear it there first.";

/** Whether any row of the stored team map is an example (raw rows: read before the reader). */
export const mapHasExample = (rows: readonly ({ id?: unknown } | null)[] | null | undefined) =>
  (rows ?? []).some((t) => typeof t?.id === "string" && isExampleId(t.id));

/** The people's sources, as the start form names them. */
export const SOURCE_LABELS: Readonly<Record<MeddlersPeopleSource, string>> = {
  names: "From the team, by name",
  roles: "From the team, by role",
  typed: "Type their names",
  placeholders: "Make placeholders",
};

/** The team types, as a structure's teams name them (Team Types' four). */
export const TYPE_LABELS: Readonly<Record<OrgTeamType, string>> = {
  "stream-aligned": "Stream-aligned",
  platform: "Platform",
  enabling: "Enabling",
  "complicated-subsystem": "Complicated subsystem",
};

export const newGameId = () => `meddlers_${nanoid(8)}`;

/* ── Small readers ────────────────────────────────────────────────── */

type Row = Record<string, unknown>;

const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === "string" && v !== "" && v.length <= 64;

/** One line, trimmed. */
export const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

function text(v: unknown, max: number, single = true): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = single ? oneLine(v) : v.trim();
  return t ? cutText(t, max).trimEnd() : undefined;
}

/** A label or a name for comparing: trimmed, lower case. */
export const labelKey = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const peopleCount = (n: number) => plural(n, "person", "people");

const PERSON_ID_RE = /^person-[1-9]\d{0,5}$/;
const STRUCTURE_ID_RE = /^structure-[1-9]\d{0,5}$/;
const TEAM_ID_RE = /^team-[1-9]\d{0,5}$/;
const CHALLENGE_ID_RE = /^challenge-[1-9]\d{0,5}$/;

/** The next "<prefix>-<n>" after the highest one taken. */
export function nextId(prefix: string, taken: Iterable<string>): string {
  let max = 0;
  for (const id of Array.from(taken)) {
    const m = new RegExp(`^${prefix}-(\\d+)$`).exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}-${max + 1}`;
}

/** `label`, or "label 2", "label 3" … (within the cap) when it is taken (ignoring case). */
export function uniqueLabel(label: string, taken: ReadonlySet<string>): string {
  const base = cutText(oneLine(label), MEDDLERS_MAX.label).trimEnd();
  if (!taken.has(labelKey(base))) return base;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const candidate = `${cutText(base, MEDDLERS_MAX.label - suffix.length).trimEnd()}${suffix}`;
    if (!taken.has(labelKey(candidate))) return candidate;
  }
}

/* ── The reader ───────────────────────────────────────────────────── */

/**
 * One game as the page shows it, or null when it has no id:
 * - a missing title reads "Untitled game";
 * - people need a label; a label another person has (ignoring case) gets a
 *   number ("Developer 2"); an id that doesn't fit "person-<n>" is reminted;
 * - each structure's and team's id fits its pattern or is reminted; only the
 *   first structure marked as today keeps the mark; a person is in one team
 *   at most in each structure (the first wins), and only the game's people;
 * - a rating whose structure or challenge is gone, or off the 1–5 scale, is
 *   dropped, and so is a second rating of the same pair;
 * - lists are cut to their caps; the chosen structure must be there.
 */
export function normalizeGame(raw: unknown): MeddlersGame | null {
  if (!isRow(raw) || !isId(raw.id)) return null;

  const people: MeddlersPerson[] = [];
  const personIds = new Map<string, string>();
  const labels = new Set<string>();
  for (const p of Array.isArray(raw.people) ? raw.people : []) {
    if (people.length >= MEDDLERS_MAX.people) break;
    if (!isRow(p)) continue;
    const label0 = text(p.label, MEDDLERS_MAX.label);
    if (!label0) continue;
    const label = uniqueLabel(label0, labels);
    labels.add(labelKey(label));
    const taken = new Set(people.map((x) => x.id));
    const id =
      typeof p.id === "string" && PERSON_ID_RE.test(p.id) && !taken.has(p.id)
        ? p.id
        : nextId("person", taken);
    if (typeof p.id === "string" && !personIds.has(p.id)) personIds.set(p.id, id);
    people.push({ id, label, ...(isId(p.memberId) ? { memberId: p.memberId } : {}) });
  }

  const structures: MeddlersStructure[] = [];
  const structureIds = new Map<string, string>();
  let today = false;
  for (const s of Array.isArray(raw.structures) ? raw.structures : []) {
    if (structures.length >= MEDDLERS_MAX.structures) break;
    if (!isRow(s)) continue;
    const taken = new Set(structures.map((x) => x.id));
    const id =
      typeof s.id === "string" && STRUCTURE_ID_RE.test(s.id) && !taken.has(s.id)
        ? s.id
        : nextId("structure", taken);
    if (typeof s.id === "string" && !structureIds.has(s.id)) structureIds.set(s.id, id);
    const placed = new Set<string>();
    const teams: MeddlersTeam[] = [];
    for (const t of Array.isArray(s.teams) ? s.teams : []) {
      if (teams.length >= MEDDLERS_MAX.teams) break;
      if (!isRow(t)) continue;
      const teamTaken = new Set(teams.map((x) => x.id));
      const teamId =
        typeof t.id === "string" && TEAM_ID_RE.test(t.id) && !teamTaken.has(t.id)
          ? t.id
          : nextId("team", teamTaken);
      const members: string[] = [];
      for (const ref of Array.isArray(t.people) ? t.people : []) {
        const pid = typeof ref === "string" ? personIds.get(ref) : undefined;
        if (!pid || placed.has(pid)) continue;
        placed.add(pid);
        members.push(pid);
      }
      teams.push({
        id: teamId,
        name: text(t.name, NAME_MAX) ?? `Team ${teams.length + 1}`,
        ...((ORG_TEAM_TYPES as readonly unknown[]).includes(t.type)
          ? { type: t.type as OrgTeamType }
          : {}),
        people: members,
      });
    }
    const note = text(s.note, MEDDLERS_MAX.note, false);
    const isToday = s.today === true && !today;
    if (isToday) today = true;
    structures.push({
      id,
      name: text(s.name, NAME_MAX) ?? `Structure ${structures.length + 1}`,
      ...(isToday ? { today: true as const } : {}),
      teams,
      ...(note ? { note } : {}),
    });
  }

  const challenges: MeddlersChallenge[] = [];
  const challengeIds = new Map<string, string>();
  for (const c of Array.isArray(raw.challenges) ? raw.challenges : []) {
    if (challenges.length >= MEDDLERS_MAX.challenges) break;
    if (!isRow(c)) continue;
    const line = text(c.text, MEDDLERS_MAX.challenge);
    if (!line) continue;
    const taken = new Set(challenges.map((x) => x.id));
    const id =
      typeof c.id === "string" && CHALLENGE_ID_RE.test(c.id) && !taken.has(c.id)
        ? c.id
        : nextId("challenge", taken);
    if (typeof c.id === "string" && !challengeIds.has(c.id)) challengeIds.set(c.id, id);
    challenges.push({ id, text: line, ...(isId(c.deckId) ? { deckId: c.deckId } : {}) });
  }

  const ratings: MeddlersRating[] = [];
  for (const r of Array.isArray(raw.ratings) ? raw.ratings : []) {
    if (ratings.length >= MEDDLERS_MAX.ratings) break;
    if (!isRow(r)) continue;
    const structureId = typeof r.structureId === "string" ? structureIds.get(r.structureId) : null;
    const challengeId = typeof r.challengeId === "string" ? challengeIds.get(r.challengeId) : null;
    if (!structureId || !challengeId) continue;
    if (typeof r.score !== "number" || !Number.isFinite(r.score) || r.score < 1 || r.score > 5) {
      continue;
    }
    if (ratings.some((x) => x.structureId === structureId && x.challengeId === challengeId)) {
      continue;
    }
    const answers =
      typeof r.answers === "number" && Number.isInteger(r.answers) && r.answers >= 0
        ? r.answers
        : undefined;
    ratings.push({
      structureId,
      challengeId,
      score: Math.round(r.score * 10) / 10,
      source: r.source === "room" ? "room" : "typed",
      ...(answers !== undefined ? { answers } : {}),
    });
  }

  const chosenId = typeof raw.chosenId === "string" ? structureIds.get(raw.chosenId) : undefined;
  const context = text(raw.context, MEDDLERS_MAX.context, false);
  return {
    id: raw.id,
    title: text(raw.title, MEDDLERS_MAX.title) ?? "Untitled game",
    ...(context ? { context } : {}),
    ...((MEDDLERS_PEOPLE_SOURCES as readonly unknown[]).includes(raw.peopleFrom)
      ? { peopleFrom: raw.peopleFrom as MeddlersPeopleSource }
      : {}),
    people,
    structures,
    challenges,
    ratings,
    ...(chosenId ? { chosenId } : {}),
    ...(isId(raw.reteamingId) ? { reteamingId: raw.reteamingId } : {}),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
  };
}

/** Every game that reads, each id once, newest change first. */
export function readMeddlersGames(raw: unknown): MeddlersGame[] {
  const out: MeddlersGame[] = [];
  for (const row of Array.isArray(raw) ? raw : []) {
    const g = normalizeGame(row);
    if (g && !out.some((x) => x.id === g.id)) out.push(g);
  }
  return out
    .map((g, i) => ({ g, i }))
    .sort(
      (a, b) =>
        b.g.updatedAt.localeCompare(a.g.updatedAt) ||
        b.g.createdAt.localeCompare(a.g.createdAt) ||
        a.i - b.i
    )
    .map((x) => x.g);
}

export const fitsRow = (g: MeddlersGame) => jsonBytes(g) <= ENTITY_ROW_MAX_BYTES;

/* ── People ───────────────────────────────────────────────────────── */

/**
 * The person with this label (ignoring case), or the people whose numbered
 * labels it is the base of ("Developer" when there are "Developer 1" and
 * "Developer 2"), or null when nobody has it.
 */
export function findPerson(
  game: Pick<MeddlersGame, "people">,
  label: string
): { person: MeddlersPerson } | { ambiguous: string[] } | null {
  const k = labelKey(label);
  if (!k) return null;
  const exact = game.people.find((p) => labelKey(p.label) === k);
  if (exact) return { person: exact };
  const numbered = game.people.filter((p) => {
    const m = /^(.*\S)\s+\d+$/.exec(p.label.trim());
    return m !== null && labelKey(m[1]) === k;
  });
  if (numbered.length === 1) return { person: numbered[0] };
  if (numbered.length > 1) return { ambiguous: numbered.map((p) => p.label) };
  return null;
}

/** Labels as people, ids person-1 … in order, each label once (numbered when repeated), at most the cap. */
export function peopleFromLabels(
  labels: readonly { label: string; memberId?: string }[]
): MeddlersPerson[] {
  const out: MeddlersPerson[] = [];
  const taken = new Set<string>();
  for (const l of labels) {
    if (out.length >= MEDDLERS_MAX.people) break;
    if (!oneLine(l.label)) continue;
    const label = uniqueLabel(l.label, taken);
    taken.add(labelKey(label));
    out.push({
      id: `person-${out.length + 1}`,
      label,
      ...(l.memberId ? { memberId: l.memberId } : {}),
    });
  }
  return out;
}

/** The team's real members (example members left out). */
export const realMembers = (roster: readonly TeamMember[]) =>
  roster.filter((m) => m && !isExampleId(m.id) && oneLine(m.name ?? ""));

/**
 * Each member by role ("Developer"), numbered where several share one
 * ("Developer 1", "Developer 2"); a member with no role is "Person 1",
 * "Person 2" … No names.
 */
export function roleLabels(roster: readonly TeamMember[]): string[] {
  const members = realMembers(roster);
  const roleOf = (m: TeamMember) => oneLine(m.role ?? "");
  const counts = new Map<string, number>();
  for (const m of members) {
    const role = roleOf(m);
    if (role) counts.set(labelKey(role), (counts.get(labelKey(role)) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  let unnamed = 0;
  return members.map((m) => {
    const role = roleOf(m);
    if (!role) return `Person ${++unnamed}`;
    const k = labelKey(role);
    if ((counts.get(k) ?? 0) < 2) return role;
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return `${role} ${n}`;
  });
}

/** "Person 1" … "Person n". */
export const placeholderLabels = (n: number) =>
  Array.from(
    { length: Math.max(0, Math.min(MEDDLERS_MAX.people, n)) },
    (_, i) => `Person ${i + 1}`
  );

/** A game's people from one source. */
export function peopleFromSource(
  source: MeddlersPeopleSource,
  opts: { roster?: readonly TeamMember[]; typed?: readonly string[]; placeholders?: number }
): MeddlersPerson[] {
  const roster = opts.roster ?? [];
  switch (source) {
    case "names":
      return peopleFromLabels(realMembers(roster).map((m) => ({ label: m.name, memberId: m.id })));
    case "roles":
      return peopleFromLabels(roleLabels(roster).map((label) => ({ label })));
    case "typed":
      return peopleFromLabels((opts.typed ?? []).map((label) => ({ label })));
    case "placeholders":
      return peopleFromLabels(
        placeholderLabels(opts.placeholders ?? 0).map((label) => ({ label }))
      );
  }
}

export interface GameDraft {
  title: string;
  context: string;
  source: MeddlersPeopleSource | "";
  typed: string[];
  placeholders: string;
}

export type GameField = "title" | "context" | "source" | "people";

export interface GameValues {
  title: string;
  context?: string;
  source: MeddlersPeopleSource;
  people: MeddlersPerson[];
}

/** What's wrong with a game's title and context, in the new-game form and in Edit details. */
export function gameDetailsErrors(
  draft: Pick<GameDraft, "title" | "context">
): Partial<Record<"title" | "context", string>> {
  const errors: Partial<Record<"title" | "context", string>> = {};
  const title = oneLine(draft.title);
  if (!title) errors.title = "Give the game a title, such as “Next year's teams”.";
  else if (title.length > MEDDLERS_MAX.title) {
    errors.title = `The title is ${MEDDLERS_MAX.title} characters at most.`;
  }
  if (draft.context.trim().length > MEDDLERS_MAX.context) {
    errors.context = `The context is ${MEDDLERS_MAX.context} characters at most.`;
  }
  return errors;
}

/** The new-game form's check: a title, a source, and at least two people from it. */
export function validateGame(
  draft: GameDraft,
  roster: readonly TeamMember[]
): { ok: true; values: GameValues } | { ok: false; errors: Partial<Record<GameField, string>> } {
  const errors: Partial<Record<GameField, string>> = gameDetailsErrors(draft);
  const title = oneLine(draft.title);
  const context = draft.context.trim();
  let people: MeddlersPerson[] = [];
  if (!draft.source) errors.source = "Pick where the people come from.";
  else if (draft.source === "placeholders") {
    const n = Number(draft.placeholders);
    if (!Number.isInteger(n) || n < 2 || n > MEDDLERS_MAX.people) {
      errors.people = `Make 2 to ${MEDDLERS_MAX.people} placeholders.`;
    } else people = peopleFromSource("placeholders", { placeholders: n });
  } else {
    people = peopleFromSource(draft.source, { roster, typed: draft.typed });
    if (people.length < 2) {
      errors.people =
        draft.source === "typed"
          ? "Add at least two people."
          : "The Team page needs at least two people for this. Type names or make placeholders instead.";
    }
  }
  if (Object.keys(errors).length > 0 || !draft.source) return { ok: false, errors };
  return {
    ok: true,
    values: { title, ...(context ? { context } : {}), source: draft.source, people },
  };
}

/** A new game with its people and no structures yet. */
export function blankGame(opts: { id: string; values: GameValues; now: string }): MeddlersGame {
  return {
    id: opts.id,
    title: opts.values.title,
    ...(opts.values.context ? { context: opts.values.context } : {}),
    peopleFrom: opts.values.source,
    people: opts.values.people,
    structures: [],
    challenges: [],
    ratings: [],
    createdAt: opts.now,
    updatedAt: opts.now,
  };
}

/** A person added by label (numbered when taken), or why not. */
export function withPerson(
  game: MeddlersGame,
  label: string
): { game: MeddlersGame; personId: string } | { problem: string } {
  if (!oneLine(label)) return { problem: "Type a name or a label." };
  if (game.people.length >= MEDDLERS_MAX.people) {
    return { problem: `A game holds ${MEDDLERS_MAX.people} people at most.` };
  }
  const id = nextId(
    "person",
    game.people.map((p) => p.id)
  );
  const taken = new Set(game.people.map((p) => labelKey(p.label)));
  return {
    game: { ...game, people: [...game.people, { id, label: uniqueLabel(label, taken) }] },
    personId: id,
  };
}

/** The person gone from the game and from every team they were in. */
export function withoutPerson(game: MeddlersGame, personId: string): MeddlersGame {
  return {
    ...game,
    people: game.people.filter((p) => p.id !== personId),
    structures: game.structures.map((s) => ({
      ...s,
      teams: s.teams.map((t) =>
        t.people.includes(personId) ? { ...t, people: t.people.filter((id) => id !== personId) } : t
      ),
    })),
  };
}

/* ── Structures and teams ─────────────────────────────────────────── */

export const structureOf = (game: MeddlersGame, id: string | null | undefined) =>
  game.structures.find((s) => s.id === id);

/** The game's structure marked as how it is today. */
export const todayStructure = (game: MeddlersGame) => game.structures.find((s) => s.today);

/** Why another structure can't be added (null when it can). */
export function structureRoomProblem(game: MeddlersGame): string | null {
  return game.structures.length >= MEDDLERS_MAX.structures
    ? `A game holds ${MEDDLERS_MAX.structures} structures at most.`
    : null;
}

/** A new structure with these teams (each id team-1 …), or why not. */
export function withStructure(
  game: MeddlersGame,
  draft: { name: string; today?: boolean; teams?: readonly { name: string; type?: OrgTeamType }[] }
): { game: MeddlersGame; structureId: string } | { problem: string } {
  const full = structureRoomProblem(game);
  if (full) return { problem: full };
  const name = oneLine(draft.name);
  if (!name) return { problem: "Name the structure." };
  if (name.length > NAME_MAX)
    return { problem: `A structure's name is ${NAME_MAX} characters at most.` };
  if (draft.today && todayStructure(game)) {
    return { problem: `${todayStructure(game)!.name} is already marked as how it is today.` };
  }
  const named = (draft.teams ?? []).flatMap((t) => {
    const teamName = text(t.name, NAME_MAX);
    return teamName ? [{ name: teamName, type: t.type }] : [];
  });
  // Each team once, ignoring case, as adding or renaming a team checks.
  const twin = named.find((t, i) =>
    named.slice(0, i).some((x) => labelKey(x.name) === labelKey(t.name))
  );
  if (twin) return { problem: `${twin.name} is already a team in ${name}.` };
  const teams: MeddlersTeam[] = named.slice(0, MEDDLERS_MAX.teams).map((t, i) => ({
    id: `team-${i + 1}`,
    name: t.name,
    ...(t.type ? { type: t.type } : {}),
    people: [],
  }));
  const id = nextId(
    "structure",
    game.structures.map((s) => s.id)
  );
  const structure: MeddlersStructure = {
    id,
    name,
    ...(draft.today ? { today: true as const } : {}),
    teams,
  };
  return { game: { ...game, structures: [...game.structures, structure] }, structureId: id };
}

/** One structure changed by `fn`; a structure that isn't there leaves the game as it is. */
export function withStructureChange(
  game: MeddlersGame,
  id: string,
  fn: (s: MeddlersStructure) => MeddlersStructure
): MeddlersGame {
  if (!structureOf(game, id)) return game;
  return { ...game, structures: game.structures.map((s) => (s.id === id ? fn(s) : s)) };
}

/** The structure marked as how it is today (and no other), or unmarked. */
export function withToday(game: MeddlersGame, id: string, today: boolean): MeddlersGame {
  return {
    ...game,
    structures: game.structures.map((s) => {
      const next: MeddlersStructure = { ...s };
      if (s.id === id && today) next.today = true;
      else delete next.today;
      return next;
    }),
  };
}

/** A copy of the structure (its teams and who is in them), named "<name> (copy)", not marked as today. */
export function withCopy(
  game: MeddlersGame,
  id: string
): { game: MeddlersGame; structureId: string } | { problem: string } {
  const source = structureOf(game, id);
  if (!source) return { problem: "That structure isn't here any more." };
  const full = structureRoomProblem(game);
  if (full) return { problem: full };
  const structureId = nextId(
    "structure",
    game.structures.map((s) => s.id)
  );
  const copy: MeddlersStructure = {
    id: structureId,
    name: cutText(`${source.name} (copy)`, NAME_MAX).trimEnd(),
    teams: source.teams.map((t) => ({ ...t, people: [...t.people] })),
    ...(source.note ? { note: source.note } : {}),
  };
  return { game: { ...game, structures: [...game.structures, copy] }, structureId };
}

/** The structure gone, with its ratings, and the choice if it was the one chosen. */
export function withoutStructure(game: MeddlersGame, id: string): MeddlersGame {
  const next: MeddlersGame = {
    ...game,
    structures: game.structures.filter((s) => s.id !== id),
    ratings: game.ratings.filter((r) => r.structureId !== id),
  };
  if (next.chosenId === id) delete next.chosenId;
  return next;
}

/** A team added to a structure, or why not. */
export function withTeam(
  game: MeddlersGame,
  structureId: string,
  name: string,
  type?: OrgTeamType
): { game: MeddlersGame; teamId: string } | { problem: string } {
  const s = structureOf(game, structureId);
  if (!s) return { problem: "That structure isn't here any more." };
  const n = oneLine(name);
  if (!n) return { problem: "Name the team." };
  if (n.length > NAME_MAX) return { problem: `A team's name is ${NAME_MAX} characters at most.` };
  if (s.teams.length >= MEDDLERS_MAX.teams) {
    return { problem: `A structure holds ${MEDDLERS_MAX.teams} teams at most.` };
  }
  if (s.teams.some((t) => labelKey(t.name) === labelKey(n))) {
    return { problem: `${n} is already a team in ${s.name}.` };
  }
  const teamId = nextId(
    "team",
    s.teams.map((t) => t.id)
  );
  return {
    game: withStructureChange(game, structureId, (x) => ({
      ...x,
      teams: [...x.teams, { id: teamId, name: n, ...(type ? { type } : {}), people: [] }],
    })),
    teamId,
  };
}

/**
 * Why a team of the structure can't be renamed to `name`, or null: it needs
 * a name of at most NAME_MAX characters that no other team in the structure
 * has (ignoring case), as adding a team checks.
 */
export function teamNameProblem(
  game: MeddlersGame,
  structureId: string,
  teamId: string,
  name: string
): string | null {
  const s = structureOf(game, structureId);
  if (!s) return "That structure isn't here any more.";
  const n = oneLine(name);
  if (!n) return "Name the team.";
  if (n.length > NAME_MAX) return `A team's name is ${NAME_MAX} characters at most.`;
  if (s.teams.some((t) => t.id !== teamId && labelKey(t.name) === labelKey(n))) {
    return `${n} is already a team in ${s.name}.`;
  }
  return null;
}

/** A team's name or type changed; a name another team in the structure has is left out. */
export function withTeamChange(
  game: MeddlersGame,
  structureId: string,
  teamId: string,
  patch: { name?: string; type?: OrgTeamType | null }
): MeddlersGame {
  const rename =
    patch.name !== undefined && !teamNameProblem(game, structureId, teamId, patch.name);
  return withStructureChange(game, structureId, (s) => ({
    ...s,
    teams: s.teams.map((t) => {
      if (t.id !== teamId) return t;
      const next: MeddlersTeam = { ...t };
      if (rename && patch.name !== undefined) next.name = oneLine(patch.name);
      if (patch.type === null) delete next.type;
      else if (patch.type) next.type = patch.type;
      return next;
    }),
  }));
}

/** The team gone from the structure; its people are not placed any more. */
export const withoutTeam = (game: MeddlersGame, structureId: string, teamId: string) =>
  withStructureChange(game, structureId, (s) => ({
    ...s,
    teams: s.teams.filter((t) => t.id !== teamId),
  }));

/** The person placed in a team of the structure (null: not placed), and in no other team of it. */
export function withPlacement(
  game: MeddlersGame,
  structureId: string,
  personId: string,
  teamId: string | null
): MeddlersGame {
  return withStructureChange(game, structureId, (s) => ({
    ...s,
    teams: s.teams.map((t) => {
      const without = t.people.filter((id) => id !== personId);
      if (t.id === teamId) return { ...t, people: [...without, personId] };
      return without.length === t.people.length ? t : { ...t, people: without };
    }),
  }));
}

/** The game's people not in any team of the structure. */
export function unplacedIn(game: MeddlersGame, s: MeddlersStructure): MeddlersPerson[] {
  const placed = new Set(s.teams.flatMap((t) => t.people));
  return game.people.filter((p) => !placed.has(p.id));
}

/** A board lane's label: the name cut to 40 characters with "…". */
const laneLabel = (name: string) => (name.length > 40 ? `${name.slice(0, 39).trimEnd()}…` : name);

/** The structure's board: its teams as columns, and "Not placed" for the rest. */
export function boardLayout(s: MeddlersStructure): BoardLayout {
  return {
    id: "meddlers",
    name: s.name.length > 60 ? s.name.slice(0, 60) : s.name || "Structure",
    columns: s.teams.map((t) => ({
      id: t.id,
      label: laneLabel(t.name),
      ...(t.name.length > 40 ? { hint: t.name } : {}),
    })),
    tray: { label: "Not placed" },
    cardMax: MEDDLERS_MAX.people,
  };
}

/** Each person as a card: in their team's column, in the order the team lists them, or in the tray. */
export function boardCards(game: MeddlersGame, s: MeddlersStructure): BoardCard[] {
  const out: BoardCard[] = [];
  for (const t of s.teams) {
    t.people.forEach((pid, i) => {
      const p = game.people.find((x) => x.id === pid);
      if (p) out.push({ id: p.id, text: p.label, col: t.id, order: i });
    });
  }
  unplacedIn(game, s).forEach((p, i) => out.push({ id: p.id, text: p.label, col: null, order: i }));
  return out;
}

/** The moved card's person placed where the board put them. */
export function withCardPlaced(
  game: MeddlersGame,
  structureId: string,
  cards: readonly BoardCard[],
  moved: string
): MeddlersGame {
  const card = cards.find((c) => c.id === moved);
  if (!card) return game;
  return withPlacement(game, structureId, moved, card.col);
}

/**
 * The structure with each group (by label) put into its teams in turn,
 * after the people already there: the plan Spread people evenly applies.
 */
export function withGroups(
  game: MeddlersGame,
  structureId: string,
  groups: readonly (readonly string[])[]
): MeddlersGame {
  const s = structureOf(game, structureId);
  if (!s || s.teams.length === 0) return game;
  let next = game;
  groups.forEach((group, i) => {
    const team = s.teams[i % s.teams.length];
    for (const label of group) {
      const p = game.people.find((x) => labelKey(x.label) === labelKey(label));
      if (p) next = withPlacement(next, structureId, p.id, team.id);
    }
  });
  return next;
}

/** A person's role for balancing: the roster's role by name, or a role label without its number. */
export function roleOf(
  game: MeddlersGame,
  p: MeddlersPerson,
  roster: readonly TeamMember[]
): string | undefined {
  if (p.memberId) {
    const role = roster.find((m) => m.id === p.memberId)?.role;
    return role?.trim() || undefined;
  }
  if (game.peopleFrom === "roles") {
    const base = p.label.replace(/\s+\d+$/, "").trim();
    return base && base !== "Person" ? base : undefined;
  }
  return undefined;
}

/* ── Challenges and ratings ───────────────────────────────────────── */

export const challengeOf = (game: MeddlersGame, id: string | null | undefined) =>
  game.challenges.find((c) => c.id === id);

/** A challenge added, or why not. */
export function withChallenge(
  game: MeddlersGame,
  line: string,
  deckId?: string
): { game: MeddlersGame; challengeId: string } | { problem: string } {
  const t = text(line, MEDDLERS_MAX.challenge);
  if (!t) return { problem: "Write the challenge." };
  if (game.challenges.length >= MEDDLERS_MAX.challenges) {
    return { problem: `A game holds ${MEDDLERS_MAX.challenges} challenges at most.` };
  }
  if (game.challenges.some((c) => cardKey(c.text) === cardKey(t))) {
    return { problem: "That challenge is already in the game." };
  }
  const challengeId = nextId(
    "challenge",
    game.challenges.map((c) => c.id)
  );
  return {
    game: {
      ...game,
      challenges: [...game.challenges, { id: challengeId, text: t, ...(deckId ? { deckId } : {}) }],
    },
    challengeId,
  };
}

/** Challenge `id` in other words, its ratings kept; or why not. */
export function withChallengeText(
  game: MeddlersGame,
  id: string,
  line: string
): { game: MeddlersGame } | { problem: string } {
  const t = text(line, MEDDLERS_MAX.challenge);
  if (!t) return { problem: "Write the challenge." };
  if (game.challenges.some((c) => c.id !== id && cardKey(c.text) === cardKey(t))) {
    return { problem: "That challenge is already in the game." };
  }
  if (!challengeOf(game, id)) return { problem: "That challenge isn't in the game any more." };
  return {
    game: {
      ...game,
      challenges: game.challenges.map((c) => (c.id === id && c.text !== t ? { ...c, text: t } : c)),
    },
  };
}

/** The challenge gone, with its ratings. */
export const withoutChallenge = (game: MeddlersGame, id: string): MeddlersGame => ({
  ...game,
  challenges: game.challenges.filter((c) => c.id !== id),
  ratings: game.ratings.filter((r) => r.challengeId !== id),
});

export const ratingOf = (game: MeddlersGame, structureId: string, challengeId: string) =>
  game.ratings.find((r) => r.structureId === structureId && r.challengeId === challengeId);

/** The rating of one structure against one challenge, set (replacing the one there). */
export function withRating(game: MeddlersGame, rating: MeddlersRating): MeddlersGame {
  const others = game.ratings.filter(
    (r) => !(r.structureId === rating.structureId && r.challengeId === rating.challengeId)
  );
  return {
    ...game,
    ratings: [...others, { ...rating, score: Math.round(rating.score * 10) / 10 }],
  };
}

export interface StructureScore {
  structureId: string;
  name: string;
  /** The mean of its ratings, one decimal; null with none. */
  mean: number | null;
  /** Its lowest rating; null with none. */
  lowest: number | null;
  rated: number;
}

/** Each structure's mean and lowest score across the challenges rated. */
export function compareStructures(game: MeddlersGame): StructureScore[] {
  return game.structures.map((s) => {
    const scores = game.ratings
      .filter((r) => r.structureId === s.id && challengeOf(game, r.challengeId))
      .map((r) => r.score);
    const mean =
      scores.length > 0
        ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
        : null;
    return {
      structureId: s.id,
      name: s.name,
      mean,
      lowest: scores.length > 0 ? Math.min(...scores) : null,
      rated: scores.length,
    };
  });
}

/**
 * Said under Compare and in the export while a structure isn't rated on
 * every challenge: "The comparison isn't complete: Today and By journey
 * aren't rated on every challenge yet, so the means leave some challenges
 * out." Null once every structure is (or with no challenge yet).
 */
export function incompleteComparison(game: MeddlersGame): string | null {
  const total = game.challenges.length;
  if (total === 0) return null;
  const names = compareStructures(game)
    .filter((c) => c.rated < total)
    .map((c) => c.name.replace(/\s+/g, " ").trim());
  if (names.length === 0) return null;
  return `The comparison isn't complete: ${listAnd(names)} ${
    names.length === 1 ? "isn't" : "aren't"
  } rated on every challenge yet, so the means leave some challenges out.`;
}

/** What's still open in each structure, one plain sentence each (structures with nothing open left out). */
export function structureGaps(
  game: MeddlersGame
): { structureId: string; name: string; lines: string[] }[] {
  return game.structures
    .map((s) => {
      const lines: string[] = [];
      const placed = s.teams.reduce((n, t) => n + t.people.length, 0);
      if (s.teams.length === 0) lines.push("It has no teams yet.");
      else if (placed === 0) lines.push("Nobody is placed in it yet.");
      else {
        const unplaced = unplacedIn(game, s).length;
        if (unplaced > 0) {
          lines.push(`${peopleCount(unplaced)} ${unplaced === 1 ? "isn't" : "aren't"} placed yet.`);
        }
        for (const t of s.teams) {
          if (t.people.length === 0) lines.push(`${t.name} has nobody in it.`);
          else if (t.people.length > TEAM_SIZE_LIMIT) {
            lines.push(
              `${t.name} has ${peopleCount(t.people.length)}. Nine is a common upper limit for one team.`
            );
          }
        }
      }
      return { structureId: s.id, name: s.name, lines };
    })
    .filter((g) => g.lines.length > 0);
}

/**
 * The game with this structure chosen. Choosing another one lets go of the
 * plan made from the old choice (the reteaming itself stays in Reteaming),
 * so Plan the move is offered for the new one.
 */
export function withChosen(game: MeddlersGame, structureId: string): MeddlersGame {
  const next: MeddlersGame = { ...game, chosenId: structureId };
  if (game.chosenId !== structureId) delete next.reteamingId;
  return next;
}

/* ── Going on: a reteaming plan and the team map ──────────────────── */

/** Where each person is in a structure: label → team name, or null when not placed. */
export function placementOf(
  s: MeddlersStructure,
  people: readonly MeddlersPerson[]
): Map<string, string | null> {
  const out = new Map<string, string | null>();
  for (const p of people) {
    const team = s.teams.find((t) => t.people.includes(p.id));
    out.set(p.label, team ? team.name : null);
  }
  return out;
}

/** How many people have labels rather than names (roles and placeholders), for Plan the move's line. */
export function labelOnlyCount(game: MeddlersGame): number {
  if (game.peopleFrom === "typed") return 0;
  return game.people.filter((p) => !p.memberId).length;
}

/** The two structures' team names, each once (ignoring case), today's first. */
function teamsOfBoth(a: MeddlersStructure, b: MeddlersStructure): string[] {
  const out: string[] = [];
  for (const t of [...a.teams, ...b.teams]) {
    if (!out.some((x) => labelKey(x) === labelKey(t.name))) out.push(t.name);
  }
  return out;
}

/**
 * A reteaming (an idea, with an empty checklist) from today's structure to
 * the chosen one: its teams are both structures' teams, each person moves
 * from their team today to their team in the chosen one, and its pattern is
 * the one the moves look like. Or why not.
 */
export function planFromChoice(
  game: MeddlersGame,
  opts: { id: string; now: string; personId: () => string }
): { reteaming: Reteaming } | { problem: string } {
  const chosen = structureOf(game, game.chosenId);
  if (!chosen) return { problem: "Choose a structure first." };
  const today = todayStructure(game);
  if (!today) return { problem: "Mark the structure that's how it is today first." };
  if (today.id === chosen.id) {
    return { problem: "The structure chosen is how it is today, so nobody moves." };
  }
  const teams = teamsOfBoth(today, chosen);
  if (teams.length === 0) return { problem: "Add teams to the structures first." };
  if (teams.length > RETEAMING_MAX.teams) {
    return {
      problem: `The two structures have ${teams.length} teams between them, more than a reteaming holds (${RETEAMING_MAX.teams}).`,
    };
  }
  const before: Placement = placementOf(today, game.people);
  const after: Placement = placementOf(chosen, game.people);
  const spelt = (name: string | null) =>
    name ? teams.find((t) => labelKey(t) === labelKey(name)) : undefined;
  const people = game.people.slice(0, RETEAMING_MAX.people).map((p) => {
    const from = spelt(before.get(p.label) ?? null);
    const to = spelt(after.get(p.label) ?? null);
    return {
      id: opts.personId(),
      label: cutText(p.label, RETEAMING_MAX.label).trimEnd(),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
    };
  });
  const why = game.context ? cutText(game.context, RETEAMING_MAX.why).trimEnd() : undefined;
  return {
    reteaming: {
      id: opts.id,
      title: cutText(`Move to ${chosen.name}`, RETEAMING_MAX.title).trimEnd(),
      pattern: suggestPattern(before, after) ?? "one-by-one",
      status: "idea",
      ...(why ? { why } : {}),
      teams,
      people,
      checklist: [],
      createdAt: opts.now,
      updatedAt: opts.now,
    },
  };
}

/**
 * The chosen structure's teams that aren't on the map yet (by name, ignoring
 * case), as new map teams with their types; their members are the people
 * added by name, under the roster's current name.
 */
export function mapTeamsFromChoice(
  game: MeddlersGame,
  orgTeams: readonly OrgTeam[],
  roster: readonly TeamMember[],
  opts: { newId: () => string; now: string }
): OrgTeam[] {
  const chosen = structureOf(game, game.chosenId);
  if (!chosen) return [];
  const real = realMembers(roster);
  const out: OrgTeam[] = [];
  for (const t of chosen.teams) {
    if (teamByName(orgTeams, t.name) || out.some((o) => labelKey(o.name) === labelKey(t.name))) {
      continue;
    }
    const members = t.people.flatMap((pid) => {
      const p = game.people.find((x) => x.id === pid);
      const m = p?.memberId ? real.find((r) => r.id === p.memberId) : undefined;
      return m ? [oneLine(m.name)] : [];
    });
    out.push({
      ...newOrgTeam(t.name, opts.newId(), opts.now),
      ...(t.type ? { type: t.type } : {}),
      ...(members.length > 0 ? { members } : {}),
    });
  }
  return out;
}

/* ── Undo: putting back what a change took, into the game as it is now ── */

/*
 * Each Undo takes back only its own change, against the game as it is when
 * Undo is pressed: a removed item goes back at its old place (and into the
 * teams or ratings it had, where those are still there), an added one goes,
 * and every other edit made in between stays. An id or a label someone else
 * has taken since is renumbered; a list that's full since says why (shown
 * by the page), and a change that's already gone is nothing to take back.
 */

/** What removing a person takes: the person, where they stood, and the teams they were in. */
export interface RemovedPerson {
  person: MeddlersPerson;
  index: number;
  teams: { structureId: string; teamId: string; at: number }[];
}

/** What `withoutPerson` takes from the game, read before it runs (null: not in the game). */
export function removedPerson(game: MeddlersGame, personId: string): RemovedPerson | null {
  const index = game.people.findIndex((p) => p.id === personId);
  if (index < 0) return null;
  const teams = game.structures.flatMap((s) =>
    s.teams.flatMap((t) => {
      const at = t.people.indexOf(personId);
      return at >= 0 ? [{ structureId: s.id, teamId: t.id, at }] : [];
    })
  );
  return { person: game.people[index], index, teams };
}

/** The person back at their place, and in each of their teams still there; why not when the game is full. */
export function withPersonBack(game: MeddlersGame, removed: RemovedPerson): MeddlersGame | string {
  if (game.people.length >= MEDDLERS_MAX.people) {
    return `A game holds ${MEDDLERS_MAX.people} people at most, so ${removed.person.label} can't come back.`;
  }
  const ids = game.people.map((p) => p.id);
  const id = ids.includes(removed.person.id) ? nextId("person", ids) : removed.person.id;
  const label = uniqueLabel(
    removed.person.label,
    new Set(game.people.map((p) => labelKey(p.label)))
  );
  const people = [...game.people];
  people.splice(Math.min(removed.index, people.length), 0, { ...removed.person, id, label });
  const structures = game.structures.map((s) => {
    const back = removed.teams.find(
      (x) => x.structureId === s.id && s.teams.some((t) => t.id === x.teamId)
    );
    if (!back) return s;
    return {
      ...s,
      teams: s.teams.map((t) => {
        if (t.id !== back.teamId) return t;
        const members = [...t.people];
        members.splice(Math.min(back.at, members.length), 0, id);
        return { ...t, people: members };
      }),
    };
  });
  return { ...game, people, structures };
}

/** What removing a structure takes: it, where it stood, its ratings and whether it was the one chosen. */
export interface RemovedStructure {
  structure: MeddlersStructure;
  index: number;
  ratings: MeddlersRating[];
  chosen: boolean;
}

/** What `withoutStructure` takes from the game, read before it runs (null: not in the game). */
export function removedStructure(game: MeddlersGame, id: string): RemovedStructure | null {
  const index = game.structures.findIndex((s) => s.id === id);
  if (index < 0) return null;
  return {
    structure: game.structures[index],
    index,
    ratings: game.ratings.filter((r) => r.structureId === id),
    chosen: game.chosenId === id,
  };
}

/**
 * The structure back at its place, with the people still in the game, its
 * ratings of the challenges still there, its "today" mark unless another
 * structure has it now, and chosen again unless another one is; why not
 * when the game is full.
 */
export function withStructureBack(
  game: MeddlersGame,
  removed: RemovedStructure
): MeddlersGame | string {
  if (game.structures.length >= MEDDLERS_MAX.structures) {
    return `A game holds ${MEDDLERS_MAX.structures} structures at most, so ${removed.structure.name} can't come back.`;
  }
  const ids = game.structures.map((s) => s.id);
  const id = ids.includes(removed.structure.id) ? nextId("structure", ids) : removed.structure.id;
  const inGame = new Set(game.people.map((p) => p.id));
  const { today, ...rest } = removed.structure;
  const structure: MeddlersStructure = {
    ...rest,
    id,
    ...(today && !todayStructure(game) ? { today: true as const } : {}),
    teams: rest.teams.map((t) => ({ ...t, people: t.people.filter((pid) => inGame.has(pid)) })),
  };
  const structures = [...game.structures];
  structures.splice(Math.min(removed.index, structures.length), 0, structure);
  const challenges = new Set(game.challenges.map((c) => c.id));
  const next: MeddlersGame = {
    ...game,
    structures,
    ratings: [
      ...game.ratings,
      ...removed.ratings
        .filter((r) => challenges.has(r.challengeId))
        .map((r) => ({ ...r, structureId: id })),
    ],
  };
  if (removed.chosen && !structureOf(game, game.chosenId)) next.chosenId = id;
  return next;
}

/** What removing a team takes: it and where it stood in its structure. */
export interface RemovedTeam {
  structureId: string;
  team: MeddlersTeam;
  index: number;
}

/** What `withoutTeam` takes from the game, read before it runs (null: not there). */
export function removedTeam(
  game: MeddlersGame,
  structureId: string,
  teamId: string
): RemovedTeam | null {
  const s = structureOf(game, structureId);
  const index = s ? s.teams.findIndex((t) => t.id === teamId) : -1;
  if (!s || index < 0) return null;
  return { structureId, team: s.teams[index], index };
}

/**
 * The team back at its place in its structure, with its people who are
 * still in the game and not placed in another of its teams since; why not
 * when the structure is gone or full, or another team has its name now.
 */
export function withTeamBack(game: MeddlersGame, removed: RemovedTeam): MeddlersGame | string {
  const s = structureOf(game, removed.structureId);
  const name = removed.team.name;
  if (!s) return `That structure isn't here any more, so ${name} can't come back.`;
  if (s.teams.length >= MEDDLERS_MAX.teams) {
    return `A structure holds ${MEDDLERS_MAX.teams} teams at most, so ${name} can't come back.`;
  }
  if (s.teams.some((t) => labelKey(t.name) === labelKey(name))) {
    return `${name} is already a team in ${s.name}.`;
  }
  const ids = s.teams.map((t) => t.id);
  const id = ids.includes(removed.team.id) ? nextId("team", ids) : removed.team.id;
  const inGame = new Set(game.people.map((p) => p.id));
  const placed = new Set(s.teams.flatMap((t) => t.people));
  const team: MeddlersTeam = {
    ...removed.team,
    id,
    people: removed.team.people.filter((pid) => inGame.has(pid) && !placed.has(pid)),
  };
  return withStructureChange(game, s.id, (x) => {
    const teams = [...x.teams];
    teams.splice(Math.min(removed.index, teams.length), 0, team);
    return { ...x, teams };
  });
}

/** What removing a challenge takes: it, where it stood, and its ratings. */
export interface RemovedChallenge {
  challenge: MeddlersChallenge;
  index: number;
  ratings: MeddlersRating[];
}

/** What `withoutChallenge` takes from the game, read before it runs (null: not in the game). */
export function removedChallenge(game: MeddlersGame, id: string): RemovedChallenge | null {
  const index = game.challenges.findIndex((c) => c.id === id);
  if (index < 0) return null;
  return {
    challenge: game.challenges[index],
    index,
    ratings: game.ratings.filter((r) => r.challengeId === id),
  };
}

/**
 * The challenge back at its place, with its ratings of the structures still
 * there; why not when it's in the game again or the game is full.
 */
export function withChallengeBack(
  game: MeddlersGame,
  removed: RemovedChallenge
): MeddlersGame | string {
  const key = cardKey(removed.challenge.text);
  if (game.challenges.some((c) => cardKey(c.text) === key)) {
    return "That challenge is already in the game.";
  }
  if (game.challenges.length >= MEDDLERS_MAX.challenges) {
    return `A game holds ${MEDDLERS_MAX.challenges} challenges at most, so this one can't come back.`;
  }
  const ids = game.challenges.map((c) => c.id);
  const id = ids.includes(removed.challenge.id) ? nextId("challenge", ids) : removed.challenge.id;
  const challenges = [...game.challenges];
  challenges.splice(Math.min(removed.index, challenges.length), 0, { ...removed.challenge, id });
  const structures = new Set(game.structures.map((s) => s.id));
  return {
    ...game,
    challenges,
    ratings: [
      ...game.ratings,
      ...removed.ratings
        .filter((r) => structures.has(r.structureId))
        .map((r) => ({ ...r, challengeId: id })),
    ],
  };
}

/** The challenges an accept added taken out again (by id and words), with their ratings; null when none is left. */
export function withoutAddedChallenges(
  game: MeddlersGame,
  added: readonly MeddlersChallenge[]
): MeddlersGame | null {
  const left = added.filter((a) =>
    game.challenges.some((c) => c.id === a.id && cardKey(c.text) === cardKey(a.text))
  );
  return left.length === 0 ? null : left.reduce((g, a) => withoutChallenge(g, a.id), game);
}

/**
 * The ratings a round saved taken out again, each giving way to the one it
 * replaced in `before`. One rated again since stays; null when none is left.
 */
export function withRatingsUndone(
  game: MeddlersGame,
  saved: readonly MeddlersRating[],
  before: MeddlersGame
): MeddlersGame | null {
  const still = saved.filter((r) => {
    const now = ratingOf(game, r.structureId, r.challengeId);
    return now?.score === r.score && now.source === r.source && now.answers === r.answers;
  });
  if (still.length === 0) return null;
  const was = still.flatMap((r) => ratingOf(before, r.structureId, r.challengeId) ?? []);
  const gone = new Set(still.map((r) => ratingOf(game, r.structureId, r.challengeId)));
  return { ...game, ratings: [...game.ratings.filter((r) => !gone.has(r)), ...was] };
}

/** The people a spread placed taken out of those teams again (each still there); null when none is. */
export function withoutPlacements(
  game: MeddlersGame,
  structureId: string,
  placed: readonly { personId: string; teamId: string }[]
): MeddlersGame | null {
  const s = structureOf(game, structureId);
  if (!s) return null;
  const still = placed.filter((x) =>
    s.teams.some((t) => t.id === x.teamId && t.people.includes(x.personId))
  );
  return still.length === 0
    ? null
    : still.reduce((g, x) => withPlacement(g, structureId, x.personId, null), game);
}
