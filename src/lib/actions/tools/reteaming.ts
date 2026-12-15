/**
 * Reteaming — tool-local actions.
 *
 * Category: Change Management (tools plan, phase 3)
 *
 * Agent surface: tool.reteaming.*
 * Backing CRUD : workspace.reteaming.* (create, list, update, delete): one
 *                Reteaming per planned change to who is in which team,
 *                under its own id ("reteam_…"), kind RETEAMING_KIND.
 *
 *   1. list_state       — every change with its people, moves, team sizes,
 *                         checklist, warnings, whether it's on the team map
 *                         and whether its decision record is still there.
 *   2. plan             — a new change, its pattern's checklist seeded.
 *   3. set_people       — people added or updated by label (or the list
 *                         replaced): their team before, after and role.
 *   4. set_status       — idea, planned, done (dated, not after today) or
 *                         dropped.
 *   5. check_item       — a checklist line ticked or unticked.
 *   6. remove_reteaming — the change deleted.
 *
 * Every read goes through lib/reteaming/model's reader, as the page does;
 * every write stamps updatedAt. Example changes are listed and marked, and
 * every write to one is refused ("example"). Applying a change to the team
 * map, Suggest a split and recording it as a decision stay on the page:
 * they write across collections or load an engine, each with its Undo.
 * Nothing here reaches other people: every verb is the visitor's own data.
 */

import { z } from "zod";
import { registry } from "../registry";
import { dateWords, detailLine, quotedList, quotedWords, type DetailField } from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  serverDeleteEntity,
  serverGetEntity,
  serverListEntities,
  serverUpsertEntity,
} from "../server-store";
import { browserDecisionStore, serverDecisionStore } from "./decision-log";
import {
  ORG_TEAM_KIND,
  RETEAMING_KIND,
  RETEAMING_MAX,
  RETEAMING_PATTERNS,
  RETEAMING_STATUSES,
  type OrgTeam,
  type Reteaming,
  type ReteamingPerson,
} from "@/lib/stores/workspace-types";
import { readOrgTeams } from "@/lib/org/teams";
import {
  STATUS_LABELS,
  blankReteaming,
  checkInDay,
  checkInDue,
  fitsRow,
  isDay,
  mapNote,
  moves,
  movesOf,
  newPersonId,
  newReteamingId,
  normalizeReteaming,
  oneLine,
  readReteamings,
  reteamingWarnings,
  teamKey,
  teamSizes,
  withLine,
  withStatus,
} from "@/lib/reteaming/model";
import { PATTERNS, patternOf } from "@/lib/reteaming/patterns";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

/**
 * The latest day a done change may be given: today where the day is
 * furthest on (UTC+14), so nobody's own today is refused, as the CRUDs'
 * PastDay is. Only a day the caller gives is checked against it; a done
 * change with no day given is dated the caller's own today.
 */
const latestDay = (now = Date.now()) => new Date(now + 14 * 3_600_000).toISOString().slice(0, 10);
/** Today (UTC) for the warnings and the check-in. */
const todayUtc = () => new Date().toISOString().slice(0, 10);

/** Where the verbs read and write: the browser's store, or the user's rows on the server. */
interface Store {
  list: () => Promise<unknown[]>;
  get: (id: string) => Promise<unknown | null>;
  put: (r: Reteaming) => Promise<void>;
  remove: (id: string) => Promise<void>;
  orgTeams: () => Promise<OrgTeam[]>;
  /** The decision records' ids, as the Decision Log lists them. */
  decisionIds: () => Promise<string[]>;
  /** The caller's today: the browser's own day in the tab, UTC over MCP. */
  today: () => string;
}

const browserStore: Store = {
  list: async () => ws().reteamings ?? [],
  get: async (id) => (ws().reteamings ?? []).find((r) => r.id === id) ?? null,
  put: async (r) => ws().upsertReteaming(r),
  remove: async (id) => ws().removeReteaming(id),
  orgTeams: async () => readOrgTeams(ws().orgTeams),
  decisionIds: async () => (await browserDecisionStore.list()).records.map((d) => d.id),
  today: () => todayLocalISO(),
};

