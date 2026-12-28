/**
 * Daily Standup — tool-local actions.
 *
 * Category: Ceremonies (squad S3 — daily standup + blocker tracking)
 *
 * Agent surface: tool.standup.*
 * Backing CRUD : workspace.standup_entry.* (auto-generated). The roster is
 *                the shared workspace teamMembers list.
 *
 * The live and async standups share one entity, StandupEntry (`mode`:
 * "live" | "async"); the async tool's older AsyncUpdate rows are read as
 * async entries (lib/standup/entries). This file adds:
 *   1. list_state      — a day's entries (both modes) + blocker rollup +
 *                        which roster members have/haven't posted.
 *   2. resolve_blocker — resolve an entry's blocker, or reopen it
 *                        (StandupEntry.blockerResolved). Idempotent.
 *   3. post            — post a live entry, one per person per day as on
 *                        the page (tool.async_standup.post is the async one).
 *   4. remove_entry    — remove an entry, and the old async update under
 *                        its id, so it doesn't show again.
 *
 * Entity kind is "workspace:standupEntry" (camelCase via kindFromToolId),
 * matching the browser sync engine so MCP-posted entries round-trip.
 */

import { nanoid } from "nanoid";
import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  serverDeleteEntity,
  serverListEntities,
  serverGetEntity,
  serverUpsertEntity,
} from "../server-store";
import type { AsyncUpdate, StandupEntry, TeamMember } from "@/lib/stores/workspace-types";
import {
  copiesToReopen,
  copiesToResolve,
  hasBlocker,
  openBlockers,
  openBlockersOn,
  reopenedEntry,
  resolvedBlockers,
  resolvedEntry,
  type StandupBlocker,
} from "@/lib/standup/blockers";
import {
  allStandupEntries,
  entryFor,
  notPostedYet,
  postedEntry,
  standupMode,
} from "@/lib/standup/entries";
import { latestCheckInDay } from "@/lib/okrs/progress";
import { todayLocalISO } from "@/lib/utils/formatters";

const KIND_STANDUP = "workspace:standupEntry";
const KIND_ASYNC = "workspace:asyncUpdate";
const KIND_TEAM = "workspace:teamMember";

const ws = () => useWorkspaceStore.getState();

/** Server-side "today" (UTC): an MCP agent has no locale. The browser
 *  handlers use the person's own day, as the page does. */
function todayUTC(): string {
  return new Date().toISOString().slice(0, 10);
}

/** A blocker as the day's entry that says it, with the day it was first said. */
const asRow = (b: StandupBlocker) => ({ ...b.entry, raisedOn: b.since });

/** Build the day-focused standup summary. Shared by the browser + MCP
 *  paths so both return an identical shape. */
function summarize(entries: StandupEntry[], memberNames: string[], date: string) {
  const todays = entries.filter((e) => e.date === date);
  const submitted = new Set(todays.map((e) => e.member));
  const openBlockers = openBlockersOn(entries, date).map(asRow);
  const resolvedBlockers = todays.filter((e) => hasBlocker(e) && e.blockerResolved);
  return {
    date,
    total: entries.length,
    todaysCount: todays.length,
    byMode: {
      live: todays.filter((e) => standupMode(e) === "live").length,
      async: todays.filter((e) => standupMode(e) === "async").length,
    },
    submittedToday: Array.from(submitted),
    missingMembers: notPostedYet(todays, memberNames, date),
    openBlockers,
    resolvedBlockers,
    todaysEntries: todays,
  };
}

