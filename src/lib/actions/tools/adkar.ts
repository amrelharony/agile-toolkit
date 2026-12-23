/**
 * ADKAR Change Tracker — tool-local actions.
 *
 * Category: Outcomes & Pulse
 * Tool:     Move each change initiative through Awareness → Desire →
 *           Knowledge → Ability → Reinforcement on dated moves, and score
 *           each affected group 1-5 on the five elements to find its
 *           barrier point (the first element at 3 or lower).
 *
 * Agent surface: tool.adkar.*
 * Backing CRUD : workspace.adkar_doc.* (auto-generated). Singleton: one
 *                AdkarDoc ({initiatives}) under ADKAR_DOC_ID.
 *
 *   1. list_state        — every initiative with its stage, days in it,
 *                          stage history, groups, barriers; the counts and
 *                          the page's verdict.
 *   2. add_initiative    — a change at Awareness from its (backdatable) start.
 *   3. update_initiative — edit its name, owner, description or start date.
 *   4. set_group_scores  — add or update a group's element scores.
 *   5. advance           — move it a stage on, dated.
 *   6. step_back         — move it a stage back, dated (adoption slipped).
 *   7. remove_initiative — delete it.
 *   8. set_kotter_step   — one of Kotter's 8 steps: Not yet, Partly or Done.
 *   9. add_lean_item     — a Lean Change insight, option or experiment.
 *  10. move_experiment   — an experiment's stage, what was learned, the decision.
 *  11. set_curve         — where a group is on the change curve.
 *
 * Every write goes through update(), which carries the old blob's waiting
 * initiatives as the first verbs do, and refuses a write that would grow
 * the document past ENTITY_ROW_MAX_BYTES (`too_big`); a write that doesn't
 * grow it still goes through, so a large document stays editable.
 *
 * The tool's old blob ("agile-toolkit:adkar") moves into the doc the first
 * time the page opens (it stays as the backup). Until then the agent reads
 * what the page will show: the doc plus the initiatives still waiting in
 * the blob, planned the same way (lib/adkar/model planAdkarMove), and its
 * writes carry them into the doc, which the page's move then skips. The
 * moved-ids record is the page's (agents can't write the blob), so a
 * delete the move would undo is refused until the page has run once.
 */

import { z } from "zod";
import { registry } from "../registry";
import { dateWords, detailLine, quotedWords, type DetailField } from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  serverGetEntity,
  serverGetUserStateBlob,
  serverListEntities,
  serverUpsertEntity,
} from "../server-store";
import {
  CHANGE_CURVE_STAGES,
  ENTITY_ROW_MAX_BYTES,
  KOTTER_STATUSES,
  KOTTER_STEPS,
  LEAN_CHANGE_DECISIONS,
  LEAN_CHANGE_STAGES,
  type AdkarDoc,
  type AdkarGroup,
  type AdkarInitiative,
  type AdkarKotterStep,
  type AdkarScore,
  type LeanChangeExperiment,
  type TeamMember,
} from "@/lib/stores/workspace-types";
import { findRosterMember, nameKey } from "@/lib/team/names";
import { todayLocalISO } from "@/lib/utils/formatters";
import { jsonBytes } from "@/lib/utils/json-bytes";
import {
  KOTTER_LABEL,
  KOTTER_STATUS_LABEL,
  kotterDayError,
  kotterStatusOf,
  kotterSummary,
  withKotterStep,
} from "@/lib/adkar/kotter";
import {
  LEAN_CAPS,
  LEAN_DECISION_LABEL,
  LEAN_STAGE_LABEL,
  isOverdue,
  leanAddProblem,
  leanAddText,
  leanOf,
  withExperiment,
  withLeanItem,
} from "@/lib/adkar/lean-change";
import {
  CURVE_LABEL,
  CURVE_TOO_OLD,
  curveDayError,
  latestReading,
  readingKept,
  withGroup,
  withReading,
} from "@/lib/adkar/curve";
import { cleanDay } from "@/lib/adkar/read";
import {
  ADKAR_DOC_ID,
  ADKAR_ELEMENTS,
  ADKAR_TOO_BIG,
  ADKAR_KIND,
  ADKAR_LEGACY_KEY,
  ADKAR_MOVED_KEY,
  DESCRIPTION_MAX,
  ELEMENT_LABEL,
  NAME_MAX,
  adkarVerdict,
  advance,
  assessedAtError,
  barrierPoint,
  completedStages,
  daysInStage,
  initiativeBarrier,
  longestInCurrentStage,
  medianDaysInStage,
  moveDateError,
  nameError,
  newGroup,
  newInitiative,
  normalizeAdkarDoc,
  pastBarrier,
  planAdkarMove,
  stageCounts,
  stageDurations,
  startDateError,
  stepBack,
  stuckInitiatives,
  unknownBarriers,
  withDetails,
  withGroupPatch,
  withGroupScore,
  withInitiative,
  withStartDate,
} from "@/lib/adkar/model";

const ws = () => useWorkspaceStore.getState();

