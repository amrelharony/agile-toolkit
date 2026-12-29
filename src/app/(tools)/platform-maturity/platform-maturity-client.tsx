"use client";

import { useMemo, useState } from "react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { undoable } from "@/lib/utils/undoable";
import { ActionRow } from "@/components/shared/action-row";
import { SectionCard } from "@/components/shared/section-card";
import { AmrBeside, AmrStill } from "@/components/shared/amr-still";
import { CalloutAlert } from "@/components/shared/callout-alert";
import { Ruler } from "@/components/ink/ruler";
import { Button } from "@/components/ui/button";
import { BlurInput } from "@/components/shared/blur-fields";
import { Label } from "@/components/ui/label";
import { ScalePicker } from "@/components/shared/scale-picker";
import { Layers, ChevronRight, Save, RotateCcw } from "lucide-react";
import { generatePlatformMaturityPrompts } from "@/lib/ai-prompts/platform-maturity";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { PLATFORM_MATURITY_ACTIONS } from "@/lib/history/event-actions";
import { DIMENSION_ART } from "@/lib/ink/drawings/options/platform-maturity";
import { AMR_BURNUP } from "@/lib/mascot/pictures/burnup";
import { AMR_SURVEY } from "@/lib/mascot/pictures/survey";
import { useShallow } from "zustand/react/shallow";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Workspace } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { LevelSteps } from "../maturity/level-steps";
import { LevelWebCard } from "../maturity/level-web";
import { PlatformMaturityRadar } from "./charts";

type DimensionId =
  | "goldenPaths"
  | "internalDevPlatform"
  | "runbookHygiene"
  | "onCallMaturity"
  | "selfServiceProvisioning"
  | "observabilityDefaults"
  | "deploymentAutomation"
  | "cognitiveLoadReduction";

interface DimensionDef {
  id: DimensionId;
  label: string;
  /** Brief next-level criteria, indexed by the level the team would
   *  be "leveling up to" (1-5). e.g. nextLevelCriteria[3] is the
   *  description of what L3 looks like for that dimension. */
  nextLevelCriteria: Record<2 | 3 | 4 | 5, string>;
}

const DIMENSIONS: DimensionDef[] = [
  {
    id: "goldenPaths",
    label: "Golden paths",
    nextLevelCriteria: {
      2: "Document the recommended path for one common task; engineers can find it.",
      3: "≥3 golden paths exist with starter templates; ≥50% of new services use them.",
      4: "Golden paths are treated as products with owners; usage is tracked.",
      5: "Engineers default to golden paths; deviations require justification.",
    },
  },
  {
    id: "internalDevPlatform",
    label: "Internal Developer Platform",
    nextLevelCriteria: {
      2: "Some shared tooling exists ad hoc; teams cobble it together.",
      3: "An IDP MVP serves the most common dev workflows.",
      4: "IDP has a roadmap, owners, and SLAs; ≥75% of teams adopt it.",
      5: "IDP is the obvious default; bypassing it is rare and tracked.",
    },
  },
  {
    id: "runbookHygiene",
    label: "Runbook hygiene",
    nextLevelCriteria: {
      2: "Some services have runbooks; quality varies wildly.",
      3: "Every on-call service has a runbook; reviewed yearly.",
      4: "Runbooks are reviewed quarterly; freshness is tracked.",
      5: "Runbook quality is measured (drill outcomes, time-to-page-resolution).",
    },
  },
  {
    id: "onCallMaturity",
    label: "On-call maturity",
    nextLevelCriteria: {
      2: "Rotation exists; expectations vary by team.",
      3: "Standardized handover; alerts have actionable runbook links.",
      4: "Page volume is tracked; toil is regularly cleaned up.",
      5: "On-call is sustainable: low page volume, high signal, fast resolution.",
    },
  },
  {
    id: "selfServiceProvisioning",
    label: "Self-service provisioning",
    nextLevelCriteria: {
      2: "Provisioning takes hours-days, requires platform team.",
      3: "Common resources can be self-served via templates / IaC.",
      4: "Most resources are self-serve in <1 hour; cost is shown up-front.",
      5: "Self-serve covers >90% of needs; platform team handles only edge cases.",
    },
  },
  {
    id: "observabilityDefaults",
    label: "Observability defaults",
    nextLevelCriteria: {
      2: "Logs/metrics exist but quality varies; tracing is sporadic.",
      3: "Default dashboards + structured logs ship with every service.",
      4: "Distributed tracing is the norm; SLOs are defined for tier-1 services.",
      5: "Observability quality gates exist; missing telemetry blocks deploys.",
    },
  },
  {
    id: "deploymentAutomation",
    label: "Deployment automation",
    nextLevelCriteria: {
      2: "Pipelines exist; some manual steps remain.",
      3: "Push-button deploys for most services; rollbacks are practiced.",
      4: "Trunk-based + progressive delivery (canary, feature flags) common.",
      5: "Deploys are continuous, low-risk, and routinely safe to do mid-day.",
    },
  },
  {
    id: "cognitiveLoadReduction",
    label: "Cognitive load reduction",
    nextLevelCriteria: {
      2: "Onboarding takes weeks; engineers rely on tribal knowledge.",
      3: "Onboarding has a defined path; common tasks are documented.",
      4: "Engineers can ship to production within their first week.",
      5: "Team topologies and platform abstractions are deliberately tuned to reduce load.",
    },
  },
];

