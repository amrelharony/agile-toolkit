/**
 * Team Types — tool-local actions.
 *
 * Category: Portfolio & Scaling (the tools plan's P3.10)
 *
 * Agent surface: tool.team_topologies.*
 * Backing CRUD : workspace.org_team.*, workspace.team_interaction.* and the
 *                assessment engine's workspace.assessment_round.* (toolId
 *                "team-topologies", instrument "team-load", subject = the
 *                team's id).
 *
 *   1. list_state       — the map as the page reads it: each team with its
 *                         type, size, areas, latest load check (scored) and
 *                         notes to look at; how teams work together; what
 *                         to look at; and the load check's statements.
 *   2. add_team         — a team, as the page's form adds one.
 *   3. update_team      — change a team's fields (null clears one).
 *   4. set_interaction  — how two teams work together (updates the live link
 *                         for the same pair and mode, else adds one).
 *   5. end_interaction  — mark a link ended.
 *   6. record_load      — a load check from paper slips or a show of hands,
 *                         as counts (totals only).
 *   7. remove_team      — a team, with its links and its load checks.
 *
 * Every row goes through the base's readers (`readOrgTeams`,
 * `readInteractions`) and the engine's (`roundsFor`). Example rows are never
 * written here ("example"). Members' names never leave: list_state gives
 * each team's size only. The page logs history, not the verbs; nothing here
 * reaches other people, so every verb keeps `visitor: true`.
 */

import { z } from "zod";
import { registry } from "../registry";
import {
  countWords,
  dateWords,
  detailLine,
  quotedList,
  quotedWords,
  type DetailField,
} from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverDeleteEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import { loadInstrument } from "@/lib/assessments/catalog";
import { checkCounts, withheldBelow } from "@/lib/assessments/counts";
import { minNFor, newAssessmentRoundId, roundDateProblem } from "@/lib/assessments/rounds";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { orgTeamProblems, teamByName } from "@/lib/org/teams";
import {
  ASSESSMENT_ROUND_KIND,
  ORG_AREA_COMPLEXITY,
  ORG_TEAM_KIND,
  ORG_TEAM_TYPES,
  TEAM_INTERACTION_KIND,
  TEAM_INTERACTION_MODES,
  TEAM_INTERACTION_STATUSES,
  TEAM_TOPOLOGY_MAX,
  type AssessmentRound,
  type OrgTeam,
  type TeamInteraction,
} from "@/lib/stores/workspace-types";
import { TEAM_MODE_INFO, TEAM_TOPOLOGIES_TOOL, TEAM_TYPE_INFO } from "@/lib/team-topologies/labels";
import {
  TEAM_LOAD_INSTRUMENT_ID,
  fitsRow,
  latestLoad,
  linkConfirmLine,
  loadReading,
  loadRoundName,
  newAreaId,
  newLinkId,
  newTeamId,
  overdueKind,
  peopleText,
  readTeamMap,
  sameLink,
  teamRemoval,
  teamSize,
  topologyGaps,
  type TeamMap,
} from "@/lib/team-topologies/model";
import { nameKey } from "@/lib/team/names";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();
const round2 = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);

/** Where the verbs read and write: the browser's store, or the user's rows on the server. */
interface Store {
  teams: () => Promise<unknown[]>;
  links: () => Promise<unknown[]>;
  rounds: () => Promise<unknown[]>;
  putTeam: (t: OrgTeam) => Promise<void>;
  dropTeam: (id: string) => Promise<void>;
  putLink: (l: TeamInteraction) => Promise<void>;
  dropLink: (id: string) => Promise<void>;
  putRound: (r: AssessmentRound) => Promise<void>;
  dropRound: (id: string) => Promise<void>;
}

const browserStore: Store = {
  teams: async () => ws().orgTeams ?? [],
  links: async () => ws().teamInteractions ?? [],
  rounds: async () => ws().assessmentRounds ?? [],
  putTeam: async (t) => ws().upsertOrgTeam(t),
  dropTeam: async (id) => ws().removeOrgTeam(id),
  putLink: async (l) => ws().upsertTeamInteraction(l),
  dropLink: async (id) => ws().removeTeamInteraction(id),
  putRound: async (r) => ws().upsertAssessmentRound(r),
  dropRound: async (id) => ws().removeAssessmentRound(id),
};

