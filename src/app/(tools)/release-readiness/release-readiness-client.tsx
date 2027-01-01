"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useShallow } from "zustand/react/shallow";
import { BarChart3, CheckCircle2, ListChecks, Plus, Rocket, Settings2 } from "lucide-react";
import { ChartSketch } from "@/components/charts/chart-sketch";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ActionRow } from "@/components/shared/action-row";
import { AdvancedAnalysis } from "@/components/shared/advanced-analysis";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { AmrStill } from "@/components/shared/amr-still";
import { ChartFigure } from "@/components/shared/chart-card";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { part } from "@/components/shared/page-part";
import { SectionCard } from "@/components/shared/section-card";
import { StatCard } from "@/components/shared/stat-card";
import { ExampleNotice, LoadExampleButton } from "@/components/tool-frame/example-data";
import { useToday } from "@/hooks/use-today";
import { useDefinitionOfDone } from "@/lib/dod/use-definition-of-done";
import { generateReleaseReadinessPrompts } from "@/lib/ai-prompts/release-readiness";
import { MIN_SAMPLE, enoughData } from "@/lib/analytics/min-sample";
import { fmt, plural } from "@/lib/charts/chart-text";
import { RELEASE_READINESS_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { normalizeFlags } from "@/lib/flags/model";
import {
  describedGate,
  gateLabels,
  gateResults,
  releaseChecks,
  reopenRelease,
  rollBackRelease,
  shipRelease,
  storedGates,
  withTeamGates,
  withRelease,
} from "@/lib/releases/auto-gates";
import { RELEASE_DOC_ID, teamGates } from "@/lib/releases/gates";
import {
  LINKS_ROW_FULL,
  NOTES_ROW_FULL,
  growsPastRow,
  linkedIds,
  releaseNotesMarkdown,
  suggestReleaseStories,
  type NotesAudience,
} from "@/lib/releases/notes";
import { EPIC_ROADMAP_ID } from "@/lib/roadmap/epic-source";
import type { AiSource } from "@/lib/ai/task-types";
import { AMR_DORA } from "@/lib/mascot/pictures/dora";
import { AMR_READY_TO_GO } from "@/lib/mascot/pictures/ready-to-go";
import { circularFix, fixChain, releaseStats, shipEvents, wentOut } from "@/lib/releases/model";
import { toast } from "@/lib/utils/toast";
import { movePlan, planMoves } from "@/lib/releases/plans";
import { RETRO_CURRENT_ID } from "@/lib/retro/board";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  FeatureFlag,
  HandoffLink,
  Release,
  ReleaseGateDef,
  ReleaseReadiness,
  RetroBoard,
  Story,
} from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { putBack } from "@/lib/utils/put-back";
import { undoable, removeWithUndo } from "@/lib/utils/undoable";
import {
  passChartText,
  passControl,
  passSeries,
  passTrend,
  skippedChartText,
  skippedRows,
  trendSentence,
} from "./analysis";
import { buildExample, buildNotesExample, type ReleaseReadinessExample } from "./example";
import {
  EMPTY_RELEASE,
  applyRelease,
  newRelease,
  validateRelease,
  type ReleaseDraft,
  type ReleaseField,
  type ReleaseValues,
} from "./form";
import { GatesEditor } from "./gates-editor";
import { toMarkdown } from "./markdown";
import { ReleaseCard } from "./release-card";
import { ReleaseNotesPanel } from "./release-notes";
import { ReleaseFields } from "./release-fields";
import { STATUS_LABEL, dayLabel, failedText, nameOf } from "./text";
import {
  nextRelease,
  overallVerdict,
  releaseVerdict,
  storiesDoneText,
  unfinishedText,
} from "./verdict";

// Recharts loads with the charts, not the page. Each chart sits in a
// fixed-height box, so the placeholder fills it and the layout holds still.
const chartPlaceholder = () => <ChartSketch />;
const GatePassControlChart = dynamic(
  part(() => import("./charts").then((m) => m.GatePassControlChart)),
  {
    ssr: false,
    loading: chartPlaceholder,
  }
);
const SkippedGatesChart = dynamic(
  part(() => import("./charts").then((m) => m.SkippedGatesChart)),
  {
    ssr: false,
    loading: chartPlaceholder,
  }
);