const serverStore = (userId: string): Store => ({
  list: () => serverListEntities<Reteaming>(userId, RETEAMING_KIND),
  get: (id) => serverGetEntity<Reteaming>(userId, RETEAMING_KIND, id),
  put: async (r) => {
    await serverUpsertEntity<Reteaming>(userId, RETEAMING_KIND, r);
  },
  remove: (id) => serverDeleteEntity(userId, RETEAMING_KIND, id),
  orgTeams: async () => readOrgTeams(await serverListEntities<OrgTeam>(userId, ORG_TEAM_KIND)),
  decisionIds: async () => (await serverDecisionStore(userId).list()).records.map((d) => d.id),
  today: todayUtc,
});

/** The change to write, or why not. */
async function writable(
  store: Store,
  id: string
): Promise<{ reteaming: Reteaming } | { reason: "not_found" | "example" }> {
  const r = normalizeReteaming(await store.get(id));
  if (!r) return { reason: "not_found" };
  if (isExampleId(r.id)) return { reason: "example" };
  return { reteaming: r };
}

/** The change saved with updatedAt stamped, or "too_big" when the row would pass the cap. */
async function save(store: Store, r: Reteaming): Promise<"too_big" | null> {
  const next = { ...r, updatedAt: nowIso() };
  if (!fitsRow(next)) return "too_big";
  await store.put(next);
  return null;
}

/* ──────── list_state ──────── */

async function listState(store: Store) {
  const all = readReteamings(await store.list());
  const orgTeams = await store.orgTeams();
  const sent = all.some((r) => (r.sentTo ?? []).some((l) => l.route === "decision"));
  const decisions = new Set(sent ? await store.decisionIds() : []);
  const today = todayUtc();
  return {
    total: all.filter((r) => !isExampleId(r.id)).length,
    reteamings: all.map((r) => {
      const decision = (r.sentTo ?? []).find((l) => l.route === "decision");
      return {
        id: r.id,
        example: isExampleId(r.id),
        title: r.title,
        pattern: r.pattern,
        patternName: patternOf(r.pattern).name,
        status: r.status,
        date: r.date ?? null,
        why: r.why ?? null,
        teams: r.teams,
        people: r.people.map((p) => ({
          label: p.label,
          from: p.from ?? null,
          to: p.to ?? null,
          role: p.role ?? null,
        })),
        moves: movesOf(r).length,
        checklist: {
          open: r.checklist.filter((c) => !c.done).length,
          done: r.checklist.filter((c) => c.done).length,
          items: r.checklist.map((c) => ({
            id: c.id,
            text: c.text,
            when: c.when,
            done: c.done === true,
            owner: c.owner ?? null,
            due: c.due ?? null,
          })),
        },
        sizes: teamSizes(r),
        mapNote: mapNote(r, orgTeams),
        warnings: reteamingWarnings(r, all, orgTeams, today),
        applied: Boolean(r.appliedAt),
        decisionSent: Boolean(decision && decisions.has(decision.targetId)),
        checkInOn: checkInDay(r) ?? null,
        checkInDue: checkInDue(r, today),
      };
    }),
    patterns: PATTERNS.map((p) => ({ id: p.id, name: p.name, useWhen: p.useWhen })),
  };
}

registry.register({
  id: "tool.reteaming.list_state",
  toolId: "tool.reteaming",
  name: "list_state",
  category: "read",
  description:
    "Summarise the planned team changes (reteamings), newest change first. Each has a pattern: 'one-by-one' (someone joins, leaves or moves), 'grow-and-split' (a big team becomes two), 'isolation' (a small group steps away), 'merge' (two teams become one) or 'switch' (people swap teams). Returns {total (examples left out), reteamings: {id, example (true for an example from Load example; never written), title, pattern, patternName, status ('idea'|'planned'|'done'|'dropped'), date|null, why|null, teams (names), people: {label, from|null (team before; null: not in these teams before), to|null (team after; null: not in them after), role|null}[], moves (how many change team), checklist: {open, done, items: {id, text, when ('before'|'day'|'after'), done, owner|null, due|null}[]}, sizes: {team, before, after}[], mapNote (lines where the team map lists more people than the change does), warnings (sentences: a team over nine, a team losing over half, someone moved recently, a team not on the map), applied (put on the team map), decisionSent (its decision record is still in the Decision Log), checkInOn|null, checkInDue}[], patterns: {id, name, useWhen}[]}. Applying a change to the team map and recording it as a decision happen on the page.",
  paramsSchema: z.object({}),
  handler: async () => listState(browserStore),
  mcpHandler: async (_params, ctx) => listState(serverStore(ctx.userId)),
});

