/**
 * Liberating Structures & Workshops — tool-local actions.
 *
 * Category: Workshops & Facilitation (squad S11)
 * Tool:     Filterable catalog of 22 Liberating Structures and four other
 *           workshop formats (lib/liberating-structures/catalog, shared
 *           with the page), with each one's run aids. The user's
 *           favourites are the saved part.
 *
 * Agent surface: tool.liberating_structures.*
 * Backing CRUD : workspace.liberating_structures.* (auto-generated). Singleton:
 *                one favorites document under a fixed id (LS_DOC_ID).
 *
 *   1. list_state       — favorited structures (each once) + count.
 *   2. toggle_favorite  — favorite/unfavorite a catalog structure by id.
 *   3. find             — structures that fit a group: people, purpose,
 *                         Scrum event, time and family (Liberating
 *                         Structures or other formats) — the page's filters.
 *   4. get_run_aids     — how to run one: the question to ask, what to
 *                         bring, the room, the steps, the tools that help,
 *                         the credit, whether a run keeps its results and
 *                         the sections a run holds.
 *
 * Workshop runs (P3.8 a2), entity WORKSHOP_RUN_KIND, CRUD
 * workspace.workshop_run.*:
 *   5. start_run        — a new run of a format that keeps results.
 *   6. add_run_items    — lines in one of a run's sections, within its room.
 *   7. mark_items       — votes, strength, colour, effort and impact.
 *   8. set_run_status   — done, or open again.
 * list_state lists the runs too. Every read and write goes through
 * lib/liberating-structures/runs (readWorkshopRun), stamps updatedAt as the
 * page does, and refuses a row too big to save. Example runs are listed and
 * marked, never written ("example"). Sending lines on stays on the page; a
 * line's sentTo lists only the routes whose target is still there. Nothing
 * here reaches other people: every verb is the visitor's own data.
 *
 * Entity kind "workspace:liberatingStructures" + LS_DOC_ID match the page,
 * so MCP writes round-trip into the UI.
 */

import { z } from "zod";
import { registry } from "../registry";
import {
  countWords,
  dateWords,
  detailLine,
  quotedList,
  quotedWords,
  shownList,
  type DetailField,
} from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import {
  TOOL_TEXT_MAX,
  WORKSHOP_COLOURS,
  WORKSHOP_INVITE_MAX,
  WORKSHOP_ITEM_MAX,
  WORKSHOP_RUN_KIND,
  WORKSHOP_RUN_STATUSES,
  type HandoffRouteId,
  type LiberatingStructures,
  type WorkshopColour,
  type WorkshopRun,
  type WorkshopRunItem,
  type WorkshopRunStatus,
} from "@/lib/stores/workspace-types";
import { CEREMONY_KINDS, type CeremonyKind } from "@/lib/sprints/cadence";
import { LS_DOC_ID } from "@/lib/liberating-structures/doc";
import {
  captureFormat,
  captureSection,
  type LsCaptureSectionDef,
} from "@/lib/liberating-structures/capture";
import { isRunDay } from "@/lib/liberating-structures/run-head";
import { runStarted } from "@/lib/liberating-structures/run-events";
import {
  RUN_PEOPLE_MAX,
  RUN_PEOPLE_MIN,
  RUN_SCALE_MAX,
  RUN_VOTES_MAX,
  COLOUR_LABEL,
  blankRun,
  findItem,
  formatOfRun,
  itemsOf,
  readWorkshopRun,
  readWorkshopRuns,
  runGaps,
  withAddedLines,
  withMarks,
  withStatus,
  writeFits,
  type AddRefusal,
  type RunMarkPatch,
} from "@/lib/liberating-structures/runs";
import { HYPOTHESIS_TRACKER_ID } from "@/lib/hypotheses/model";
import { WA_ID, WA_KIND, normalizeAgreement } from "@/lib/working-agreement/model";
import { isExampleId } from "@/lib/utils/example-id";
import {
  LS_CATALOG,
  LS_FAMILIES,
  LS_LINK_LEAD,
  LS_PURPOSES,
  fitsGroup,
  isLsStructureId,
  lsStructure,
  type LsFamily,
  type LsPurpose,
  type LsStructure,
} from "@/lib/liberating-structures/catalog";
import { creditLine, creditUrl } from "@/lib/sectioned/model";

