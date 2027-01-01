/**
 * Code Review Metrics — tool-local actions.
 *
 * Category: Quality Engineering (squad S10)
 * Tool:     Time to first review and cycle time (open → merge) in working
 *           hours, review depth and PR size, from logged or pasted pull
 *           requests; a team-level view by PR size.
 *
 * Agent surface: tool.code_review_metrics.*
 * Backing CRUD : workspace.code_review_log.* (auto-generated). Singleton: one
 *                CodeReviewLog document (samples[]) under a fixed id.
 *
 *   1. list_state          — counts, medians in working hours (and elapsed),
 *                            P85, the size bands, the weekly medians, the
 *                            verdict, plus the older means.
 *   2. add_sample          — record a PR, checked as the page checks it.
 *   3. remove_sample       — delete a PR.
 *   4. update_sample       — edit a PR in place (its id kept), checked as
 *                            the page's edit form checks it.
 *   5. set_working_window  — the working hours a day counts, or whole days.
 *
 * Working hours come from the team calendar (the ceremony cadence's working
 * days and holidays) and the log's working window. The maths lives in
 * lib/quality/review, which the page reads too, and CODE_REVIEW_LOG_KIND +
 * CODE_REVIEW_LOG_ID match the page, so MCP writes round-trip into the UI.
 */

import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverUpsertEntity } from "../server-store";
import {
  CEREMONY_CADENCE_ID,
  type CeremonyCadenceDoc,
  type CodeReviewLog,
  type PrSample,
} from "@/lib/stores/workspace-types";
import { cadenceCalendar, normalizeCadence } from "@/lib/sprints/cadence";
import type { WorkingCalendar } from "@/lib/sprints/calendar";
import {
  CODE_REVIEW_LOG_ID,
  CODE_REVIEW_LOG_KIND,
  REVIEW_AUTHOR_MAX,
  REVIEW_DESCRIPTION_MAX,
  REVIEW_PR_NUMBER_MAX,
  earliestWallClock,
  latestWallClock,
  newSampleId,
  nowWallClock,
  prKey,
  reviewSummary,
  reviewVerdict,
  sampleErrorMessage,
  sampleErrors,
  sampleFromDraft,
  windowMinutes,
  workingBasisLabel,
  workingWindowError,
  type ReviewWait,
  type SampleDraft,
} from "@/lib/quality/review";

/** MUST match registerCollection("ceremonyCadence", …) in workspace-store.ts. */
const KIND_CADENCE = "workspace:ceremonyCadence";

const ws = () => useWorkspaceStore.getState();

const round1 = (n: number) => Math.round(n * 10) / 10;
const round1OrNull = (n: number | null) => (n === null ? null : round1(n));

/** Where the log lives: the browser's workspace, or the user's rows on the server. */
interface ReviewStore {
  getDoc(): Promise<CodeReviewLog | null>;
  putDoc(doc: CodeReviewLog): Promise<void>;
  /** The team's working days and holidays, which working hours count. */
  calendar(): Promise<WorkingCalendar>;
  /** The wall-clock time an open PR saved now is known to be open: here, or everywhere. */
  now(): string;
}

const browserStore: ReviewStore = {
  getDoc: async () => (ws().codeReviewLogs ?? []).find((d) => d.id === CODE_REVIEW_LOG_ID) ?? null,
  putDoc: async (doc) => ws().upsertCodeReviewLog(doc),
  calendar: async () =>
    cadenceCalendar(
      normalizeCadence((ws().ceremonyCadences ?? []).find((d) => d.id === CEREMONY_CADENCE_ID))
    ),
  now: () => nowWallClock(),
};

function serverStore(userId: string): ReviewStore {
  return {
    getDoc: async () =>
      (await serverGetEntity<CodeReviewLog>(userId, CODE_REVIEW_LOG_KIND, CODE_REVIEW_LOG_ID)) ??
      null,
    putDoc: async (doc) => {
      await serverUpsertEntity<CodeReviewLog>(userId, CODE_REVIEW_LOG_KIND, doc);
    },
    calendar: async () =>
      cadenceCalendar(
        normalizeCadence(
          await serverGetEntity<CeremonyCadenceDoc>(userId, KIND_CADENCE, CEREMONY_CADENCE_ID)
        )
      ),
    // The person's zone isn't known here: a wait is counted short, never long.
    now: () => earliestWallClock(),
  };
}