/* ──────── plan ──────── */

const TeamName = z.string().trim().min(1).max(RETEAMING_MAX.team);
/** A day on the calendar, as the page and the CRUD check it (so 2026-02-30 is refused). */
const Day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isDay, { message: "a day on the calendar (YYYY-MM-DD)" });
const PersonParam = z.object({
  label: z.string().trim().min(1).max(RETEAMING_MAX.label).describe("The person's name or label."),
  from: TeamName.nullable()
    .optional()
    .describe(
      "Their team before, one of the change's teams; null: not in these teams before (joining). Absent: as it was (a new person: joining)."
    ),
  to: TeamName.nullable()
    .optional()
    .describe(
      "Their team after, one of the change's teams; null: not in them after (leaving). Absent: as it was (a new person: their team before, so they stay)."
    ),
  role: z.string().trim().max(RETEAMING_MAX.role).optional(),
});

const PlanParams = z.object({
  title: z.string().trim().min(1).max(RETEAMING_MAX.title).describe("What the change is."),
  pattern: z.enum(RETEAMING_PATTERNS),
  why: z.string().trim().max(RETEAMING_MAX.why).optional().describe("Why it's happening."),
  date: Day.optional().describe(
    "The day it's planned for, YYYY-MM-DD; with a day it starts planned, else an idea."
  ),
  teams: z
    .array(TeamName)
    .max(RETEAMING_MAX.teams)
    .optional()
    .describe("The teams it changes, by name. Absent: the teams its people name."),
  people: z.array(PersonParam).max(RETEAMING_MAX.people).optional(),
});

/** The teams named, each once ignoring case, in order. */
function teamsOf(names: readonly (string | null | undefined)[]): string[] {
  const out: string[] = [];
  for (const n of names) {
    const name = n ? oneLine(n) : "";
    if (name && !out.some((t) => teamKey(t) === teamKey(name))) out.push(name);
  }
  return out;
}

async function plan(store: Store, params: z.infer<typeof PlanParams>) {
  const people = params.people ?? [];
  const named = teamsOf(people.flatMap((p) => [p.from, p.to]));
  const teams = params.teams ? teamsOf(params.teams) : named;
  if (teams.length === 0) return { created: false as const, reason: "no_teams" as const };
  if (teams.length > RETEAMING_MAX.teams)
    return { created: false as const, reason: "full" as const };
  const unknown = named.filter((t) => !teams.some((x) => teamKey(x) === teamKey(t)));
  if (unknown.length > 0) {
    return { created: false as const, reason: "unknown_team" as const, teams: unknown };
  }
  const now = nowIso();
  const base = blankReteaming({
    id: newReteamingId(),
    pattern: params.pattern,
    values: {
      title: oneLine(params.title),
      ...(params.why ? { why: params.why } : {}),
      ...(params.date ? { date: params.date } : {}),
      teams,
    },
    now,
  });
  const r: Reteaming = { ...base, people: peopleFrom(people, teams, []) };
  if (!fitsRow(r)) return { created: false as const, reason: "too_big" as const };
  await store.put(r);
  return { created: true as const, reteamingId: r.id };
}