const KIND_LS = "workspace:liberatingStructures";
/** list_state lists at most this many workshop runs, newest first. */
const RUNS_LISTED = 20;

const ws = () => useWorkspaceStore.getState();

function emptyDoc(): LiberatingStructures {
  return { id: LS_DOC_ID, favorites: [] };
}

function browserDoc(): LiberatingStructures | null {
  return (ws().liberatingStructures ?? []).find((d) => d.id === LS_DOC_ID) ?? null;
}

function summarize(doc: LiberatingStructures | null) {
  const favorites = doc?.favorites ?? [];
  // Each catalog structure once, as the page shows them.
  const ids = Array.from(new Set(favorites.map((f) => f.structureId))).filter(isLsStructureId);
  return {
    exists: doc !== null,
    favoriteCount: ids.length,
    favoriteStructureIds: ids,
    favorites,
  };
}

// ──────── tool.liberating_structures.list_state ────────
registry.register({
  id: "tool.liberating_structures.list_state",
  toolId: "tool.liberating_structures",
  name: "list_state",
  category: "read",
  description: `List favorited liberating structures and the workshop runs. Returns {exists, favoriteCount (catalog structures, each once), favoriteStructureIds, favorites: {id, structureId, ts}[], runCount (the team's own runs, examples left out), runs: {id, example, structureId, name, title, status (open | done), date | null, invite | null, people | null, sections: {id, label, count, max, items: {id, text, owner | null, marks: {votes?, strength?, colour?, colourVotes?, effort?, impact?, covers?}, sentTo: routes whose target is still there}[]}[], gaps: what's still open, as sentences, updatedAt}[] (newest first, at most ${RUNS_LISTED})}. Use find for the catalog itself.`,
  paramsSchema: z.object({}),
  handler: async () => ({
    ...summarize(browserDoc()),
    ...(await runsState(browserRuns)),
  }),
  mcpHandler: async (_params, ctx) => {
    const doc = await serverGetEntity<LiberatingStructures>(ctx.userId, KIND_LS, LS_DOC_ID);
    return { ...summarize(doc ?? null), ...(await runsState(serverRuns(ctx.userId))) };
  },
});

// ──────── tool.liberating_structures.toggle_favorite ────────
// Favorite if absent, unfavorite if present. Returns the resulting state so
// the agent knows which way it flipped. Additive → no confirmation.
registry.register({
  id: "tool.liberating_structures.toggle_favorite",
  toolId: "tool.liberating_structures",
  name: "toggle_favorite",
  category: "write",
  requiresConfirmation: false,
  description: `Toggle a catalog structure's favorite status by structureId (${LS_CATALOG.map(
    (s) => s.id
  ).join(
    ", "
  )}). Returns {favorited: true} if it was added, {favorited: false} if it was removed. Creates the doc if absent.`,
  paramsSchema: z.object({
    structureId: z
      .string()
      .min(1)
      .refine((id) => isLsStructureId(id), "Not a structure in the catalog (see find)."),
  }),
  handler: async (params) => {
    const base = browserDoc() ?? emptyDoc();
    const { next, favorited } = toggle(base, params.structureId);
    ws().upsertLiberatingStructures(next);
    return { favorited };
  },
  mcpHandler: async (params, ctx) => {
    const base =
      (await serverGetEntity<LiberatingStructures>(ctx.userId, KIND_LS, LS_DOC_ID)) ?? emptyDoc();
    const { next, favorited } = toggle(base, params.structureId);
    await serverUpsertEntity<LiberatingStructures>(ctx.userId, KIND_LS, next);
    return { favorited };
  },
});

