/**
 * Refinement with several teams (the tools plan's phase 3, P3.10 B2): a
 * session where each story the backlog holds gets a likely team, the other
 * teams it also needs and a question for one of them, and a story that
 * needs more than one team goes to the Dependency Map.
 *
 * Pure and server-safe (no React, zod or store), so the Refinement page,
 * its Markdown and Amr's refinement verbs read and change a session the
 * same way. Synced rows skip importJSON, so every reader of
 * `multiTeamRefinements` goes through `readMultiTeamRefinements`.
 */

import { nanoid } from "nanoid";
import {
  ENTITY_ROW_MAX_BYTES,
  HANDOFF_ROUTE_IDS,
  MULTI_TEAM_REFINEMENT_MAX as MAX,
  MULTI_TEAM_REFINEMENT_STATUSES,
  type HandoffLink,
  type MultiTeamPick,
  type MultiTeamRefinement,
  type Story,
} from "@/lib/stores/workspace-types";
import { nameKey } from "@/lib/team/names";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import type { Validation } from "@/lib/utils/form";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { unitAfter } from "@/lib/utils/unit-after";
import { isReady, isUnsized } from "./story-state";

/** The tool a dependency sent from a session points back to (`?session=` opens it). */
export const REFINEMENT_TOOL = "refinement";

/** The one route a story that needs several teams takes. */
export const DEPENDENCY_ROUTE = "dependency";

/** Fewest teams a session holds. */
export const MULTI_TEAM_MIN_TEAMS = 2;

/** Why a story's dependency can't be sent. */
export const DEPENDENCY_EXAMPLE_REASON = "Example stories aren't sent to the Dependency Map.";
export const DEPENDENCY_NO_TEAM_REASON =
  "Pick its likely team first: that team owns the dependency.";

/** A write that would take the session past the row cap. */
export const SESSION_TOO_BIG =
  "This refinement session is too big to save. Shorten or remove some questions.";

/**
 * Where the idea comes from (Decision D5: a plain line with a link, no
 * licence), at the foot of the summary and in the Markdown. The words on
 * the page are our own.
 */
export const MULTI_TEAM_CREDIT = {
  text: "After the Overall Retrospective and multi-team refinement in LeSS (Large-Scale Scrum).",
  url: "https://less.works/",
} as const;

type Row = Record<string, unknown>;

const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);

const isId = (v: unknown): v is string => typeof v === "string" && v !== "" && v.length <= 64;

const isDay = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
};