// ──────── tool.standup.list_state ────────
registry.register({
  id: "tool.standup.list_state",
  toolId: "tool.standup",
  name: "list_state",
  category: "read",
  description:
    "Summarise the standup for a day (default today; over MCP the server's (UTC) day), live and async entries together. Returns {date, total, todaysCount, byMode: {live, async}, submittedToday: string[], missingMembers: string[] (roster members with no entry), openBlockers (said that day and still open; the same words from the same person on several days are one blocker, and raisedOn is the first of those days), resolvedBlockers, todaysEntries (each with mode: live | async)}.",
  paramsSchema: z.object({
    date: z
      .string()
      .optional()
      .describe("Day to summarise, YYYY-MM-DD. Default today; over MCP the server's (UTC) day."),
  }),
  handler: async (params) => {
    const s = ws();
    const names = (s.teamMembers ?? []).map((m) => m.name);
    const entries = allStandupEntries(s.standupEntries, s.asyncUpdates).map((e) => ({
      ...e,
      mode: standupMode(e),
    }));
    return summarize(entries, names, params.date ?? todayLocalISO());
  },
  mcpHandler: async (params, ctx) => {
    const [entries, updates, members] = await Promise.all([
      serverListEntities<StandupEntry>(ctx.userId, KIND_STANDUP),
      serverListEntities<AsyncUpdate>(ctx.userId, KIND_ASYNC),
      serverListEntities<TeamMember>(ctx.userId, KIND_TEAM),
    ]);
    return summarize(
      allStandupEntries(entries, updates).map((e) => ({ ...e, mode: standupMode(e) })),
      members.map((m) => m.name),
      params.date ?? todayUTC()
    );
  },
});

/**
 * What resolving (or reopening) entry `id` writes: the copies the page's
 * Resolve and Reopen take. `days` is how many days it was said on.
 */
function resolveCopies(entries: readonly StandupEntry[], id: string, resolved: boolean) {
  const entry = entries.find((e) => e.id === id);
  if (!entry) return { result: { updated: false as const }, writes: [] };
  const at = new Date().toISOString();
  const daysOf = (list: readonly StandupEntry[]) => new Set(list.map((e) => e.date)).size;
  if (Boolean(entry.blockerResolved) === resolved) {
    const own = [...openBlockers(entries), ...resolvedBlockers(entries)].find((b) =>
      b.copies.includes(entry)
    );
    return { result: { updated: true as const, days: own?.days ?? 1 }, writes: [] };
  }
  // An entry with no blocker has no copies: it alone is marked, as before.
  const copies = !hasBlocker(entry)
    ? [entry]
    : resolved
      ? copiesToResolve(entries, entry)
      : copiesToReopen(entries, entry);
  return {
    result: { updated: true as const, days: daysOf(copies) },
    writes: copies.map((e) => (resolved ? resolvedEntry(e, at) : reopenedEntry(e))),
  };
}

// ──────── tool.standup.resolve_blocker ────────
// Convenience over workspace.standup_entry.update for the single most-
// common transition. requiresConfirmation:false — flagging a blocker
// resolved doesn't destroy data. A blocker said on several days is resolved
// on all of them. An old async update is written as an async entry under
// its id, with the blocker resolved.
registry.register({
  id: "tool.standup.resolve_blocker",
  toolId: "tool.standup",
  name: "resolve_blocker",
  category: "write",
  requiresConfirmation: false,
  description:
    "Mark a standup entry's blocker resolved (blockerResolved=true), live or async, or reopen it with resolved=false, as the page's Resolve and Reopen do: the same words from the same person on several days are one blocker, so any of its entry ids takes all of them. Said again after a resolve it is another blocker: reopening takes what one resolve closed and any later one, never an earlier one. Idempotent. Returns {updated: true, days (how many days it was said on)}, or {updated: false} when the id is unknown.",
  paramsSchema: z.object({
    id: z.string(),
    resolved: z.boolean().optional().describe("false reopens the blocker. Defaults to true."),
  }),
  handler: async (params) => {
    const s = ws();
    const { result, writes } = resolveCopies(
      allStandupEntries(s.standupEntries, s.asyncUpdates),
      params.id,
      params.resolved ?? true
    );
    for (const e of writes) s.upsertStandupEntry(e);
    return result;
  },
  mcpHandler: async (params, ctx) => {
    const [entries, updates] = await Promise.all([
      serverListEntities<StandupEntry>(ctx.userId, KIND_STANDUP),
      serverListEntities<AsyncUpdate>(ctx.userId, KIND_ASYNC),
    ]);
    const { result, writes } = resolveCopies(
      allStandupEntries(entries, updates),
      params.id,
      params.resolved ?? true
    );
    for (const e of writes) await serverUpsertEntity<StandupEntry>(ctx.userId, KIND_STANDUP, e);
    return result;
  },
});