// ──────── tool.liberating_structures.find ────────
registry.register({
  id: "tool.liberating_structures.find",
  toolId: "tool.liberating_structures",
  name: "find",
  category: "read",
  description: `Find workshop formats that fit, with the page's filters: people (group size), purpose (${LS_PURPOSES.join(
    " | "
  )}), ceremony (${CEREMONY_KINDS.join(" | ")}), maxMinutes and family ("ls" for the 22 Liberating Structures, "other" for the four other formats). Returns {structures: {id, name, family, purpose, purposes, ceremonies, minPeople, maxPeople | null, timingMinutes, steps: {id, label, minutes}[] | null, ceremonyTimerAgenda?, source, credit (the credit line as text), invite (the question to ask, with one [bracket] for the goal)}[]}. Use get_run_aids for one format's materials, room, links and step hints.`,
  paramsSchema: z.object({
    people: z.number().int().min(1).max(10000).optional(),
    purpose: z.enum(LS_PURPOSES as unknown as [LsPurpose, ...LsPurpose[]]).optional(),
    ceremony: z.enum(CEREMONY_KINDS as unknown as [CeremonyKind, ...CeremonyKind[]]).optional(),
    maxMinutes: z.number().positive().optional(),
    family: z.enum(LS_FAMILIES as unknown as [LsFamily, ...LsFamily[]]).optional(),
  }),
  handler: async (params) => ({
    structures: LS_CATALOG.filter(
      (s) =>
        (params.people === undefined || fitsGroup(s, params.people)) &&
        (!params.purpose || s.purposes.includes(params.purpose)) &&
        (!params.ceremony || s.ceremonies.includes(params.ceremony)) &&
        (params.maxMinutes === undefined || s.timingMinutes <= params.maxMinutes) &&
        (!params.family || s.family === params.family)
    ).map((s) => ({
      id: s.id,
      name: s.name,
      family: s.family,
      purpose: s.purpose,
      purposes: s.purposes,
      ceremonies: s.ceremonies,
      minPeople: s.minPeople,
      maxPeople: s.maxPeople,
      timingMinutes: s.timingMinutes,
      steps: s.steps
        ? s.steps.map((st) => ({ id: st.id, label: st.label, minutes: st.minutes }))
        : null,
      ...(s.ceremonyTimerAgenda ? { ceremonyTimerAgenda: s.ceremonyTimerAgenda } : {}),
      source: s.source,
      credit: creditLine(s.credit),
      invite: s.invite,
    })),
  }),
});

// ──────── tool.liberating_structures.get_run_aids ────────
// Read-only, from the catalog: the same aids an open card shows.
registry.register({
  id: "tool.liberating_structures.get_run_aids",
  toolId: "tool.liberating_structures",
  name: "get_run_aids",
  category: "read",
  description:
    "How to run one workshop format, by structureId (see find): {invite (the question to ask, with one [bracket] for the goal), materials (what to bring), setup (how to set the room, or null), steps ({id, label, minutes, hint}[] | null when it runs as one open session), links ({toolId, leadIn, href}[]: tools that help run it), credit (the credit line as text), creditUrl (or null), captures (whether a workshop run keeps the room's results), sections (what a run of it holds, [] when it keeps nothing: {id, label, kind (list | single), max, owner (its lines have an owner), marks (votes | strength | colour | effort-impact)[], routes (where its lines can be sent from the page)[], rooms (collect | dots | colour | strength | rating)[], fixed (it holds only its set lines)}[])}, or {ok: false, reason: \"not_found\"} for an id the catalog doesn't have.",
  paramsSchema: z.object({
    structureId: z
      .string()
      .min(1)
      .refine((id) => isLsStructureId(id), "Not a structure in the catalog (see find)."),
  }),
  handler: async (params) => {
    const s = lsStructure(params.structureId);
    return s ? runAids(s) : { ok: false as const, reason: "not_found" as const };
  },
});

/** One structure's run aids, as an open card shows them. */
function runAids(s: LsStructure) {
  return {
    invite: s.invite,
    materials: [...(s.materials ?? [])],
    setup: s.setup ?? null,
    steps: s.steps
      ? s.steps.map((st) => ({ id: st.id, label: st.label, minutes: st.minutes, hint: st.hint }))
      : null,
    links: (s.links ?? []).flatMap((toolId) => {
      const leadIn = LS_LINK_LEAD[toolId];
      return leadIn ? [{ toolId, leadIn, href: `/${toolId}` }] : [];
    }),
    credit: creditLine(s.credit),
    creditUrl: creditUrl(s.credit) ?? null,
    captures: s.capture === true,
    sections: (captureFormat(s.id)?.sections ?? []).map((d) => ({
      id: d.id,
      label: d.label,
      kind: d.kind,
      max: d.max,
      owner: d.owner === true,
      marks: [...(d.marks ?? [])],
      routes: d.colourRoutes
        ? Array.from(new Set(Object.values(d.colourRoutes).flatMap((r) => [...(r ?? [])])))
        : [...(d.routes ?? [])],
      rooms: [...(d.rooms ?? [])],
      fixed: Boolean(d.fixed),
    })),
  };
}

