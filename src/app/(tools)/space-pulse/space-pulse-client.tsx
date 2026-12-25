"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ActionRow } from "@/components/shared/action-row";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { StatCard } from "@/components/shared/stat-card";
import { SectionCard } from "@/components/shared/section-card";
import { ChartCard } from "@/components/shared/chart-card";
import { part } from "@/components/shared/page-part";
import { QuarterPicker } from "@/components/shared/quarter-picker";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { Plus, Trash2, ArrowUp, ArrowDown, Minus } from "lucide-react";
import { generateSpacePrompts } from "@/lib/ai-prompts/space-pulse";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { SPACE_ACTIONS } from "@/lib/history/event-actions";
import { useShallow } from "zustand/react/shallow";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Workspace, SpaceScore } from "@/lib/stores/workspace-types";
import { focusBeside } from "@/lib/utils/focus-soon";
import { undoNote } from "@/lib/utils/undo-note";
import { undoable } from "@/lib/utils/undoable";
import {
  canonicalQuarter,
  isDatedPulse,
  pulseTimeline,
  pulsesForQuarter,
  quarterError,
  withPulseBack,
  withSpaceScore,
} from "@/lib/space-pulse/score";
import { ReplacePulseDialog, type PendingReplace } from "./replace-pulse-dialog";

// Recharts loads with the chart, not the page; ChartCard's fixed-height box
// reserves the space while it does.
const SpaceRadarChart = dynamic(
  part(() => import("./charts").then((m) => m.SpaceRadarChart)),
  {
    ssr: false,
  }
);

type SpaceDimensionKey =
  | "satisfaction"
  | "performance"
  | "activity"
  | "communication"
  | "efficiency";

interface SpaceState {
  scores: SpaceScore[];
}

const DEFAULT_STATE: SpaceState = { scores: [] };

const SP_ID = "spacePulse:current"; // MUST match SP_ID in space-pulse.ts.

// Synced workspace singleton (was isolated usePersisted/localStorage), so MCP
// score writes round-trip into the UI. Drop-in [state, setState].
function useSpacePulse(): [SpaceState, (u: SpaceState | ((p: SpaceState) => SpaceState)) => void] {
  const doc = useWorkspaceStore(
    useShallow((s) => (s.spacePulses ?? []).find((d) => d.id === SP_ID))
  );
  const upsert = useWorkspaceStore((s) => s.upsertSpacePulse);
  const state: SpaceState = doc ? { scores: doc.scores } : DEFAULT_STATE;
  const setState = (u: SpaceState | ((p: SpaceState) => SpaceState)) => {
    const cur = (useWorkspaceStore.getState().spacePulses ?? []).find((d) => d.id === SP_ID);
    const curState: SpaceState = cur ? { scores: cur.scores } : DEFAULT_STATE;
    const next = typeof u === "function" ? u(curState) : u;
    upsert({ id: SP_ID, scores: next.scores });
  };
  return [state, setState];
}

const DIMENSIONS: { key: SpaceDimensionKey; label: string }[] = [
  { key: "satisfaction", label: "Satisfaction" },
  { key: "performance", label: "Performance" },
  { key: "activity", label: "Activity" },
  { key: "communication", label: "Communication" },
  { key: "efficiency", label: "Efficiency" },
];

/** How many years back the quarter picker reaches (as the DORA Scorecard's does). */
const YEARS_BACK = 6;

function defaultQuarter(): string {
  const d = new Date();
  const q = Math.floor(d.getMonth() / 3) + 1;
  return `${d.getFullYear()}-Q${q}`;
}

interface DraftState {
  quarter: string;
  satisfaction: number;
  performance: number;
  activity: number;
  communication: number;
  efficiency: number;
  description: string;
}

function makeDraft(): DraftState {
  return {
    quarter: defaultQuarter(),
    satisfaction: 3,
    performance: 3,
    activity: 3,
    communication: 3,
    efficiency: 3,
    description: "",
  };
}