const NO_FLAGS: FeatureFlag[] = [];
const NO_BOARDS: RetroBoard[] = [];
const NO_STORIES: Story[] = [];
const EMPTY_DOC: ReleaseReadiness = { id: RELEASE_DOC_ID, releases: [] };
const noLog = () => undefined;

const PAGE = {
  toolId: "release-readiness",
  title: "Release Readiness Checklist",
  description:
    "Check each release against your team's gates, ship it on the day it went out, and see how often releases ship on time and which gates get skipped.",
  category: "Incidents & Reliability",
} as const;

type DocUpdate = (doc: ReleaseReadiness) => ReleaseReadiness;

/** Writes the workspace document the agent actions and Premortem's links read. */
function writeStore(update: DocUpdate) {
  const { releaseReadinesses, upsertReleaseReadiness } = useWorkspaceStore.getState();
  const current = (releaseReadinesses ?? []).find((d) => d.id === RELEASE_DOC_ID) ?? EMPTY_DOC;
  upsertReleaseReadiness({ ...update(current), id: RELEASE_DOC_ID });
}

/** Where a release's rollback went as a retro topic: the cards on the current retro sent from it. */
function retroLinksOf(boards: readonly RetroBoard[] | undefined, releaseId: string): HandoffLink[] {
  const board = (boards ?? []).find((b) => b.id === RETRO_CURRENT_ID);
  return (board?.cards ?? [])
    .filter((c) => c.sourceRef?.tool === "release-readiness" && c.sourceRef.id === releaseId)
    .map((c) => ({ route: "retro-topic" as const, targetId: c.id, at: "" }));
}

/** What a ship, a rollback or a reopen writes, all of it together. */
const SHIP_FIELDS: readonly (keyof Release)[] = [
  "status",
  "shippedDate",
  "rolledBackAt",
  "gateIds",
  "gateSnapshot",
  "gates",
  "gatesOpenAtShip",
  "previousShips",
  "fixes",
  "plans",
];

/** Focus what `find` returns once React has re-rendered (a deleted card took focus with it). */
function focusSoon(find: () => HTMLElement | null | undefined) {
  requestAnimationFrame(() => find()?.focus());
}

/**
 * Release Readiness: each release's gates (the team's own list, the
 * built-ins until it changes, two of them checked from the Feature Flag
 * Tracker and the DoD Builder), a dated Ship that freezes the gates as
 * they stood, rollbacks with their day, reopened releases whose earlier
 * ships still count, and the on-time rate and skipped gates over every ship.
 */