const PostParams = z.object({
  member: z.string().trim().min(1).max(120),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("YYYY-MM-DD, never in the future. Default today; over MCP the server's (UTC) day."),
  yesterday: z.string().max(4000),
  today: z.string().trim().min(1).max(4000),
  blockers: z.string().max(4000).optional(),
  description: z.string().max(4000).optional(),
});

/** A day still to come: the page refuses it, and its entry read as posted once the day came. */
const FUTURE = { posted: false, reason: "future_date" } as const;

// ──────── tool.standup.post ────────
registry.register({
  id: "tool.standup.post",
  toolId: "tool.standup",
  name: "post",
  category: "write",
  requiresConfirmation: false,
  description:
    "Post one member's live standup entry for a day (default today, never in the future; over MCP the server's (UTC) day): yesterday, today (required), optional blockers and notes. One entry per person per day, either mode: posting again replaces that day's entry under its id, keeping its blocker's resolution and hand-offs while the blocker text is unchanged. Returns {posted: true, id, replaced} or {posted: false, reason: 'future_date'}.",
  paramsSchema: PostParams,
  handler: async (params) => {
    const s = ws();
    const date = params.date ?? todayLocalISO();
    if (date > latestCheckInDay(todayLocalISO(), false)) return FUTURE;
    const existing = entryFor(
      allStandupEntries(s.standupEntries, s.asyncUpdates),
      params.member,
      date
    );
    const entry = postedEntry(
      existing,
      { ...params, date },
      "live",
      `standup_${nanoid(8)}`,
      Date.now()
    );
    s.upsertStandupEntry(entry);
    return { posted: true, id: entry.id, replaced: Boolean(existing) };
  },
  mcpHandler: async (params, ctx) => {
    const date = params.date ?? todayUTC();
    if (date > latestCheckInDay(todayUTC(), true)) return FUTURE;
    const [entries, updates] = await Promise.all([
      serverListEntities<StandupEntry>(ctx.userId, KIND_STANDUP),
      serverListEntities<AsyncUpdate>(ctx.userId, KIND_ASYNC),
    ]);
    const existing = entryFor(allStandupEntries(entries, updates), params.member, date);
    const entry = postedEntry(
      existing,
      { ...params, date },
      "live",
      `standup_${nanoid(8)}`,
      Date.now()
    );
    await serverUpsertEntity<StandupEntry>(ctx.userId, KIND_STANDUP, entry);
    return { posted: true, id: entry.id, replaced: Boolean(existing) };
  },
});

// ──────── tool.standup.remove_entry ────────
// The page removes an entry and the old async update under its id
// together: removing only the entry would bring the old update back.
registry.register({
  id: "tool.standup.remove_entry",
  toolId: "tool.standup",
  name: "remove_entry",
  category: "write",
  description:
    "Remove a standup entry (live or async), and the old async update under the same id, so it doesn't show again. Returns {removed: boolean}.",
  paramsSchema: z.object({ id: z.string().min(1) }),
  handler: async ({ id }) => {
    const s = ws();
    const entry = (s.standupEntries ?? []).some((e) => e.id === id);
    const update = (s.asyncUpdates ?? []).some((u) => u.id === id);
    if (entry) s.removeStandupEntry(id);
    if (update) s.removeAsyncUpdate(id);
    return { removed: entry || update };
  },
  mcpHandler: async ({ id }, ctx) => {
    const [entry, update] = await Promise.all([
      serverGetEntity<StandupEntry>(ctx.userId, KIND_STANDUP, id),
      serverGetEntity<AsyncUpdate>(ctx.userId, KIND_ASYNC, id),
    ]);
    if (entry) await serverDeleteEntity(ctx.userId, KIND_STANDUP, id);
    if (update) await serverDeleteEntity(ctx.userId, KIND_ASYNC, id);
    return { removed: Boolean(entry || update) };
  },
});