/** Person params as people, team names in the change's spelling, each label once. */
function peopleFrom(
  params: readonly z.infer<typeof PersonParam>[],
  teams: readonly string[],
  existing: readonly ReteamingPerson[]
): ReteamingPerson[] {
  const spelt = (t: string | null | undefined) =>
    t ? teams.find((x) => teamKey(x) === teamKey(t)) : undefined;
  const out = [...existing];
  for (const p of params) {
    const label = oneLine(p.label);
    const at = out.findIndex((x) => teamKey(x.label) === teamKey(label));
    const from = p.from !== undefined ? spelt(p.from) : at >= 0 ? out[at].from : undefined;
    const to = p.to !== undefined ? spelt(p.to) : at >= 0 ? out[at].to : from;
    const role = p.role !== undefined ? oneLine(p.role) : at >= 0 ? out[at].role : undefined;
    const person: ReteamingPerson = {
      id: at >= 0 ? out[at].id : newPersonId(),
      label: at >= 0 ? out[at].label : label,
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      ...(role ? { role } : {}),
    };
    if (at >= 0) out[at] = person;
    else out.push(person);
  }
  return out;
}

registry.register({
  id: "tool.reteaming.plan",
  toolId: "tool.reteaming",
  name: "plan",
  category: "write",
  requiresConfirmation: false,
  description:
    "Plan a team change: its title, pattern (see list_state), why, the day, its teams by name and who is in it (each person's team before and after, null for none; a person listed with only 'from' stays in that team). The pattern's starter checklist is added. Returns {created: true, reteamingId}, or {created: false, reason}: 'no_teams' (name a team), 'full' (more than 10 teams), 'unknown_team' (with teams: a person names a team not in teams), 'too_big'.",
  paramsSchema: PlanParams,
  handler: (params) => plan(browserStore, params),
  mcpHandler: (params, ctx) => plan(serverStore(ctx.userId), params),
});

/* ──────── set_people ──────── */

const SetPeopleParams = z.object({
  reteamingId: z.string().min(1).describe("The change's id (see list_state)."),
  people: z
    .array(PersonParam)
    .min(1)
    .max(RETEAMING_MAX.people)
    .describe("People by label (matched ignoring case): new ones are added, listed ones updated."),
  replace: z
    .boolean()
    .optional()
    .describe("True: the change's people become exactly these (anyone not listed is taken off)."),
});

type SetPeopleInput = z.infer<typeof SetPeopleParams>;

/**
 * The change's people after set_people, or why not (all but "too_big",
 * which save checks): the change as it is, those kept before the listed
 * ones go in, and the people it will have. Shared with its confirm line, so
 * the card reads the rules the write does.
 */
async function planSetPeople(store: Store, params: SetPeopleInput) {
  const found = await writable(store, params.reteamingId);
  if (!("reteaming" in found)) return { updated: false as const, reason: found.reason };
  const r = found.reteaming;
  const unknown = teamsOf(params.people.flatMap((p) => [p.from, p.to])).filter(
    (t) => !r.teams.some((x) => teamKey(x) === teamKey(t))
  );
  if (unknown.length > 0) {
    return { updated: false as const, reason: "unknown_team" as const, teams: unknown };
  }
  const keep = params.replace
    ? r.people.filter((p) => params.people.some((q) => teamKey(q.label) === teamKey(p.label)))
    : r.people;
  const people = peopleFrom(params.people, r.teams, keep);
  if (people.length > RETEAMING_MAX.people) {
    return { updated: false as const, reason: "full" as const };
  }
  return { reteaming: r, keep, people };
}

/**
 * set_people's confirm card line: the change by its title, the people
 * listed as the change will spell them, and, with replace, who is taken
 * off ("Change: “Split Checkout” · People: “Ana”, “Bo” · Takes off:
 * “Cy”"). It reads set_people's own plan; null, for the arguments read one
 * by one, when set_people would refuse.
 */
async function setPeopleDetail(params: SetPeopleInput): Promise<string | null> {
  const plan = await planSetPeople(browserStore, params);
  if ("reason" in plan) return null;
  const listed = plan.people.filter((p) =>
    params.people.some((q) => teamKey(q.label) === teamKey(p.label))
  );
  const off = plan.reteaming.people.filter((p) => !plan.keep.some((k) => k.id === p.id));
  const fields: DetailField[] = [
    ["Change", quotedWords(plan.reteaming.title)],
    ["People", quotedList(listed.map((p) => p.label))],
  ];
  if (off.length > 0) fields.push(["Takes off", quotedList(off.map((p) => p.label))]);
  return detailLine(fields);
}

