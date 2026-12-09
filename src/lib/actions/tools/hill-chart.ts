/**
 * Hill Chart — tool-local actions.
 *
 * Category: Flow & Delivery
 *
 * Agent surface: tool.hill_chart.*
 *   1. list_state  — the charts (newest first), each scope with its side,
 *                    days since it moved, the stuck flag, its linked story's
 *                    status and whether they disagree, and the last check-in.
 *   2. add_scope   — add a piece of work to a chart.
 *   3. move_scope  — move a scope on the hill, as dragging its dot does.
 *   4. check_in    — save today's positions with a note (one per day).
 *   5. raise_stuck — raise a stuck scope as an impediment, as the page's
 *                    "Raise as an impediment" does.
 * Backing CRUD: workspace.hill_chart.* (create, archive and delete charts).
 *
 * Every rule comes from lib/hill-chart/model, the module the page and the
 * next step read, so an agent reports what the page shows. Over MCP the
 * charts and the impediment are the user's rows on the server. Only the
 * impediment route is imported, never the hand-off registry (its other
 * targets reach browser-only modules the MCP route must not load).
 */

import { z } from "zod";
import { nanoid } from "nanoid";
import { registry } from "../registry";
import { countWords, detailLine, quotedWords, type DetailField } from "../confirm-words";
import { serverListEntities, serverUpsertEntity } from "../server-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  HILL_CHART_KIND,
  TOOL_TEXT_MAX,
  type HandoffLink,
  type HillChart,
  type Impediment,
  type Story,
} from "@/lib/stores/workspace-types";
import { withLink } from "@/lib/handoffs/links";
import type { HandoffSource } from "@/lib/handoffs/types";
import { buildImpediment, impedimentRoute } from "@/lib/handoffs/targets/impediment";
import { isResolved } from "@/lib/impediments/model";
import { isExampleId } from "@/lib/utils/example-id";
import {
  HILL_CHECK_IN_ID_PREFIX,
  HILL_SCOPE_ID_PREFIX,
  SIDE_WORD,
  checkIn,
  clampPosition,
  daysSinceMove,
  hasRoomForScope,
  isStuck,
  lastCheckIn,
  localDay,
  moveScope,
  newScope,
  readHillChart,
  readHillCharts,
  reachedDone,
  scopeMismatch,
  scopeSource,
  sideOf,
} from "@/lib/hill-chart/model";

/** MUST match registerCollection("story", …) and ("impediment", …) in workspace-store.ts. */
const KIND_STORY = "workspace:story";
const KIND_IMPEDIMENT = "workspace:impediment";

const ws = () => useWorkspaceStore.getState();

type Out = Record<string, unknown>;
type TargetState = "gone" | "live" | "done";

/** Where the charts (and the stories and impediments they link) live: the browser, or the server. */
interface HillStore {
  charts(): Promise<HillChart[]>;
  put(chart: HillChart): Promise<void>;
  stories(): Promise<Story[]>;
  /** An impediment link's target as it is now. */
  target(link: HandoffLink): Promise<TargetState>;
  /** Raise the impediment for `src`; returns its id. */
  raise(src: HandoffSource): Promise<string>;
}

const browserStore: HillStore = {
  charts: async () => ws().hillCharts ?? [],
  put: async (chart) => ws().upsertHillChart(chart),
  stories: async () => ws().stories ?? [],
  target: async (link) => {
    if (link.route !== "impediment" || !impedimentRoute.exists(link.targetId)) return "gone";
    return impedimentRoute.isDone?.(link.targetId) ? "done" : "live";
  },
  // The route itself, as the page's send calls it (no toast: an agent has no Undo).
  raise: async (src) => impedimentRoute.send(src),
};

function serverStore(userId: string): HillStore {
  let impediments: Promise<Impediment[]> | undefined;
  const loadImpediments = () =>
    (impediments ??= serverListEntities<Impediment>(userId, KIND_IMPEDIMENT));
  return {
    charts: () => serverListEntities<HillChart>(userId, HILL_CHART_KIND),
    put: async (chart) => {
      await serverUpsertEntity<HillChart>(userId, HILL_CHART_KIND, chart);
    },
    stories: () => serverListEntities<Story>(userId, KIND_STORY),
    target: async (link) => {
      if (link.route !== "impediment") return "gone";
      const i = (await loadImpediments()).find((x) => x.id === link.targetId);
      return !i ? "gone" : isResolved(i) ? "done" : "live";
    },
    raise: async (src) => {
      const impediment = buildImpediment(src);
      await serverUpsertEntity<Impediment>(userId, KIND_IMPEDIMENT, impediment);
      impediments = undefined;
      return impediment.id;
    },
  };
}