const samplesOf = (doc: CodeReviewLog | null) => (Array.isArray(doc?.samples) ? doc.samples : []);

/** Mean of `values`, or null when empty (avoids a misleading 0). */
function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return round1(values.reduce((a, b) => a + b, 0) / values.length);
}

async function listState(store: ReviewStore) {
  const doc = await store.getDoc();
  const calendar = await store.calendar();
  const samples = samplesOf(doc);
  const window = doc?.workingWindow;
  const s = reviewSummary(samples, calendar, windowMinutes(window), nowWallClock());
  const h = s.headline;
  const progress = (w: ReviewWait) => ({
    reached: w.reached,
    waiting: w.waiting,
    untimed: w.untimed,
    fewerThanHalf: w.notHalf,
    longestReachedWorkingHours: round1OrNull(w.longestReachedWorkingH),
    longestWaitingWorkingHours: round1OrNull(w.longestWaitingWorkingH),
  });
  return {
    exists: doc !== null,
    total: s.total,
    mergedCount: s.merged,
    openCount: s.open,
    invalidCount: s.invalid,
    awaitingReviewCount: s.awaitingReview,
    medianCycleWorkingHours: round1OrNull(h.medianCycleWorkingH),
    medianFirstReviewWorkingHours: round1OrNull(h.medianFirstReviewWorkingH),
    medianCycleHours: round1OrNull(h.medianCycleH),
    medianFirstReviewHours: round1OrNull(h.medianFirstReviewH),
    p85CycleWorkingHours: round1OrNull(h.p85CycleWorkingH),
    p85FirstReviewWorkingHours: round1OrNull(h.p85FirstReviewWorkingH),
    firstReview: progress(s.toFirstReview),
    merge: progress(s.toMerge),
    mergedWithoutReviewCount: s.mergedWithoutReview,
    missingFirstReviewTimeCount: s.missingReviewTime,
    openAsOf: s.asOf,
    staleOpenCount: s.stale?.count ?? 0,
    workingBasis: {
      label: workingBasisLabel(calendar, window),
      workingDays: [...calendar.workingDays],
      holidays: calendar.holidays.length,
      window: windowMinutes(window) && window ? { start: window.start, end: window.end } : null,
    },
    bySize: s.bySize.map((b) => ({
      band: b.band,
      label: b.label,
      n: b.n,
      merged: b.merged,
      medianCycleWorkingHours: round1OrNull(b.medianCycleWorkingH),
      medianFirstReviewWorkingHours: round1OrNull(b.medianFirstReviewWorkingH),
      medianComments: b.medianComments,
    })),
    largeNoComments: s.largeNoComments,
    weekly: s.weekly.map((w) => ({
      week: w.week,
      n: w.n,
      medianCycleWorkingHours: round1OrNull(w.medianCycleWorkingH),
    })),
    verdict: reviewVerdict(s),
    // The means from before the medians, kept for older agents: elapsed
    // hours over merged PRs, and the counts over every PR.
    avgCycleTimeHours: s.cycleElapsed.average === null ? null : round1(s.cycleElapsed.average),
    avgReviewers: mean(samples.map((x) => x.reviewerCount)),
    avgComments: mean(samples.map((x) => x.commentCount)),
    avgLinesChanged: mean(samples.map((x) => x.linesChanged)),
    samples,
  };
}