/* ── Workshop runs (P3.8 a2) ────────────────────────────────────────── */

const nowIso = () => new Date().toISOString();
const KIND_STORY = "workspace:story";
const KIND_RETRO = "workspace:retroBoard";
const KIND_HT = "workspace:hypothesisTracker";

/** Where the run verbs read and write: the browser's store, or the user's rows on the server. */
interface RunStore {
  list: () => Promise<unknown[]>;
  get: (id: string) => Promise<unknown | null>;
  put: (run: WorkshopRun) => Promise<void>;
  /** The ids a route's targets have now, where its hand-off route finds them. */
  targetIds: (route: HandoffRouteId) => Promise<string[]>;
}

const isRow = (r: unknown): r is { id: string } =>
  typeof r === "object" && r !== null && typeof (r as { id?: unknown }).id === "string";

/** The ids of a list's rows (a malformed row has none). */
const rowIds = (rows: unknown): string[] =>
  Array.isArray(rows) ? rows.filter(isRow).map((r) => r.id) : [];

/** Every card id on every retro board (an action and a topic are both cards). */
const retroCardIds = (boards: unknown): string[] =>
  Array.isArray(boards)
    ? boards.flatMap((b) =>
        b && typeof b === "object" ? rowIds((b as { cards?: unknown }).cards) : []
      )
    : [];

/** The agreement's rule ids, read as its route reads them (none when there is none). */
const ruleIds = (raw: unknown): string[] =>
  raw ? normalizeAgreement(raw).rules.map((r) => r.id) : [];

const hypothesesOf = (doc: unknown): unknown =>
  doc && typeof doc === "object" ? (doc as { hypotheses?: unknown }).hypotheses : undefined;

const browserRuns: RunStore = {
  list: async () => ws().workshopRuns ?? [],
  get: async (id) => (ws().workshopRuns ?? []).find((r) => r.id === id) ?? null,
  put: async (run) => ws().upsertWorkshopRun(run),
  targetIds: async (route) => {
    const w = ws();
    switch (route) {
      case "backlog-story":
        return rowIds(w.stories);
      case "retro-action":
      case "retro-topic":
        return retroCardIds(w.retroBoards);
      case "agreement-rule":
        return ruleIds((w.workingAgreements ?? []).find((d) => d.id === WA_ID));
      case "hypothesis":
        return rowIds(
          hypothesesOf((w.hypothesisTrackers ?? []).find((d) => d.id === HYPOTHESIS_TRACKER_ID))
        );
      default:
        return [];
    }
  },
};

const serverRuns = (userId: string): RunStore => ({
  list: () => serverListEntities<WorkshopRun>(userId, WORKSHOP_RUN_KIND),
  get: (id) => serverGetEntity<WorkshopRun>(userId, WORKSHOP_RUN_KIND, id),
  put: async (run) => {
    await serverUpsertEntity<WorkshopRun>(userId, WORKSHOP_RUN_KIND, run);
  },
  targetIds: async (route) => {
    switch (route) {
      case "backlog-story":
        return rowIds(await serverListEntities(userId, KIND_STORY));
      case "retro-action":
      case "retro-topic":
        return retroCardIds(await serverListEntities(userId, KIND_RETRO));
      case "agreement-rule":
        return ruleIds(await serverGetEntity(userId, WA_KIND, WA_ID));
      case "hypothesis":
        return rowIds(hypothesesOf(await serverGetEntity(userId, KIND_HT, HYPOTHESIS_TRACKER_ID)));
      default:
        return [];
    }
  },
});

/**
 * Which of a line's links still reach their target, as the page's Send to…
 * reads them: a line whose target was deleted can be sent again, so it
 * doesn't count as sent. Each route's targets are read once, and only when
 * a line was sent on it.
 */