/** The chart by id as the page reads it (written back as read: unreadable parts dropped). */
async function findChart(store: HillStore, chartId: string): Promise<{ chart: HillChart } | null> {
  const raw = (await store.charts()).find((c) => c.id === chartId);
  const chart = raw ? readHillChart(raw) : null;
  return chart ? { chart } : null;
}

const stamped = (chart: HillChart, at = new Date().toISOString()): HillChart => ({
  ...chart,
  updatedAt: at,
});

const NOT_FOUND = { reason: "not_found", message: "No hill chart with that id (see list_state)." };

/** The chart as a confirm card names it, by its title. */
const chartField = (chart: HillChart): DetailField => ["Chart", quotedWords(chart.title)];

/** A position as a dot says it: "30, uphill". */
const placeWords = (position: number) => `${position}, ${SIDE_WORD[sideOf(position)]}`;

/* ── tool.hill_chart.list_state ──────────────────────────────────────── */

const ListParams = z.object({
  chartId: z.string().max(200).optional().describe("Only this chart. Left out: every chart."),
});

async function listState(store: HillStore, params: z.infer<typeof ListParams>): Promise<Out> {
  const now = new Date();
  const all = readHillCharts(await store.charts());
  const shown = params.chartId ? all.filter((c) => c.id === params.chartId) : all;
  const stories = new Map((await store.stories()).map((s) => [s.id, s]));
  return {
    charts: await Promise.all(
      shown.map(async (c) => {
        const last = lastCheckIn(c);
        return {
          id: c.id,
          title: c.title,
          about: c.about ?? null,
          sprintId: c.sprintId ?? null,
          epicId: c.epicId ?? null,
          archived: c.archived === true,
          example: isExampleId(c.id),
          checkIns: c.checkIns.length,
          lastCheckIn: last ? { at: last.at, note: last.note ?? null } : null,
          scopes: await Promise.all(
            c.scopes.map(async (s) => {
              const story = s.storyId ? stories.get(s.storyId) : undefined;
              return {
                id: s.id,
                title: s.title,
                position: s.position,
                side: sideOf(s.position),
                daysSinceMove: daysSinceMove(s, now),
                stuck: isStuck(s, now),
                note: s.note ?? null,
                storyId: s.storyId ?? null,
                storyStatus: story?.status ?? null,
                epicId: s.epicId ?? null,
                mismatch: scopeMismatch(s, story),
                sentTo: await Promise.all(
                  (s.sentTo ?? []).map(async (l) => ({
                    route: l.route,
                    targetId: l.targetId,
                    at: l.at,
                    target: await store.target(l),
                  }))
                ),
              };
            })
          ),
        };
      })
    ),
  };
}

registry.register({
  id: "tool.hill_chart.list_state",
  toolId: "tool.hill_chart",
  name: "list_state",
  category: "read",
  description:
    "List the hill charts as the page shows them, newest first. A scope's position is a whole number 0–100: below 50 'uphill' (still working it out), 50–99 'downhill' (getting it done), 100 'done'. A scope is stuck when it is uphill and hasn't moved for 7 days or more; mismatch says its linked story disagrees ('story-done-uphill' or 'scope-done-story-open'). Params: chartId? (only that chart). Returns {charts: {id, title, about, sprintId, epicId, archived, example, checkIns (how many), lastCheckIn: {at, note} | null, scopes: {id, title, position, side, daysSinceMove, stuck, note, storyId, storyStatus, epicId, mismatch, sentTo: {route, targetId, at, target: 'live' | 'done' | 'gone'}[]}[]}[]}. Create, rename, archive or delete a chart with workspace.hill_chart.*.",
  paramsSchema: ListParams,
  handler: async (params) => listState(browserStore, params),
  mcpHandler: async (params, ctx) => listState(serverStore(ctx.userId), params),
});

/* ── tool.hill_chart.add_scope ───────────────────────────────────────── */

const Position = z.number().int().min(0).max(100);

