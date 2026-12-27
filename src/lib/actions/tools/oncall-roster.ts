/**
 * On-call Roster — tool-local actions.
 *
 * Category: Incidents & Reliability (squad S8)
 * Tool:     On-call shifts + paging load with an expected-pages baseline.
 *
 * Agent surface: tool.oncall_roster.*
 * Backing CRUD : workspace.oncall_roster.* (auto-generated). Singleton: one
 *                OncallRoster document (shifts[]/pages[]) under a fixed id.
 *
 *   1. list_state         — shifts (+pageCount), totals, severity/person tallies.
 *   2. add_shift          — add a shift (rejects endDate < startDate).
 *   3. remove_shift       — delete a shift AND cascade its pages.
 *   4. log_page           — log a page against a shift on call at its time
 *                            (the page's rule, lib/oncall/shifts).
 *   5. remove_page        — delete a page by id.
 *   6. set_expected_pages — set the expected-pages-per-week baseline.
 *
 * Entity kind "workspace:oncallRoster" + the fixed OR_ID match
 * oncall-roster-client.tsx, so MCP writes round-trip into the UI.
 */

import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverUpsertEntity } from "../server-store";
import { rotaLoad, type RecentLoad } from "@/lib/oncall/load";
import { todayIso } from "@/lib/sprints/series";
import type { OncallRoster, OncallShift, OncallPage } from "@/lib/stores/workspace-types";
import {
  creditedShift,
  parseLocalDate,
  shiftsOnCallAt,
  shiftsOnCallOn,
  writtenDate,
} from "@/lib/oncall/shifts";

const KIND_OR = "workspace:oncallRoster";
// MUST match OR_ID in oncall-roster-client.tsx.
const OR_ID = "oncallRoster:current";

const ws = () => useWorkspaceStore.getState();

const nowISO = () => new Date().toISOString();

function emptyDoc(): OncallRoster {
  return { id: OR_ID, shifts: [], pages: [] };
}