async function liveLinks(
  store: RunStore,
  runs: readonly WorkshopRun[]
): Promise<(item: WorkshopRunItem) => HandoffRouteId[]> {
  const routes = new Set<HandoffRouteId>();
  for (const run of runs) {
    for (const items of Object.values(run.sections)) {
      for (const item of items) for (const l of item.sentTo ?? []) routes.add(l.route);
    }
  }
  const ids = new Map(
    await Promise.all(
      Array.from(routes, async (r) => [r, new Set(await store.targetIds(r))] as const)
    )
  );
  return (item) =>
    (item.sentTo ?? []).filter((l) => ids.get(l.route)?.has(l.targetId)).map((l) => l.route);
}

/** A line's marks, only those it has. */
function marksOf(item: WorkshopRunItem) {
  return {
    ...(item.votes !== undefined ? { votes: item.votes } : {}),
    ...(item.strength !== undefined ? { strength: item.strength } : {}),
    ...(item.colour ? { colour: item.colour } : {}),
    ...(item.colourVotes ? { colourVotes: item.colourVotes } : {}),
    ...(item.effort !== undefined ? { effort: item.effort } : {}),
    ...(item.impact !== undefined ? { impact: item.impact } : {}),
    ...(item.covers ? { covers: item.covers } : {}),
  };
}

async function runsState(store: RunStore) {
  const runs = readWorkshopRuns(await store.list());
  const shown = runs.slice(0, RUNS_LISTED);
  const sentOn = await liveLinks(store, shown);
  return {
    runCount: runs.filter((r) => !isExampleId(r.id)).length,
    runs: shown.map((run) => {
      const format = formatOfRun(run);
      return {
        id: run.id,
        example: isExampleId(run.id),
        structureId: run.structureId,
        name: format.name,
        title: run.title,
        status: run.status,
        date: run.date ?? null,
        invite: run.invite ?? null,
        people: run.people ?? null,
        sections: format.sections.map((def) => {
          const items = itemsOf(run, def.id);
          return {
            id: def.id,
            label: def.label,
            count: items.length,
            max: def.max,
            items: items.map((item) => ({
              id: item.id,
              text: item.text,
              owner: item.owner ?? null,
              marks: marksOf(item),
              sentTo: sentOn(item),
            })),
          };
        }),
        gaps: runGaps(run).map((g) => g.text),
        updatedAt: run.updatedAt,
      };
    }),
  };
}

/** The run to write, or why not. */
async function writableRun(
  store: RunStore,
  id: string
): Promise<{ run: WorkshopRun } | { reason: "not_found" | "example" }> {
  const run = readWorkshopRun(await store.get(id));
  if (!run) return { reason: "not_found" };
  if (isExampleId(run.id)) return { reason: "example" };
  return { run };
}

// ──────── tool.liberating_structures.start_run ────────
const StartRunParams = z.object({
  structureId: z
    .string()
    .min(1)
    .refine((id) => isLsStructureId(id), "Not a structure in the catalog (see find)."),
  title: z
    .string()
    .trim()
    .min(1)
    .max(TOOL_TEXT_MAX.short)
    .describe('What the session is about, e.g. "Releases slip every sprint".'),
  invite: z
    .string()
    .max(WORKSHOP_INVITE_MAX)
    .optional()
    .describe("The question the group works on (get_run_aids gives the card's)."),
  date: z
    .string()
    .refine((d) => isRunDay(d), "A day, YYYY-MM-DD.")
    .optional()
    .describe("The day it runs, YYYY-MM-DD."),
  people: z.number().int().min(RUN_PEOPLE_MIN).max(RUN_PEOPLE_MAX).optional(),
});

async function startRun(store: RunStore, params: z.infer<typeof StartRunParams>) {
  const run = blankRun(params.structureId, params, nowIso());
  if (!run) return { started: false as const, reason: "no_capture" as const };
  await store.put(run);
  return { started: true as const, runId: run.id };
}

/**
 * start_run's confirm card line: the structure by its name, then the run
 * as blankRun makes it, under the run header's labels (What it's about,
 * The question, Day, People). Null, for the arguments read one by one, for
 * a format that keeps nothing, which start_run refuses.
 */
function startRunDetail(params: z.infer<typeof StartRunParams>): string | null {
  const run = blankRun(params.structureId, params, nowIso());
  if (!run) return null;
  const fields: DetailField[] = [
    ["Structure", formatOfRun(run).name],
    ["What it's about", quotedWords(run.title)],
  ];
  if (run.invite) fields.push(["The question", quotedWords(run.invite)]);
  const day = run.date ? dateWords(run.date) : null;
  if (day) fields.push(["Day", day]);
  if (run.people !== undefined) fields.push(["People", String(run.people)]);
  return detailLine(fields);
}