const AddParams = z.object({
  chartId: z.string().min(1).max(200),
  title: z
    .string()
    .max(TOOL_TEXT_MAX.short)
    .refine((v) => v.trim() !== "", { message: "can't be blank" })
    .describe("The piece of work, in a few words."),
  position: Position.optional().describe("Where it starts, 0–100; default 0 (just started)."),
  storyId: z.string().max(TOOL_TEXT_MAX.short).optional().describe("A story it follows."),
  epicId: z.string().max(TOOL_TEXT_MAX.short).optional().describe("An epic it follows."),
});

/** The chart add_scope adds to, or why not: no such chart, or a full one. Shared with its confirm line. */
async function planAddScope(store: HillStore, params: z.infer<typeof AddParams>) {
  const found = await findChart(store, params.chartId);
  if (!found) return NOT_FOUND;
  if (!hasRoomForScope(found.chart)) {
    return {
      reason: "full",
      message: "A chart holds 30 scopes. Remove one, or start a chart for the rest.",
    };
  }
  return found;
}

async function addScope(store: HillStore, params: z.infer<typeof AddParams>): Promise<Out> {
  const plan = await planAddScope(store, params);
  if ("reason" in plan) return { added: false, ...plan };
  const { chart } = plan;
  const at = new Date().toISOString();
  const scope = newScope(
    {
      title: params.title,
      position: params.position ?? 0,
      ...(params.storyId ? { storyId: params.storyId } : {}),
      ...(params.epicId ? { epicId: params.epicId } : {}),
    },
    `${HILL_SCOPE_ID_PREFIX}${nanoid(8)}`,
    at
  );
  await store.put(stamped({ ...chart, scopes: [...chart.scopes, scope] }, at));
  return { added: true, scopeId: scope.id, position: scope.position, side: sideOf(scope.position) };
}

/**
 * add_scope's confirm card line: the chart by its title, the scope, quoted,
 * and where it starts as its dot says it ("0, uphill"), then the story it
 * follows by its title when this browser has it. Never an id. Null, for the
 * arguments read one by one, when add_scope would refuse.
 */
async function addScopeDetail(params: z.infer<typeof AddParams>): Promise<string | null> {
  const plan = await planAddScope(browserStore, params);
  if ("reason" in plan) return null;
  const fields: DetailField[] = [
    chartField(plan.chart),
    ["Scope", quotedWords(params.title)],
    ["Starts at", placeWords(params.position ?? 0)],
  ];
  const story = params.storyId
    ? (ws().stories ?? []).find((s) => s.id === params.storyId)
    : undefined;
  if (story) fields.push(["Follows", quotedWords(story.title)]);
  return detailLine(fields);
}

registry.register({
  id: "tool.hill_chart.add_scope",
  toolId: "tool.hill_chart",
  name: "add_scope",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add a scope (a piece of work) to a hill chart, as the page's Add scope does. Params: chartId, title, position? (0–100, default 0), storyId?, epicId? (what it follows). A chart holds at most 30 scopes. Returns {added: true, scopeId, position, side} or {added: false, reason: 'not_found' | 'full', message}.",
  paramsSchema: AddParams,
  confirmDetail: addScopeDetail,
  handler: async (params) => addScope(browserStore, params),
  mcpHandler: async (params, ctx) => addScope(serverStore(ctx.userId), params),
});

/* ── tool.hill_chart.move_scope ──────────────────────────────────────── */

const MoveParams = z.object({
  chartId: z.string().min(1).max(200),
  scopeId: z.string().min(1).max(64),
  position: Position.describe("The new position, 0–100: 50 is the top of the hill, 100 is done."),
});

/**
 * The scope move_scope moves and where to, or why not: no such chart or
 * scope, or a position it already has. Shared with its confirm line.
 */
async function planMove(store: HillStore, params: z.infer<typeof MoveParams>) {
  const found = await findChart(store, params.chartId);
  if (!found) return NOT_FOUND;
  const scope = found.chart.scopes.find((s) => s.id === params.scopeId);
  if (!scope) return { reason: "scope_not_found" };
  const to = clampPosition(params.position);
  if (scope.position === to) return { reason: "unchanged", position: to };
  return { chart: found.chart, scope, to };
}