const serverStore = (userId: string): Store => ({
  teams: () => serverListEntities<OrgTeam>(userId, ORG_TEAM_KIND),
  links: () => serverListEntities<TeamInteraction>(userId, TEAM_INTERACTION_KIND),
  rounds: () => serverListEntities<AssessmentRound>(userId, ASSESSMENT_ROUND_KIND),
  putTeam: async (t) => {
    await serverUpsertEntity<OrgTeam>(userId, ORG_TEAM_KIND, t);
  },
  dropTeam: (id) => serverDeleteEntity(userId, ORG_TEAM_KIND, id),
  putLink: async (l) => {
    await serverUpsertEntity<TeamInteraction>(userId, TEAM_INTERACTION_KIND, l);
  },
  dropLink: (id) => serverDeleteEntity(userId, TEAM_INTERACTION_KIND, id),
  putRound: async (r) => {
    await serverUpsertEntity<AssessmentRound>(userId, ASSESSMENT_ROUND_KIND, r);
  },
  dropRound: (id) => serverDeleteEntity(userId, ASSESSMENT_ROUND_KIND, id),
});

async function readMap(store: Store) {
  const [teams, links] = await Promise.all([store.teams(), store.links()]);
  return readTeamMap(teams, links);
}

/** The load check, loaded (the bundler caches it after the first load). */
const loadCheck = (): Promise<AssessmentInstrument | null> =>
  loadInstrument(TEAM_LOAD_INSTRUMENT_ID);

/** The server's day is UTC on a typical deploy, not the user's: the day after it is allowed too. */
function latestDay(onServer: boolean): string {
  const today = todayLocalISO();
  if (!onServer) return today;
  const t = Date.parse(`${today}T00:00:00Z`);
  return new Date(t + 86_400_000).toISOString().slice(0, 10);
}

/* ── list_state ─────────────────────────────────────────────────────── */

async function listState(store: Store) {
  const [map, rounds, inst] = await Promise.all([readMap(store), store.rounds(), loadCheck()]);
  const today = todayLocalISO();
  const nameOf = (id: string) => map.teams.find((t) => t.id === id)?.name ?? "";
  const examples = map.teams.filter((t) => isExampleId(t.id)).length;
  return {
    total: map.teams.length - examples,
    examples,
    check: inst
      ? {
          id: inst.id,
          name: inst.name,
          scale: inst.scale.points.map((p) => p.label),
          minN: minNFor(inst, TEAM_TOPOLOGIES_TOOL),
          items: inst.items.map((i) => ({ id: i.id, dimension: i.dimension, text: i.text })),
        }
      : null,
    teams: map.teams.map((t) => {
      const latest = inst ? latestLoad(rounds, t.id) : null;
      const read = inst && latest ? loadReading(inst, latest) : null;
      return {
        id: t.id,
        example: isExampleId(t.id),
        name: t.name,
        type: t.type ?? null,
        typeLabel: t.type ? TEAM_TYPE_INFO[t.type].label : null,
        purpose: t.purpose ?? null,
        people: teamSize(t),
        ours: t.ours === true,
        areas: (t.areas ?? []).map((a) => ({ name: a.name, complexity: a.complexity ?? null })),
        load:
          latest && read
            ? {
                roundId: latest.id,
                date: latest.date,
                responses: latest.responses,
                overall: round2(read.overall),
                band: read.band?.label ?? null,
                dimensions: read.score.dimensions.map((d) => ({
                  id: d.id,
                  label: d.label,
                  score: round2(d.score),
                  band: d.band?.label ?? null,
                })),
              }
            : null,
        watch: (t.watch ?? []).map((w) => w.text),
      };
    }),
    interactions: map.links.map((l) => ({
      id: l.id,
      from: l.from,
      fromName: nameOf(l.from),
      to: l.to,
      toName: nameOf(l.to),
      mode: l.mode,
      status: l.status,
      until: l.until ?? null,
      overdue: overdueKind(l, today) !== null,
    })),
    gaps: topologyGaps(map, rounds, today, inst).map((g) => ({ teamId: g.teamId, text: g.text })),
  };
}