// ──────── tool.code_review_metrics.list_state ────────
registry.register({
  id: "tool.code_review_metrics.list_state",
  toolId: "tool.code_review_metrics",
  name: "list_state",
  category: "read",
  description:
    "Summarise code-review metrics. Times are wall-clock as written; working hours count the team's working days (the ceremony cadence, holidays excluded) within the log's working window, else whole working days. Returns {exists, total, mergedCount, openCount, invalidCount (dates unreadable or merged before opened; total = merged + open + invalid), awaitingReviewCount (null: PRs merged, but none has a first review recorded, so waits can't be told), medianCycleWorkingHours, medianFirstReviewWorkingHours, medianCycleHours (elapsed), medianFirstReviewHours (elapsed) — by when half of the PRs got there, open ones counted as longer than they've waited (Kaplan-Meier; the nearest-rank median with none open), null below 3 that did or while fewer than half have —, p85CycleWorkingHours, p85FirstReviewWorkingHours (null below 5, or while fewer than 85% have), firstReview and merge: {reached, waiting, untimed (open, saved before openAsOf existed: not counted), fewerThanHalf (no median for that reason: quote reached and the longest wait), longestReachedWorkingHours, longestWaitingWorkingHours}, mergedWithoutReviewCount (merged with no first review recorded: not in that median), openAsOf (the latest an open PR was saved, which its wait counts up to; null with none), staleOpenCount (open PRs last saved more than a working day ago: the medians know them only up to then, so check whether each is still open and send update_sample, or remove_sample for one closed without merging), workingBasis: {label, workingDays (0 = Sunday), holidays (count), window: {start, end} | null}, bySize: {band ('small' ≤100 | 'medium' 101-400 | 'large' >400 lines), label, n, merged, medianCycleWorkingHours, medianFirstReviewWorkingHours, medianComments (each null below 3, or while fewer than half got there)}[], largeNoComments (large PRs merged with 0 comments), weekly: {week ('2026-W42'), n, medianCycleWorkingHours (null below 3 merges that week)}[] (by merge week, quiet weeks included), verdict, avgCycleTimeHours (mean elapsed hours over merged PRs, null without), avgReviewers, avgComments, avgLinesChanged (means over every PR, null when empty), samples}.",
  paramsSchema: z.object({}),
  handler: async () => listState(browserStore),
  mcpHandler: async (_params, ctx) => listState(serverStore(ctx.userId)),
});

// ──────── tool.code_review_metrics.add_sample ────────

const WallClock = z
  .string()
  .describe('Local wall-clock "YYYY-MM-DDTHH:MM" (offsets are retained for elapsed time).');

const AddParams = z.object({
  author: z.string().min(1).max(REVIEW_AUTHOR_MAX).describe("Stored without a leading '@'."),
  openedAt: WallClock,
  firstReviewAt: WallClock.optional().describe(
    "When the first review landed: between openedAt and mergedAt."
  ),
  mergedAt: WallClock.optional().describe("Enables cycle time; not before openedAt."),
  reviewerCount: z.number().int().min(0),
  commentCount: z.number().int().min(0),
  linesChanged: z.number().int().min(0),
  prNumber: z.string().max(REVIEW_PR_NUMBER_MAX).optional(),
  description: z.string().max(REVIEW_DESCRIPTION_MAX).optional(),
});

async function addSample(store: ReviewStore, params: z.infer<typeof AddParams>) {
  // The server doesn't know the person's zone: only what is in the future
  // in every zone is refused.
  const errors = sampleErrors(params, latestWallClock());
  const message = sampleErrorMessage(errors);
  if (message) return { added: false as const, reason: "invalid" as const, message, errors };
  const doc = await store.getDoc();
  const key = prKey(params.prNumber);
  const dup = key ? samplesOf(doc).find((s) => prKey(s.prNumber) === key) : null;
  if (dup) return { added: false as const, reason: "duplicate" as const, id: dup.id };
  const sample: PrSample = sampleFromDraft(params, newSampleId(), { now: store.now() });
  await store.putDoc({
    ...(doc ?? {}),
    id: CODE_REVIEW_LOG_ID,
    samples: [...samplesOf(doc), sample],
  });
  return { added: true as const, id: sample.id };
}