async function move(store: HillStore, params: z.infer<typeof MoveParams>): Promise<Out> {
  const plan = await planMove(store, params);
  if ("reason" in plan) return { moved: false, ...plan };
  const { chart, scope, to } = plan;
  const at = new Date().toISOString();
  await store.put(stamped(moveScope(chart, scope.id, to, at), at));
  return {
    moved: true,
    from: scope.position,
    to,
    side: sideOf(to),
    done: reachedDone(scope.position, to),
  };
}

/**
 * move_scope's confirm card line: the chart and the scope by their titles,
 * and where it moves as its dot says it ("60, downhill"). Never an id. Null,
 * for the arguments read one by one, when move_scope would refuse.
 */
async function moveDetail(params: z.infer<typeof MoveParams>): Promise<string | null> {
  const plan = await planMove(browserStore, params);
  if ("reason" in plan) return null;
  return detailLine([
    chartField(plan.chart),
    ["Scope", quotedWords(plan.scope.title)],
    ["Move to", placeWords(plan.to)],
  ]);
}

registry.register({
  id: "tool.hill_chart.move_scope",
  toolId: "tool.hill_chart",
  name: "move_scope",
  category: "write",
  requiresConfirmation: false,
  description:
    "Move a scope on the hill, as dragging its dot does: stamps when it moved, and marks it done at 100. Params: chartId, scopeId, position (0–100). Returns {moved: true, from, to, side, done (it just reached 100)} or {moved: false, reason: 'not_found' | 'scope_not_found' | 'unchanged'}.",
  paramsSchema: MoveParams,
  confirmDetail: moveDetail,
  handler: async (params) => move(browserStore, params),
  mcpHandler: async (params, ctx) => move(serverStore(ctx.userId), params),
});

/* ── tool.hill_chart.check_in ────────────────────────────────────────── */

const CheckInParams = z.object({
  chartId: z.string().min(1).max(200),
  note: z
    .string()
    .max(TOOL_TEXT_MAX.capture)
    .optional()
    .describe("The week's note, such as what moved and what is stuck."),
});

/** The chart check_in saves, or why not: no such chart, or one with no scopes. Shared with its confirm line. */
async function planCheckIn(store: HillStore, params: z.infer<typeof CheckInParams>) {
  const found = await findChart(store, params.chartId);
  if (!found) return NOT_FOUND;
  if (found.chart.scopes.length === 0) {
    return { reason: "empty", message: "Add a scope before checking in." };
  }
  return found;
}

/** Whether a check-in now replaces today's (known before the write: at 52 a new day's drops the oldest). */
const replacesToday = (chart: HillChart, now: Date) =>
  chart.checkIns.some((c) => localDay(c.at) === localDay(now));

async function doCheckIn(store: HillStore, params: z.infer<typeof CheckInParams>): Promise<Out> {
  const plan = await planCheckIn(store, params);
  if ("reason" in plan) return { checkedIn: false, ...plan };
  const now = new Date();
  const replacedToday = replacesToday(plan.chart, now);
  const next = checkIn(plan.chart, now, params.note, `${HILL_CHECK_IN_ID_PREFIX}${nanoid(8)}`);
  await store.put(stamped(next, now.toISOString()));
  const entry = lastCheckIn(next);
  return {
    checkedIn: true,
    checkInId: entry?.id ?? null,
    at: entry?.at ?? now.toISOString(),
    scopes: entry?.positions.length ?? 0,
    replacedToday,
  };
}

/**
 * check_in's confirm card line: the chart by its title and how many scopes
 * it saves, as the page's toast says it ("4 scopes saved"), led by
 * "Replaces today's check-in" when there is one, then the note, quoted.
 * Never the chart's id. Null, for the arguments read one by one, when
 * check_in would refuse.
 */
async function checkInDetail(params: z.infer<typeof CheckInParams>): Promise<string | null> {
  const plan = await planCheckIn(browserStore, params);
  if ("reason" in plan) return null;
  const now = new Date();
  const entry = lastCheckIn(checkIn(plan.chart, now, params.note));
  const saved = `${countWords(entry?.positions.length ?? 0, "scope")} saved`;
  const fields: DetailField[] = [
    chartField(plan.chart),
    replacesToday(plan.chart, now) ? ["Replaces today's check-in", saved] : ["", saved],
  ];
  const note = quotedWords(entry?.note ?? "");
  if (note) fields.push(["Note", note]);
  return detailLine(fields);
}