/**
 * What a score means for one dimension, shown while scoring. Levels 2-5
 * reuse the roadmap's criteria; level 1 is the starting point below them.
 */
function levelMeaning(d: DimensionDef, level: number): string {
  if (level <= 1) return "Ad hoc or missing; not yet at level 2.";
  return d.nextLevelCriteria[Math.min(5, level) as 2 | 3 | 4 | 5];
}

/**
 * A dimension's level, clamped into 1..5 so a corrupt import can't push the
 * radar or the average out of range, or null when it isn't assessed yet.
 * Not assessed is not level 1 ("ad hoc or missing"): a partial assessment
 * used to read as a struggling team (audit T057).
 */
function levelOf(dimensions: Record<string, number>, id: string): number | null {
  const v = dimensions[id];
  return typeof v === "number" && Number.isFinite(v) ? Math.min(5, Math.max(1, v)) : null;
}

const LEVEL_STEPS = [1, 2, 3, 4, 5] as const;

/** The level the roadmap leads to: a dimension at it gets no step. */
const ROADMAP_LEVEL = 3;

/** The average on the scale of five, with the level the roadmap leads to marked. */
function AverageRuler({ avg }: { avg: number }) {
  return (
    <div className="w-full max-w-64 shrink-0" aria-hidden="true">
      <Ruler
        min={1}
        max={5}
        ticks={4}
        marks={[
          { kind: "flag", at: ROADMAP_LEVEL },
          { kind: "now", at: avg },
        ]}
      />
      <div className="mx-2 grid h-4 grid-cols-4 font-data text-xs text-sub">
        {LEVEL_STEPS.slice(0, 4).map((l) => (
          <span key={l} className="relative -ml-1">
            {l}
            {l === 4 && <span className="absolute -right-1">5</span>}
          </span>
        ))}
      </div>
    </div>
  );
}

interface PlatformAssessment {
  /** Assessed dimensions only (dimension id → level); a missing id is not assessed yet. */
  dimensions: Record<string, number>;
  /** Per-dimension free-text notes — described in the spec. */
  notes: Record<string, string>;
}

/** A new or reset assessment: nothing scored yet. */
const DEFAULT_STATE: PlatformAssessment = {
  dimensions: {},
  notes: {},
};

const PM_ID = "platformMaturity:current"; // MUST match PM_ID in platform-maturity.ts.