function browserDoc(): OncallRoster | null {
  return (ws().oncallRosters ?? []).find((d) => d.id === OR_ID) ?? null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** A load for an agent: no rate where the page gives none. */
const loadOut = (l: RecentLoad) => ({
  pages: l.pages,
  daysOnCall: l.days,
  recentPages: l.recentPages,
  recentDaysOnCall: l.recentDays,
  pagesPer7Days: l.per7Days === null ? null : round1(l.per7Days),
  load: l.band,
});

function summarize(doc: OncallRoster | null) {
  const shifts = doc?.shifts ?? [];
  const pages = doc?.pages ?? [];
  const asOf = todayIso();
  const load = rotaLoad(shifts, pages, asOf);
  const pagesBySeverity = { sev1: 0, sev2: 0, sev3: 0, sev4: 0 };
  for (const p of pages) pagesBySeverity[p.severity]++;
  const personByShift = new Map(shifts.map((s) => [s.id, s.person]));
  const pagesByPerson: Record<string, number> = {};
  const countByShift: Record<string, number> = {};
  for (const p of pages) {
    countByShift[p.shiftId] = (countByShift[p.shiftId] ?? 0) + 1;
    const person = personByShift.get(p.shiftId);
    if (person) pagesByPerson[person] = (pagesByPerson[person] ?? 0) + 1;
  }
  return {
    exists: doc !== null,
    totalShifts: shifts.length,
    totalPages: pages.length,
    expectedPagesPerWeek: doc?.expectedPagesPerWeek,
    pagesBySeverity,
    pagesByPerson,
    shifts: shifts.map((s) => ({
      id: s.id,
      person: s.person,
      startDate: s.startDate,
      endDate: s.endDate,
      pageCount: countByShift[s.id] ?? 0,
      started: load.byShift[s.id].started,
      daysOnCall: load.byShift[s.id].days,
    })),
    asOf,
    plannedShifts: load.planned,
    team: loadOut(load.team),
    teamPagesPerWeek: load.weekly === null ? null : round1(load.weekly.perWeek),
    people: load.people.map((p) => ({
      person: p.person,
      shifts: p.shifts,
      plannedShifts: p.planned,
      ...loadOut(p),
    })),
  };
}

// ──────── tool.oncall_roster.list_state ────────
registry.register({
  id: "tool.oncall_roster.list_state",
  toolId: "tool.oncall_roster",
  name: "list_state",
  category: "read",
  description:
    "Summarise the on-call roster. Returns {exists, totalShifts, totalPages, expectedPagesPerWeek, pagesBySeverity:{sev1..sev4}, pagesByPerson:{name:count}, shifts:{id,person,startDate,endDate,pageCount,started,daysOnCall}[], asOf, plannedShifts, team, teamPagesPerWeek, people:{person,shifts,plannedShifts,pages,daysOnCall,recentPages,recentDaysOnCall,pagesPer7Days,load}[]}. Judge burnout by pagesPer7Days, over the days served in the last 12 weeks (recentPages, recentDaysOnCall; pages and daysOnCall are since the start): load is light (under 3), heavy (3-5), risk (over 5), unclear (under 3 pages: too few to judge) or null (no shift in those weeks). team is the average person on call. teamPagesPerWeek is what the team got a week over the last 4 whole weeks (fewer in a younger rota, null in its first week): compare it with expectedPagesPerWeek.",
  paramsSchema: z.object({}),
  handler: async () => summarize(browserDoc()),
  mcpHandler: async (_params, ctx) => {
    const doc = await serverGetEntity<OncallRoster>(ctx.userId, KIND_OR, OR_ID);
    return summarize(doc ?? null);
  },
});

const shiftParams = z.object({
  person: z.string().min(1).max(200),
  startDate: z.string().min(1).max(40),
  endDate: z.string().min(1).max(40),
  description: z.string().max(2000).optional(),
});

// ──────── tool.oncall_roster.add_shift ────────
registry.register({
  id: "tool.oncall_roster.add_shift",
  toolId: "tool.oncall_roster",
  name: "add_shift",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add an on-call shift. Dates are YYYY-MM-DD. Returns {added:true, id}, else {added:false, reason:'end_before_start'} when endDate is before startDate.",
  paramsSchema: shiftParams,
  handler: async (params) => {
    if (params.endDate < params.startDate) return { added: false, reason: "end_before_start" };
    const base = browserDoc() ?? emptyDoc();
    const shift = newShift(params);
    ws().upsertOncallRoster({ ...base, id: OR_ID, shifts: [...base.shifts, shift] });
    return { added: true, id: shift.id };
  },
  mcpHandler: async (params, ctx) => {
    if (params.endDate < params.startDate) return { added: false, reason: "end_before_start" };
    const base = (await serverGetEntity<OncallRoster>(ctx.userId, KIND_OR, OR_ID)) ?? emptyDoc();
    const shift = newShift(params);
    await serverUpsertEntity<OncallRoster>(ctx.userId, KIND_OR, {
      ...base,
      id: OR_ID,
      shifts: [...base.shifts, shift],
    });
    return { added: true, id: shift.id };
  },
});

// ──────── tool.oncall_roster.remove_shift ────────
registry.register({
  id: "tool.oncall_roster.remove_shift",
  toolId: "tool.oncall_roster",
  name: "remove_shift",
  category: "write",
  requiresConfirmation: false,
  description:
    "Delete a shift by id and cascade-remove its pages. Returns {removed:false} when the id is unknown.",
  paramsSchema: z.object({ shiftId: z.string() }),
  handler: async (params) => {
    const next = applyRemoveShift(browserDoc(), params.shiftId);
    if (!next) return { removed: false };
    ws().upsertOncallRoster(next);
    return { removed: true };
  },
  mcpHandler: async (params, ctx) => {
    const base = await serverGetEntity<OncallRoster>(ctx.userId, KIND_OR, OR_ID);
    const next = applyRemoveShift(base ?? null, params.shiftId);
    if (!next) return { removed: false };
    await serverUpsertEntity<OncallRoster>(ctx.userId, KIND_OR, next);
    return { removed: true };
  },
});

const pageParams = z.object({
  shiftId: z
    .string()
    .optional()
    .describe(
      "A shift on call at the page's time; omit to credit the shift the page preselects (the newest start on call then)."
    ),
  severity: z.enum(["sev1", "sev2", "sev3", "sev4"]),
  ts: z.string().max(40).optional(),
  description: z.string().max(2000).optional(),
});

// ──────── tool.oncall_roster.log_page ────────
registry.register({
  id: "tool.oncall_roster.log_page",
  toolId: "tool.oncall_roster",
  name: "log_page",
  category: "write",
  requiresConfirmation: false,
  description:
    "Log a page. severity is sev1..sev4; ts defaults to now (ISO, or YYYY-MM-DD). As on the page, a page goes to a shift on call at its time: from the shift's start date to the end of its end date, on the user's clock in the app. Over MCP, a ts with an offset or Z counts on the date written in it (2026-05-07T18:00:00-08:00 is May 7), so send the user's offset; any other ts, and now, are read on the server's clock (UTC on a typical deploy). Omit shiftId to credit the shift the page's Log page preselects (the newest start on call then; on equal starts, the one added first); with overlapping shifts the page asks who took the page, so name the one that took it. Returns {logged:true, id, shiftId, person}, else {logged:false, reason}: 'unknown_shift' (no shift has that id), 'not_on_call' (the shift wasn't on call then; onCall lists {shiftId, person} of those that were), 'no_shift_on_call' (shiftId omitted and none was), 'bad_time' (ts isn't a date).",
  paramsSchema: pageParams,
  handler: async (params) => {
    const r = applyLogPage(browserDoc(), params, "user");
    if (!r.ok) return r.result;
    ws().upsertOncallRoster(r.doc);
    return r.result;
  },
  mcpHandler: async (params, ctx) => {
    const base = await serverGetEntity<OncallRoster>(ctx.userId, KIND_OR, OR_ID);
    const r = applyLogPage(base ?? null, params, "server");
    if (!r.ok) return r.result;
    await serverUpsertEntity<OncallRoster>(ctx.userId, KIND_OR, r.doc);
    return r.result;
  },
});

// ──────── tool.oncall_roster.remove_page ────────
registry.register({
  id: "tool.oncall_roster.remove_page",
  toolId: "tool.oncall_roster",
  name: "remove_page",
  category: "write",
  requiresConfirmation: false,
  description: "Delete a page by id. Returns {removed:false} when the id is unknown.",
  paramsSchema: z.object({ pageId: z.string() }),
  handler: async (params) => {
    const next = applyRemovePage(browserDoc(), params.pageId);
    if (!next) return { removed: false };
    ws().upsertOncallRoster(next);
    return { removed: true };
  },
  mcpHandler: async (params, ctx) => {
    const base = await serverGetEntity<OncallRoster>(ctx.userId, KIND_OR, OR_ID);
    const next = applyRemovePage(base ?? null, params.pageId);
    if (!next) return { removed: false };
    await serverUpsertEntity<OncallRoster>(ctx.userId, KIND_OR, next);
    return { removed: true };
  },
});

// ──────── tool.oncall_roster.set_expected_pages ────────
registry.register({
  id: "tool.oncall_roster.set_expected_pages",
  toolId: "tool.oncall_roster",
  name: "set_expected_pages",
  category: "write",
  requiresConfirmation: false,
  description:
    "Set the expected-pages-per-week baseline used for capacity planning. Creates the roster if absent. Returns {updated:true}.",
  paramsSchema: z.object({ expectedPagesPerWeek: z.number().min(0).max(10000) }),
  handler: async (params) => {
    const base = browserDoc() ?? emptyDoc();
    ws().upsertOncallRoster({
      ...base,
      id: OR_ID,
      expectedPagesPerWeek: params.expectedPagesPerWeek,
    });
    return { updated: true };
  },
  mcpHandler: async (params, ctx) => {
    const base = (await serverGetEntity<OncallRoster>(ctx.userId, KIND_OR, OR_ID)) ?? emptyDoc();
    await serverUpsertEntity<OncallRoster>(ctx.userId, KIND_OR, {
      ...base,
      id: OR_ID,
      expectedPagesPerWeek: params.expectedPagesPerWeek,
    });
    return { updated: true };
  },
});

function newShift(params: z.infer<typeof shiftParams>): OncallShift {
  return {
    id: crypto.randomUUID(),
    person: params.person,
    startDate: params.startDate,
    endDate: params.endDate,
    description: params.description,
  };
}

function applyRemoveShift(doc: OncallRoster | null, shiftId: string): OncallRoster | null {
  if (!doc || !doc.shifts.some((s) => s.id === shiftId)) return null;
  return {
    ...doc,
    shifts: doc.shifts.filter((s) => s.id !== shiftId),
    pages: doc.pages.filter((p) => p.shiftId !== shiftId),
  };
}

type LogPageOutcome =
  | {
      ok: true;
      doc: OncallRoster;
      result: { logged: true; id: string; shiftId: string; person: string };
    }
  | {
      ok: false;
      result: {
        logged: false;
        reason: "unknown_shift" | "not_on_call" | "no_shift_on_call" | "bad_time";
        onCall?: { shiftId: string; person: string }[];
      };
    };

/** Whose clock the call runs on: the user's in the app, the server's over MCP. */
type Clock = "user" | "server";

/**
 * The page's rule (lib/oncall/shifts): a page is credited to a shift on call
 * at its time, the named one or, without a name, the one Log page preselects.
 */
function applyLogPage(
  doc: OncallRoster | null,
  params: z.infer<typeof pageParams>,
  clock: Clock
): LogPageOutcome {
  const shifts = doc?.shifts ?? [];
  if (params.shiftId !== undefined && !shifts.some((s) => s.id === params.shiftId)) {
    return { ok: false, result: { logged: false, reason: "unknown_shift" } };
  }
  const ts = params.ts || nowISO();
  const at = parseLocalDate(ts);
  if (Number.isNaN(at)) return { ok: false, result: { logged: false, reason: "bad_time" } };
  // The server's clock (UTC on a typical deploy) isn't the user's: a ts that
  // names its offset counts on the date written in it, so 18:00 at -08:00 on
  // a shift's last day is still that shift's, not the next one's.
  const day = clock === "server" && params.ts ? writtenDate(params.ts) : null;
  const onCall = day ? shiftsOnCallOn(shifts, day) : shiftsOnCallAt(shifts, at);
  const shift =
    params.shiftId === undefined
      ? creditedShift(onCall)
      : (onCall.find((s) => s.id === params.shiftId) ?? null);
  if (!doc || !shift) {
    return {
      ok: false,
      result:
        params.shiftId === undefined
          ? { logged: false, reason: "no_shift_on_call" }
          : {
              logged: false,
              reason: "not_on_call",
              onCall: onCall.map((s) => ({ shiftId: s.id, person: s.person })),
            },
    };
  }
  const page: OncallPage = {
    id: crypto.randomUUID(),
    shiftId: shift.id,
    ts,
    severity: params.severity,
    description: params.description,
  };
  return {
    ok: true,
    doc: { ...doc, pages: [...doc.pages, page] },
    result: { logged: true, id: page.id, shiftId: shift.id, person: shift.person },
  };
}

function applyRemovePage(doc: OncallRoster | null, pageId: string): OncallRoster | null {
  if (!doc || !doc.pages.some((p) => p.id === pageId)) return null;
  return { ...doc, pages: doc.pages.filter((p) => p.id !== pageId) };
}