registry.register({
  id: "tool.hill_chart.check_in",
  toolId: "tool.hill_chart",
  name: "check_in",
  category: "write",
  requiresConfirmation: false,
  description:
    "Check in on a hill chart, as the page's Check in does: saves every scope's position now, with an optional note. One check-in per day: a second the same day replaces the first. The oldest is dropped past 52. Params: chartId, note?. Returns {checkedIn: true, checkInId, at, scopes, replacedToday} or {checkedIn: false, reason: 'not_found' | 'empty', message}.",
  paramsSchema: CheckInParams,
  confirmDetail: checkInDetail,
  handler: async (params) => doCheckIn(browserStore, params),
  mcpHandler: async (params, ctx) => doCheckIn(serverStore(ctx.userId), params),
});

/* ── tool.hill_chart.raise_stuck ─────────────────────────────────────── */

const RaiseParams = z.object({
  chartId: z.string().min(1).max(200),
  scopeId: z.string().min(1).max(64),
});

/**
 * The stuck scope raise_stuck raises, or why not: no such chart or scope,
 * an example chart, a scope that isn't stuck, or one already raised to an
 * impediment still there. Shared with its confirm line.
 */
async function planRaise(store: HillStore, params: z.infer<typeof RaiseParams>, now: Date) {
  const found = await findChart(store, params.chartId);
  if (!found) return NOT_FOUND;
  const { chart } = found;
  const scope = chart.scopes.find((s) => s.id === params.scopeId);
  if (!scope) return { reason: "scope_not_found" };
  if (isExampleId(chart.id)) return { reason: "example" };
  if (!isStuck(scope, now)) {
    return {
      reason: "not_stuck",
      message: "Only a scope that has sat uphill for 7 days or more is raised.",
    };
  }
  const existing = (scope.sentTo ?? []).find((l) => l.route === "impediment");
  if (existing && (await store.target(existing)) !== "gone") {
    return { reason: "already_raised", impedimentId: existing.targetId };
  }
  return { chart, scope };
}

async function raiseStuck(store: HillStore, params: z.infer<typeof RaiseParams>): Promise<Out> {
  const now = new Date();
  const plan = await planRaise(store, params, now);
  if ("reason" in plan) return { raised: false, ...plan };
  const { chart, scope } = plan;
  const impedimentId = await store.raise(scopeSource(chart, scope, now));
  const link: HandoffLink = { route: "impediment", targetId: impedimentId, at: now.toISOString() };
  await store.put(
    stamped(
      {
        ...chart,
        scopes: chart.scopes.map((s) =>
          s.id === scope.id ? { ...s, sentTo: withLink(s.sentTo, link) } : s
        ),
      },
      now.toISOString()
    )
  );
  return { raised: true, impedimentId, href: impedimentRoute.targetHref(impedimentId) };
}

/**
 * raise_stuck's confirm card line: the chart and the scope by their titles,
 * and how long it hasn't moved, as the impediment it raises says it. Never
 * an id. Null, for the arguments read one by one, when raise_stuck would
 * refuse.
 */
async function raiseDetail(params: z.infer<typeof RaiseParams>): Promise<string | null> {
  const now = new Date();
  const plan = await planRaise(browserStore, params, now);
  if ("reason" in plan) return null;
  return detailLine([
    chartField(plan.chart),
    ["Scope", quotedWords(plan.scope.title)],
    ["", `Hasn't moved for ${countWords(daysSinceMove(plan.scope, now), "day")}`],
  ]);
}

registry.register({
  id: "tool.hill_chart.raise_stuck",
  toolId: "tool.hill_chart",
  name: "raise_stuck",
  category: "write",
  requiresConfirmation: false,
  description:
    "Raise a stuck scope as an open impediment of medium severity, as the page's 'Raise as an impediment' does: the impediment says how long it has sat uphill on which chart and links back (sourceRef hill-chart), and the scope records the link (sentTo). Only a stuck scope (uphill, not moved for 7 days or more); never an example chart's. Params: chartId, scopeId. Returns {raised: true, impedimentId, href} or {raised: false, reason: 'not_found' | 'scope_not_found' | 'example' | 'not_stuck' | 'already_raised', impedimentId?, message?}.",
  paramsSchema: RaiseParams,
  confirmDetail: raiseDetail,
  handler: async (params) => raiseStuck(browserStore, params),
  mcpHandler: async (params, ctx) => raiseStuck(serverStore(ctx.userId), params),
});