registry.register({
  id: "tool.code_review_metrics.add_sample",
  toolId: "tool.code_review_metrics",
  name: "add_sample",
  category: "write",
  requiresConfirmation: false,
  description:
    "Record a pull request. Times are local wall-clock 'YYYY-MM-DDTHH:MM' (a bare date is its midnight; a zone suffix is kept for elapsed time), in the order openedAt ≤ firstReviewAt ≤ mergedAt, none in the future. firstReviewAt enables time to first review, mergedAt cycle time. commentCount is the review depth; linesChanged sets the size band. A PR without mergedAt is open, and counts as waiting up to now: use update_sample when it is reviewed or merges, and leave out one closed without merging. A prNumber already logged ('#412' is '412') is refused. Creates the log if absent. Returns {added: true, id}, or {added: false, reason: 'invalid', message (names each field), errors} | {added: false, reason: 'duplicate', id}.",
  paramsSchema: AddParams,
  handler: async (params) => addSample(browserStore, params),
  mcpHandler: async (params, ctx) => addSample(serverStore(ctx.userId), params),
});

// ──────── tool.code_review_metrics.remove_sample ────────

const RemoveParams = z.object({ sampleId: z.string().min(1) });

async function removeSample(store: ReviewStore, params: z.infer<typeof RemoveParams>) {
  const doc = await store.getDoc();
  if (!doc || !samplesOf(doc).some((s) => s.id === params.sampleId)) {
    return { removed: false, reason: "not_found" as const };
  }
  await store.putDoc({
    ...doc,
    samples: samplesOf(doc).filter((s) => s.id !== params.sampleId),
  });
  return { removed: true };
}

registry.register({
  id: "tool.code_review_metrics.remove_sample",
  toolId: "tool.code_review_metrics",
  name: "remove_sample",
  category: "write",
  requiresConfirmation: false,
  description:
    "Delete a logged pull request by id. Returns {removed: true}, or {removed: false, reason: 'not_found'}.",
  paramsSchema: RemoveParams,
  handler: async (params) => removeSample(browserStore, params),
  mcpHandler: async (params, ctx) => removeSample(serverStore(ctx.userId), params),
});

// ──────── tool.code_review_metrics.update_sample ────────

const UpdateParams = z.object({
  sampleId: z.string().min(1),
  patch: z
    .object({
      author: AddParams.shape.author.optional(),
      openedAt: WallClock.optional(),
      firstReviewAt: WallClock.nullable().optional(),
      mergedAt: WallClock.nullable().optional(),
      reviewerCount: AddParams.shape.reviewerCount.optional(),
      commentCount: AddParams.shape.commentCount.optional(),
      linesChanged: AddParams.shape.linesChanged.optional(),
      prNumber: z.string().max(REVIEW_PR_NUMBER_MAX).nullable().optional(),
      description: z.string().max(REVIEW_DESCRIPTION_MAX).nullable().optional(),
    })
    .describe(
      "Fields to change; null or blank clears firstReviewAt, mergedAt, prNumber or description. The PR as patched is checked as add_sample checks a new one."
    ),
});

/** A logged PR as the draft its patch merges into: the page's edit form, prefilled. */
function draftOf(s: PrSample): SampleDraft {
  return {
    author: s.author,
    prNumber: s.prNumber ?? null,
    openedAt: s.openedAt,
    firstReviewAt: s.firstReviewAt ?? null,
    mergedAt: s.mergedAt ?? null,
    reviewerCount: s.reviewerCount,
    commentCount: s.commentCount,
    linesChanged: s.linesChanged,
    description: s.description ?? null,
  };
}