async function setPeople(store: Store, params: SetPeopleInput) {
  const plan = await planSetPeople(store, params);
  if ("reason" in plan) return plan;
  const { reteaming: r, keep, people } = plan;
  const added = people.filter((p) => !r.people.some((q) => q.id === p.id)).length;
  const problem = await save(store, { ...r, people });
  if (problem) return { updated: false as const, reason: problem };
  return {
    updated: true as const,
    added,
    changed: params.people.length - added,
    removed: r.people.length - keep.length,
    moves: people.filter(moves).length,
  };
}

registry.register({
  id: "tool.reteaming.set_people",
  toolId: "tool.reteaming",
  name: "set_people",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add or update a change's people by label (ignoring case): each one's team before ('from'), after ('to') and role, team names among the change's teams (null: not in these teams). A new person with only 'from' stays in that team. With replace, anyone not listed is taken off. Returns {updated: true, added, changed, removed, moves}, or {updated: false, reason}: 'not_found', 'example', 'unknown_team' (with teams), 'full' (60 people at most), 'too_big'.",
  paramsSchema: SetPeopleParams,
  confirmDetail: setPeopleDetail,
  handler: (params) => setPeople(browserStore, params),
  mcpHandler: (params, ctx) => setPeople(serverStore(ctx.userId), params),
});

/* ──────── set_status ──────── */

const SetStatusParams = z.object({
  reteamingId: z.string().min(1),
  status: z.enum(RETEAMING_STATUSES),
  date: Day.optional().describe(
    "The day, YYYY-MM-DD: planned, or the day it happened (for done, not after today)."
  ),
});

type SetStatusInput = z.infer<typeof SetStatusParams>;

/**
 * The change set_status saves, or why not (all but "too_big", which save
 * checks): the change as it is and with its status and day set. Shared with
 * its confirm line, so the card reads the rules the write does.
 */
async function planSetStatus(store: Store, params: SetStatusInput) {
  const found = await writable(store, params.reteamingId);
  if (!("reteaming" in found)) return { set: false as const, reason: found.reason };
  // A day given may be up to today anywhere (UTC+14); with none, done is
  // dated the caller's own today (a planned day still to come becomes it).
  if (params.status === "done" && params.date && params.date > latestDay()) {
    return { set: false as const, reason: "future_date" as const };
  }
  const today = store.today();
  const next = withStatus(
    found.reteaming,
    params.status,
    params.date && params.date > today ? params.date : today,
    params.date
  );
  if ("problem" in next) return { set: false as const, reason: "future_date" as const };
  return { reteaming: found.reteaming, next: next.reteaming };
}

async function setStatus(store: Store, params: SetStatusInput) {
  const plan = await planSetStatus(store, params);
  if ("reason" in plan) return plan;
  const problem = await save(store, plan.next);
  if (problem) return { set: false as const, reason: problem };
  return { set: true as const, status: params.status, date: plan.next.date ?? null };
}

/**
 * set_status' confirm card line: the change by its title, the status as the
 * page's Status menu labels it, and its day when the call sets one or done
 * dates it ("Change: “Split Checkout” · Status: Done · Day: 2 Dec 2026"),
 * never its id. It reads set_status' own plan; null, for the arguments read
 * one by one, when set_status would refuse.
 */
async function setStatusDetail(params: SetStatusInput): Promise<string | null> {
  const plan = await planSetStatus(browserStore, params);
  if ("reason" in plan) return null;
  const fields: DetailField[] = [
    ["Change", quotedWords(plan.reteaming.title)],
    ["Status", STATUS_LABELS[params.status]],
  ];
  const day = plan.next.date ? dateWords(plan.next.date) : null;
  if (day && (params.date !== undefined || params.status === "done")) fields.push(["Day", day]);
  return detailLine(fields);
}

registry.register({
  id: "tool.reteaming.set_status",
  toolId: "tool.reteaming",
  name: "set_status",
  category: "write",
  requiresConfirmation: false,
  description:
    "Set a change's status: 'idea', 'planned', 'done' or 'dropped', with its day if given. Done takes the day it happened (never after today; a planned day still to come becomes today) and sets the check-in day four weeks on. Returns {set: true, status, date}, or {set: false, reason}: 'not_found', 'example', 'future_date', 'too_big'.",
  paramsSchema: SetStatusParams,
  confirmDetail: setStatusDetail,
  handler: (params) => setStatus(browserStore, params),
  mcpHandler: (params, ctx) => setStatus(serverStore(ctx.userId), params),
});