// Synced workspace singleton (was isolated usePersisted/localStorage), so MCP
// dimension writes round-trip into the UI. Drop-in [state, setState].
function usePlatformMaturity(): [
  PlatformAssessment,
  (u: PlatformAssessment | ((p: PlatformAssessment) => PlatformAssessment)) => void,
] {
  const doc = useWorkspaceStore(
    useShallow((s) => (s.platformMaturities ?? []).find((d) => d.id === PM_ID))
  );
  const upsert = useWorkspaceStore((s) => s.upsertPlatformMaturity);
  const toAssessment = (d: typeof doc): PlatformAssessment =>
    d ? { dimensions: d.dimensions, notes: d.notes } : DEFAULT_STATE;
  const state = toAssessment(doc);
  const setState = (u: PlatformAssessment | ((p: PlatformAssessment) => PlatformAssessment)) => {
    const cur = (useWorkspaceStore.getState().platformMaturities ?? []).find((d) => d.id === PM_ID);
    const next = typeof u === "function" ? u(toAssessment(cur)) : u;
    upsert({ id: PM_ID, dimensions: next.dimensions, notes: next.notes });
  };
  return [state, setState];
}

export function PlatformMaturityClient() {
  const [state, setState] = usePlatformMaturity();
  const { log } = useHistoryLogger("platform-maturity");

  /** Set a dimension's level, or null to take it back to not assessed. */
  const setScore = (id: DimensionId, score: number | null) => {
    setState((s) => {
      const dimensions = { ...s.dimensions };
      if (score === null) delete dimensions[id];
      else dimensions[id] = score;
      return { ...s, dimensions };
    });
    log(PLATFORM_MATURITY_ACTIONS.RATING_CHANGED, {
      dimension: id,
      score,
    });
  };

  const setNote = (id: DimensionId, note: string) => {
    setState((s) => ({
      ...s,
      notes: { ...s.notes, [id]: note },
    }));
  };

  // Use the same clamp as the radar / KPI so the snapshot matches what's
  // shown on screen (corrupt imports can't poison the avg). The average
  // counts assessed dimensions only, and says how many that is.
  const assessedLevels = useMemo(
    () =>
      DIMENSIONS.map((d) => levelOf(state.dimensions, d.id)).filter((v): v is number => v !== null),
    [state.dimensions]
  );
  const assessedCount = assessedLevels.length;
  const unassessedCount = DIMENSIONS.length - assessedCount;
  const avg =
    assessedCount === 0 ? null : assessedLevels.reduce((a, v) => a + v, 0) / assessedCount;

  const saveAssessment = () => {
    log(
      PLATFORM_MATURITY_ACTIONS.ASSESSMENT_SAVED,
      {
        avg,
        assessed: assessedCount,
        dimensions: { ...state.dimensions },
        notes: { ...state.notes },
      },
      { milestone: true }
    );
  };

  // Reset wiped every score and note with one click; it now asks first
  // (ConfirmDialog below) and offers Undo.
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const noteCount = DIMENSIONS.filter((d) => state.notes[d.id]?.trim()).length;
  const resetAssessment = () => {
    const prev: PlatformAssessment = {
      dimensions: { ...state.dimensions },
      notes: { ...state.notes },
    };
    undoable({
      label: "Reset the assessment",
      apply: () => {
        setState(DEFAULT_STATE);
        log(PLATFORM_MATURITY_ACTIONS.PLATFORM_RESET, {});
      },
      // Scores and notes entered since the reset stay; the rest come back.
      revert: () =>
        setState((s) => ({
          dimensions: { ...prev.dimensions, ...s.dimensions },
          notes: {
            ...prev.notes,
            ...Object.fromEntries(Object.entries(s.notes).filter(([, note]) => note.trim())),
          },
        })),
    });
  };

  // Clamp persisted scores into [1, 5] at read time so a corrupted import
  // can't push the radar dataKey out-of-domain (would render an empty axis).
  // A dimension not assessed yet has no point and says so in its label.
  const radarData = useMemo(
    () =>
      DIMENSIONS.map((d) => {
        const level = levelOf(state.dimensions, d.id);
        return {
          subject: level === null ? `${d.label} (not assessed)` : d.label,
          value: level,
          fullMark: 5,
        };
      }),
    [state.dimensions]
  );

  // Only assessed dimensions below 3 get a step; unassessed ones are named
  // separately rather than listed as level-1 gaps.
  const roadmap = useMemo(
    () =>
      DIMENSIONS.map((d) => {
        const cur = levelOf(state.dimensions, d.id);
        if (cur === null || cur >= ROADMAP_LEVEL) return null;
        // The "next level" we'd target is cur + 1 (clamped to 5).
        const nextLevel = Math.min(5, cur + 1) as 2 | 3 | 4 | 5;
        return { dim: d, current: cur, nextLevel, criteria: d.nextLevelCriteria[nextLevel] };
      }).filter((x): x is NonNullable<typeof x> => x !== null),
    [state.dimensions]
  );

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
      toolName: "Platform Engineering Maturity",
      prompts: generatePlatformMaturityPrompts(
        {
          dimensions: DIMENSIONS.map((d) => ({
            id: d.id,
            label: d.label,
            score: levelOf(state.dimensions, d.id),
            description: state.notes[d.id]?.trim() || undefined,
          })),
        },
        workspace
      ),
    }),
    [state.dimensions, state.notes, workspace]
  );

  return (
    <ToolPageWrapper
      toolId="platform-maturity"
      title="Platform Engineering Maturity"
      description="Self-assess across 8 platform-engineering dimensions, visualise on a radar, and surface a roadmap for the weakest areas."
      category="Engineering Excellence"
    >
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="platform-maturity"
          csvData={{
            headers: ["Dimension", "Score", "Description"],
            rows: DIMENSIONS.map((d) => [
              d.label,
              levelOf(state.dimensions, d.id) ?? "Not assessed",
              state.notes[d.id] ?? "",
            ]),
          }}
          jsonData={state}
        />
        <Button
          variant="outline"
          size="sm"
          onClick={saveAssessment}
          className="gap-2 border-border hover:border-accent/40 text-sub hover:text-accent"
        >
          <Save className="w-4 h-4" aria-hidden="true" />
          Save snapshot
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setConfirmResetOpen(true)}
          className="gap-2 border-border hover:border-danger/40 text-sub hover:text-danger"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          Reset
        </Button>
      </ActionRow>

      <CalloutAlert tone="info" icon={avg === null ? null : undefined} className="mb-4">
        <div className="@container">
          <div
            className={cn(
              "flex items-center",
              // Without room for both the scale goes under the words; Amr stays beside them.
              avg === null ? "gap-3" : "flex-wrap gap-x-6 gap-y-2 @xl:flex-nowrap"
            )}
          >
            {avg === null && <AmrStill picture={AMR_SURVEY} size="sm" decorative />}
            <div className="min-w-0">
              {avg === null ? (
                <>No dimension assessed yet. Pick a level for each one below.</>
              ) : (
                <>
                  Average maturity: <span className="font-data text-text">{avg.toFixed(2)}</span> /
                  5 across {assessedCount} of {DIMENSIONS.length} dimensions assessed
                  {assessedCount < DIMENSIONS.length ? " (provisional until all are scored)" : ""}.
                </>
              )}{" "}
              Click <strong>Save snapshot</strong> to log this assessment to history.
            </div>
            {avg !== null && <AverageRuler avg={avg} />}
          </div>
        </div>
      </CalloutAlert>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
        <SectionCard title="Dimension scores" icon={Layers} titleSize="lg" gateUntilHydrated>
          <div className="space-y-5">
            {DIMENSIONS.map((d) => {
              const score = levelOf(state.dimensions, d.id);
              return (
                <div key={d.id} className="space-y-2 print:break-inside-avoid">
                  {/* Not assessed until a level is picked; Clear takes it back. */}
                  <ScalePicker
                    label={d.label}
                    art={DIMENSION_ART[d.id]}
                    groupLabel={`${d.label} maturity score`}
                    steps={LEVEL_STEPS.map((v) => ({ value: v, meaning: levelMeaning(d, v) }))}
                    value={score}
                    onValueChange={(v) => setScore(d.id, v)}
                    onClear={() => setScore(d.id, null)}
                    size="sm"
                  />
                  <div className="flex items-center gap-3">
                    <LevelSteps level={score} />
                    <p
                      className="min-w-0 text-xs text-sub leading-relaxed"
                      data-testid={`level-${d.id}`}
                    >
                      {score === null ? (
                        "Not assessed yet."
                      ) : (
                        <>
                          <span className="font-medium text-text">Level {score}:</span>{" "}
                          {levelMeaning(d, score)}
                        </>
                      )}
                    </p>
                  </div>
                  <div>
                    <Label htmlFor={`platform-note-${d.id}`} className="text-xs text-sub sr-only">
                      {d.label} description
                    </Label>
                    {/* BUG-T6-platform-maturity-1: commit-on-blur. */}
                    <BlurInput
                      id={`platform-note-${d.id}`}
                      value={state.notes[d.id] ?? ""}
                      onCommit={(v) => setNote(d.id, v)}
                      placeholder="Brief description / evidence (optional)"
                      className="border-border bg-surface px-2 text-xs placeholder:text-xs"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </SectionCard>

        <LevelWebCard title="Maturity radar">
          <PlatformMaturityRadar data={radarData} aim={ROADMAP_LEVEL} />
        </LevelWebCard>
      </div>

      <SectionCard title="Improvement roadmap" icon={ChevronRight} titleSize="lg" className="mt-6">
        {unassessedCount > 0 && (
          <p className="text-sm text-sub mb-3">
            {unassessedCount} of {DIMENSIONS.length} dimensions not assessed yet. Score them to see
            their next steps.
          </p>
        )}
        {roadmap.length === 0 ? (
          assessedCount === DIMENSIONS.length ? (
            <AmrBeside picture={AMR_BURNUP}>
              <p className="text-sm text-sub">
                All 8 dimensions are at level 3 or above — nice work. Raise the bar by lifting any
                dimension towards level 4 or 5.
              </p>
            </AmrBeside>
          ) : assessedCount > 0 ? (
            <p className="text-sm text-sub">No assessed dimension is below level 3.</p>
          ) : null
        ) : (
          <div className="space-y-3">
            {roadmap.map(({ dim, current, nextLevel, criteria }) => (
              <div key={dim.id} className="rounded-lg border border-border bg-surface p-3">
                <div className="flex items-start gap-3">
                  <LevelSteps
                    level={current}
                    next
                    target={ROADMAP_LEVEL}
                    className="h-12 w-[4.25rem]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-text">
                      {dim.label}{" "}
                      <span className="text-xs text-sub font-normal">
                        (level {current} → {nextLevel})
                      </span>
                    </div>
                    <p className="text-xs text-sub mt-1 leading-relaxed">{criteria}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <ConfirmDialog
        open={confirmResetOpen}
        onOpenChange={setConfirmResetOpen}
        title="Reset the assessment?"
        description={`All ${DIMENSIONS.length} dimensions go back to not assessed${
          noteCount > 0 ? ` and ${noteCount} note${noteCount === 1 ? " is" : "s are"} cleared` : ""
        }. Saved snapshots in history are kept.`}
        confirmLabel="Reset assessment"
        onConfirm={resetAssessment}
      />
    </ToolPageWrapper>
  );
}