registry.register({
  id: "tool.team_topologies.list_state",
  toolId: "tool.team_topologies",
  name: "list_state",
  category: "read",
  description:
    "Summarise Team Types, the team map: each team's type (stream-aligned, platform, enabling, complicated-subsystem, or none yet), purpose, size, areas and how hard each is, its latest load check and its notes to look at; how pairs of teams work together; and what to look at, as the page lists it. Returns {total (real teams), examples, check: {id, name, scale: labels 1 (Rarely) to 5 (Almost always), minN, items: {id, dimension, text}[]} (for record_load's counts), teams: {id, example, name, type|null, typeLabel|null, purpose|null, people (size)|null, ours, areas: {name, complexity|null}[], load: {roundId, date, responses, overall|null, band ('Manageable'|'Stretched'|'Too much'; a higher score means more load), dimensions: {id, label, score|null, band|null}[]}|null, watch (notes to look at)}[], interactions: {id, from, fromName, to, toName, mode ('collaboration'|'x-as-a-service'|'facilitating'), status ('planned'|'active'|'ended'), until|null, overdue (an active collaboration or facilitation with no end day, or past it)}[], gaps: {teamId|null, text}[]}. Who is on each team is never listed. Example rows are marked and can't be changed here.",
  paramsSchema: z.object({}),
  handler: () => listState(browserStore),
  mcpHandler: (_p, ctx) => listState(serverStore(ctx.userId)),
});

/* ── add_team / update_team ─────────────────────────────────────────── */

const AreaParam = z.object({
  name: z.string().trim().min(1).max(TEAM_TOPOLOGY_MAX.area),
  complexity: z.enum(ORG_AREA_COMPLEXITY).optional(),
});

const teamFields = {
  type: z
    .enum(ORG_TEAM_TYPES)
    .describe("stream-aligned, platform, enabling or complicated-subsystem."),
  purpose: z.string().trim().max(TEAM_TOPOLOGY_MAX.purpose),
  members: z
    .array(z.string().trim().min(1).max(TEAM_TOPOLOGY_MAX.member))
    .max(TEAM_TOPOLOGY_MAX.members)
    .describe("Who is in it, by name."),
  size: z.number().int().min(1).max(99).describe("How many are in it, when members is empty."),
  areas: z
    .array(AreaParam)
    .max(TEAM_TOPOLOGY_MAX.areas)
    .describe("The parts of the product it owns: {name, complexity?: simple|complicated|complex}."),
  offers: z.string().trim().max(TEAM_TOPOLOGY_MAX.offers).describe("What it offers other teams."),
  contact: z.string().trim().max(TEAM_TOPOLOGY_MAX.contact).describe("How to reach it."),
};

const AddTeamParams = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(TEAM_TOPOLOGY_MAX.name)
    .describe("Unique on the map, ignoring case."),
  type: teamFields.type.optional(),
  purpose: teamFields.purpose.optional(),
  members: teamFields.members.optional(),
  size: teamFields.size.optional(),
  areas: teamFields.areas.optional(),
  offers: teamFields.offers.optional(),
  contact: teamFields.contact.optional(),
  ours: z.boolean().optional().describe("The workspace's own team; one team at most."),
});

