"use client";

import { useId, useMemo, useRef, useState } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ActionRow } from "@/components/shared/action-row";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { StatCard } from "@/components/shared/stat-card";
import { SectionCard } from "@/components/shared/section-card";
import { DayInput } from "@/components/shared/day-input";
import { EmptyState } from "@/components/shared/empty-state";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, focusFirstOption, type ToggleOption } from "@/components/ui/toggle-group";
import { ScalePicker } from "@/components/shared/scale-picker";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, BookOpen, ArrowDownAZ, ArrowUpDown } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Runbook, ScoreValue, RunbookScorer } from "@/lib/stores/workspace-types";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { RUNBOOK_SCORER_ACTIONS } from "@/lib/history/event-actions";
import { generateRunbookScorerPrompts } from "@/lib/ai-prompts/runbook-scorer";
import { plural } from "@/lib/charts/chart-text";
import { daysSince, freshnessAfter, withFreshness } from "@/lib/runbooks/freshness";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { BELL_IN_WEB, FRESH_ART, RUNBOOK } from "@/lib/ink/drawings/options/runbook-scorer";
import { AMR_OPEN_BOOK } from "@/lib/mascot/pictures/open-book";
import { removeWithUndo } from "@/lib/utils/undoable";
import { useRequiredBoxes } from "@/hooks/use-required-boxes";
import { useToday } from "@/hooks/use-today";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import { HygieneGauge, ScoreKey, ScoreTrack, completeArt, freshArt, testedArt } from "./score-art";

interface RunbookState {
  runbooks: Runbook[];
}

const DEFAULT_STATE: RunbookState = { runbooks: [] };

const RS_ID = "runbookScorer:current"; // MUST match RS_ID in runbook-scorer.ts.

// Synced workspace singleton (was isolated usePersisted/localStorage), so MCP
// runbook writes round-trip into the UI. Drop-in [state, setState].
function useRunbookScorer(): [
  RunbookState,
  (u: RunbookState | ((p: RunbookState) => RunbookState)) => void,
] {
  const doc = useWorkspaceStore(
    useShallow((s) => (s.runbookScorers ?? []).find((d) => d.id === RS_ID))
  );
  const upsert = useWorkspaceStore((s) => s.upsertRunbookScorer);
  const state: RunbookState = doc ? { runbooks: doc.runbooks } : DEFAULT_STATE;
  const setState = (u: RunbookState | ((p: RunbookState) => RunbookState)) => {
    const cur = (useWorkspaceStore.getState().runbookScorers ?? []).find(
      (d: RunbookScorer) => d.id === RS_ID
    );
    const curState: RunbookState = cur ? { runbooks: cur.runbooks } : DEFAULT_STATE;
    const next = typeof u === "function" ? u(curState) : u;
    upsert({ id: RS_ID, runbooks: next.runbooks });
  };
  return [state, setState];
}

type SortKey = "hygiene" | "name" | "freshness";
type SortDir = "asc" | "desc";

function clampScore(v: number): ScoreValue {
  const n = Math.round(v);
  if (n <= 1) return 1;
  if (n >= 5) return 5;
  return n as ScoreValue;
}

/** "today", "1 day ago", "94 days ago" */
const agoText = (days: number) => (days === 0 ? "today" : `${plural(days, "day")} ago`);

/** Why a day can't be the last review, or null. None is fine: not reviewed yet. */
function reviewDayError(day: string, today: string): string | null {
  if (!day) return null;
  if (day > today) return "That day hasn't happened yet.";
  return day < "2000" ? "Check the year." : null;
}

/**
 * Hygiene once Freshness, Completeness and Tested are all answered; null
 * (shown "Not scored") until then. A new runbook used to be stored as
 * 3 / 3 / untested and score 2.33, indistinguishable from a real rating
 * (audit E20/T062).
 */
function hygieneScore(r: Runbook): number | null {
  if (r.freshness === undefined || r.completeness === undefined) return null;
  if (r.testedRecently === undefined) return null;
  return (r.freshness + r.completeness + (r.testedRecently ? 5 : 1)) / 3;
}