registry.register({
  id: "tool.liberating_structures.start_run",
  toolId: "tool.liberating_structures",
  name: "start_run",
  category: "write",
  requiresConfirmation: false,
  confirmDetail: startRunDetail,
  description:
    "Start a workshop run of a format that keeps the room's results (get_run_aids says captures: true): its sections start empty, STAR's four qualities already in. Params: structureId, title, invite? (the question), date? (YYYY-MM-DD), people? (2-10000). Returns {started: true, runId}, or {started: false, reason: 'no_capture'} for a format that keeps nothing. In the browser the page opens it, unless a live room is up there.",
  paramsSchema: StartRunParams,
  handler: async (params) => {
    const out = await startRun(browserRuns, params);
    if (out.started) runStarted(out.runId);
    return out;
  },
  mcpHandler: async (params, ctx) => startRun(serverRuns(ctx.userId), params),
});

// ──────── tool.liberating_structures.add_run_items ────────
const AddRunItemsParams = z.object({
  runId: z.string().min(1),
  section: z.string().min(1).max(32).describe("The section's id (get_run_aids lists them)."),
  items: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(WORKSHOP_ITEM_MAX),
        owner: z
          .string()
          .max(TOOL_TEXT_MAX.short)
          .optional()
          .describe("Kept only where the section's lines have an owner."),
      })
    )
    .min(1)
    .max(10),
  replace: z
    .boolean()
    .optional()
    .describe("Replace the section's lines instead of adding to them."),
});

type AddRunItemsInput = z.infer<typeof AddRunItemsParams>;

/**
 * The run with add_run_items' lines in its section, and what went in, or
 * why not. Shared with its confirm line, so the card reads the rules the
 * write does.
 */
function planAddRunItems(
  target: Awaited<ReturnType<typeof writableRun>>,
  params: AddRunItemsInput
):
  | { run: WorkshopRun; out: ReturnType<typeof withAddedLines> }
  | {
      reason: "not_found" | "example" | AddRefusal | "already_there" | "too_big";
      skipped: number;
    } {
  if ("reason" in target) return { reason: target.reason, skipped: 0 };
  const { run } = target;
  const out = withAddedLines(run, params.section, params.items, nowIso(), {
    replace: params.replace,
  });
  if (out.refused || out.added.length === 0) {
    return { reason: out.refused ?? "already_there", skipped: out.skipped };
  }
  if (!writeFits(run, out.run)) return { reason: "too_big", skipped: params.items.length };
  return { run, out };
}

async function addRunItems(store: RunStore, params: AddRunItemsInput) {
  const plan = planAddRunItems(await writableRun(store, params.runId), params);
  if ("reason" in plan)
    return { added: false as const, skipped: plan.skipped, reason: plan.reason };
  const { out } = plan;
  await store.put(out.run);
  return { added: out.added.length, skipped: out.skipped, itemIds: out.added };
}

/**
 * add_run_items' confirm card line: the run by its title, the section by
 * the label the run shows ("Pushing for it", not "push"), then the first
 * lines that go in, saying when they take the place of its lines. It reads
 * add_run_items' own plan; null, for the arguments read one by one, when
 * add_run_items would refuse.
 */
async function addRunItemsDetail(params: AddRunItemsInput): Promise<string | null> {
  const plan = planAddRunItems(await writableRun(browserRuns, params.runId), params);
  if ("reason" in plan) return null;
  const def = captureSection(formatOfRun(plan.run), params.section);
  if (!def) return null;
  const added = new Set(plan.out.added);
  const lines = itemsOf(plan.out.run, def.id).filter((i) => added.has(i.id));
  return detailLine([
    ["Run", quotedWords(plan.run.title)],
    ["Section", def.label],
    [params.replace ? "Replaces its lines with" : "Lines", quotedList(lines.map((i) => i.text))],
  ]);
}