/** Where the doc and the old blob live: the browser, or the user's rows on the server. */
interface AdkarStore {
  getDoc(): Promise<AdkarDoc | null>;
  putDoc(doc: AdkarDoc): Promise<void>;
  /** The old blob and its moved-ids record, as stored (any shape). */
  legacy(): Promise<{ blob: unknown; moved: unknown }>;
  /** The team roster, for owners' spelling. */
  roster(): Promise<TeamMember[]>;
}

/** MUST match registerCollection("teamMember", ...) in workspace-store.ts. */
const KIND_TEAM = "workspace:teamMember";

/** A usePersisted blob as the page hydrates it, or null. */
function browserBlob(key: string): unknown {
  try {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const browserStore: AdkarStore = {
  getDoc: async () => (ws().adkarDocs ?? []).find((d) => d.id === ADKAR_DOC_ID) ?? null,
  putDoc: async (doc) => ws().upsertAdkarDoc(doc),
  legacy: async () => ({
    blob: browserBlob(ADKAR_LEGACY_KEY),
    moved: browserBlob(ADKAR_MOVED_KEY),
  }),
  roster: async () => ws().teamMembers ?? [],
};

function serverStore(userId: string): AdkarStore {
  return {
    getDoc: async () => (await serverGetEntity<AdkarDoc>(userId, ADKAR_KIND, ADKAR_DOC_ID)) ?? null,
    putDoc: async (doc) => {
      await serverUpsertEntity<AdkarDoc>(userId, ADKAR_KIND, doc);
    },
    legacy: async () => ({
      blob: await serverGetUserStateBlob(userId, ADKAR_LEGACY_KEY),
      moved: await serverGetUserStateBlob(userId, ADKAR_MOVED_KEY),
    }),
    roster: async () => serverListEntities<TeamMember>(userId, KIND_TEAM),
  };
}

/** The doc as the page shows it: stored initiatives, then any still waiting in the old blob. */
async function load(store: AdkarStore, today: string) {
  const raw = await store.getDoc();
  const doc = normalizeAdkarDoc(raw, today);
  const legacy = await store.legacy();
  const pending = planAdkarMove(legacy.blob, doc.initiatives, legacy.moved, today).toMove;
  return {
    raw,
    legacy,
    pending: pending.length,
    doc: { ...doc, initiatives: [...doc.initiatives, ...pending] },
  };
}

type Result = Record<string, unknown>;

/** The old blob and its moved-ids record, as stored. */
type Legacy = { blob: unknown; moved: unknown };

/**
 * Change the doc with `fn` (no `doc`: nothing written). A write that would
 * grow the document past ENTITY_ROW_MAX_BYTES is refused with
 * `{[flag]: false, reason: "too_big", message}`; one that doesn't grow it
 * goes through, so a large document stays editable.
 */
async function update(
  store: AdkarStore,
  flag: string,
  fn: (
    doc: AdkarDoc,
    today: string,
    roster: TeamMember[],
    legacy: Legacy
  ) => { doc?: AdkarDoc; result: Result }
): Promise<Result> {
  const today = todayLocalISO();
  const { doc, legacy } = await load(store, today);
  const out = fn(doc, today, await store.roster(), legacy);
  if (out.doc) {
    const next = { ...out.doc, id: ADKAR_DOC_ID };
    if (growsTooBig(doc, next)) {
      return { [flag]: false, reason: "too_big", message: ADKAR_TOO_BIG };
    }
    await store.putDoc(next);
  }
  return out.result;
}

/** Whether `next` grows the document past ENTITY_ROW_MAX_BYTES, which update refuses. */
function growsTooBig(doc: AdkarDoc, next: AdkarDoc): boolean {
  const size = jsonBytes({ ...next, id: ADKAR_DOC_ID });
  return size > ENTITY_ROW_MAX_BYTES && size > jsonBytes(doc);
}

/**
 * A lens verb's plan for update: the doc it writes with what its confirm
 * card names (`ok`), or only the refusal it answers.
 */
type LensPlan<T> =
  | { result: Result; doc?: undefined; ok?: undefined }
  | { result: Result; doc: AdkarDoc; ok: T };

/**
 * A lens verb's plan over the doc the page shows, for its confirm line:
 * what the card names, or null when the verb would refuse (its plan
 * writes nothing, or update would refuse the write as too big).
 */
async function browserLens<T>(plan: (doc: AdkarDoc, today: string) => LensPlan<T>) {
  const today = todayLocalISO();
  const { doc } = await load(browserStore, today);
  const out = plan(doc, today);
  return out.doc && !growsTooBig(doc, out.doc) ? (out.ok ?? null) : null;
}

const find = (doc: AdkarDoc, id: string) => doc.initiatives.find((i) => i.id === id);

/**
 * The latest day a Kotter check or a curve reading may carry. Over MCP
 * "today" is the server's day (UTC on a typical deploy), not the caller's,
 * so the day after it is allowed too: a caller ahead of UTC can pass their
 * own today. In the browser it is the person's own today.
 */
function latestDay(today: string, onServer: boolean): string {
  if (!onServer) return today;
  const t = Date.parse(`${today}T00:00:00Z`);
  return new Date(t + 86_400_000).toISOString().slice(0, 10);
}

/* ── list_state ─────────────────────────────────────────────────────── */

function initiativeRow(i: AdkarInitiative, today: string) {
  return {
    id: i.id,
    name: i.name,
    owner: i.owner ?? null,
    startDate: i.startDate,
    description: i.description ?? null,
    currentStage: i.currentStage,
    stage: ELEMENT_LABEL[i.currentStage],
    completedStages: completedStages(i),
    daysInStage: daysInStage(i, today),
    stageDurations: stageDurations(i, today),
    groups: (i.groups ?? []).map((g) => {
      const latest = latestReading(g.curve);
      return {
        id: g.id,
        name: g.name,
        scores: g.scores,
        assessedAt: g.assessedAt ?? null,
        note: g.note ?? null,
        barrier: barrierPoint(g.scores),
        curve: latest ? { stage: latest.stage, on: latest.on, source: latest.source } : null,
      };
    }),
    barrier: initiativeBarrier(i),
    pastBarrier: pastBarrier(i).map((p) => ({
      groupId: p.group.id,
      groupName: p.group.name,
      barrier: p.barrier,
      score: p.score,
    })),
    kotter: {
      ...kotterSummary(i.kotter),
      steps: Object.fromEntries(KOTTER_STEPS.map((s) => [s, kotterStatusOf(i.kotter, s)])),
    },
    leanChange: leanRow(i, today),
  };
}

/** An initiative's Lean Change lists, as list_state gives them. */
function leanRow(i: AdkarInitiative, today: string) {
  const lean = leanOf(i);
  return {
    insights: lean.insights.map((x) => ({ id: x.id, text: x.text })),
    options: lean.options.map((o) => ({
      id: o.id,
      text: o.text,
      value: o.value ?? null,
      cost: o.cost ?? null,
    })),
    experiments: lean.experiments.map((e) => ({
      id: e.id,
      text: e.text,
      stage: e.stage,
      reviewOn: e.reviewOn ?? null,
      overdue: isOverdue(e, today),
      decision: e.decision ?? null,
    })),
  };
}

async function listState(store: AdkarStore) {
  const today = todayLocalISO();
  const { raw, pending, doc } = await load(store, today);
  const median = medianDaysInStage(doc.initiatives, today);
  const longest = longestInCurrentStage(doc.initiatives, today);
  return {
    exists: raw !== null,
    pendingLegacy: pending,
    initiatives: doc.initiatives.map((i) => initiativeRow(i, today)),
    counts: stageCounts(doc.initiatives),
    held: doc.initiatives.filter((i) => initiativeBarrier(i) !== null).length,
    unknownBarriers: unknownBarriers(doc.initiatives),
    stuck: stuckInitiatives(doc.initiatives, today).map((i) => i.id),
    medianDaysInStage: { days: median.median, periods: median.periods },
    longestInCurrentStage: longest
      ? {
          id: longest.initiative.id,
          name: longest.initiative.name,
          stage: longest.initiative.currentStage,
          days: longest.days,
        }
      : null,
    verdict: adkarVerdict(doc.initiatives, today),
  };
}

registry.register({
  id: "tool.adkar.list_state",
  toolId: "tool.adkar",
  name: "list_state",
  category: "read",
  description:
    "Summarise the ADKAR change initiatives, as the page does. A group's barrier point is the first element (Awareness, Desire, Knowledge, Ability, Reinforcement) scored 3 or lower; an unscored element before it leaves it unknown (unscoredBefore). Returns {exists, pendingLegacy (initiatives still in the old blob, included below), initiatives: {id, name, owner, startDate, description, currentStage, stage, completedStages, daysInStage, stageDurations: {stage, from, to (null = current), days}[], groups: {id, name, scores (element -> 1-5; missing = not scored), assessedAt, note, barrier: {element, score?, unscoredBefore?}, curve: null | {stage, on, source} (the latest change curve reading)}[], barrier: null | {element, groupId, groupName, score} (the earliest across groups), pastBarrier: {groupId, groupName, barrier, score}[] (groups whose barrier is before the current stage), kotter: {done, partly, firstGap (the first of Kotter's 8 steps not done; null when all are), steps (step -> not-yet | partly | done)}, leanChange: {insights: {id, text}[], options: {id, text, value, cost}[], experiments: {id, text, stage (prepare | introduce | review | done), reviewOn, overdue (past its look-back day and not done), decision}[]}}[], counts (initiatives per current stage), held (initiatives with a barrier), unknownBarriers: {initiativeId, initiativeName, groupId, groupName, element (score it next)}[] (groups not scored far enough to tell; never read them as not held), stuck (ids in the same stage 30+ days; Reinforcement, which has no exit, left out), medianDaysInStage: {days (null below 3 finished stages), periods}, longestInCurrentStage: null | {id, name, stage, days} (Reinforcement left out), verdict}.",
  paramsSchema: z.object({}),
  handler: async () => listState(browserStore),
  mcpHandler: async (_params, ctx) => listState(serverStore(ctx.userId)),
});

/* ── add_initiative / update_initiative / remove_initiative ─────────── */

const IsoDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .describe("YYYY-MM-DD");

const AddParams = z.object({
  name: z.string().max(NAME_MAX).describe("The change, e.g. 'Adopt trunk-based development'."),
  owner: z
    .string()
    .max(120)
    .optional()
    .describe("A name; a roster name is stored with the roster's spelling."),
  startDate: IsoDay.optional().describe("Defaults to today; backdating is fine, the future isn't."),
  description: z.string().max(DESCRIPTION_MAX).optional(),
});

/** An owner with the roster's spelling when the name is on the team. */
function ownerName(
  name: string | undefined,
  roster: readonly { name: string }[]
): string | undefined {
  const clean = name?.trim();
  if (!clean) return undefined;
  return findRosterMember(roster, clean)?.name ?? clean;
}

async function addInitiative(store: AdkarStore, p: z.infer<typeof AddParams>) {
  return update(store, "added", (doc, today, roster) => {
    const error = nameError(p.name);
    if (error) return { result: { added: false, reason: "invalid_name", message: error } };
    const startDate = p.startDate ?? today;
    const dateError = startDateError(null, startDate, today);
    if (dateError) return { result: { added: false, reason: "invalid_date", message: dateError } };
    const i = newInitiative(
      {
        name: p.name,
        owner: ownerName(p.owner, roster),
        startDate,
        description: p.description,
      },
      crypto.randomUUID()
    );
    return {
      doc: { ...doc, initiatives: [i, ...doc.initiatives] },
      result: { added: true, id: i.id },
    };
  });
}

registry.register({
  id: "tool.adkar.add_initiative",
  toolId: "tool.adkar",
  name: "add_initiative",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add a change initiative at Awareness, entered on its start date (default today; never in the future). It goes first in the list, as on the page. Returns {added: false, reason: 'invalid_name' | 'invalid_date' | 'too_big', message} or {added: true, id}.",
  paramsSchema: AddParams,
  handler: async (params) => addInitiative(browserStore, params),
  mcpHandler: async (params, ctx) => addInitiative(serverStore(ctx.userId), params),
});

const UpdateParams = z.object({
  id: z.string(),
  name: z.string().max(NAME_MAX).optional(),
  owner: z.string().max(120).nullable().optional().describe("null or empty clears it."),
  description: z
    .string()
    .max(DESCRIPTION_MAX)
    .nullable()
    .optional()
    .describe("null or empty clears it."),
  startDate: IsoDay.optional().describe("Not after today or the first stage move."),
});

async function updateInitiative(store: AdkarStore, p: z.infer<typeof UpdateParams>) {
  return update(store, "updated", (doc, today, roster) => {
    const i = find(doc, p.id);
    if (!i) return { result: { updated: false, reason: "not_found" } };
    if (p.name !== undefined) {
      const error = nameError(p.name);
      if (error) return { result: { updated: false, reason: "invalid_name", message: error } };
    }
    let next: AdkarInitiative = withDetails(i, {
      ...(p.name !== undefined ? { name: p.name } : {}),
      ...(p.owner !== undefined ? { owner: ownerName(p.owner ?? undefined, roster) ?? null } : {}),
      ...(p.description !== undefined ? { description: p.description } : {}),
    });
    if (p.startDate !== undefined) {
      const error = startDateError(next, p.startDate, today);
      if (error) return { result: { updated: false, reason: "invalid_date", message: error } };
      next = withStartDate(next, p.startDate, today) ?? next;
    }
    return { doc: withInitiative(doc, p.id, () => next), result: { updated: true } };
  });
}

registry.register({
  id: "tool.adkar.update_initiative",
  toolId: "tool.adkar",
  name: "update_initiative",
  category: "write",
  requiresConfirmation: false,
  description:
    "Edit an initiative in place: name, owner, description (null clears the last two), or the start date (also the day it entered Awareness; not after today or its first move). Returns {updated: false, reason: 'not_found' | 'invalid_name' | 'invalid_date' | 'too_big', message?} or {updated: true}.",
  paramsSchema: UpdateParams,
  handler: async (params) => updateInitiative(browserStore, params),
  mcpHandler: async (params, ctx) => updateInitiative(serverStore(ctx.userId), params),
});

const IdParams = z.object({ id: z.string() });

async function removeInitiative(store: AdkarStore, { id }: z.infer<typeof IdParams>) {
  return update(store, "removed", (doc, today, _roster, legacy) => {
    if (!find(doc, id)) return { result: { removed: false } };
    const initiatives = doc.initiatives.filter((i) => i.id !== id);
    // The page's one-time move would bring it back from the old blob: the
    // moved-ids record (only the page writes it) doesn't list it yet, and
    // nothing from the blob would be left in the doc to show it moved.
    const back = planAdkarMove(legacy.blob, initiatives, legacy.moved, today).toMove;
    if (back.some((i) => i.id === id)) {
      return {
        result: {
          removed: false,
          reason: "not_moved_yet",
          message:
            "It is still in the tracker's old data. Open the ADKAR page once so it moves the initiatives into the workspace, then delete it.",
        },
      };
    }
    return { doc: { ...doc, initiatives }, result: { removed: true } };
  });
}

registry.register({
  id: "tool.adkar.remove_initiative",
  toolId: "tool.adkar",
  name: "remove_initiative",
  category: "write",
  requiresConfirmation: false,
  description:
    "Delete an initiative with its groups and history. One still waiting in the tracker's old data, whose deletion the page's one-time move would undo, is refused until the ADKAR page has been opened once. Returns {removed: false} for an unknown id, {removed: false, reason: 'not_moved_yet', message}, else {removed: true}.",
  paramsSchema: IdParams,
  handler: async (params) => removeInitiative(browserStore, params),
  mcpHandler: async (params, ctx) => removeInitiative(serverStore(ctx.userId), params),
});

/* ── set_group_scores ───────────────────────────────────────────────── */

const ScoreValue = z.number().int().min(1).max(5).nullable();

const GroupParams = z.object({
  id: z.string().describe("The initiative id."),
  groupId: z
    .string()
    .optional()
    .describe("An existing group; leave out to find it by name or add it."),
  name: z
    .string()
    .max(NAME_MAX)
    .optional()
    .describe(
      "The group's name: finds it (case-insensitive) or adds it; with groupId, renames it."
    ),
  scores: z
    .object({
      awareness: ScoreValue.optional(),
      desire: ScoreValue.optional(),
      knowledge: ScoreValue.optional(),
      ability: ScoreValue.optional(),
      reinforcement: ScoreValue.optional(),
    })
    .optional()
    .describe(
      "Element -> 1-5, or null to clear it to not scored; elements left out keep their score."
    ),
  assessedAt: IsoDay.optional().describe(
    "The day the scores were taken (a real day, not after today); the first score dates it today otherwise."
  ),
  note: z.string().max(DESCRIPTION_MAX).nullable().optional(),
});

async function setGroupScores(store: AdkarStore, p: z.infer<typeof GroupParams>) {
  return update(store, "set", (doc, today) => {
    const i = find(doc, p.id);
    if (!i) return { result: { set: false, reason: "not_found" } };
    let groups = i.groups ?? [];
    let group = p.groupId
      ? groups.find((g) => g.id === p.groupId)
      : groups.find((g) => nameKey(g.name) === nameKey(p.name));
    if (p.groupId && !group) return { result: { set: false, reason: "group_not_found" } };
    if (!group) {
      const error = nameError(p.name ?? "", "group");
      if (error) return { result: { set: false, reason: "invalid_name", message: error } };
      group = newGroup(p.name ?? "", crypto.randomUUID());
      groups = [...groups, group];
    }
    const groupId = group.id;
    const dateError = p.assessedAt ? assessedAtError(p.assessedAt, today) : null;
    if (dateError) return { result: { set: false, reason: "invalid_date", message: dateError } };
    let next: AdkarInitiative = { ...i, groups };
    for (const el of ADKAR_ELEMENTS) {
      const v = p.scores?.[el];
      if (v === undefined) continue;
      next = withGroupScore(next, groupId, el, v as AdkarScore | null, p.assessedAt ?? today);
    }
    next = withGroupPatch(next, groupId, {
      ...(p.groupId && p.name !== undefined ? { name: p.name } : {}),
      ...(p.assessedAt !== undefined ? { assessedAt: p.assessedAt } : {}),
      ...(p.note !== undefined ? { note: p.note } : {}),
    });
    const saved = next.groups?.find((g) => g.id === groupId);
    return {
      doc: withInitiative(doc, p.id, () => next),
      result: {
        set: true,
        groupId,
        scores: saved?.scores ?? {},
        barrier: barrierPoint(saved?.scores),
        initiativeBarrier: initiativeBarrier(next),
      },
    };
  });
}

registry.register({
  id: "tool.adkar.set_group_scores",
  toolId: "tool.adkar",
  name: "set_group_scores",
  category: "write",
  requiresConfirmation: false,
  description:
    "Score a group affected by an initiative on the five elements (1-5; null clears one). Pass groupId, or a name to find the group (case-insensitive) or add it. Returns {set: false, reason: 'not_found' | 'group_not_found' | 'invalid_name' | 'invalid_date' | 'too_big', message?} or {set: true, groupId, scores, barrier: {element, score?, unscoredBefore?}, initiativeBarrier}.",
  paramsSchema: GroupParams,
  handler: async (params) => setGroupScores(browserStore, params),
  mcpHandler: async (params, ctx) => setGroupScores(serverStore(ctx.userId), params),
});

/* ── advance / step_back ────────────────────────────────────────────── */

const MoveParams = z.object({
  id: z.string(),
  on: IsoDay.optional().describe(
    "The day it moved; defaults to today. Not before its last move, not after today."
  ),
});

async function move(
  store: AdkarStore,
  p: z.infer<typeof MoveParams>,
  direction: "advance" | "back"
) {
  return update(store, "moved", (doc, today) => {
    const i = find(doc, p.id);
    if (!i) return { result: { moved: false, reason: "not_found" } };
    const on = p.on ?? today;
    const error = moveDateError(i, on, today);
    if (error) return { result: { moved: false, reason: "invalid_date", message: error } };
    const next = direction === "advance" ? advance(i, on, today) : stepBack(i, on, today);
    if (!next) {
      return {
        result: {
          moved: false,
          reason: direction === "advance" ? "at_final_stage" : "at_first_stage",
        },
      };
    }
    return {
      doc: withInitiative(doc, p.id, () => next),
      result: {
        moved: true,
        from: i.currentStage,
        stage: next.currentStage,
        enteredAt: on,
        pastBarrier: pastBarrier(next).map((x) => ({
          groupName: x.group.name,
          barrier: x.barrier,
        })),
      },
    };
  });
}

registry.register({
  id: "tool.adkar.advance",
  toolId: "tool.adkar",
  name: "advance",
  category: "write",
  requiresConfirmation: false,
  description:
    "Move an initiative to the next stage, entered on `on` (default today; backdatable, not before its last move). pastBarrier lists groups whose barrier it has now moved past. Returns {moved: false, reason: 'not_found' | 'invalid_date' | 'at_final_stage' | 'too_big', message?} or {moved: true, from, stage, enteredAt, pastBarrier}.",
  paramsSchema: MoveParams,
  handler: async (params) => move(browserStore, params, "advance"),
  mcpHandler: async (params, ctx) => move(serverStore(ctx.userId), params, "advance"),
});

registry.register({
  id: "tool.adkar.step_back",
  toolId: "tool.adkar",
  name: "step_back",
  category: "write",
  requiresConfirmation: false,
  description:
    "Move an initiative back a stage when adoption slipped, from `on` (default today; not before its last move). The history keeps both moves. Returns {moved: false, reason: 'not_found' | 'invalid_date' | 'at_first_stage' | 'too_big', message?} or {moved: true, from, stage, enteredAt, pastBarrier}.",
  paramsSchema: MoveParams,
  handler: async (params) => move(browserStore, params, "back"),
  mcpHandler: async (params, ctx) => move(serverStore(ctx.userId), params, "back"),
});

/* ── The lenses (the tools plan's phase 3, P3.10) ──────────────────── */

/* set_kotter_step */

const KotterParams = z.object({
  initiativeId: z.string(),
  step: z
    .enum(KOTTER_STEPS)
    .describe(
      "One of Kotter's 8 steps, in order: urgency, coalition, vision, volunteers, barriers, wins, momentum, anchor."
    ),
  status: z.enum(KOTTER_STATUSES).describe("not-yet, partly or done."),
  note: z
    .string()
    .max(300)
    .nullable()
    .optional()
    .describe("Up to 300 characters; null or empty clears it, left out keeps it."),
  on: IsoDay.optional().describe("The day it was checked; defaults to today, never in the future."),
});

type KotterInput = z.infer<typeof KotterParams>;

/** set_kotter_step's write, or its refusal; the card names the initiative and the step as set. */
function planKotter(
  doc: AdkarDoc,
  today: string,
  p: KotterInput,
  onServer: boolean
): LensPlan<{ initiative: AdkarInitiative; step: AdkarKotterStep | undefined }> {
  const i = find(doc, p.initiativeId);
  if (!i) return { result: { set: false, reason: "not_found" } };
  const on = p.on ?? today;
  const error = kotterDayError(on, latestDay(today, onServer));
  if (error) {
    return {
      result: {
        set: false,
        reason: cleanDay(on) ? "future_date" : "invalid_date",
        message: error,
      },
    };
  }
  const next = withKotterStep(i, p.step, { status: p.status, note: p.note, on });
  return {
    doc: withInitiative(doc, i.id, () => next),
    result: { set: true, kotter: kotterSummary(next.kotter) },
    ok: { initiative: i, step: next.kotter?.[p.step] },
  };
}

async function setKotterStep(store: AdkarStore, p: KotterInput, onServer = false) {
  return update(store, "set", (doc, today) => planKotter(doc, today, p, onServer));
}

/**
 * set_kotter_step's confirm card line, in the Kotter check's words: the
 * initiative by its name, the step as the check words it ("People see why
 * it can't wait") and its status (Not yet, Partly, Done), then the note
 * sent ("Clears the note" for null or "") and the day given. It reads
 * set_kotter_step's own plan; null, for the arguments read one by one,
 * when set_kotter_step would refuse.
 */
async function setKotterStepDetail(p: KotterInput): Promise<string | null> {
  const ok = await browserLens((doc, today) => planKotter(doc, today, p, false));
  if (!ok) return null;
  const fields: DetailField[] = [
    ["Initiative", quotedWords(ok.initiative.name)],
    ["Step", KOTTER_LABEL[p.step]],
    ["Status", KOTTER_STATUS_LABEL[p.status]],
  ];
  if (p.note !== undefined) {
    const note = quotedWords(ok.step?.note ?? "");
    fields.push(note ? ["Note", note] : ["Clears the note", ""]);
  }
  const day = p.on ? dateWords(p.on) : null;
  if (day) fields.push(["Checked on", day]);
  return detailLine(fields);
}

registry.register({
  id: "tool.adkar.set_kotter_step",
  toolId: "tool.adkar",
  name: "set_kotter_step",
  category: "write",
  requiresConfirmation: false,
  // The verb read from the name would say "the kotter step": Kotter is a name.
  confirmLabel: "Set this Kotter step",
  confirmDetail: setKotterStepDetail,
  description:
    "Check an initiative against one of Kotter's 8 steps for leading a change (the page's Kotter check): not-yet, partly or done, with an optional note. Returns {set: false, reason: 'not_found' | 'invalid_date' | 'future_date' | 'too_big', message?} or {set: true, kotter: {done, partly, firstGap}}.",
  paramsSchema: KotterParams,
  handler: async (params) => setKotterStep(browserStore, params),
  mcpHandler: async (params, ctx) => setKotterStep(serverStore(ctx.userId), params, true),
});

/* add_lean_item */

const LeanParams = z.object({
  initiativeId: z.string(),
  kind: z
    .enum(["insight", "option", "experiment"])
    .describe(
      "insight: something learned; option: a way the change could go; experiment: a small try."
    ),
  text: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .describe("Up to 300 characters for an insight, 200 for an option or an experiment."),
  value: z.number().int().min(1).max(5).optional().describe("An option's value, 1–5."),
  cost: z.number().int().min(1).max(5).optional().describe("An option's cost, 1–5."),
  expect: z.string().max(200).optional().describe("An experiment's expected result."),
});

async function addLeanItem(store: AdkarStore, p: z.infer<typeof LeanParams>) {
  return update(store, "added", (doc, today) => {
    const i = find(doc, p.initiativeId);
    if (!i) return { result: { added: false, reason: "not_found" } };
    const problem = leanAddProblem(leanOf(i), p.kind, p.text);
    if (problem) {
      return { result: { added: false, reason: problem, message: leanAddText(problem, p.kind) } };
    }
    const id = `lean_${crypto.randomUUID().slice(0, 12)}`;
    const next = withLeanItem(
      i,
      p.kind,
      {
        text: p.text,
        ...(p.kind === "option" ? { value: p.value, cost: p.cost } : {}),
        ...(p.kind === "experiment" ? { expect: p.expect } : {}),
      },
      id,
      today
    );
    return { doc: withInitiative(doc, i.id, () => next), result: { added: true, id } };
  });
}

registry.register({
  id: "tool.adkar.add_lean_item",
  toolId: "tool.adkar",
  name: "add_lean_item",
  category: "write",
  requiresConfirmation: false,
  description: `Add a Lean Change insight, option (with value and cost, 1–5) or experiment (it starts at prepare, the page's Getting ready) to an initiative. A list holds ${LEAN_CAPS.insight.items} insights, ${LEAN_CAPS.option.items} options or ${LEAN_CAPS.experiment.items} experiments; a line already on its list (case ignored) is refused. Returns {added: false, reason: 'not_found' | 'empty' | 'too_long' | 'full' | 'duplicate' | 'too_big', message?} or {added: true, id}.`,
  paramsSchema: LeanParams,
  handler: async (params) => addLeanItem(browserStore, params),
  mcpHandler: async (params, ctx) => addLeanItem(serverStore(ctx.userId), params),
});

/* move_experiment */

const ExperimentParams = z.object({
  initiativeId: z.string(),
  experimentId: z.string(),
  stage: z
    .enum(LEAN_CHANGE_STAGES)
    .describe("prepare (Getting ready), introduce (Trying it), review (Looking back) or done."),
  learned: z
    .string()
    .max(300)
    .nullable()
    .optional()
    .describe("What was learned; null or empty clears it, left out keeps it."),
  decision: z
    .enum(LEAN_CHANGE_DECISIONS)
    .nullable()
    .optional()
    .describe("keep, adapt or drop; null clears it."),
  reviewOn: IsoDay.nullable()
    .optional()
    .describe("The day to look back on it (any real day); null clears it."),
});

type ExperimentInput = z.infer<typeof ExperimentParams>;

/** move_experiment's write, or its refusal; the card names the experiment as it was and as moved. */
function planExperiment(
  doc: AdkarDoc,
  today: string,
  p: ExperimentInput
): LensPlan<{ before: LeanChangeExperiment; after: LeanChangeExperiment | undefined }> {
  const i = find(doc, p.initiativeId);
  if (!i) return { result: { moved: false, reason: "not_found" } };
  const before = leanOf(i).experiments.find((e) => e.id === p.experimentId);
  if (!before) return { result: { moved: false, reason: "unknown_experiment" } };
  if (p.reviewOn && !cleanDay(p.reviewOn)) {
    return { result: { moved: false, reason: "invalid_date", message: "Pick a real day." } };
  }
  const next = withExperiment(
    i,
    p.experimentId,
    {
      stage: p.stage,
      ...(p.learned !== undefined ? { learned: p.learned } : {}),
      ...(p.decision !== undefined ? { decision: p.decision } : {}),
      ...(p.reviewOn !== undefined ? { reviewOn: p.reviewOn } : {}),
    },
    today
  );
  return {
    doc: withInitiative(doc, i.id, () => next),
    result: { moved: true, stage: p.stage },
    ok: { before, after: leanOf(next).experiments.find((e) => e.id === p.experimentId) },
  };
}

async function moveExperiment(store: AdkarStore, p: ExperimentInput) {
  return update(store, "moved", (doc, today) => planExperiment(doc, today, p));
}

/**
 * move_experiment's confirm card line, in the Lean Change tab's words: the
 * experiment by its words, the stage as its toggle labels it ("Trying
 * it", not "introduce"), then what else was sent: What we learned, the
 * Decision and the Look back on day, or that it clears one. It reads
 * move_experiment's own plan; null, for the arguments read one by one,
 * when move_experiment would refuse.
 */
async function moveExperimentDetail(p: ExperimentInput): Promise<string | null> {
  const ok = await browserLens((doc, today) => planExperiment(doc, today, p));
  if (!ok) return null;
  const { before, after } = ok;
  const fields: DetailField[] = [
    ["Experiment", quotedWords(before.text)],
    ["Stage", LEAN_STAGE_LABEL[p.stage]],
  ];
  if (p.learned !== undefined) {
    const learned = quotedWords(after?.learned ?? "");
    fields.push(learned ? ["What we learned", learned] : ["Clears what we learned", ""]);
  }
  if (p.decision !== undefined) {
    fields.push(
      after?.decision
        ? ["Decision", LEAN_DECISION_LABEL[after.decision]]
        : ["Clears the decision", ""]
    );
  }
  if (p.reviewOn !== undefined) {
    const day = after?.reviewOn ? dateWords(after.reviewOn) : null;
    fields.push(day ? ["Look back on", day] : ["Clears the look-back day", ""]);
  }
  return detailLine(fields);
}

registry.register({
  id: "tool.adkar.move_experiment",
  toolId: "tool.adkar",
  name: "move_experiment",
  category: "write",
  requiresConfirmation: false,
  confirmDetail: moveExperimentDetail,
  description:
    "Move a Lean Change experiment to a stage, and note what was learned, the decision and the day to look back on it. Its first move past prepare dates when it started. Returns {moved: false, reason: 'not_found' | 'unknown_experiment' | 'invalid_date' | 'too_big', message?} or {moved: true, stage}.",
  paramsSchema: ExperimentParams,
  handler: async (params) => moveExperiment(browserStore, params),
  mcpHandler: async (params, ctx) => moveExperiment(serverStore(ctx.userId), params),
});

/* set_curve */

const CurveParams = z.object({
  initiativeId: z.string(),
  groupId: z.string(),
  stage: z
    .enum(CHANGE_CURVE_STAGES)
    .describe(
      "Where the group is now: surprised, resisting (pushing back), frustrated, low (low point), trying, deciding or owning (making it ours)."
    ),
  on: IsoDay.optional().describe("The day; defaults to today, never in the future."),
});

type CurveInput = z.infer<typeof CurveParams>;

/** set_curve's write, or its refusal; the card names the initiative, the group and the day. */
function planCurve(
  doc: AdkarDoc,
  today: string,
  p: CurveInput,
  onServer: boolean
): LensPlan<{ initiative: AdkarInitiative; group: AdkarGroup; on: string }> {
  const i = find(doc, p.initiativeId);
  if (!i) return { result: { set: false, reason: "not_found" } };
  const group = (i.groups ?? []).find((g) => g.id === p.groupId);
  if (!group) return { result: { set: false, reason: "unknown_group" } };
  const on = p.on ?? today;
  const error = curveDayError(on, latestDay(today, onServer));
  if (error) {
    return {
      result: {
        set: false,
        reason: cleanDay(on) ? "future_date" : "invalid_date",
        message: error,
      },
    };
  }
  const id = `curve_${crypto.randomUUID().slice(0, 12)}`;
  const reading = { id, stage: p.stage, on: on.slice(0, 10), source: "typed" as const };
  // Older than every kept reading: it would drop off at once, so nothing is written.
  if (!readingKept(group, reading)) {
    return { result: { set: false, reason: "too_old", message: CURVE_TOO_OLD } };
  }
  const next = withGroup(i, group.id, (g) => withReading(g, reading));
  return {
    doc: withInitiative(doc, i.id, () => next),
    result: { set: true, id },
    ok: { initiative: i, group, on: reading.on },
  };
}

async function setCurve(store: AdkarStore, p: CurveInput, onServer = false) {
  return update(store, "set", (doc, today) => planCurve(doc, today, p, onServer));
}

/**
 * set_curve's confirm card line: the initiative by its name, the group by
 * its name, and the stage as the change curve labels it ("Pushing back",
 * not "resisting"), with the day when one is given. It reads set_curve's
 * own plan; null, for the arguments read one by one, when set_curve would
 * refuse.
 */
async function setCurveDetail(p: CurveInput): Promise<string | null> {
  const ok = await browserLens((doc, today) => planCurve(doc, today, p, false));
  if (!ok) return null;
  const day = p.on ? dateWords(ok.on) : null;
  return detailLine([
    ["Initiative", quotedWords(ok.initiative.name)],
    ["Group", quotedWords(ok.group.name)],
    ["Stage", day ? `${CURVE_LABEL[p.stage]} on ${day}` : CURVE_LABEL[p.stage]],
  ]);
}

registry.register({
  id: "tool.adkar.set_curve",
  toolId: "tool.adkar",
  name: "set_curve",
  category: "write",
  requiresConfirmation: false,
  confirmDetail: setCurveDetail,
  description:
    "Record where a group affected by an initiative is on the change curve (the page's Where are they now?). A group keeps its latest 24 readings; the oldest goes, and a reading dated before all 24 kept ones is refused (too_old), as on the page. Readings collected from phones are the page's own (Ask the group). Returns {set: false, reason: 'not_found' | 'unknown_group' | 'invalid_date' | 'future_date' | 'too_old' | 'too_big', message?} or {set: true, id}.",
  paramsSchema: CurveParams,
  handler: async (params) => setCurve(browserStore, params),
  mcpHandler: async (params, ctx) => setCurve(serverStore(ctx.userId), params, true),
});