/**
 * The runbook with a patch applied. A field patched to undefined is
 * dropped, so a cleared answer is stored the same as one never given.
 */
function withPatch(r: Runbook, patch: Partial<Runbook>): Runbook {
  const next: Partial<Runbook> = { ...r, ...patch };
  for (const key of Object.keys(patch) as (keyof Runbook)[]) {
    if (patch[key] === undefined) delete next[key];
  }
  return next as Runbook;
}

/**
 * Same look as ScalePicker's Clear, for the Tested recently choice. Like
 * it, the button hides once the answer is gone and hands focus to Yes.
 */
const CLEAR_BUTTON_CLASS =
  "min-touch-coarse rounded text-xs text-sub underline-offset-2 hover:text-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

const SCORE_STEPS = [1, 2, 3, 4, 5].map((value) => ({ value }));

type TestedAnswer = "yes" | "no";
const TESTED_OPTIONS: ToggleOption<TestedAnswer>[] = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];
const testedValue = (r: Runbook): TestedAnswer | null =>
  r.testedRecently === undefined ? null : r.testedRecently ? "yes" : "no";

function hygieneTone(value: number): "default" | "warning" | "danger" | "success" {
  if (value >= 4) return "success";
  if (value >= 3) return "default";
  if (value >= 2) return "warning";
  return "danger";
}

interface RunbookDraft {
  name: string;
  owner: string;
  description: string;
}

function emptyDraft(): RunbookDraft {
  return { name: "", owner: "", description: "" };
}