registry.register({
  id: "tool.liberating_structures.add_run_items",
  toolId: "tool.liberating_structures",
  name: "add_run_items",
  category: "write",
  requiresConfirmation: false,
  confirmDetail: addRunItemsDetail,
  description:
    "Add up to 10 lines to one section of a workshop run (or replace its lines with replace: true), within the section's room; lines it already holds are left out. Params: runId, section, items: {text, owner?}[], replace?. Returns {added (how many), skipped (lines that didn't fit), itemIds}, or {added: false, skipped, reason: 'not_found' | 'example' | 'unknown_section' | 'fixed' (STAR's ratings hold only their four qualities) | 'full' | 'single_filled' | 'already_there' | 'too_big'}.",
  paramsSchema: AddRunItemsParams,
  handler: async (params) => addRunItems(browserRuns, params),
  mcpHandler: async (params, ctx) => addRunItems(serverRuns(ctx.userId), params),
});

// ──────── tool.liberating_structures.mark_items ────────
const Scale = z.number().int().min(1).max(RUN_SCALE_MAX).nullable().optional();
const MarkItemsParams = z.object({
  runId: z.string().min(1),
  marks: z
    .array(
      z.object({
        itemId: z.string().min(1).max(64),
        votes: z.number().int().min(0).max(RUN_VOTES_MAX).nullable().optional(),
        strength: Scale,
        colour: z
          .enum(WORKSHOP_COLOURS as unknown as [WorkshopColour, ...WorkshopColour[]])
          .nullable()
          .optional(),
        effort: Scale,
        impact: Scale,
      })
    )
    .min(1)
    .max(30),
});

type MarkItemsInput = z.infer<typeof MarkItemsParams>;

/** A mark withMarks set, and the line it went on as it was. */
interface AppliedMark {
  patch: RunMarkPatch;
  def: LsCaptureSectionDef;
  text: string;
}

/**
 * The run with mark_items' marks on, one patch at a time as withMarks
 * takes them, the patches it set (a skipped one is left out), or why not.
 * Shared with its confirm line, so the card names only the marks the write
 * sets.
 */
function planMarks(
  target: Awaited<ReturnType<typeof writableRun>>,
  marks: MarkItemsInput["marks"]
):
  | { run: WorkshopRun; next: WorkshopRun; applied: AppliedMark[] }
  | { reason: "not_found" | "example" | "no_match" | "too_big"; skipped: number } {
  if ("reason" in target) return { reason: target.reason, skipped: 0 };
  const { run } = target;
  const now = nowIso();
  let next = run;
  const applied: AppliedMark[] = [];
  for (const patch of marks) {
    const found = findItem(next, patch.itemId);
    const out = withMarks(next, [patch], now);
    if (!found || out.updated === 0) continue;
    applied.push({ patch, def: found.def, text: found.item.text });
    next = out.run;
  }
  if (applied.length === 0) return { reason: "no_match", skipped: marks.length };
  if (!writeFits(run, next)) return { reason: "too_big", skipped: marks.length };
  return { run, next, applied };
}

async function markItems(store: RunStore, params: MarkItemsInput) {
  const plan = planMarks(await writableRun(store, params.runId), params.marks);
  if ("reason" in plan) {
    return { updated: false as const, skipped: plan.skipped, reason: plan.reason };
  }
  await store.put(plan.next);
  const updated = plan.applied.length;
  return { updated, skipped: params.marks.length - updated };
}

/**
 * What a mark sets on a line, as the run's marks read it (marksText):
 * "3 votes" (or "score 7" where the section counts a score), "strength
 * 4/5", "Wow", "effort 2/5", "impact 5/5"; a null takes it off ("no
 * votes", "no colour").
 */
function markWords(def: LsCaptureSectionDef, patch: RunMarkPatch): string {
  const scale = (name: string, v: number | null | undefined) =>
    v === undefined ? "" : v === null ? `no ${name}` : `${name} ${v}/${RUN_SCALE_MAX}`;
  const votes = def.votesLabel?.toLowerCase();
  const parts = [
    patch.votes === undefined
      ? ""
      : patch.votes === null
        ? `no ${votes ?? "votes"}`
        : votes
          ? `${votes} ${patch.votes}`
          : countWords(patch.votes, "vote"),
    scale("strength", patch.strength),
    patch.colour === undefined ? "" : patch.colour ? COLOUR_LABEL[patch.colour] : "no colour",
    scale("effort", patch.effort),
    scale("impact", patch.impact),
  ];
  return parts.filter(Boolean).join(", ");
}