/** One line of text, runs of spaces collapsed, cut to `max`; "" for anything else. */
export function oneLine(v: unknown, max: number): string {
  return typeof v === "string" ? cutText(v.replace(/\s+/g, " ").trim(), max).trimEnd() : "";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-01" → "1 Dec 2026" (the same on every device and the server); the day as given otherwise. */
export function dayLabel(day: string): string {
  if (!isDay(day)) return day;
  const [y, m, d] = day.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** The title a new session gets: "Refinement 1 Dec 2026". */
export function defaultSessionTitle(day: string): string {
  return day ? `Refinement ${dayLabel(day)}` : "Refinement";
}

/* -------------------------------------------------------------------------- */
/*  Teams                                                                     */
/* -------------------------------------------------------------------------- */

/** Team names as a session keeps them: one line each, cut, once each ignoring case, at most MAX.teams. */
export function cleanTeams(raw: readonly unknown[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const t of raw) {
    if (out.length >= MAX.teams) break;
    const name = oneLine(t, MAX.team);
    if (!name || seen.has(nameKey(name))) continue;
    seen.add(nameKey(name));
    out.push(name);
  }
  return out;
}

/** The session's own spelling of `name`, matched ignoring case; undefined when it isn't one of them. */
export function sessionTeam(teams: readonly string[], name: unknown): string | undefined {
  if (typeof name !== "string") return undefined;
  const key = nameKey(name.replace(/\s+/g, " "));
  return key ? teams.find((t) => nameKey(t) === key) : undefined;
}

/** Each of `names` that is one of the session's teams, in its spelling, once, without `except`. */
function teamsOf(
  teams: readonly string[],
  names: readonly unknown[],
  except: string | undefined
): string[] {
  const out: string[] = [];
  for (const n of names) {
    const t = sessionTeam(teams, n);
    if (t && t !== except && !out.includes(t)) out.push(t);
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/*  Reading                                                                   */
/* -------------------------------------------------------------------------- */

const isRouteId = (v: unknown): v is HandoffLink["route"] =>
  typeof v === "string" && (HANDOFF_ROUTE_IDS as readonly string[]).includes(v);

/** Stored hand-off links rebuilt from known fields, one per route; undefined for none. */
function readLinks(raw: unknown): HandoffLink[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: HandoffLink[] = [];
  for (const l of raw) {
    if (!isRow(l) || !isRouteId(l.route) || !isId(l.targetId) || typeof l.at !== "string") {
      continue;
    }
    const link: HandoffLink = { route: l.route, targetId: l.targetId, at: l.at };
    const at = out.findIndex((x) => x.route === link.route);
    if (at >= 0) out[at] = link;
    else out.push(link);
  }
  return out.length > 0 ? out : undefined;
}

/** A pick with only the fields that hold something, or null when nothing is left. */
function compactPick(p: MultiTeamPick): MultiTeamPick | null {
  const out: MultiTeamPick = { storyId: p.storyId };
  if (p.team) out.team = p.team;
  if (p.also && p.also.length > 0) out.also = [...p.also];
  if (p.question) {
    out.question = p.question;
    if (p.questionFor) out.questionFor = p.questionFor;
  }
  if (p.sentTo && p.sentTo.length > 0) out.sentTo = [...p.sentTo];
  return out.team || out.also || out.question || out.sentTo ? out : null;
}

function readPick(raw: unknown, teams: readonly string[]): MultiTeamPick | null {
  if (!isRow(raw) || !isId(raw.storyId)) return null;
  const team = sessionTeam(teams, raw.team);
  const question = oneLine(raw.question, MAX.question);
  return compactPick({
    storyId: raw.storyId,
    team,
    also: teamsOf(teams, Array.isArray(raw.also) ? raw.also : [], team).slice(0, MAX.also),
    question,
    questionFor: question ? sessionTeam(teams, raw.questionFor) : undefined,
    sentTo: readLinks(raw.sentTo),
  });
}

/**
 * One stored session as the page and the verbs use it, or null when it has
 * no id, no day or fewer than two teams. Picks for a story that is no longer
 * in `storyIds` (when given) are dropped, and so is a team the session
 * doesn't have; one pick per story; every list capped.
 */
export function readMultiTeamRefinement(
  raw: unknown,
  storyIds?: ReadonlySet<string> | null
): MultiTeamRefinement | null {
  if (!isRow(raw) || !isId(raw.id)) return null;
  const createdAt = typeof raw.createdAt === "string" ? raw.createdAt : "";
  const updatedAt = typeof raw.updatedAt === "string" ? raw.updatedAt : createdAt;
  const date = isDay(raw.date)
    ? raw.date
    : isDay(createdAt.slice(0, 10))
      ? createdAt.slice(0, 10)
      : "";
  if (!date) return null;
  const teams = cleanTeams(Array.isArray(raw.teams) ? raw.teams : []);
  if (teams.length < MULTI_TEAM_MIN_TEAMS) return null;
  const picks: MultiTeamPick[] = [];
  const seen = new Set<string>();
  for (const p of Array.isArray(raw.picks) ? raw.picks : []) {
    if (picks.length >= MAX.picks) break;
    const pick = readPick(p, teams);
    if (!pick || seen.has(pick.storyId)) continue;
    if (storyIds && !storyIds.has(pick.storyId)) continue;
    seen.add(pick.storyId);
    picks.push(pick);
  }
  const status = (MULTI_TEAM_REFINEMENT_STATUSES as readonly unknown[]).includes(raw.status)
    ? (raw.status as MultiTeamRefinement["status"])
    : "closed";
  const session: MultiTeamRefinement = {
    id: raw.id,
    title: oneLine(raw.title, MAX.title) || defaultSessionTitle(date),
    date,
    teams,
    picks,
    status,
    createdAt,
    updatedAt,
  };
  if (status === "closed")
    session.closedAt = typeof raw.closedAt === "string" ? raw.closedAt : updatedAt;
  return session;
}

/** Newest first: by when it was made, then last changed. */
const newerFirst = (a: MultiTeamRefinement, b: MultiTeamRefinement) =>
  b.createdAt.localeCompare(a.createdAt) || b.updatedAt.localeCompare(a.updatedAt);

/**
 * Every stored session, read as above, in stored order. At most one stays
 * open: the newest open one; any other open session reads as closed.
 */
export function readMultiTeamRefinements(
  raw: unknown,
  storyIds?: Iterable<string> | null
): MultiTeamRefinement[] {
  if (!Array.isArray(raw)) return [];
  const ids = storyIds ? new Set(storyIds) : null;
  const seen = new Set<string>();
  const sessions: MultiTeamRefinement[] = [];
  for (const r of raw) {
    const s = readMultiTeamRefinement(r, ids);
    if (!s || seen.has(s.id)) continue;
    seen.add(s.id);
    sessions.push(s);
  }
  const open = sessions.filter((s) => s.status === "open").sort(newerFirst)[0];
  return sessions.map((s) =>
    s.status === "open" && s !== open
      ? { ...s, status: "closed" as const, closedAt: s.closedAt ?? s.updatedAt }
      : s
  );
}

/**
 * The stored sessions still marked open that the reader reads as closed (an
 * older one, opened on another device or by Amr before they synced), in the
 * closed form the reader gives them, changed `now`. Ending the open session
 * writes these too, so what the page shows is what is stored, and the next
 * read can't make one of them the open session again.
 */
export function staleOpenSessions(
  raw: unknown,
  storyIds: Iterable<string> | null | undefined,
  now: string
): MultiTeamRefinement[] {
  if (!Array.isArray(raw)) return [];
  const storedOpen = new Set(
    raw.flatMap((r) => (isRow(r) && r.status === "open" && isId(r.id) ? [r.id] : []))
  );
  return readMultiTeamRefinements(raw, storyIds)
    .filter((s) => s.status === "closed" && storedOpen.has(s.id))
    .map((s) => ({ ...s, updatedAt: now }));
}

/** The open session, if any. */
export function openSession(sessions: readonly MultiTeamRefinement[]): MultiTeamRefinement | null {
  return sessions.find((s) => s.status === "open") ?? null;
}

/** The closed sessions, the one closed last first. */
export function closedSessions(sessions: readonly MultiTeamRefinement[]): MultiTeamRefinement[] {
  const at = (s: MultiTeamRefinement) => s.closedAt ?? s.updatedAt;
  return sessions
    .filter((s) => s.status === "closed")
    .sort((a, b) => at(b).localeCompare(at(a)) || newerFirst(a, b));
}

/**
 * Each session's name where a list must tell them apart (an earlier
 * session's row, its Delete and its Export): its title, numbered when
 * another in the list shares it (ignoring case), "(1)" for the one started
 * first, so a newer one never renumbers the others.
 */
export function sessionNames(
  sessions: readonly Pick<MultiTeamRefinement, "id" | "title" | "createdAt">[]
): Map<string, string> {
  const groups = new Map<string, Pick<MultiTeamRefinement, "id" | "title" | "createdAt">[]>();
  for (const s of sessions) {
    const key = nameKey(s.title);
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const out = new Map<string, string>();
  for (const group of Array.from(groups.values())) {
    if (group.length === 1) {
      out.set(group[0].id, group[0].title);
      continue;
    }
    const oldestFirst = [...group].sort(
      (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)
    );
    oldestFirst.forEach((s, i) => out.set(s.id, `${s.title} (${i + 1})`));
  }
  return out;
}

/** The session's pick for a story, if it has one. */
export function pickFor(
  session: Pick<MultiTeamRefinement, "picks">,
  storyId: string
): MultiTeamPick | undefined {
  return session.picks.find((p) => p.storyId === storyId);
}

/** The teams a story needs: its likely team first, then the others. */
export function teamsNeeded(pick: MultiTeamPick | undefined): string[] {
  if (!pick) return [];
  const out = pick.team ? [pick.team] : [];
  for (const t of pick.also ?? []) if (!out.includes(t)) out.push(t);
  return out;
}

/** A story whose work needs more than one team. */
export function needsSeveralTeams(pick: MultiTeamPick | undefined): boolean {
  return teamsNeeded(pick).length >= 2;
}

/** Whether a session fits a workspace row. */
export function sessionFits(session: MultiTeamRefinement): boolean {
  return jsonBytes(session) <= ENTITY_ROW_MAX_BYTES;
}

/* -------------------------------------------------------------------------- */
/*  Starting and ending                                                       */
/* -------------------------------------------------------------------------- */

export type StartRefusal = "too_few_teams" | "too_many_teams" | "duplicate_team";

/** Why these teams can't start a session (the names as typed), or null. */
export function startProblem(teams: readonly string[]): StartRefusal | null {
  const names = teams.map((t) => oneLine(t, MAX.team)).filter(Boolean);
  const keys = new Set(names.map(nameKey));
  if (keys.size < names.length) return "duplicate_team";
  if (names.length < MULTI_TEAM_MIN_TEAMS) return "too_few_teams";
  if (names.length > MAX.teams) return "too_many_teams";
  return null;
}

export interface StartDraft {
  title: string;
  /** The teams picked or typed, in order. */
  teams: string[];
}

export type StartField = "title" | "teams";

/** The start form's check: a title, and two to eight teams, each once ignoring case. */
export function validateStart(draft: StartDraft): Validation<StartDraft, StartField> {
  const errors: Partial<Record<StartField, string>> = {};
  const title = oneLine(draft.title, MAX.title);
  if (!title) errors.title = "Give the session a title.";
  const teams = draft.teams.map((t) => oneLine(t, MAX.team)).filter(Boolean);
  const problem = startProblem(teams);
  if (problem === "duplicate_team") {
    const twice = teams.find((t, i) => teams.findIndex((u) => nameKey(u) === nameKey(t)) < i);
    errors.teams = `${twice} is in the list twice.`;
  } else if (problem === "too_few_teams") {
    errors.teams = "Pick at least two teams.";
  } else if (problem === "too_many_teams") {
    errors.teams = `Pick ${MAX.teams} teams at most.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: { title, teams } };
}

/** A new session's id, as the workspace CRUD mints them. */
export const newMultiTeamSessionId = (): string => `mtref_${nanoid(8)}`;

/** A new open session with no picks yet. The teams must already pass `startProblem`. */
export function newMultiTeamSession(opts: {
  id: string;
  teams: readonly string[];
  /** The local day it runs. */
  date: string;
  title?: string;
  now: string;
}): MultiTeamRefinement {
  return {
    id: opts.id,
    title: oneLine(opts.title, MAX.title) || defaultSessionTitle(opts.date),
    date: opts.date,
    teams: cleanTeams(opts.teams),
    picks: [],
    status: "open",
    createdAt: opts.now,
    updatedAt: opts.now,
  };
}

/** The session ended ("End session"): closed now, read-only from then on. */
export function endedSession(session: MultiTeamRefinement, now: string): MultiTeamRefinement {
  return { ...session, status: "closed", closedAt: now, updatedAt: now };
}

/** The session open again (Undo of End session). */
export function reopenedSession(session: MultiTeamRefinement, now: string): MultiTeamRefinement {
  const { closedAt: _closed, ...rest } = session;
  void _closed;
  return { ...rest, status: "open", updatedAt: now };
}

/* -------------------------------------------------------------------------- */
/*  Picks                                                                     */
/* -------------------------------------------------------------------------- */

/** A change to one story's pick: a field left out stays as it is. */
export interface PickChange {
  /** The likely team; null for "Not decided". */
  team?: string | null;
  /** The other teams it also needs (the likely team is left out). */
  also?: readonly string[];
  /** The question for another team; "" clears it. */
  question?: string;
  /** The team the question is for; null for none. */
  questionFor?: string | null;
}

export type PickRefusal = "unknown_team" | "too_many_also" | "full";

/**
 * The session with one story's pick changed (`updatedAt` = `now`), or why
 * not: a team the session doesn't have, more other teams than a pick holds
 * (MAX.also, past the likely one), or no room for another story's pick. A
 * pick left with nothing in it goes.
 */
export function withPick(
  session: MultiTeamRefinement,
  storyId: string,
  change: PickChange,
  now: string
): { session: MultiTeamRefinement } | { reason: PickRefusal } {
  const current = pickFor(session, storyId);
  let team = current?.team;
  if (change.team === null) team = undefined;
  else if (change.team !== undefined) {
    team = sessionTeam(session.teams, change.team);
    if (!team) return { reason: "unknown_team" };
  }
  const alsoAsked = change.also ?? current?.also ?? [];
  if (change.also && change.also.some((t) => !sessionTeam(session.teams, t))) {
    return { reason: "unknown_team" };
  }
  const also = teamsOf(session.teams, alsoAsked, team);
  if (also.length > MAX.also) return { reason: "too_many_also" };
  const question =
    change.question === undefined
      ? (current?.question ?? "")
      : oneLine(change.question, MAX.question);
  let questionFor = current?.questionFor;
  if (change.questionFor === null) questionFor = undefined;
  else if (change.questionFor !== undefined) {
    questionFor = sessionTeam(session.teams, change.questionFor);
    if (!questionFor) return { reason: "unknown_team" };
  }
  const next = compactPick({
    storyId,
    team,
    also,
    question,
    questionFor,
    sentTo: current?.sentTo,
  });
  const others = session.picks.filter((p) => p.storyId !== storyId);
  if (!current && next && others.length >= MAX.picks) return { reason: "full" };
  const picks = current
    ? session.picks.flatMap((p) => (p.storyId !== storyId ? [p] : next ? [next] : []))
    : next
      ? [...session.picks, next]
      : session.picks;
  return { session: { ...session, picks, updatedAt: now } };
}

/** The session with a story's dependency links changed (a send or its Undo). */
export function withPickLinks(
  session: MultiTeamRefinement,
  storyId: string,
  update: (links: readonly HandoffLink[] | undefined) => HandoffLink[],
  now: string
): MultiTeamRefinement {
  const current = pickFor(session, storyId);
  const sentTo = update(current?.sentTo);
  const next = compactPick({ ...(current ?? { storyId }), sentTo });
  const others = session.picks.filter((p) => p.storyId !== storyId);
  if (!current && (!next || others.length >= MAX.picks)) return session;
  const picks = current
    ? session.picks.flatMap((p) => (p.storyId !== storyId ? [p] : next ? [next] : []))
    : [...session.picks, next as MultiTeamPick];
  return { ...session, picks, updatedAt: now };
}

/** A suggested pick: the story, its likely team and up to two others. */
export interface SuggestedPick {
  storyId: string;
  team: string;
  also?: readonly string[];
}

/**
 * The session with suggested picks set, each only on a story that has no
 * likely team yet (a team picked meanwhile stays), the stories it set, and
 * those it left out because the session holds no more picks (`full`), so
 * the page can say so rather than call them decided.
 */
export function withSuggestedPicks(
  session: MultiTeamRefinement,
  suggested: readonly SuggestedPick[],
  now: string
): { session: MultiTeamRefinement; applied: string[]; full: string[] } {
  let next = session;
  const applied: string[] = [];
  const full: string[] = [];
  for (const s of suggested) {
    if (pickFor(next, s.storyId)?.team || applied.includes(s.storyId)) continue;
    const result = withPick(next, s.storyId, { team: s.team, also: s.also ?? [] }, now);
    if (!("session" in result)) {
      if (result.reason === "full" && !full.includes(s.storyId)) full.push(s.storyId);
      continue;
    }
    next = result.session;
    applied.push(s.storyId);
  }
  return { session: next, applied, full };
}

/**
 * Whether the session can't take a likely team for any of `undecided` (the
 * stories with none yet): it holds MAX.picks picks and none of them is on
 * one of these stories (a story with a pick can always change it).
 */
export function noRoomForPicks(
  session: Pick<MultiTeamRefinement, "picks">,
  undecided: readonly string[]
): boolean {
  return (
    undecided.length > 0 &&
    session.picks.length >= MAX.picks &&
    undecided.every((id) => !pickFor(session, id))
  );
}

/**
 * The session with these stories' picks as they were in `before` (Undo of
 * accepted suggestions): only those stories change, so a pick made on
 * another story since stays.
 */
export function withPicksFrom(
  session: MultiTeamRefinement,
  before: MultiTeamRefinement,
  storyIds: readonly string[],
  now: string
): MultiTeamRefinement {
  const ids = new Set(storyIds);
  const kept = session.picks.filter((p) => !ids.has(p.storyId));
  const back = before.picks.filter((p) => ids.has(p.storyId));
  return { ...session, picks: [...kept, ...back].slice(0, MAX.picks), updatedAt: now };
}

/* -------------------------------------------------------------------------- */
/*  The summary                                                               */
/* -------------------------------------------------------------------------- */

/** What the summary reads of a story. */
export type SummaryStory = Pick<Story, "id" | "title" | "points" | "readiness">;

export interface TeamLine {
  team: string;
  /** The stories it likely takes, in the order given. */
  storyIds: string[];
  ready: number;
  unsized: number;
}

export interface MultiTeamSummary {
  /** Per team, in the session's order. */
  byTeam: TeamLine[];
  /** Stories that need more than one team. */
  multiTeam: string[];
  /** Stories with no likely team yet. */
  undecided: string[];
  /** The questions for another team, in the order of the stories. */
  questions: { storyId: string; question: string; for?: string }[];
}

/**
 * The session over `stories` (the open session's: the stories still to
 * refine; an earlier one's: every story still there), in their order: each
 * team's stories with how many are ready and how many unsized, the stories
 * that need more than one team, the ones with no likely team, and the
 * questions.
 */
export function multiTeamSummary(
  session: Pick<MultiTeamRefinement, "teams" | "picks">,
  stories: readonly SummaryStory[]
): MultiTeamSummary {
  const byTeam: TeamLine[] = session.teams.map((team) => ({
    team,
    storyIds: [],
    ready: 0,
    unsized: 0,
  }));
  const summary: MultiTeamSummary = { byTeam, multiTeam: [], undecided: [], questions: [] };
  for (const story of stories) {
    const pick = pickFor(session, story.id);
    const line = pick?.team ? byTeam.find((l) => l.team === pick.team) : undefined;
    if (line) {
      line.storyIds.push(story.id);
      if (isReady(story)) line.ready++;
      if (isUnsized(story)) line.unsized++;
    } else {
      summary.undecided.push(story.id);
    }
    if (needsSeveralTeams(pick)) summary.multiTeam.push(story.id);
    if (pick?.question) {
      summary.questions.push({
        storyId: story.id,
        question: pick.question,
        ...(pick.questionFor ? { for: pick.questionFor } : {}),
      });
    }
  }
  return summary;
}

/** "Payments: 4 stories (2 ready, 1 unsized)", or "Payments: no stories yet". */
export function teamLineText(line: TeamLine): string {
  const n = line.storyIds.length;
  if (n === 0) return `${line.team}: no stories yet`;
  return `${line.team}: ${n} ${unitAfter(n, "stories")} (${line.ready} ready, ${line.unsized} unsized)`;
}

/* -------------------------------------------------------------------------- */
/*  Sending a dependency                                                      */
/* -------------------------------------------------------------------------- */

/** Why a story's dependency can't be sent, or null. */
export function dependencyProblem(
  story: Pick<Story, "id">,
  pick: MultiTeamPick | undefined
): string | null {
  if (isExampleId(story.id)) return DEPENDENCY_EXAMPLE_REASON;
  if (!pick?.team) return DEPENDENCY_NO_TEAM_REASON;
  return null;
}

/** "Also needs: Payments, Data." then the question, if there is one. */
export function dependencyDescription(pick: MultiTeamPick): string {
  const lines: string[] = [];
  const also = teamsNeeded(pick).filter((t) => t !== pick.team);
  if (also.length > 0) lines.push(`Also needs: ${also.join(", ")}.`);
  if (pick.question) {
    lines.push(
      pick.questionFor
        ? `Question for ${pick.questionFor}: ${pick.question}`
        : `Question: ${pick.question}`
    );
  }
  return lines.join("\n");
}

/**
 * The dependency a story becomes on the Dependency Map: its title, its
 * likely team as the owner (the node's team) and what else it needs. It
 * names nothing it waits on (`dependsOn`): the route would match that
 * against the map's labels, or add a node named after a team.
 */
export function dependencyItem(
  session: Pick<MultiTeamRefinement, "id">,
  story: Pick<Story, "id" | "title">,
  pick: MultiTeamPick | undefined
): {
  title: string;
  owner?: string;
  description?: string;
  sourceRef: { tool: string; id: string; doc: string };
} {
  const description = pick ? dependencyDescription(pick) : "";
  return {
    title: story.title,
    ...(pick?.team ? { owner: pick.team } : {}),
    ...(description ? { description } : {}),
    sourceRef: { tool: REFINEMENT_TOOL, id: story.id, doc: session.id },
  };
}

/** The ids of the nodes on a stored Dependency Map (none for anything else). */
export function dependencyNodeIds(map: unknown): Set<string> {
  const nodes = isRow(map) && Array.isArray(map.nodes) ? map.nodes : [];
  return new Set(nodes.flatMap((n) => (isRow(n) && isId(n.id) ? [n.id] : [])));
}

/** A pick's dependency links whose node is still on the map: one deleted there can be sent again. */
export function liveDependencyLinks(
  links: readonly HandoffLink[] | undefined,
  nodeIds: ReadonlySet<string>
): HandoffLink[] {
  return (links ?? []).filter((l) => l.route === DEPENDENCY_ROUTE && nodeIds.has(l.targetId));
}

/* -------------------------------------------------------------------------- */
/*  Markdown                                                                  */
/* -------------------------------------------------------------------------- */

/** A Markdown line's text: one line, kept short (the Markdown also travels in a share link). */
function md(v: string, max = 200): string {
  const t = v.replace(/\s+/g, " ").trim();
  return t.length > max ? `${cutText(t, max - 1).trimEnd()}…` : t;
}

/**
 * A session as Markdown lines: on the page's export, under "## Multi-team
 * session" with its title in bold; on an earlier session's own, under its
 * title. Per team its stories, then the questions, then (for the open
 * session) the stories with no likely team.
 */
export function multiTeamLines(
  session: MultiTeamRefinement,
  stories: readonly SummaryStory[],
  opts: { own: boolean; undecided: boolean; example?: boolean }
): string[] {
  const titles = new Map(stories.map((s) => [s.id, s.title]));
  const summary = multiTeamSummary(session, stories);
  const about = [
    opts.own ? "" : `**${md(session.title)}**`,
    dayLabel(session.date),
    session.teams.map((t) => md(t, 60)).join(", "),
  ].filter(Boolean);
  const out = [
    opts.own ? `# ${md(session.title)}` : "## Multi-team session",
    "",
    `${about.join(" · ")}${opts.example ? " (example)" : ""}`,
  ];
  for (const line of summary.byTeam) {
    out.push("", `### ${md(line.team, 60)} (${line.storyIds.length})`, "");
    if (line.storyIds.length === 0) {
      out.push("No stories yet.");
      continue;
    }
    for (const id of line.storyIds) {
      const story = stories.find((s) => s.id === id);
      const marks = [
        story && isReady(story) ? "ready" : "",
        story && isUnsized(story) ? "unsized" : "",
      ].filter(Boolean);
      const also = teamsNeeded(pickFor(session, id)).slice(1);
      if (also.length > 0) marks.push(`also needs ${also.map((t) => md(t, 60)).join(", ")}`);
      out.push(`- ${md(titles.get(id) ?? id)}${marks.length > 0 ? ` (${marks.join("; ")})` : ""}`);
    }
  }
  if (summary.questions.length > 0) {
    out.push("", "### Questions", "");
    for (const q of summary.questions) {
      const title = md(titles.get(q.storyId) ?? q.storyId);
      out.push(
        `- ${title}${q.for ? ` — for ${md(q.for, 60)}` : ""}: ${md(q.question, MAX.question)}`
      );
    }
  }
  if (opts.undecided && summary.undecided.length > 0) {
    out.push("", `### Not decided (${summary.undecided.length})`, "");
    for (const id of summary.undecided) out.push(`- ${md(titles.get(id) ?? id)}`);
  }
  out.push("", `_${MULTI_TEAM_CREDIT.text} ${MULTI_TEAM_CREDIT.url}_`);
  return out;
}

/** An earlier session's own Markdown, for its export. */
export function multiTeamMarkdown(
  session: MultiTeamRefinement,
  stories: readonly SummaryStory[]
): string {
  return `${multiTeamLines(session, stories, { own: true, undecided: false }).join("\n")}\n`;
}