export function ReleaseReadinessClient() {
  const hydrated = useWorkspaceHydrated();
  const stored = useWorkspaceStore(
    useShallow((s) => (s.releaseReadinesses ?? []).find((d) => d.id === RELEASE_DOC_ID))
  );
  const rawFlags = useWorkspaceStore((s) => s.featureFlags) ?? NO_FLAGS;
  // Read as the Feature Flag Tracker and the agent read them (old statuses,
  // rows written through the generic CRUD), so all three decide the flag
  // gate the same way and freeze the same result at ship.
  const storedFlags = useMemo(() => normalizeFlags(rawFlags), [rawFlags]);
  const retroBoards = useWorkspaceStore((s) => s.retroBoards) ?? NO_BOARDS;
  // The DoD Builder's document (or its old blob until it moves in), read
  // as the Team charter reads it; the gate checks the stories a release
  // links against it.
  const { doc: storedDod } = useDefinitionOfDone();
  const storedStories = useWorkspaceStore((s) => s.stories) ?? NO_STORIES;
  const { log } = useHistoryLogger("release-readiness");
  const announce = useAnnounce();
  const today = useToday();
  const addRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  // The example lives here only: nothing in it reaches the workspace.
  const [example, setExample] = useState<ReleaseReadinessExample | null>(null);
  const preview = example !== null;
  const doc: ReleaseReadiness = example?.doc ?? stored ?? EMPTY_DOC;
  const flags = example?.flags ?? storedFlags;
  const dod = example?.dod ?? storedDod;
  // The example's releases link no stories: its gate reads its DoD's ticks.
  const stories = preview ? undefined : storedStories;
  const roadmaps = useWorkspaceStore((s) => s.epicRoadmaps);
  // The release notes read their own stories in the example (its releases'
  // links live there, so the gates above stay as they were).
  const notesExample = useMemo(() => (preview ? buildNotesExample(today) : null), [preview, today]);
  const notesStories = notesExample?.stories ?? storedStories;
  const notesDoc: ReleaseReadiness = useMemo(
    () =>
      notesExample
        ? {
            ...doc,
            releases: doc.releases.map((r) =>
              r.storyIds ? r : { ...r, storyIds: notesExample.links[r.id] }
            ),
          }
        : doc,
    [doc, notesExample]
  );
  const epicTitles = useMemo(() => {
    const epics = (roadmaps ?? []).find((d) => d.id === EPIC_ROADMAP_ID)?.epics ?? [];
    return new Map(epics.map((e) => [e.id, e.title]));
  }, [roadmaps]);

  // Fixed for the render an edit starts in, so its Undo goes back to the
  // same place even if the example is loaded or cleared in between. The
  // example's edits aren't the team's history, so they aren't logged.
  const write: (update: DocUpdate) => void = preview
    ? (update) => setExample((ex) => (ex ? { ...ex, doc: update(ex.doc) } : ex))
    : writeStore;
  const record: typeof log = preview ? noLog : log;

  const rows = useMemo(
    () =>
      doc.releases.map((release) => ({
        release,
        results: gateResults(release, doc, releaseChecks(release, flags, dod, today, stories)),
      })),
    [doc, flags, dod, today, stories]
  );
  const stats = useMemo(() => releaseStats(doc), [doc]);
  const events = useMemo(() => shipEvents(doc), [doc]);
  // What went out, newest first: the releases another one may have been a fix for.
  const predecessors = useMemo(
    () => new Map(doc.releases.map((r) => [r.id, r.fixes])),
    [doc.releases]
  );
  const shippedList = useMemo(
    () =>
      doc.releases
        .filter((r) => wentOut(r) || (r.previousShips ?? []).length > 0)
        .map((r) => {
          const days = [...(r.previousShips ?? []).map((s) => s.shippedDate), r.shippedDate ?? ""]
            .filter(Boolean)
            .map((d) => d.slice(0, 10));
          const day = days[days.length - 1] ?? "";
          const since = days.reduce((a, b) => (b < a ? b : a), day);
          return {
            id: r.id,
            day,
            since,
            label: `${nameOf(r)} (${dayLabel(day)})`,
            chain: fixChain(predecessors, r.id),
          };
        })
        .sort((a, b) => b.day.localeCompare(a.day)),
    [doc.releases, predecessors]
  );
  /** The hotfix each failed release needed: its latest ship's. */
  const fixedBy = new Map(events.map((e) => [e.releaseId, e.fixedBy] as const));
  const labels = useMemo(() => gateLabels(doc), [doc]);
  const labelOf = (id: string) => labels.get(id) ?? id;
  const skipped = useMemo(() => skippedRows(stats, (id) => labels.get(id) ?? id), [stats, labels]);
  const skippedText = skippedChartText(skipped);
  const series = passSeries(events);
  const control = passControl(series);
  const trend = passTrend(series);
  const quotable = enoughData(stats.shipped, "average");
  const failed = failedText(stats);

  // With the stories its card lists (the example's are the notes panel's).
  const withStories = (r: Release) => notesDoc.releases.find((x) => x.id === r.id) ?? r;
  const verdicts = new Map(
    rows.map(({ release, results }) => [
      release.id,
      releaseVerdict(withStories(release), results, today, notesStories),
    ])
  );
  const next = nextRelease(doc.releases);
  const verdict = overallVerdict({
    releases: doc.releases,
    stats,
    labelOf,
    next: next ? verdicts.get(next.id) : undefined,
  });
  // The verdict leads with the next release until enough have shipped: is it ready?
  const nextGates = quotable ? [] : (rows.find((x) => x.release.id === next?.id)?.results ?? []);
  const nextReady =
    next !== undefined &&
    nextGates.length > 0 &&
    nextGates.every((g) => g.passed) &&
    unfinishedText(withStories(next), notesStories) === null;
  const gates = storedGates(doc);
  const markdown = toMarkdown({
    today,
    verdict,
    releases: rows.map((x) => ({
      ...x,
      stories: storiesDoneText(withStories(x.release), notesStories),
    })),
    stats,
    skipped,
    gates: teamGates(doc).map(describedGate),
    // One release's notes keep the share link short: the newest that has them.
    notes: releaseNotesMarkdown(
      doc.releases.find((r) => r.releaseNotes?.text.trim()) ?? { name: "", releaseNotes: undefined }
    ),
  });

  /* ── Changes ──────────────────────────────────────────────────────── */

  const currentOf = (id: string, d: ReleaseReadiness) => d.releases.find((r) => r.id === id);

  /**
   * Replace a release with Undo. It takes back what this change wrote
   * (`restore`, given the release as it is by then): the gates ticked and
   * the notes saved since stay. Changes that share a `toastId` share one
   * toast, whose Undo is the latest one's.
   */
  const change = (
    before: Release,
    after: Release,
    label: string,
    onApply: () => void,
    restore: (now: Release) => Release = (now) => putBack(now, before, after),
    toastId?: string
  ) => {
    undoable({
      label,
      apply: () => {
        write((d) => withRelease(d, after));
        onApply();
      },
      revert: () =>
        write((d) => {
          const now = currentOf(before.id, d);
          return now ? withRelease(d, restore(now)) : d;
        }),
      ...(toastId ? { id: toastId, chain: false } : {}),
    });
    announce(label);
  };

  /**
   * Ship, roll back or reopen. Undo puts the whole ship back at once, the
   * gates it froze included, and nothing once the release moved on again.
   */
  const move = (before: Release, after: Release, label: string, onApply: () => void) =>
    change(
      before,
      after,
      label,
      onApply,
      (now) => {
        if (now.status !== after.status) return now;
        const back = putBack(now, before, now, SHIP_FIELDS);
        // A date planned since stays, as a move from the ones before it.
        return now.plannedDate === before.plannedDate
          ? back
          : { ...back, plans: movePlan(before, now.plannedDate, today) };
      },
      `release-status:${before.id}`
    );

  const add = (v: ReleaseValues) => {
    const release = newRelease(v, crypto.randomUUID(), today);
    write((d) => ({ ...d, releases: [release, ...d.releases] }));
    record(RELEASE_READINESS_ACTIONS.RELEASE_ADDED, {
      releaseId: release.id,
      name: release.name,
      plannedDate: release.plannedDate,
    });
    announce(`Added “${release.name}”, planned ${dayLabel(release.plannedDate)}`);
  };

  const save = (r: Release, v: ReleaseValues) => {
    if (v.fixes && circularFix(doc, r.id, v.fixes)) {
      toast.error("Choose another release. This fix would create a loop.");
      return;
    }
    const nextRelease = applyRelease(r, v, today);
    if (nextRelease === r) return;
    write((d) => {
      const cur = currentOf(r.id, d);
      return cur && !(v.fixes && circularFix(d, r.id, v.fixes))
        ? withRelease(d, applyRelease(cur, v, today))
        : d;
    });
    record(RELEASE_READINESS_ACTIONS.RELEASE_UPDATED, { releaseId: r.id, name: v.name });
    announce(`Saved “${v.name}”`);
  };

  const toggleGate = (r: Release, gateId: string, passed: boolean) => {
    write((d) => {
      const cur = currentOf(r.id, d);
      return cur?.status === "planning"
        ? withRelease(d, { ...cur, gates: { ...cur.gates, [gateId]: passed } })
        : d;
    });
    record(RELEASE_READINESS_ACTIONS.GATE_TOGGLED, { releaseId: r.id, gate: gateId, passed });
    announce(`${labelOf(gateId)} ${passed ? "passed" : "open again"} on ${nameOf(r)}`);
  };

  const ship = (r: Release, day: string, fixes?: string) => {
    if (r.status !== "planning") return;
    if (fixes && circularFix(doc, r.id, fixes)) {
      toast.error("Choose another release. This fix would create a loop.");
      return;
    }
    const shipped = shipRelease(r, doc, releaseChecks(r, flags, dod, today, stories), day, fixes);
    if (growsPastRow(doc, shipped)) {
      toast.error(
        "The shipment will not fit. Back up your data and shorten release notes before shipping."
      );
      return;
    }
    const open = shipped.gatesOpenAtShip ?? 0;
    move(
      r,
      shipped,
      `Shipped “${nameOf(r)}” on ${dayLabel(day)}${open > 0 ? ` with ${plural(open, "gate")} open` : ""}`,
      () =>
        record(RELEASE_READINESS_ACTIONS.RELEASE_SHIPPED, {
          releaseId: r.id,
          name: r.name,
          plannedDate: r.plannedDate,
          shippedDate: day,
          gatesOpenAtShip: open,
        })
    );
  };

  const rollBack = (r: Release, day: string) => {
    if (r.status !== "shipped") return;
    move(r, rollBackRelease(r, day), `Marked “${nameOf(r)}” rolled back on ${dayLabel(day)}`, () =>
      record(RELEASE_READINESS_ACTIONS.RELEASE_ROLLED_BACK, {
        releaseId: r.id,
        rolledBackAt: day,
      })
    );
  };

  const reopen = (r: Release) => {
    if (r.status === "planning") return;
    move(
      r,
      reopenRelease(r, doc, new Date()),
      `Reopened “${nameOf(r)}” for planning; its ship still counts`,
      () => record(RELEASE_READINESS_ACTIONS.RELEASE_REOPENED, { releaseId: r.id, name: r.name })
    );
  };

  const remove = (r: Release) => {
    // Focus moves to the next card's Delete (or the one before, or the form).
    const at = doc.releases.findIndex((x) => x.id === r.id);
    const near = doc.releases[at + 1] ?? doc.releases[at - 1];
    // Undo puts it back in its place with the same id, so a premortem
    // linked to it finds it again.
    removeWithUndo<Release>({
      label: `Deleted “${nameOf(r)}”`,
      update: (fn) => write((d) => ({ ...d, releases: fn(d.releases) })),
      match: (x) => x.id === r.id,
    });
    record(RELEASE_READINESS_ACTIONS.RELEASE_REMOVED, { releaseId: r.id, name: r.name });
    announce(`Deleted “${nameOf(r)}”`);
    focusSoon(() =>
      near
        ? Array.from(document.querySelectorAll<HTMLElement>("[data-release-delete]")).find(
            (el) => el.getAttribute("data-release-delete") === near.id
          )
        : addRef.current?.querySelector<HTMLElement>("input")
    );
  };

  /* ── Stories and release notes ───────────────────────────────────── */

  /** What a release links as the notes read it (the example's own links in the example). */
  const linkedOf = (r: Release) => linkedIds(notesDoc.releases.find((x) => x.id === r.id) ?? r);

  /** Undo of a link (`from` to `to`): takes off the stories it added, puts back those it took off. */
  const relink = (from: string[], to: string[]) => (now: Release) => {
    const ids = linkedIds(now).filter((id) => from.includes(id) || !to.includes(id));
    from.forEach((id, i) => {
      if (!to.includes(id) && !ids.includes(id)) ids.splice(i, 0, id);
    });
    const { storyIds, ...rest } = now;
    void storyIds;
    return ids.length > 0 || preview ? { ...rest, storyIds: ids } : rest;
  };

  // Every release lives in one synced row: a change that would grow it
  // past the row's cap is refused, with the sentence the panel shows (as
  // an alert, so it is announced there).
  const linkStories = (r: Release, ids: string[]): string | null => {
    const all = Array.from(new Set([...linkedOf(r), ...ids]));
    const added = all.length - linkedOf(r).length;
    if (added === 0) return null;
    const next: Release = { ...r, storyIds: all };
    if (growsPastRow(doc, next)) return LINKS_ROW_FULL;
    change(
      r,
      next,
      `Linked ${plural(added, "story", "stories")} to “${nameOf(r)}”`,
      () => record(RELEASE_READINESS_ACTIONS.STORIES_LINKED, { releaseId: r.id, count: added }),
      relink(linkedOf(r), all)
    );
    return null;
  };

  const unlinkStory = (r: Release, story: Story) => {
    const rest = linkedOf(r).filter((id) => id !== story.id);
    const next: Release = { ...r };
    if (rest.length > 0) next.storyIds = rest;
    else delete next.storyIds;
    // In the example an empty list stays, so its default links don't come back.
    if (preview) next.storyIds = rest;
    change(
      r,
      next,
      `Unlinked “${story.title || "the story"}” from “${nameOf(r)}”`,
      () => undefined,
      relink(linkedOf(r), rest)
    );
  };

  const notesDrafted = (r: Release, audience: NotesAudience, source: AiSource) => {
    record(RELEASE_READINESS_ACTIONS.NOTES_DRAFTED, {
      releaseId: r.id,
      audience,
      source: source === "ai" ? "ai" : "template",
    });
  };

  const saveNotes = (
    r: Release,
    notes: { audience: NotesAudience; text: string } | null
  ): string | null => {
    const next: Release = { ...r };
    if (notes) next.releaseNotes = { ...notes, updatedAt: new Date().toISOString() };
    else delete next.releaseNotes;
    if (growsPastRow(doc, next)) return NOTES_ROW_FULL;
    change(
      r,
      next,
      notes
        ? `Saved the release notes for “${nameOf(r)}”`
        : `Cleared the release notes for “${nameOf(r)}”`,
      () =>
        record(RELEASE_READINESS_ACTIONS.NOTES_SAVED, {
          releaseId: r.id,
          audience: notes?.audience ?? r.releaseNotes?.audience ?? "customers",
        }),
      undefined,
      `release-notes:${r.id}`
    );
    return null;
  };

  const setGates = (fn: (list: ReleaseGateDef[]) => ReleaseGateDef[]) =>
    write((d) => withTeamGates(d, fn(storedGates(d))));
  const gatesChanged = (what: string) => {
    record(RELEASE_READINESS_ACTIONS.GATES_CHANGED, { change: what });
    announce(what);
  };

  const form = useItemForm<ReleaseDraft, ReleaseValues, ReleaseField>({
    initial: EMPTY_RELEASE,
    validate: validateRelease,
    onSave: add,
  });

  /* ── Exports ──────────────────────────────────────────────────────── */

  const promptConfig = useMemo(
    () => ({
      toolName: "Release Readiness",
      prompts: generateReleaseReadinessPrompts({
        releases: rows.map(({ release: r, results }) => ({
          name: nameOf(r),
          status: STATUS_LABEL[r.status],
          plannedDate: r.plannedDate,
          shippedDate: r.shippedDate,
          rolledBackAt: r.rolledBackAt,
          gatesPassed: results.filter((g) => g.passed).length,
          gatesTotal: results.length,
          openGates: results.filter((g) => !g.passed).map((g) => g.label),
          stories: storiesDoneText(notesDoc.releases.find((x) => x.id === r.id) ?? r, notesStories),
          description: r.description,
        })),
        stats,
        skipped,
      }),
    }),
    [rows, stats, skipped, notesDoc, notesStories]
  );

  const csvData = {
    headers: [
      "Release",
      "Status",
      "Planned",
      "Shipped",
      "Rolled back",
      "Gates passed",
      "Open gates",
      "Earlier ships",
      "Description",
      "First planned date",
      "Times moved",
      "Unplanned fix for",
      "Needed a hotfix",
      "Stories",
    ],
    rows: rows.map(({ release: r, results }) => [
      nameOf(r),
      STATUS_LABEL[r.status],
      r.plannedDate,
      r.shippedDate ?? "",
      r.rolledBackAt ?? "",
      `${results.filter((g) => g.passed).length} / ${results.length}`,
      results
        .filter((g) => !g.passed)
        .map((g) => g.label)
        .join("; "),
      (r.previousShips ?? []).map((s) => s.shippedDate).join("; "),
      (r.description ?? "").replace(/\n/g, " "),
      planMoves(r, r.shippedDate).first,
      planMoves(r, r.shippedDate).moves,
      r.fixes ? nameOf(doc.releases.find((x) => x.id === r.fixes) ?? { name: "" }) : "",
      fixedBy.get(r.id)?.name ?? "",
      storiesDoneText(withStories(r), notesStories) ?? "",
    ]),
  };

  const loadExample = () => setExample(buildExample(today));
  const clearExample = () => setExample(null);

  if (!hydrated) {
    return (
      <ToolPageWrapper {...PAGE}>
        <p
          role="status"
          className="rounded-lg border border-border bg-card px-4 py-10 text-center text-sm text-sub"
        >
          Loading releases…
        </p>
      </ToolPageWrapper>
    );
  }

  return (
    <ToolPageWrapper {...PAGE} nextStep={{ preview }}>
      <div ref={exportRef} className="space-y-6">
        {preview && (
          <div>
            <ExampleNotice onClear={clearExample} />
            <p className="-mt-2 text-xs text-sub">
              Example: a checkout team&apos;s last six releases, with its own flags and Definition
              of Done. Nothing in it is saved, and your own releases stay as they are.
            </p>
          </div>
        )}

        <ActionRow>
          <AiPromptGenerator config={promptConfig} />
          <ExportButton
            filename="release-readiness"
            csvData={csvData}
            jsonData={doc}
            markdown={markdown}
            targetRef={exportRef}
          />
        </ActionRow>

        <KpiGrid cols={3} gap="lg">
          <StatCard
            variant="compact"
            icon={Rocket}
            label="Went out"
            value={stats.shipped}
            hint={failed ? `incl. ${failed}` : plural(doc.releases.length, "release") + " tracked"}
          />
          <StatCard
            variant="compact"
            icon={CheckCircle2}
            label="% on time"
            value={quotable && stats.pct !== null ? `${stats.pct.toFixed(0)}%` : "—"}
            hint={
              stats.shipped === 0
                ? "no ships yet"
                : !quotable
                  ? `shows after ${MIN_SAMPLE.average} ships (${stats.shipped} so far)`
                  : stats.moved > 0
                    ? `by the last date planned; ${stats.onTimeFirst} of ${stats.shipped} by the first`
                    : stats.rolledBack > 0
                      ? `of ${stats.shipped} shipped, incl. ${stats.rolledBack} rolled back`
                      : `of ${stats.shipped} shipped`
            }
            tone={
              // Neither figure is the whole story when moving dates made the difference.
              !quotable || stats.pct === null || stats.onTime !== stats.onTimeFirst
                ? "default"
                : stats.pct >= 80
                  ? "success"
                  : stats.pct >= 50
                    ? "warning"
                    : "danger"
            }
          />
          <StatCard
            variant="compact"
            icon={ListChecks}
            label="Avg gates open at ship"
            value={quotable && stats.avgGatesOpen !== null ? fmt(stats.avgGatesOpen) : "—"}
            hint={
              stats.shipped === 0
                ? "no ships yet"
                : quotable
                  ? `over ${plural(stats.shipped, "ship")}`
                  : `shows after ${MIN_SAMPLE.average} ships (${stats.shipped} so far)`
            }
            tone={
              !quotable || stats.avgGatesOpen === null
                ? "default"
                : stats.avgGatesOpen === 0
                  ? "success"
                  : stats.avgGatesOpen <= 1
                    ? "warning"
                    : "danger"
            }
          />
        </KpiGrid>

        {doc.releases.length > 0 && (
          <div className="flex items-center gap-3">
            {nextReady && <AmrStill picture={AMR_READY_TO_GO} size="sm" decorative />}
            <p className="min-w-0 flex-1 text-sm font-medium text-text">{verdict}</p>
          </div>
        )}

        <SectionCard title="Add a release" icon={Plus} titleSize="lg">
          <div ref={addRef}>
            <ItemForm
              form={form}
              submitLabel="Add release"
              submitIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              footer={
                preview ? (
                  <p className="text-xs text-sub">
                    In the example, it goes on the example. Nothing is saved.
                  </p>
                ) : undefined
              }
            >
              <ReleaseFields form={form} />
            </ItemForm>
          </div>
        </SectionCard>

        {doc.releases.length === 0 ? (
          <EmptyState
            picture={AMR_DORA}
            icon={Rocket}
            action={<LoadExampleButton onLoad={loadExample} className="mt-4" />}
          >
            No releases yet. Add one above to check it against your gates before it ships, or load
            an example to see a few releases shipped, rolled back and reopened.
          </EmptyState>
        ) : (
          <ul className="space-y-4" aria-label="Releases, newest first">
            {rows.map(({ release, results }) => (
              <li key={release.id}>
                <ReleaseCard
                  release={release}
                  results={results}
                  verdict={verdicts.get(release.id) ?? ""}
                  unfinished={unfinishedText(withStories(release), notesStories)}
                  linkedFlags={flags.filter((f) => f.releaseId === release.id)}
                  fixable={shippedList.filter((x) => !x.chain.has(release.id))}
                  fixedBy={fixedBy.get(release.id)}
                  today={today}
                  preview={preview}
                  retroLinks={retroLinksOf(retroBoards, release.id)}
                  getRetroLinks={() =>
                    retroLinksOf(useWorkspaceStore.getState().retroBoards, release.id)
                  }
                  onToggleGate={toggleGate}
                  onShip={ship}
                  onRollBack={rollBack}
                  onReopen={reopen}
                  onSave={save}
                  onRemove={remove}
                  notesPanel={
                    <ReleaseNotesPanel
                      release={release}
                      linkedIds={linkedOf(release)}
                      stories={notesStories}
                      suggestions={suggestReleaseStories(
                        notesDoc.releases.find((x) => x.id === release.id) ?? release,
                        notesDoc,
                        notesStories,
                        today
                      )}
                      today={today}
                      preview={preview}
                      epicTitle={(id) => (id ? epicTitles.get(id) : undefined)}
                      onLink={linkStories}
                      onUnlink={unlinkStory}
                      onDrafted={notesDrafted}
                      onSave={saveNotes}
                    />
                  }
                />
              </li>
            ))}
          </ul>
        )}

        <SectionCard
          title={`Gates (${gates.filter((g) => !g.archived).length})`}
          icon={Settings2}
          titleSize="lg"
        >
          <GatesEditor gates={gates} setGates={setGates} onChanged={gatesChanged} />
        </SectionCard>

        {stats.shipped > 0 && (
          <SectionCard title="Most-skipped gates" icon={BarChart3} titleSize="lg">
            <ChartFigure
              label="Most-skipped gates, across every ship"
              summary={skippedText.summary}
              table={skippedText.table}
              caption="Gates open at ship"
              plotClassName="h-[320px]"
            >
              <SkippedGatesChart data={skipped} />
            </ChartFigure>
          </SectionCard>
        )}

        {stats.shipped > 0 && (
          <AdvancedAnalysis summary="Advanced analysis: gate-pass rate per ship">
            {control ? (
              <ChartFigure
                label="Gate-pass rate per ship, with control limits"
                summary={passChartText(series, control).summary}
                table={passChartText(series, control).table}
                caption="Gate-pass rate per ship"
                plotClassName="h-[220px]"
              >
                <GatePassControlChart data={series} control={control} />
              </ChartFigure>
            ) : (
              <NotEnoughData
                have={series.length}
                need="changePoint"
                unit={["ship", "ships"]}
                action="Record"
                what="control limits on the gate-pass rate"
              />
            )}
            {trend ? (
              <p className="text-sm text-text">{trendSentence(trend)}</p>
            ) : (
              <NotEnoughData
                have={series.length}
                need="trend"
                unit={["ship", "ships"]}
                action="Record"
                what="whether the gate-pass rate is trending"
              />
            )}
          </AdvancedAnalysis>
        )}
      </div>
    </ToolPageWrapper>
  );
}