/**
 * mark_items' confirm card line: the run by its title, then the first
 * lines marked, each by its words with what it gets in the run's own words
 * ("“Rewrite the app for watches” (Wow)"). It reads mark_items' own plan,
 * so a mark it would skip isn't named; null, for the arguments read one by
 * one, when mark_items would refuse.
 */
async function markItemsDetail(params: MarkItemsInput): Promise<string | null> {
  const plan = planMarks(await writableRun(browserRuns, params.runId), params.marks);
  if ("reason" in plan) return null;
  const lines = plan.applied.map((a) => `${quotedWords(a.text)} (${markWords(a.def, a.patch)})`);
  return detailLine([
    ["Run", quotedWords(plan.run.title)],
    ["Marks", shownList(lines)],
  ]);
}

registry.register({
  id: "tool.liberating_structures.mark_items",
  toolId: "tool.liberating_structures",
  name: "mark_items",
  category: "write",
  requiresConfirmation: false,
  confirmDetail: markItemsDetail,
  description:
    "Mark up to 30 lines of a workshop run, by itemId (list_state lists them): votes (0-999), strength (1-5: Force Field's forces, STAR's qualities), colour (now | how | wow: How-Now-Wow's ideas), effort and impact (1-5: the Lightning Decision Jam's ideas); null takes a mark off. A line whose section doesn't take a mark it names, or a value off its scale, is skipped. Returns {updated, skipped}, or {updated: false, skipped, reason: 'not_found' | 'example' | 'no_match' | 'too_big'}.",
  paramsSchema: MarkItemsParams,
  handler: async (params) => markItems(browserRuns, params),
  mcpHandler: async (params, ctx) => markItems(serverRuns(ctx.userId), params),
});

// ──────── tool.liberating_structures.set_run_status ────────
const SetRunStatusParams = z.object({
  runId: z.string().min(1),
  status: z.enum(WORKSHOP_RUN_STATUSES as unknown as [WorkshopRunStatus, ...WorkshopRunStatus[]]),
});

async function setRunStatus(store: RunStore, params: z.infer<typeof SetRunStatusParams>) {
  const target = await writableRun(store, params.runId);
  if ("reason" in target) return { set: false as const, reason: target.reason };
  const { run } = target;
  if (run.status !== params.status) await store.put(withStatus(run, params.status, nowIso()));
  return { set: true as const, status: params.status };
}

/**
 * set_run_status' confirm card line: the run by its title. Null, for the
 * arguments read one by one, when set_run_status would refuse (a run it
 * can't find, or an example).
 */
async function setRunStatusDetail(
  params: z.infer<typeof SetRunStatusParams>
): Promise<string | null> {
  const target = await writableRun(browserRuns, params.runId);
  return "run" in target ? detailLine([["Run", quotedWords(target.run.title)]]) : null;
}

registry.register({
  id: "tool.liberating_structures.set_run_status",
  toolId: "tool.liberating_structures",
  name: "set_run_status",
  category: "write",
  requiresConfirmation: false,
  // One verb either way, in the run's own buttons' words (Done, Reopen).
  confirmLabel: ({ status }) => (status === "done" ? "Mark this run done" : "Reopen this run"),
  confirmDetail: setRunStatusDetail,
  description:
    "Mark a workshop run done, or open it again. Params: runId, status (open | done). Returns {set: true, status}, or {set: false, reason: 'not_found' | 'example'}.",
  paramsSchema: SetRunStatusParams,
  handler: async (params) => setRunStatus(browserRuns, params),
  mcpHandler: async (params, ctx) => setRunStatus(serverRuns(ctx.userId), params),
});

function toggle(
  base: LiberatingStructures,
  structureId: string
): { next: LiberatingStructures; favorited: boolean } {
  const existing = base.favorites.find((f) => f.structureId === structureId);
  if (existing) {
    return {
      next: {
        ...base,
        id: LS_DOC_ID,
        favorites: base.favorites.filter((f) => f.structureId !== structureId),
      },
      favorited: false,
    };
  }
  const fav = { id: crypto.randomUUID(), structureId, ts: new Date().toISOString() };
  return {
    next: { ...base, id: LS_DOC_ID, favorites: [...base.favorites, fav] },
    favorited: true,
  };
}