/** Member names, each once ignoring case (the first spelling wins). */
const onceEach = (names: readonly string[]) => {
  const seen = new Set<string>();
  return names.filter((n) => {
    const k = nameKey(n);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

/** A team's problems as the verbs' reasons: the named codes, else the page's sentence. */
function teamRefusal(
  team: OrgTeam,
  others: readonly OrgTeam[]
): "duplicate_name" | "ours_taken" | "too_big" | string | null {
  const problems = orgTeamProblems(team, others);
  if (problems.length === 0) return fitsRow(team) ? null : "too_big";
  if (problems.some((p) => /already on the team map/.test(p))) return "duplicate_name";
  if (problems.some((p) => /marked as your team/.test(p))) return "ours_taken";
  return problems[0];
}

async function addTeam(store: Store, params: z.infer<typeof AddTeamParams>) {
  const map = await readMap(store);
  if (map.teams.length >= TEAM_TOPOLOGY_MAX.teams) return { added: false as const, reason: "full" };
  const at = nowIso();
  const members = onceEach(params.members ?? []);
  const team: OrgTeam = {
    id: newTeamId(),
    name: params.name.trim(),
    ...(params.type ? { type: params.type } : {}),
    ...(params.purpose ? { purpose: params.purpose } : {}),
    ...(members.length > 0 ? { members } : {}),
    ...(members.length === 0 && params.size !== undefined ? { size: params.size } : {}),
    ...(params.areas && params.areas.length > 0
      ? { areas: params.areas.map((a) => ({ id: newAreaId(), ...a })) }
      : {}),
    ...(params.offers ? { offers: params.offers } : {}),
    ...(params.contact ? { contact: params.contact } : {}),
    ...(params.ours ? { ours: true as const } : {}),
    createdAt: at,
    updatedAt: at,
  };
  const refused = teamRefusal(team, map.teams);
  if (refused) return { added: false as const, reason: refused };
  await store.putTeam(team);
  return { added: true as const, teamId: team.id };
}

registry.register({
  id: "tool.team_topologies.add_team",
  toolId: "tool.team_topologies",
  name: "add_team",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add a team to the Team Types map, as the page's form does: {name (≤60, unique ignoring case), type?, purpose? (≤300), members? (names, ≤30; repeats dropped), size? (1–99, used when members is empty), areas? ({name, complexity?}[], ≤12), offers? (what it offers other teams, ≤500), contact? (how to reach it, ≤200), ours? (the workspace's own team; one at most)}. Returns {added: true, teamId} or {added: false, reason: 'duplicate_name' | 'full' (40 teams) | 'ours_taken' | 'too_big' | a sentence}.",
  paramsSchema: AddTeamParams,
  handler: (p) => addTeam(browserStore, p),
  mcpHandler: (p, ctx) => addTeam(serverStore(ctx.userId), p),
});

const UpdateTeamParams = z.object({
  teamId: z.string().min(1).describe("The team's id (see list_state)."),
  name: z.string().trim().min(1).max(TEAM_TOPOLOGY_MAX.name).optional(),
  type: teamFields.type.nullable().optional(),
  purpose: teamFields.purpose.nullable().optional(),
  members: teamFields.members.nullable().optional(),
  size: teamFields.size.nullable().optional(),
  areas: teamFields.areas.nullable().optional(),
  offers: teamFields.offers.nullable().optional(),
  contact: teamFields.contact.nullable().optional(),
  ours: z.boolean().nullable().optional(),
});

type UpdateTeamInput = z.infer<typeof UpdateTeamParams>;

/**
 * The team update_team saves, or its refusal: the team as it is and as it
 * will be (null, "" or an empty list clears a field). Shared with its
 * confirm line, so the card reads the rules the write does.
 */
function planUpdateTeam(
  map: TeamMap,
  params: UpdateTeamInput,
  at: string = nowIso()
): { team: OrgTeam; next: OrgTeam } | { updated: false; reason: string } {
  const team = map.teams.find((t) => t.id === params.teamId);
  if (!team) return { updated: false as const, reason: "not_found" };
  if (isExampleId(team.id)) return { updated: false as const, reason: "example" };
  const next: OrgTeam = { ...team, updatedAt: at };
  const set = <K extends keyof OrgTeam>(key: K, value: OrgTeam[K] | null | undefined) => {
    if (value === undefined) return;
    if (value === null || value === "" || (Array.isArray(value) && value.length === 0)) {
      delete next[key];
    } else next[key] = value;
  };
  if (params.name !== undefined) next.name = params.name.trim();
  set("type", params.type);
  set("purpose", params.purpose);
  set(
    "members",
    params.members === undefined || params.members === null
      ? params.members
      : onceEach(params.members)
  );
  set("size", params.size);
  if (params.areas !== undefined) {
    set(
      "areas",
      params.areas === null
        ? null
        : params.areas.map((a) => {
            const was = (team.areas ?? []).find((x) => nameKey(x.name) === nameKey(a.name));
            return { id: was?.id ?? newAreaId(), ...a };
          })
    );
  }
  set("offers", params.offers);
  set("contact", params.contact);
  if (params.ours === true) next.ours = true;
  else if (params.ours === false || params.ours === null) delete next.ours;
  if ((next.members?.length ?? 0) > 0) delete next.size;
  const refused = teamRefusal(next, map.teams);
  if (refused) return { updated: false as const, reason: refused };
  return { team, next };
}

async function updateTeam(store: Store, params: UpdateTeamInput) {
  const plan = planUpdateTeam(await readMap(store), params);
  if ("reason" in plan) return plan;
  await store.putTeam(plan.next);
  return { updated: true as const };
}

/**
 * update_team's confirm card line: the team by its name, then each field
 * the call sends in the form's words, as the team will have it ("Type:
 * Platform", "Size: 6 people"), and a field it clears as "Clears the
 * purpose". It reads update_team's own plan; null, for the arguments read
 * one by one, when update_team would refuse.
 */
async function updateTeamDetail(params: UpdateTeamInput): Promise<string | null> {
  const plan = planUpdateTeam(await readMap(browserStore), params);
  if ("reason" in plan) return null;
  const { team, next } = plan;
  const fields: DetailField[] = [["Team", quotedWords(team.name)]];
  if (params.name !== undefined && next.name !== team.name) {
    fields.push(["New name", quotedWords(next.name)]);
  }
  if (params.type !== undefined) {
    fields.push(next.type ? ["Type", TEAM_TYPE_INFO[next.type].label] : ["Clears the type", ""]);
  }
  if (params.purpose !== undefined) {
    fields.push(next.purpose ? ["Purpose", quotedWords(next.purpose)] : ["Clears the purpose", ""]);
  }
  if (params.members !== undefined) {
    const members = next.members ?? [];
    fields.push(members.length > 0 ? ["People", quotedList(members)] : ["Clears the people", ""]);
  }
  // A size given beside people is dropped, as the team's people count it.
  if (params.size !== undefined && (next.members?.length ?? 0) === 0) {
    fields.push(next.size ? ["Size", peopleText(next.size)] : ["Clears the size", ""]);
  }
  if (params.areas !== undefined) {
    const areas = (next.areas ?? []).map((a) => a.name);
    fields.push(areas.length > 0 ? ["Areas it owns", quotedList(areas)] : ["Clears the areas", ""]);
  }
  if (params.offers !== undefined) {
    fields.push(
      next.offers ? ["What it offers", quotedWords(next.offers)] : ["Clears what it offers", ""]
    );
  }
  if (params.contact !== undefined) {
    fields.push(
      next.contact ? ["How to reach it", quotedWords(next.contact)] : ["Clears how to reach it", ""]
    );
  }
  if (params.ours !== undefined) fields.push(["", next.ours ? "Our team" : "Not our team"]);
  return detailLine(fields);
}

registry.register({
  id: "tool.team_topologies.update_team",
  toolId: "tool.team_topologies",
  name: "update_team",
  category: "write",
  requiresConfirmation: false,
  description:
    "Change a team on the Team Types map: {teamId, and any of name, type, purpose, members, size, areas, offers, contact, ours}, each as add_team takes it; null (or an empty list) clears a field. Fields left out stay as they are; its notes to look at and load checks are kept. Returns {updated: true} or {updated: false, reason: 'not_found' | 'example' (example teams aren't changed here) | 'duplicate_name' | 'ours_taken' | 'too_big' | a sentence}.",
  paramsSchema: UpdateTeamParams,
  confirmDetail: updateTeamDetail,
  handler: (p) => updateTeam(browserStore, p),
  mcpHandler: (p, ctx) => updateTeam(serverStore(ctx.userId), p),
});

/* ── set_interaction / end_interaction ──────────────────────────────── */

const SetInteractionParams = z.object({
  from: z
    .string()
    .trim()
    .min(1)
    .max(TEAM_TOPOLOGY_MAX.name + 4)
    .describe("The team that offers or helps: its id, or its name (ignoring case)."),
  to: z
    .string()
    .trim()
    .min(1)
    .max(TEAM_TOPOLOGY_MAX.name + 4)
    .describe("The team that uses it or is helped: its id, or its name (ignoring case)."),
  mode: z
    .enum(TEAM_INTERACTION_MODES)
    .describe("collaboration (close work for a while), x-as-a-service or facilitating."),
  status: z.enum(TEAM_INTERACTION_STATUSES).optional().describe("Default active."),
  purpose: z.string().trim().max(TEAM_TOPOLOGY_MAX.interactionPurpose).optional(),
  until: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe(
      "YYYY-MM-DD: when a collaboration or facilitation should end (ignored for x-as-a-service)."
    ),
});

const isRealDay = (day: string) => {
  const t = Date.parse(`${day}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === day;
};

type SetInteractionInput = z.infer<typeof SetInteractionParams>;

/**
 * The link set_interaction saves, or its refusal: each team by id, else by
 * name (ignoring case); the live link for the same pair and mode updated,
 * else a new one. Shared with its confirm line, so the card reads the rules
 * the write does.
 */
function planInteraction(
  map: TeamMap,
  params: SetInteractionInput,
  at: string = nowIso()
):
  | { link: TeamInteraction; existing: TeamInteraction | undefined }
  | { set: false; reason: string } {
  const find = (key: string) => map.teams.find((t) => t.id === key) ?? teamByName(map.teams, key);
  const from = find(params.from);
  const to = find(params.to);
  if (!from || !to) return { set: false as const, reason: "unknown_team" };
  if (from.id === to.id) return { set: false as const, reason: "same_team" };
  if (isExampleId(from.id) || isExampleId(to.id)) return { set: false as const, reason: "example" };
  if (params.until && !isRealDay(params.until)) {
    return { set: false as const, reason: "That end day isn't a real day." };
  }
  const existing = sameLink(map.links, { id: "", from: from.id, to: to.id, mode: params.mode });
  if (existing && isExampleId(existing.id)) return { set: false as const, reason: "example" };
  if (!existing && map.links.length >= TEAM_TOPOLOGY_MAX.interactions) {
    return { set: false as const, reason: "full" };
  }
  const ends = TEAM_MODE_INFO[params.mode].ends;
  const base: TeamInteraction = existing ?? {
    id: newLinkId(),
    from: from.id,
    to: to.id,
    mode: params.mode,
    status: "active",
    createdAt: at,
    updatedAt: at,
  };
  const link: TeamInteraction = {
    ...base,
    status: params.status ?? base.status,
    updatedAt: at,
  };
  if (params.purpose !== undefined) {
    if (params.purpose) link.purpose = params.purpose;
    else delete link.purpose;
  }
  if (ends && params.until !== undefined) link.until = params.until;
  if (!ends) delete link.until;
  return { link, existing };
}

async function setInteraction(store: Store, params: SetInteractionInput) {
  const plan = planInteraction(await readMap(store), params);
  if ("set" in plan) return plan;
  await store.putLink(plan.link);
  return { set: true as const, interactionId: plan.link.id, created: !plan.existing };
}

/**
 * set_interaction's confirm card line: the link as the page's list says it,
 * the teams by name however the call gave them, then what it sets
 * (linkConfirmLine). It reads set_interaction's own plan against the map in
 * the tab; null, for the arguments read one by one, when the call would be
 * refused (a team the map doesn't have, the same team twice, an example).
 */
function setInteractionDetail(params: SetInteractionInput): string | null {
  const map = readTeamMap(ws().orgTeams ?? [], ws().teamInteractions ?? []);
  const plan = planInteraction(map, params);
  if ("set" in plan) return null;
  return linkConfirmLine(plan.link, params, map.teams, plan.existing);
}

registry.register({
  id: "tool.team_topologies.set_interaction",
  toolId: "tool.team_topologies",
  name: "set_interaction",
  category: "write",
  requiresConfirmation: false,
  description:
    "Say how two teams on the Team Types map work together: {from (offers or helps), to (uses it or is helped), each a team id or name, mode: 'collaboration' | 'x-as-a-service' | 'facilitating', status?: 'planned' | 'active' (default) | 'ended', purpose? (≤300), until? (YYYY-MM-DD; collaboration and facilitation are meant to end, so give them a day)}. It updates the live link (not ended) for the same two teams and mode (a collaboration either way round), else adds one. Returns {set: true, interactionId, created} or {set: false, reason: 'unknown_team' | 'same_team' | 'example' | 'full' (120 links) | a sentence}.",
  paramsSchema: SetInteractionParams,
  confirmDetail: setInteractionDetail,
  handler: (p) => setInteraction(browserStore, p),
  mcpHandler: (p, ctx) => setInteraction(serverStore(ctx.userId), p),
});

const EndInteractionParams = z.object({
  interactionId: z.string().min(1).describe("The link's id (see list_state)."),
});

type EndInteractionInput = z.infer<typeof EndInteractionParams>;

/** The link end_interaction ends, or why not; shared with its confirm line. */
function endable(
  map: TeamMap,
  params: EndInteractionInput
): { link: TeamInteraction } | { ended: false; reason: "not_found" | "example" } {
  const link = map.links.find((l) => l.id === params.interactionId);
  if (!link) return { ended: false as const, reason: "not_found" };
  if (isExampleId(link.id)) return { ended: false as const, reason: "example" };
  return { link };
}

async function endInteraction(store: Store, params: EndInteractionInput) {
  const found = endable(await readMap(store), params);
  if ("reason" in found) return found;
  const { link } = found;
  if (link.status !== "ended")
    await store.putLink({ ...link, status: "ended", updatedAt: nowIso() });
  return { ended: true as const };
}

/**
 * end_interaction's confirm card line: the link as the page's list says it,
 * both teams by name and the way they work together ("“Platform” →
 * “Payments”, facilitating"), never their ids; "Already ended" when it is.
 * Null, for the arguments read one by one, when end_interaction would refuse.
 */
async function endInteractionDetail(params: EndInteractionInput): Promise<string | null> {
  const map = await readMap(browserStore);
  const found = endable(map, params);
  if ("reason" in found) return null;
  const line = linkConfirmLine(found.link, {}, map.teams);
  if (!line) return null;
  return found.link.status === "ended"
    ? detailLine([
        ["", line],
        ["Already ended", ""],
      ])
    : line;
}

registry.register({
  id: "tool.team_topologies.end_interaction",
  toolId: "tool.team_topologies",
  name: "end_interaction",
  category: "write",
  requiresConfirmation: false,
  description:
    "Mark how two teams worked together as ended (the page's End), keeping it on the map's list: {interactionId}. Returns {ended: true} or {ended: false, reason: 'not_found' | 'example'}.",
  paramsSchema: EndInteractionParams,
  confirmDetail: endInteractionDetail,
  handler: (p) => endInteraction(browserStore, p),
  mcpHandler: (p, ctx) => endInteraction(serverStore(ctx.userId), p),
});

/* ── record_load ────────────────────────────────────────────────────── */

const RecordLoadParams = z.object({
  teamId: z.string().min(1).describe("The team's id (see list_state)."),
  responses: z.number().int().min(1).max(999).describe("How many people answered."),
  counts: z
    .record(z.string().max(24), z.array(z.number().int().min(0).max(999)).max(11))
    .describe(
      "Statement id → how many gave each answer, five counts from 1 (Rarely) to 5 (Almost always) (list_state's check lists the statements)."
    ),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("When it was taken, YYYY-MM-DD; default today."),
});

type RecordLoadInput = z.infer<typeof RecordLoadParams>;

/**
 * What record_load saves, or its refusal: the team, the day, and the counts
 * as checked, a statement with too few answers held back. Shared with its
 * confirm line, so the card reads the rules the write does.
 */
async function planRecordLoad(store: Store, params: RecordLoadInput, onServer: boolean) {
  const inst = await loadCheck();
  if (!inst) return { recorded: false as const, reason: "The load check couldn't load." };
  const map = await readMap(store);
  const team = map.teams.find((t) => t.id === params.teamId);
  if (!team) return { recorded: false as const, reason: "not_found" };
  if (isExampleId(team.id)) return { recorded: false as const, reason: "example" };
  const date = params.date ?? todayLocalISO();
  const dateProblem = roundDateProblem(date, latestDay(onServer));
  if (dateProblem) {
    return {
      recorded: false as const,
      reason: dateProblem.includes("future") ? "future_date" : "bad_date",
      message: dateProblem,
    };
  }
  const minN = minNFor(inst, TEAM_TOPOLOGIES_TOOL);
  const checked = checkCounts(inst, params.counts, params.responses, minN);
  if (!checked.ok) {
    return { recorded: false as const, reason: "bad_counts", message: checked.reason };
  }
  const counts = withheldBelow(checked.counts, minN);
  if (Object.keys(counts).length === 0) {
    return {
      recorded: false as const,
      reason: "bad_counts",
      message: `Every statement had fewer than ${minN} answers, so there is nothing to save.`,
    };
  }
  return { inst, team, date, minN, responses: checked.responses, counts };
}

async function recordLoad(store: Store, params: RecordLoadInput, onServer: boolean) {
  const plan = await planRecordLoad(store, params, onServer);
  if ("reason" in plan) return plan;
  const { inst, team, date, minN, counts } = plan;
  const at = nowIso();
  const round: AssessmentRound = {
    id: newAssessmentRoundId(),
    toolId: TEAM_TOPOLOGIES_TOOL,
    instrumentId: inst.id,
    version: inst.version,
    name: loadRoundName(team.name),
    date,
    audience: "team",
    subject: team.id,
    source: "count",
    responses: plan.responses,
    minN,
    counts,
    createdAt: at,
    updatedAt: at,
  };
  await store.putRound(round);
  const read = loadReading(inst, round);
  return {
    recorded: true as const,
    roundId: round.id,
    overall: round2(read.overall),
    band: read.band?.label ?? null,
  };
}

/**
 * record_load's confirm card line: the load check by its team's name and
 * its day, as a round is named, then how many people answered and how many
 * statements it keeps ("Load check: “Payments”, 8 Dec 2026 · Responses: 5 ·
 * 8 statements"), never the statements' ids. It reads record_load's own
 * plan; null, for the arguments read one by one, when record_load would
 * refuse.
 */
async function recordLoadDetail(params: RecordLoadInput): Promise<string | null> {
  const plan = await planRecordLoad(browserStore, params, false);
  if ("reason" in plan) return null;
  const day = dateWords(plan.date);
  const team = quotedWords(plan.team.name);
  return detailLine([
    ["Load check", day ? `${team}, ${day}` : team],
    ["Responses", String(plan.responses)],
    ["", countWords(Object.keys(plan.counts).length, "statement")],
  ]);
}

registry.register({
  id: "tool.team_topologies.record_load",
  toolId: "tool.team_topologies",
  name: "record_load",
  category: "write",
  requiresConfirmation: false,
  description:
    "Save a team's load check as totals only, as the page's Enter counts does, from paper slips or a show of hands: {teamId, responses (people who answered), counts: {statementId: [5 counts, Rarely … Almost always]} (list_state's check lists the statements), date? (YYYY-MM-DD, not in the future; default today; over MCP the server's UTC day and the day after it are accepted)}. Needs at least 3 people and no statement with more answers than people; a statement with fewer than 3 answers is held back. A higher score means more load. Returns {recorded: true, roundId, overall|null, band|null ('Manageable' | 'Stretched' | 'Too much')} or {recorded: false, reason: 'not_found' | 'example' | 'future_date' | 'bad_date' | 'bad_counts', message?}.",
  paramsSchema: RecordLoadParams,
  confirmDetail: recordLoadDetail,
  handler: (p) => recordLoad(browserStore, p, false),
  mcpHandler: (p, ctx) => recordLoad(serverStore(ctx.userId), p, true),
});

/* ── remove_team ────────────────────────────────────────────────────── */

const RemoveTeamParams = z.object({
  teamId: z.string().min(1).describe("The team's id (see list_state)."),
});

type RemoveTeamInput = z.infer<typeof RemoveTeamParams>;

/** The team remove_team removes with the links and load checks that go with it, or why not. */
async function planRemoveTeam(store: Store, params: RemoveTeamInput) {
  const map = await readMap(store);
  const team = map.teams.find((t) => t.id === params.teamId);
  if (!team) return { removed: false as const, reason: "not_found" };
  if (isExampleId(team.id)) return { removed: false as const, reason: "example" };
  const rawRounds = (await store.rounds()) as AssessmentRound[];
  return { team, gone: teamRemoval(team.id, map.links, rawRounds) };
}

async function removeTeam(store: Store, params: RemoveTeamInput) {
  const plan = await planRemoveTeam(store, params);
  if ("reason" in plan) return plan;
  const { team, gone } = plan;
  for (const l of gone.links) await store.dropLink(l.id);
  for (const r of gone.rounds) await store.dropRound(r.id);
  await store.dropTeam(team.id);
  return {
    removed: true as const,
    interactionsRemoved: gone.links.length,
    roundsRemoved: gone.rounds.length,
  };
}

/**
 * remove_team's confirm card line: the team by its name, then the links and
 * load checks that go with it, as the page's Deleted toast counts them
 * ("Team: “Payments” · Also removes its 2 links and 3 load checks"). Null,
 * for the arguments read one by one, when remove_team would refuse.
 */
async function removeTeamDetail(params: RemoveTeamInput): Promise<string | null> {
  const plan = await planRemoveTeam(browserStore, params);
  if ("reason" in plan) return null;
  const { links, rounds } = plan.gone;
  const parts = [
    ...(links.length > 0 ? [countWords(links.length, "link")] : []),
    ...(rounds.length > 0 ? [countWords(rounds.length, "load check")] : []),
  ];
  const fields: DetailField[] = [["Team", quotedWords(plan.team.name)]];
  if (parts.length > 0) fields.push([`Also removes its ${parts.join(" and ")}`, ""]);
  return detailLine(fields);
}

registry.register({
  id: "tool.team_topologies.remove_team",
  toolId: "tool.team_topologies",
  name: "remove_team",
  category: "write",
  requiresConfirmation: false,
  description:
    "Remove a team from the Team Types map, with every link it is in and its load checks: {teamId}. The page offers Undo; an agent's removal is final, so confirm with the user first. Returns {removed: true, interactionsRemoved, roundsRemoved} or {removed: false, reason: 'not_found' | 'example' (Clear example on the page removes the example)}.",
  paramsSchema: RemoveTeamParams,
  confirmDetail: removeTeamDetail,
  handler: (p) => removeTeam(browserStore, p),
  mcpHandler: (p, ctx) => removeTeam(serverStore(ctx.userId), p),
});