export function SpacePulseClient() {
  const [state, setState] = useSpacePulse();
  const [draft, setDraft] = useState<DraftState>(makeDraft);
  // Why the last Add pulse was refused; cleared when the quarter changes.
  const [quarterProblem, setQuarterProblem] = useState<string | null>(null);
  // A pulse for a quarter that already has one, waiting for Replace pulse.
  const [pending, setPending] = useState<PendingReplace | null>(null);
  const { log } = useHistoryLogger("space-pulse");
  const addRef = useRef<HTMLButtonElement>(null);

  const addScore = () => {
    // BUG-T8-space-pulse-2: canonicalize to upper-case "YYYY-QN" on
    // commit so "2026-q1" and "2026-Q1" dedupe against each other.
    // The prior dedup compared raw strings and silently created two
    // entries for the same quarter. The quarter rule and the one-pulse-
    // per-quarter rule live in lib/space-pulse/score, which the agent's
    // add_score uses too.
    const quarter = canonicalQuarter(draft.quarter);
    // Only YYYY-Q1..Q4 from 1900 to 2200 is saved (audit E10/T054):
    // "2026-Q5" used to be kept with a warning toast and, sorting after
    // 2026-Q4, became the latest pulse. The picker offers only real
    // quarters; this is its backstop.
    const problem = quarterError(quarter);
    if (problem) {
      setQuarterProblem(problem);
      return;
    }
    const score: SpaceScore = {
      id: crypto.randomUUID(),
      quarter,
      satisfaction: draft.satisfaction,
      performance: draft.performance,
      activity: draft.activity,
      communication: draft.communication,
      efficiency: draft.efficiency,
      description: draft.description.trim() || undefined,
    };
    // A quarter that already has a pulse asks first, showing the logged and
    // the new values (audit E10/T054: the replacement used to commit at
    // once, with a toast after the fact).
    const logged = pulsesForQuarter(state.scores, quarter);
    if (logged.length > 0) {
      setPending({ score, logged });
      return;
    }
    saveScore(score);
  };

  const saveScore = (score: SpaceScore) => {
    // De-dup: replace an existing entry for the same quarter so users don't
    // end up with two pulses for 2026-Q1 (the radar would silently show the
    // last-added one and the trend chip would compare against itself).
    // A quarter an older write left with two pulses gets the new one only.
    setState((s) => ({ scores: withSpaceScore(s.scores, score).scores }));
    log(SPACE_ACTIONS.SCORE_LOGGED, {
      scoreId: score.id,
      quarter: score.quarter,
      satisfaction: score.satisfaction,
      performance: score.performance,
      activity: score.activity,
      communication: score.communication,
      efficiency: score.efficiency,
      description: score.description,
    });
    setDraft(makeDraft());
    setQuarterProblem(null);
  };

  const removeScore = (id: string) => {
    const score = state.scores.find((s) => s.id === id);
    if (!score) return;
    let was: SpaceScore[] = [];
    let left: SpaceScore[] = [];
    undoable({
      label: `Deleted the pulse for ${score.quarter}`,
      apply: () =>
        setState((s) => {
          was = s.scores;
          left = s.scores.filter((x) => x.id !== id);
          return { scores: left };
        }),
      revert: () =>
        setState((s) => {
          const scores = withPulseBack(s.scores, was, left, score);
          if (!scores) undoNote(`Kept the pulse logged for ${score.quarter} since.`);
          return scores ? { scores } : s;
        }),
    });
    log(SPACE_ACTIONS.SCORE_REMOVED, {
      scoreId: id,
      quarter: score.quarter,
      description: score.description,
    });
  };

  // Latest and prior come from the pulses whose quarter is YYYY-Qn (audit
  // E10/T054): an older write's "2026-Q5" sorted after 2026-Q4 as text and
  // drove the cards and the radar. Such a pulse stays in the table, flagged,
  // and in the exports.
  const { dated, undated } = useMemo(() => pulseTimeline(state.scores), [state.scores]);
  const latest = dated[dated.length - 1];
  const prior = dated.length >= 2 ? dated[dated.length - 2] : undefined;
  // Quarters already holding a pulse, tagged "logged" in the picker.
  const logged = useMemo(() => new Set(dated.map((s) => canonicalQuarter(s.quarter))), [dated]);

  const radarData = useMemo(() => {
    if (!latest) {
      return DIMENSIONS.map((d) => ({ subject: d.label, value: 0, fullMark: 5 }));
    }
    return DIMENSIONS.map((d) => ({
      subject: d.label,
      value: latest[d.key],
      fullMark: 5,
    }));
  }, [latest]);

  const workspace = useWorkspaceStore(
    useShallow(
      (s): Workspace => ({
        teamMembers: s.teamMembers,
        sprints: s.sprints,
        stories: s.stories,
        impediments: s.impediments,
        risks: s.risks,
        okrs: s.okrs,
        decisions: s.decisions,
        techDebt: s.techDebt,
        maturityLevel: s.maturityLevel,
        teamName: s.teamName,
      })
    )
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "SPACE Pulse",
      prompts: generateSpacePrompts({ scores: dated }, workspace),
    }),
    [dated, workspace]
  );

  return (
    <ToolPageWrapper
      toolId="space-pulse"
      title="SPACE Pulse"
      description="Self-rate the team across the SPACE framework — satisfaction, performance, activity, communication, efficiency — to surface investment areas."
      category="Engineering Excellence"
    >
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="space-pulse"
          csvData={{
            headers: [
              "Quarter",
              "Satisfaction",
              "Performance",
              "Activity",
              "Communication",
              "Efficiency",
              "Description",
            ],
            rows: [...dated, ...undated].map((s) => [
              s.quarter,
              s.satisfaction,
              s.performance,
              s.activity,
              s.communication,
              s.efficiency,
              s.description ?? "",
            ]),
          }}
          jsonData={state}
        />
      </ActionRow>

      {latest ? (
        <KpiGrid cols={5} gap="md">
          {DIMENSIONS.map((d) => (
            <DimensionStat
              key={d.key}
              label={d.label}
              current={latest[d.key]}
              prior={prior?.[d.key]}
            />
          ))}
        </KpiGrid>
      ) : (
        <KpiGrid cols={5} gap="md">
          {DIMENSIONS.map((d) => (
            <StatCard key={d.key} variant="compact" label={d.label} value="—" hint="No data" />
          ))}
        </KpiGrid>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <SectionCard title="Log a quarterly pulse" icon={Plus} titleSize="lg" gateUntilHydrated>
          <div className="space-y-4">
            <QuarterPicker
              label="Quarter"
              format="dash"
              value={draft.quarter}
              onChange={(quarter) => {
                setDraft((d) => ({ ...d, quarter }));
                setQuarterProblem(null);
              }}
              yearsBack={YEARS_BACK}
              also={Array.from(logged)}
              marked={logged}
              markLabel="logged"
              error={quarterProblem}
              required
            />
            {DIMENSIONS.map((dim) => (
              <div key={dim.key} className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-text">{dim.label}</span>
                  <span className="text-xs font-data text-accent">{draft[dim.key]} / 5</span>
                </div>
                <Slider
                  min={1}
                  max={5}
                  step={1}
                  value={[draft[dim.key]]}
                  onValueChange={([v]) => setDraft((d) => ({ ...d, [dim.key]: v }))}
                  aria-label={dim.label}
                  thumbProps={{ "aria-valuetext": `${draft[dim.key]} of 5` }}
                  className="w-full"
                />
              </div>
            ))}
            <div>
              <Label htmlFor="space-desc" className="text-xs text-sub">
                Description (optional)
              </Label>
              <Textarea
                id="space-desc"
                value={draft.description}
                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                placeholder="Context about the survey period..."
                rows={3}
                className="bg-surface border-border resize-none text-xs"
              />
            </div>
            <Button
              ref={addRef}
              onClick={addScore}
              className="gap-2 bg-accent text-bg hover:bg-accent/90 w-full"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add pulse
            </Button>
          </div>
        </SectionCard>

        <ChartCard title={latest ? `Radar — ${latest.quarter}` : "Radar"} height={360}>
          <SpaceRadarChart data={radarData} />
        </ChartCard>
      </div>

      {state.scores.length > 0 && (
        <SectionCard title="Pulses" titleSize="lg" className="mt-6">
          {undated.length > 0 && (
            <p className="mb-3 text-xs text-sub">
              {undated.length === 1
                ? "1 pulse has a quarter that isn't YYYY-Q1 to Q4 with a year from 1900 to 2200, so the cards and the radar leave it out. Remove it and log the pulse again under its quarter."
                : `${undated.length} pulses have a quarter that isn't YYYY-Q1 to Q4 with a year from 1900 to 2200, so the cards and the radar leave them out. Remove them and log each pulse again under its quarter.`}
            </p>
          )}
          <div className="table-wrap-responsive -mx-4 px-4">
            <table className="w-full text-xs min-w-full md:min-w-[640px]">
              <thead>
                <tr className="text-left text-sub border-b border-border">
                  <th className="py-2 pr-3">Quarter</th>
                  {DIMENSIONS.map((d) => (
                    <th key={d.key} className="py-2 pr-3">
                      {d.label.slice(0, 4)}
                    </th>
                  ))}
                  <th className="py-2 pr-3">Description</th>
                  <th className="py-2 pr-3 w-10"></th>
                </tr>
              </thead>
              <tbody>
                {/* The flagged pulses first, then the newest quarter first. */}
                {[...undated, ...[...dated].reverse()].map((s) => (
                  <tr key={s.id} className="border-b border-border">
                    <td className="py-2 pr-3 font-data text-text whitespace-nowrap">
                      {s.quarter}
                      {!isDatedPulse(s) && (
                        <span className="block whitespace-normal font-sans text-xs text-warning">
                          Not a quarter: not charted
                        </span>
                      )}
                    </td>
                    {DIMENSIONS.map((d) => (
                      <td key={d.key} className="py-2 pr-3 font-data">
                        {s[d.key]}
                      </td>
                    ))}
                    <td className="py-2 pr-3 text-sub max-w-[26rem]">
                      <span className="block min-w-[10rem] whitespace-pre-wrap [overflow-wrap:anywhere]">
                        {s.description ?? "—"}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => {
                          focusBeside(e.currentTarget.closest("tr"), () => addRef.current);
                          removeScore(s.id);
                        }}
                        aria-label={`Remove pulse for ${s.quarter}`}
                        className="h-7 w-7 p-0 text-sub hover:text-danger"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      <ReplacePulseDialog
        pending={pending}
        dimensions={DIMENSIONS}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending) saveScore(pending.score);
          setPending(null);
        }}
      />
    </ToolPageWrapper>
  );
}

/**
 * Per-dimension stat card with a trend arrow vs the prior pulse.
 *
 * Tone is set by absolute value (3+ neutral, 4+ success, ≤2 danger). The
 * trend chip uses an icon plus a colour so it's redundantly encoded for
 * users who don't perceive colour cues.
 */
function DimensionStat({
  label,
  current,
  prior,
}: {
  label: string;
  current: number;
  prior?: number;
}) {
  const delta = prior === undefined ? undefined : current - prior;
  const ArrowIcon = delta === undefined || delta === 0 ? Minus : delta > 0 ? ArrowUp : ArrowDown;
  const trendColor =
    delta === undefined || delta === 0 ? "text-sub" : delta > 0 ? "text-success" : "text-danger";
  const tone: "default" | "success" | "danger" =
    current >= 4 ? "success" : current <= 2 ? "danger" : "default";

  return (
    <StatCard
      variant="compact"
      label={label}
      value={
        <span className="inline-flex items-center gap-1.5">
          <span>{current}</span>
          <ArrowIcon className={`w-3.5 h-3.5 ${trendColor}`} aria-hidden="true" />
        </span>
      }
      tone={tone}
      hint={
        delta === undefined
          ? "First pulse"
          : delta === 0
            ? "No change"
            : `${delta > 0 ? "+" : ""}${delta} vs prior`
      }
    />
  );
}