/* ──────── check_item ──────── */

const CheckItemParams = z.object({
  reteamingId: z.string().min(1),
  itemId: z.string().min(1).describe("The checklist line's id (see list_state)."),
  done: z.boolean(),
});

async function checkItem(store: Store, params: z.infer<typeof CheckItemParams>) {
  const found = await writable(store, params.reteamingId);
  if (!("reteaming" in found)) return { updated: false as const, reason: found.reason };
  const r = found.reteaming;
  if (!r.checklist.some((c) => c.id === params.itemId)) {
    return { updated: false as const, reason: "unknown_item" as const };
  }
  const problem = await save(
    store,
    withLine(r, params.itemId, { done: params.done ? true : undefined })
  );
  if (problem) return { updated: false as const, reason: problem };
  return { updated: true as const, done: params.done };
}

/**
 * check_item's confirm card line: the checklist line by its words, then the
 * change it is on by its title, never their ids. Null, for the arguments
 * read one by one, when check_item would refuse (a change the tab doesn't
 * have, an example, a line it doesn't have).
 */
async function checkItemDetail(params: z.infer<typeof CheckItemParams>): Promise<string | null> {
  const found = await writable(browserStore, params.reteamingId);
  if (!("reteaming" in found)) return null;
  const line = found.reteaming.checklist.find((c) => c.id === params.itemId);
  if (!line) return null;
  return detailLine([
    ["Line", quotedWords(line.text)],
    ["Change", quotedWords(found.reteaming.title)],
  ]);
}

registry.register({
  id: "tool.reteaming.check_item",
  toolId: "tool.reteaming",
  name: "check_item",
  category: "write",
  requiresConfirmation: false,
  description:
    "Tick a change's checklist line as done, or untick it. Returns {updated: true, done}, or {updated: false, reason}: 'not_found', 'example', 'unknown_item'.",
  paramsSchema: CheckItemParams,
  // One verb either way: the button says which will happen, as the page's tick does.
  confirmLabel: ({ done }) => (done ? "Tick this line" : "Untick this line"),
  confirmDetail: checkItemDetail,
  handler: (params) => checkItem(browserStore, params),
  mcpHandler: (params, ctx) => checkItem(serverStore(ctx.userId), params),
});

/* ──────── remove_reteaming ──────── */

const RemoveParams = z.object({ reteamingId: z.string().min(1) });

async function removeReteaming(store: Store, params: z.infer<typeof RemoveParams>) {
  const found = await writable(store, params.reteamingId);
  if (!("reteaming" in found)) return { removed: false as const, reason: found.reason };
  await store.remove(found.reteaming.id);
  return { removed: true as const };
}

/**
 * remove_reteaming's confirm card line: the change by its title, as the
 * page's Deleted note names it, never its id. Null, for the arguments read
 * one by one, when remove_reteaming would refuse.
 */
async function removeReteamingDetail(params: z.infer<typeof RemoveParams>): Promise<string | null> {
  const found = await writable(browserStore, params.reteamingId);
  if (!("reteaming" in found)) return null;
  return detailLine([["Change", quotedWords(found.reteaming.title)]]);
}

registry.register({
  id: "tool.reteaming.remove_reteaming",
  toolId: "tool.reteaming",
  name: "remove_reteaming",
  category: "write",
  requiresConfirmation: true,
  confirmLabel: "Delete this reteaming",
  description:
    "Delete a planned team change. The team map and any decision record it made stay as they are. Returns {removed: true}, or {removed: false, reason}: 'not_found', 'example'.",
  paramsSchema: RemoveParams,
  confirmDetail: removeReteamingDetail,
  handler: (params) => removeReteaming(browserStore, params),
  mcpHandler: (params, ctx) => removeReteaming(serverStore(ctx.userId), params),
});