async function updateSample(store: ReviewStore, params: z.infer<typeof UpdateParams>) {
  const doc = await store.getDoc();
  const samples = samplesOf(doc);
  const current = samples.find((s) => s.id === params.sampleId);
  if (!doc || !current) return { updated: false as const, reason: "not_found" as const };
  const patch = Object.fromEntries(
    Object.entries(params.patch).filter(([, v]) => v !== undefined)
  ) as SampleDraft;
  const draft: SampleDraft = { ...draftOf(current), ...patch };
  // The page's edit-in-place: the merged draft checked as a new PR is (the
  // server doesn't know the person's zone, so only a time in the future in
  // every zone is refused), and a new PR number another PR holds refused.
  const errors = sampleErrors(draft, latestWallClock());
  const message = sampleErrorMessage(errors);
  if (message) return { updated: false as const, reason: "invalid" as const, message, errors };
  const key = prKey(draft.prNumber);
  const dup =
    key && key !== prKey(current.prNumber) ? samples.find((s) => prKey(s.prNumber) === key) : null;
  if (dup) return { updated: false as const, reason: "duplicate" as const, id: dup.id };
  const next: PrSample = sampleFromDraft(draft, current.id, { now: store.now() });
  const keys = [...Object.keys(current), ...Object.keys(next)] as (keyof PrSample)[];
  const fields = keys.filter((k, i) => keys.indexOf(k) === i && next[k] !== current[k]);
  if (fields.length > 0) {
    await store.putDoc({
      ...doc,
      samples: samples.map((s) => (s.id === current.id ? next : s)),
    });
  }
  return { updated: true as const, id: current.id, fields };
}

registry.register({
  id: "tool.code_review_metrics.update_sample",
  toolId: "tool.code_review_metrics",
  name: "update_sample",
  category: "write",
  requiresConfirmation: false,
  description:
    "Edit a logged pull request in place, as the page's Edit does: the PR keeps its id. patch holds the fields to change (add_sample's, as local wall-clock 'YYYY-MM-DDTHH:MM'); null or blank clears firstReviewAt, mergedAt, prNumber or description. The PR as patched must still read as add_sample requires (openedAt ≤ firstReviewAt ≤ mergedAt, none in the future, whole counts), and a prNumber another logged PR holds is refused. A PR still open is stamped as open now (openAsOf), which its wait counts up to, so an empty patch says it is still waiting. Returns {updated: true, id, fields (the stored fields that changed, openAsOf among them; [] when nothing did, and nothing is written)}, or {updated: false, reason: 'not_found'} | {updated: false, reason: 'invalid', message (names each field), errors} | {updated: false, reason: 'duplicate', id (the PR that holds the number)}.",
  paramsSchema: UpdateParams,
  handler: async (params) => updateSample(browserStore, params),
  mcpHandler: async (params, ctx) => updateSample(serverStore(ctx.userId), params),
});

// ──────── tool.code_review_metrics.set_working_window ────────

const WindowParams = z.object({
  start: z.string().nullable().optional().describe('"HH:MM" (24-hour) the working day starts.'),
  end: z.string().nullable().optional().describe('"HH:MM" it ends; after start.'),
});

async function setWorkingWindow(store: ReviewStore, params: z.infer<typeof WindowParams>) {
  const start = params.start?.trim() || null;
  const end = params.end?.trim() || null;
  if ((start === null) !== (end === null)) {
    return {
      updated: false,
      reason: "invalid_window" as const,
      message: "Give both start and end, or neither to count whole working days.",
    };
  }
  if (start !== null && end !== null) {
    const error = workingWindowError(start, end);
    if (error) return { updated: false, reason: "invalid_window" as const, message: error };
  }
  const doc = await store.getDoc();
  const next: CodeReviewLog = { ...(doc ?? {}), id: CODE_REVIEW_LOG_ID, samples: samplesOf(doc) };
  if (start !== null && end !== null) next.workingWindow = { start, end };
  else delete next.workingWindow;
  await store.putDoc(next);
  return { updated: true, workingWindow: next.workingWindow ?? null };
}

registry.register({
  id: "tool.code_review_metrics.set_working_window",
  toolId: "tool.code_review_metrics",
  name: "set_working_window",
  category: "write",
  requiresConfirmation: false,
  description:
    "Set the hours of a working day the working-hours medians count (start and end as 'HH:MM', end after start), or clear it with neither (whole working days count). Creates the log if absent. Returns {updated: true, workingWindow: {start, end} | null}, or {updated: false, reason: 'invalid_window', message}.",
  paramsSchema: WindowParams,
  handler: async (params) => setWorkingWindow(browserStore, params),
  mcpHandler: async (params, ctx) => setWorkingWindow(serverStore(ctx.userId), params),
});