export function RunbookScorerClient() {
  const [stored, setState] = useRunbookScorer();
  const today = useToday();
  // Every number on the page reads the freshness of today, not the stored one.
  const state = useMemo(
    () => ({ runbooks: stored.runbooks.map((r) => withFreshness(r, today)) }),
    [stored.runbooks, today]
  );
  const { log } = useHistoryLogger("runbook-scorer");
  const [draft, setDraft] = useState<RunbookDraft>(emptyDraft);
  const [sortKey, setSortKey] = useState<SortKey>("hygiene");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const formRef = useRef<HTMLDivElement>(null);
  const needs = useRequiredBoxes(formRef, { name: draft.name }, { name: "Enter a name." });

  const addRunbook = () => {
    const name = draft.name.trim();
    if (!needs.filled()) return;
    const description = draft.description.trim() || undefined;
    // Not scored yet: Freshness, Completeness and Tested stay absent until
    // someone answers them in Per-runbook detail.
    const runbook: Runbook = {
      id: crypto.randomUUID(),
      name,
      owner: draft.owner.trim() || undefined,
      description,
    };
    setState((s) => ({ runbooks: [runbook, ...s.runbooks] }));
    log(RUNBOOK_SCORER_ACTIONS.RUNBOOK_ADDED, {
      runbookId: runbook.id,
      name: runbook.name,
      owner: runbook.owner,
      description,
    });
    setDraft(emptyDraft());
  };

  const removeRunbook = (id: string) => {
    const r = state.runbooks.find((x) => x.id === id);
    removeWithUndo<Runbook>({
      label: `Removed “${r?.name ?? "the runbook"}”`,
      update: (fn) => setState((s) => ({ runbooks: fn(s.runbooks) })),
      match: (x) => x.id === id,
    });
    log(RUNBOOK_SCORER_ACTIONS.RUNBOOK_REMOVED, {
      runbookId: id,
      name: r?.name,
    });
  };

  const updateRunbook = (id: string, patch: Partial<Runbook>) => {
    setState((s) => ({
      runbooks: s.runbooks.map((r) => (r.id === id ? withPatch(r, patch) : r)),
    }));
    log(RUNBOOK_SCORER_ACTIONS.RUNBOOK_SCORED, {
      runbookId: id,
      fields: Object.keys(patch),
    });
  };

  const totalRunbooks = state.runbooks.length;

  // Each KPI counts the runbooks that answered it and names the rest: the
  // average covers fully scored runbooks, Stale those with a freshness
  // score, Untested those whose Tested is answered.
  const scoredHygiene = useMemo(
    () =>
      state.runbooks.flatMap((r) => {
        const h = hygieneScore(r);
        return h === null ? [] : [h];
      }),
    [state.runbooks]
  );
  const scoredCount = scoredHygiene.length;
  const avgHygiene =
    scoredCount === 0 ? null : scoredHygiene.reduce((acc, h) => acc + h, 0) / scoredCount;

  const staleCount = useMemo(
    () => state.runbooks.filter((r) => r.freshness !== undefined && r.freshness < 3).length,
    [state.runbooks]
  );
  const freshnessUnscored = state.runbooks.filter((r) => r.freshness === undefined).length;
  // Scored before the day was kept, and never reviewed: nothing to age from.
  // One that is stale already is in the count above the hint.
  const undated = state.runbooks.filter(
    (r) => r.freshness !== undefined && r.freshness >= 3 && !r.lastReviewedAt && !r.freshnessSetAt
  ).length;
  const staleHint = [
    freshnessUnscored > 0 ? `${freshnessUnscored} without a freshness score` : "",
    undated > 0 ? `${undated} without a review date can't go stale` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const untestedCount = useMemo(
    () => state.runbooks.filter((r) => r.testedRecently === false).length,
    [state.runbooks]
  );
  const testedUnanswered = state.runbooks.filter((r) => r.testedRecently === undefined).length;

  // Not scored sorts below every score (first when ascending, the order
  // that puts the runbooks needing attention on top).
  const sorted = useMemo(() => {
    const list = state.runbooks.map((r) => ({
      runbook: r,
      hygiene: hygieneScore(r),
    }));
    list.sort((a, b) => {
      let diff = 0;
      if (sortKey === "name") diff = a.runbook.name.localeCompare(b.runbook.name);
      else if (sortKey === "freshness")
        diff = (a.runbook.freshness ?? 0) - (b.runbook.freshness ?? 0);
      else diff = (a.hygiene ?? 0) - (b.hygiene ?? 0);
      return sortDir === "asc" ? diff : -diff;
    });
    return list;
  }, [state.runbooks, sortKey, sortDir]);

  const promptConfig = useMemo(
    () => ({
      toolName: "Runbook Maturity Scorer",
      prompts: generateRunbookScorerPrompts({
        runbooks: state.runbooks.map((r) => ({
          name: r.name,
          owner: r.owner,
          freshness: r.freshness,
          completeness: r.completeness,
          testedRecently: r.testedRecently,
          hygiene: hygieneScore(r),
          lastReviewedAt: r.lastReviewedAt,
          description: r.description,
        })),
        avgHygiene,
        scoredCount,
        staleCount,
        freshnessUnscored,
        untestedCount,
        testedUnanswered,
      }),
    }),
    [
      state.runbooks,
      avgHygiene,
      scoredCount,
      staleCount,
      freshnessUnscored,
      untestedCount,
      testedUnanswered,
    ]
  );

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };
  // Exposes the active sort on its column header.
  const ariaSort = (key: SortKey) =>
    sortKey === key ? (sortDir === "asc" ? "ascending" : "descending") : undefined;

  return (
    <ToolPageWrapper
      toolId="runbook-scorer"
      title="Runbook Maturity Scorer"
      description="Score each runbook on freshness, completeness, and tested-recently to surface a team-wide hygiene index."
      category="Incidents & Reliability"
    >
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="runbook-scorer"
          csvData={{
            headers: [
              "Runbook",
              "Owner",
              "Freshness",
              "Completeness",
              "Tested recently",
              "Last reviewed",
              "Hygiene",
              "Description",
            ],
            rows: state.runbooks.map((r) => [
              r.name,
              r.owner ?? "",
              r.freshness ?? "not scored",
              r.completeness ?? "not scored",
              r.testedRecently === undefined ? "not answered" : r.testedRecently ? "yes" : "no",
              r.lastReviewedAt ?? "",
              hygieneScore(r)?.toFixed(2) ?? "not scored",
              r.description ?? "",
            ]),
          }}
          jsonData={state}
        />
      </ActionRow>

      <KpiGrid cols={[2, 2, 2, 4]} gap="lg">
        <StatCard
          variant="compact"
          art={RUNBOOK}
          label="Runbooks"
          value={totalRunbooks}
          hint={
            totalRunbooks > scoredCount
              ? `${totalRunbooks - scoredCount} not scored yet`
              : undefined
          }
        />
        <StatCard
          variant="compact"
          label="Avg hygiene"
          value={
            <span className="flex items-end justify-between gap-1">
              {avgHygiene === null ? "—" : avgHygiene.toFixed(2)}
              {/* Four tiles to a row from sm on: the dial grows with the tile. */}
              <HygieneGauge
                value={avgHygiene}
                className="-mt-5 h-8 sm:h-6 md:h-8 xl:h-12 print:!h-8"
              />
            </span>
          }
          hint={totalRunbooks === 0 ? "of 5" : `of 5 · ${scoredCount} of ${totalRunbooks} scored`}
          tone={avgHygiene === null ? "default" : hygieneTone(avgHygiene)}
        />
        <StatCard
          variant="compact"
          art={FRESH_ART[2]}
          label="Stale (freshness <3)"
          value={staleCount}
          hint={staleHint || undefined}
          tone={staleCount > 0 ? "warning" : "default"}
        />
        <StatCard
          variant="compact"
          art={BELL_IN_WEB}
          label="Untested"
          value={untestedCount}
          hint={testedUnanswered > 0 ? `${testedUnanswered} not answered` : undefined}
          tone={untestedCount > 0 ? "danger" : "default"}
        />
      </KpiGrid>

      <SectionCard title="Add a runbook" icon={Plus} titleSize="lg" className="mb-6">
        {/* Disabled until hydration: text typed earlier would be lost. */}
        <ReadyFieldset>
          <div ref={formRef} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Label htmlFor="rb-name" className="text-xs text-sub">
                Name
              </Label>
              <Input
                id="rb-name"
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addRunbook();
                }}
                placeholder="e.g. Checkout 5xx triage"
                className="bg-surface border-border"
                aria-invalid={needs.missing.name ? true : undefined}
                aria-describedby={needs.missing.name ? "rb-name-error" : undefined}
              />
              {needs.missing.name && (
                <p id="rb-name-error" role="alert" className="mt-1.5 text-xs text-danger">
                  {needs.missing.name}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="rb-owner" className="text-xs text-sub">
                Owner
              </Label>
              <Input
                id="rb-owner"
                value={draft.owner}
                onChange={(e) => setDraft((d) => ({ ...d, owner: e.target.value }))}
                placeholder="optional"
                className="bg-surface border-border"
              />
            </div>
            <div className="sm:col-span-3">
              <Label htmlFor="rb-desc" className="text-xs text-sub">
                Description (optional)
              </Label>
              <Textarea
                id="rb-desc"
                value={draft.description}
                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                placeholder="Notes about scope, owners, last drill…"
                rows={2}
                className="bg-surface border-border resize-none text-xs"
              />
            </div>
            <div className="sm:col-span-3">
              <Button
                onClick={addRunbook}
                className="gap-2 bg-accent text-bg hover:bg-accent/90 w-full sm:w-auto"
              >
                <Plus className="w-4 h-4" aria-hidden="true" /> Add runbook
              </Button>
            </div>
          </div>
        </ReadyFieldset>
      </SectionCard>

      {state.runbooks.length === 0 ? (
        <EmptyState picture={AMR_OPEN_BOOK} icon={BookOpen}>
          No runbooks yet. Add one above to start scoring hygiene.
        </EmptyState>
      ) : (
        <SectionCard title="Runbooks" icon={BookOpen} titleSize="lg" className="mb-6">
          {/* relative keeps the hidden Actions label in the scroll area, not widening a phone's page. */}
          <div className="relative overflow-x-auto -mx-4 px-4">
            {/* On paper it opens out: closer, or it runs past its card. */}
            <table className="w-full text-xs min-w-full md:min-w-[760px] print:!min-w-0 print:[&_:is(td,th)]:pr-1.5">
              <thead>
                <tr className="text-left text-sub border-b border-border">
                  <th className="py-2 pr-3" aria-sort={ariaSort("name")}>
                    <button
                      type="button"
                      onClick={() => toggleSort("name")}
                      className="flex items-center gap-1 hover:text-text"
                      aria-label={`Sort by name (${sortKey === "name" ? sortDir : "asc"})`}
                    >
                      Name{" "}
                      {sortKey === "name" ? (
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      ) : (
                        <ArrowDownAZ className="w-3 h-3 opacity-40" aria-hidden="true" />
                      )}
                    </button>
                  </th>
                  <th className="py-2 pr-3">Owner</th>
                  <th className="py-2 pr-3" aria-sort={ariaSort("freshness")}>
                    <button
                      type="button"
                      onClick={() => toggleSort("freshness")}
                      className="flex items-center gap-1 hover:text-text"
                      aria-label={`Sort by freshness (${sortKey === "freshness" ? sortDir : "asc"})`}
                    >
                      Freshness{" "}
                      <ArrowUpDown
                        className={`w-3 h-3 ${sortKey === "freshness" ? "" : "opacity-40"}`}
                        aria-hidden="true"
                      />
                    </button>
                  </th>
                  <th className="py-2 pr-3">Completeness</th>
                  <th className="py-2 pr-3">Tested</th>
                  <th className="py-2 pr-3">Last reviewed</th>
                  <th className="py-2 pr-3" aria-sort={ariaSort("hygiene")}>
                    <button
                      type="button"
                      onClick={() => toggleSort("hygiene")}
                      className="flex items-center gap-1 hover:text-text"
                      aria-label={`Sort by hygiene (${sortKey === "hygiene" ? sortDir : "asc"})`}
                    >
                      Hygiene{" "}
                      <ArrowUpDown
                        className={`w-3 h-3 ${sortKey === "hygiene" ? "" : "opacity-40"}`}
                        aria-hidden="true"
                      />
                    </button>
                  </th>
                  <th className="py-2 pr-3 w-10 print:hidden">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sorted.map(({ runbook: r, hygiene }) => (
                  <RunbookRow
                    key={r.id}
                    runbook={r}
                    hygiene={hygiene}
                    onUpdate={(patch) => updateRunbook(r.id, patch)}
                    onRemove={() => removeRunbook(r.id)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {state.runbooks.length > 0 && (
        <SectionCard title="Per-runbook detail" titleSize="lg">
          <ScoreKey />
          <div className="space-y-3">
            {sorted.map(({ runbook: r, hygiene }) => (
              <RunbookEditor
                key={`editor-${r.id}`}
                runbook={r}
                hygiene={hygiene}
                onUpdate={(patch) => updateRunbook(r.id, patch)}
              />
            ))}
          </div>
        </SectionCard>
      )}
    </ToolPageWrapper>
  );
}

function RunbookRow({
  runbook,
  hygiene,
  onUpdate,
  onRemove,
}: {
  runbook: Runbook;
  hygiene: number | null;
  onUpdate: (patch: Partial<Runbook>) => void;
  onRemove: () => void;
}) {
  const tone = hygiene === null ? "default" : hygieneTone(hygiene);
  const badgeClass =
    hygiene === null
      ? "text-sub border-border"
      : tone === "danger"
        ? "bg-danger/15 text-danger border-danger/40"
        : tone === "warning"
          ? "bg-warning/10 text-warning border-warning/30"
          : tone === "success"
            ? "bg-success/10 text-success border-success/30"
            : "bg-accent/10 text-accent border-accent/30";

  return (
    <tr className="border-b border-border">
      <td className="min-w-40 py-2 pr-3 text-text [overflow-wrap:anywhere] print:min-w-24">
        {runbook.name}
      </td>
      <td className="min-w-28 py-2 pr-3 text-sub [overflow-wrap:anywhere] print:min-w-16">
        {runbook.owner ?? "—"}
      </td>
      <td className="py-2 pr-3 font-data">
        <span className="flex items-center gap-2">
          {runbook.freshness ?? "—"}
          {/* Amber where the Stale tile counts it. */}
          <ScoreTrack
            value={runbook.freshness}
            fill={(runbook.freshness ?? 5) < 3 ? "bg-warning" : "bg-accent"}
          />
        </span>
      </td>
      <td className="py-2 pr-3 font-data">
        <span className="flex items-center gap-2">
          {runbook.completeness ?? "—"}
          <ScoreTrack value={runbook.completeness} fill="bg-accent" />
        </span>
      </td>
      <td className="min-w-28 py-2 pr-3 print:min-w-24">
        {/* Yes / No, with neither picked until it's answered. */}
        <ToggleGroup
          label={`Tested recently for ${runbook.name}`}
          size="sm"
          options={TESTED_OPTIONS}
          value={testedValue(runbook)}
          onValueChange={(v) => onUpdate({ testedRecently: v === "yes" })}
        />
      </td>
      <td className="whitespace-nowrap py-2 pr-3 text-sub">
        {runbook.lastReviewedAt ? (
          <span className="font-data">{runbook.lastReviewedAt}</span>
        ) : (
          "No review date"
        )}
      </td>
      <td className="py-2 pr-3">
        <Badge variant="outline" className={`${badgeClass} whitespace-nowrap font-data`}>
          {hygiene === null ? "Not scored" : hygiene.toFixed(2)}
        </Badge>
      </td>
      <td className="py-2 pr-3 text-right print:hidden">
        <Button
          variant="ghost"
          size="sm"
          data-remove-row
          onClick={(e) =>
            removeFocusedRow(e.currentTarget, onRemove, () => document.getElementById("rb-name"))
          }
          aria-label={`Remove ${runbook.name}`}
          className="h-7 w-7 p-0 text-sub hover:text-danger min-touch-coarse"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
        </Button>
      </td>
    </tr>
  );
}

function RunbookEditor({
  runbook,
  hygiene,
  onUpdate,
}: {
  runbook: Runbook;
  hygiene: number | null;
  onUpdate: (patch: Partial<Runbook>) => void;
}) {
  const uid = useId();
  const testedRef = useRef<HTMLDivElement>(null);
  const answered = [
    runbook.freshness !== undefined,
    runbook.completeness !== undefined,
    runbook.testedRecently !== undefined,
  ].filter(Boolean).length;
  const [descriptionDraft, setDescriptionDraft] = useTypedDraft(runbook.description ?? "");
  const today = useToday();
  const reviewAgeDays = daysSince(runbook.lastReviewedAt, today);
  const setDaysAgo = daysSince(runbook.freshnessSetAt, today);

  return (
    <div className="rounded-md border border-border bg-bg p-3">
      <div className="flex flex-wrap items-center justify-between mb-3 gap-x-3 gap-y-1">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-text">{runbook.name}</div>
          {runbook.owner && <div className="text-xs text-sub">{runbook.owner}</div>}
        </div>
        <div className="flex items-center gap-2">
          <HygieneGauge value={hygiene} className="h-9" />
          <Badge
            variant="outline"
            className={`font-data ${
              hygiene === null
                ? "text-sub border-border"
                : hygiene >= 4
                  ? "bg-success/10 text-success border-success/30"
                  : hygiene >= 3
                    ? "bg-accent/10 text-accent border-accent/30"
                    : hygiene >= 2
                      ? "bg-warning/10 text-warning border-warning/30"
                      : "bg-danger/15 text-danger border-danger/40"
            }`}
          >
            {hygiene === null
              ? `Hygiene not scored (${answered} of 3 answered)`
              : `Hygiene ${hygiene.toFixed(2)}`}
          </Badge>
        </div>
      </div>
      <div className="@container">
        <div className="grid grid-cols-1 @xl:grid-cols-2 gap-4">
          <div className="space-y-3">
            {/* Each answer is unpicked until given; nothing is pre-scored, and
              Clear takes an answer back to not scored. */}
            <ScalePicker
              label="Freshness"
              art={freshArt(runbook.freshness)}
              groupLabel={`Freshness for ${runbook.name}`}
              steps={SCORE_STEPS}
              value={runbook.freshness ?? null}
              onValueChange={(v) => onUpdate({ freshness: clampScore(v), freshnessSetAt: today })}
              onClear={() => onUpdate({ freshness: undefined, freshnessSetAt: undefined })}
              clearLabel={`Clear Freshness for ${runbook.name}`}
              size="sm"
              hint={
                setDaysAgo !== null
                  ? `Set by hand ${agoText(setDaysAgo)}, and it ages from that day. A new Last reviewed date replaces it.`
                  : reviewAgeDays === null
                    ? "Set Last reviewed to get a suggested freshness."
                    : `Suggested ${freshnessAfter(reviewAgeDays)} from Last reviewed ${agoText(
                        reviewAgeDays
                      )}. Pick another level to override.`
              }
            />
            <ScalePicker
              label="Completeness"
              art={completeArt(runbook.completeness)}
              groupLabel={`Completeness for ${runbook.name}`}
              steps={SCORE_STEPS}
              value={runbook.completeness ?? null}
              onValueChange={(v) => onUpdate({ completeness: clampScore(v) })}
              onClear={() => onUpdate({ completeness: undefined })}
              clearLabel={`Clear Completeness for ${runbook.name}`}
              size="sm"
            />
            <div ref={testedRef} className="flex flex-wrap items-center gap-2">
              {/* The radio group carries the same name; this is the visible label. */}
              <span className="flex items-center gap-2 text-sm text-text" aria-hidden="true">
                <InkArt
                  drawing={testedArt(runbook.testedRecently)}
                  still
                  rich
                  className="h-9 w-9"
                />
                Tested recently
              </span>
              <ToggleGroup
                label={`Tested recently for ${runbook.name}`}
                size="sm"
                options={TESTED_OPTIONS}
                value={testedValue(runbook)}
                onValueChange={(v) => onUpdate({ testedRecently: v === "yes" })}
              />
              {runbook.testedRecently !== undefined && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({ testedRecently: undefined });
                    focusFirstOption(testedRef.current);
                  }}
                  aria-label={`Clear Tested recently for ${runbook.name}`}
                  className={CLEAR_BUTTON_CLASS}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
          <div className="space-y-3">
            <div>
              {/* The box carries the same name; this is the visible label. */}
              <span className="block text-xs text-sub" aria-hidden="true">
                Last reviewed
              </span>
              <DayInput
                label="Last reviewed"
                value={runbook.lastReviewedAt ?? ""}
                max={today}
                validate={(day) => reviewDayError(day, today)}
                onCommit={(day) => {
                  // A new review date takes over from a level set by hand;
                  // picking one still overrides afterwards. Without a date the
                  // freshness stays what it is today, not what it once was.
                  const days = daysSince(day, today);
                  onUpdate(
                    days === null
                      ? { lastReviewedAt: undefined, freshness: runbook.freshness }
                      : {
                          lastReviewedAt: day,
                          freshness: freshnessAfter(days),
                          freshnessSetAt: undefined,
                        }
                  );
                }}
                inputClassName="bg-surface border-border font-data"
              />
            </div>
            <div>
              <Label htmlFor={`${uid}-description`} className="text-xs text-sub">
                Description (optional)
              </Label>
              <Textarea
                id={`${uid}-description`}
                value={descriptionDraft}
                onChange={(e) => setDescriptionDraft(e.target.value)}
                onBlur={() => {
                  const next = descriptionDraft.trim();
                  if (next !== (runbook.description ?? "")) {
                    onUpdate({ description: next || undefined });
                  }
                }}
                placeholder="Notes about scope, owners, last drill…"
                rows={3}
                className="bg-surface border-border resize-none text-xs"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
