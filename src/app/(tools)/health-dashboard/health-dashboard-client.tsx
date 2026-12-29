"use client";

import { useMemo, useState } from "react";
import Link from "@/components/motion/transition-link";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Clock,
  HeartPulse,
  LayoutDashboard,
  Mic,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import { Gauge, type GaugeBand } from "@/components/ink/gauge";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { ActionRow } from "@/components/shared/action-row";
import { SectionCard } from "@/components/shared/section-card";
import { AmrStill } from "@/components/shared/amr-still";
import { EmptyState } from "@/components/shared/empty-state";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ExampleNotice, LoadExampleButton } from "@/components/tool-frame/example-data";
import { ImportHistoryButton } from "@/components/work-history/import-history-button";
import { generateHealthDashboardPrompts } from "@/lib/ai-prompts/health-dashboard";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { HEALTH_DASHBOARD_ACTIONS } from "@/lib/history/event-actions";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { HealthDashboardConfig } from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { undoable } from "@/lib/utils/undoable";
import { putBack } from "@/lib/utils/put-back";
import { sameStored } from "@/lib/utils/put-back";
import { undoNote } from "@/lib/utils/undo-note";
import { cn } from "@/lib/utils";
import {
  HEALTH_DASHBOARD_ID,
  configFor,
  isDefaultSettings,
  settingsOf,
  type HealthKpiId,
  type HealthSettings,
  type TrafficStatus,
} from "@/lib/health-dashboard/settings";
import {
  OVERALL_CUTS,
  dashboardKpis,
  overallHealth,
  type HealthKpi,
} from "@/lib/health-dashboard/kpis";
import { healthVerdict } from "@/lib/health-dashboard/verdict";
import { AMR_CLEAR_ROAD } from "@/lib/mascot/pictures/clear-road";
import { AMR_TEAM_DASHBOARD } from "@/lib/mascot/pictures/team-dashboard";
import { useToday } from "../health-check/use-today";
import { FullInsightsPanel } from "./components/full-insights-panel";
import { KpiCard } from "./components/kpi-card";
import { KpiLight } from "./components/kpi-indicators";
import { ThresholdsForm } from "./components/thresholds-form";
import { DashboardAdvanced } from "./components/advanced";
import { buildExample, type DashboardExample } from "./example";
import { toMarkdown } from "./markdown";
import { useCrossToolSignals } from "./signals";
import { overallNote, STATUS_LABEL, STATUS_TEXT } from "./status-config";

export const TOOL_ID = "health-dashboard";

const ICON: Record<HealthKpiId, LucideIcon> = {
  predictability: Activity,
  "team-health": HeartPulse,
  "open-impediments": AlertTriangle,
  "critical-impediments": AlertCircle,
  "open-blockers": Mic,
  "cycle-time-p85": Clock,
};

/** Where the overall light changes, as the dial's bands. */
const OVERALL_BANDS: readonly GaugeBand[] = [
  { to: OVERALL_CUTS.amber, color: "var(--danger)" },
  { to: OVERALL_CUTS.green, color: "var(--warning)" },
  { to: 100, color: "var(--success)" },
];

/** Where to start when nothing has data yet. */
const START_HERE = [
  { href: "/sprint", label: "Sprint Cockpit" },
  { href: "/health-check", label: "Health Check" },
  { href: "/impediments", label: "Impediments" },
  { href: "/standup", label: "Standup" },
  { href: "/kanban", label: "Kanban" },
];

/** Writes the team's dashboard settings (the agent's set_thresholds writes the same doc). */
function writeConfig(next: HealthDashboardConfig | null) {
  const { upsertHealthDashboard, removeHealthDashboard } = useWorkspaceStore.getState();
  if (next) upsertHealthDashboard(next);
  else removeHealthDashboard(HEALTH_DASHBOARD_ID);
}

/**
 * Take one save of the settings back (`was` before it, `saved` after). A
 * threshold or a window set again since stays, and a message says so.
 */
function takeBack(was: HealthDashboardConfig | null, saved: HealthDashboardConfig) {
  const now = (useWorkspaceStore.getState().healthDashboards ?? []).find(
    (c) => c.id === HEALTH_DASHBOARD_ID
  );
  if (!now || sameStored(now, saved)) return writeConfig(was);
  const old = was ?? configFor(settingsOf(null), saved.updatedAt ?? "");
  // A KPI's two numbers go back together, so they always fit each other.
  const thresholds = putBack(now.thresholds ?? {}, old.thresholds ?? {}, saved.thresholds ?? {});
  writeConfig({ ...putBack(now, old, saved), thresholds });
  undoNote("Kept what was saved since. The rest is back as it was.");
}

/**
 * Team Dashboard: six KPIs worked out by lib/health-dashboard from the
 * synced workspace (the numbers tool.health_dashboard.get_summary returns),
 * each lit against the team's own thresholds, with a one-sentence verdict,
 * an overall score and a Markdown report. Nothing here reads another tool's
 * device-local store: cycle time comes from the Sprint and Flow boards.
 */
export function HealthDashboardClient() {
  const hydrated = useWorkspaceHydrated();
  const sprints = useWorkspaceStore((s) => s.sprints);
  const stories = useWorkspaceStore((s) => s.stories);
  const kanbanBoards = useWorkspaceStore((s) => s.kanbanBoards);
  const healthChecks = useWorkspaceStore((s) => s.healthChecks);
  const impediments = useWorkspaceStore((s) => s.impediments);
  const standupEntries = useWorkspaceStore((s) => s.standupEntries);
  const asyncUpdates = useWorkspaceStore((s) => s.asyncUpdates);
  const config = useWorkspaceStore((s) =>
    (s.healthDashboards ?? []).find((c) => c.id === HEALTH_DASHBOARD_ID)
  );
  const { log } = useHistoryLogger(TOOL_ID);
  const announce = useAnnounce();
  const signals = useCrossToolSignals();
  // Follows the clock, as Cycle Time does, so both count work finished after midnight.
  const today = useToday();
  // The example lives here only: nothing in it reaches the workspace.
  const [example, setExample] = useState<DashboardExample | null>(null);
  const preview = example !== null;

  const settings = useMemo(() => settingsOf(config), [config]);
  const kpis = useMemo(
    () =>
      dashboardKpis(
        example
          ? { ...example, config, today }
          : {
              sprints,
              stories,
              kanbanBoards,
              healthChecks,
              impediments,
              standupEntries,
              asyncUpdates,
              config,
              today,
            },
        { includeExamples: preview }
      ),
    [
      example,
      preview,
      sprints,
      stories,
      kanbanBoards,
      healthChecks,
      impediments,
      standupEntries,
      asyncUpdates,
      config,
      today,
    ]
  );
  const overall = overallHealth(kpis);
  const note = overallNote(overall);
  const values = Object.fromEntries(kpis.map((k) => [k.id, k.value])) as Record<
    HealthKpiId,
    number | null
  >;
  const verdict = healthVerdict(kpis);
  const lights = kpis.flatMap((k) => k.status ?? []);
  const onTrack = lights.length > 0 && lights.every((s) => s === "green");
  const markdown = toMarkdown({ kpis, overall, verdict, settings, today });
  const anyData = kpis.some((k) => k.hasData);

  /* ── Settings ─────────────────────────────────────────────────────── */

  // The form follows the stored settings itself (an Undo, the agent, another
  // device), so nothing here remounts it and takes the keyboard focus away.

  // What a reset took, for its Undo. Not a ref: a reset made after this one
  // would write over it.
  let before: { was: HealthDashboardConfig | null; saved: HealthDashboardConfig } | null = null;

  const saveSettings = (next: HealthSettings) => {
    const prev = config ?? null;
    const doc = configFor(next, new Date().toISOString());
    undoable({
      label: "Saved the dashboard thresholds",
      apply: () => {
        writeConfig(doc);
        log(HEALTH_DASHBOARD_ACTIONS.THRESHOLDS_UPDATED, {
          thresholds: doc.thresholds ?? {},
          sprintWindow: next.windows.sprintWindow,
          blockerWindowDays: next.windows.blockerWindowDays,
          cycleWindowDays: next.windows.cycleWindowDays,
        });
      },
      revert: () => takeBack(prev, doc),
    });
    announce("Saved the thresholds. The lights now follow them.");
  };

  const resetSettings = () => {
    const defaults = configFor(settingsOf(null), new Date().toISOString());
    before = { was: config ?? null, saved: defaults };
    writeConfig(defaults);
    log(HEALTH_DASHBOARD_ACTIONS.THRESHOLDS_UPDATED, { reset: true });
    announce("Reset the thresholds to the defaults.");
  };

  const undoReset = () => {
    if (before) takeBack(before.was, before.saved);
  };

  const promptConfig = useMemo(
    () => ({
      toolName: "Health Dashboard",
      prompts: generateHealthDashboardPrompts({
        kpis: kpis
          .filter(
            (k): k is HealthKpi & { value: number; status: TrafficStatus } =>
              k.value !== null && k.status !== null
          )
          .map((k) => ({
            // The prompt's Trend column has no "unknown": a KPI without a
            // history says so in its name instead of passing as flat.
            name: k.trend ? k.name : `${k.name} (no trend data)`,
            value: k.value,
            unit: k.unit === "percent" ? "%" : k.unit === "days" ? " days" : "",
            status: k.status,
            trend: k.trend ?? "same",
            sourceName: k.source.label,
            description: k.basis,
          })),
      }),
    }),
    [kpis]
  );

  if (!hydrated) {
    return (
      <ToolPageWrapper
        toolId={TOOL_ID}
        title="Team Dashboard"
        description="Six team KPIs from your sprints, health checks, impediments, standups and boards, against your own thresholds."
        category="Metrics & Dashboards"
        showInsights={false}
      >
        <p
          role="status"
          className="rounded-lg border border-border bg-card px-4 py-10 text-center text-sm text-sub"
        >
          Loading the dashboard…
        </p>
      </ToolPageWrapper>
    );
  }

  return (
    <ToolPageWrapper
      toolId={TOOL_ID}
      title="Team Dashboard"
      description="Six team KPIs from your sprints, health checks, impediments, standups and boards, against your own thresholds."
      category="Metrics & Dashboards"
      showInsights={false}
      // The next step reads the workspace, never the example: it says so while one shows.
      nextStep={{ preview }}
    >
      {preview && (
        <div>
          <ExampleNotice onClear={() => setExample(null)} />
          <p className="-mt-2 mb-4 text-xs text-sub">
            Example: a checkout team two weeks into Sprint 15, read with your thresholds. Nothing in
            it is saved, and your own tools stay as they are.
          </p>
        </div>
      )}

      {!anyData && !preview ? (
        <EmptyState
          picture={AMR_TEAM_DASHBOARD}
          icon={LayoutDashboard}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <ImportHistoryButton toolId="health-dashboard" />
              <LoadExampleButton onLoad={() => setExample(buildExample())} />
            </div>
          }
        >
          <p>
            Nothing to show yet. The dashboard reads your sprints, saved health checks, impediments,
            standups and the Sprint and Flow boards; start with any of them:
          </p>
          <ul className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1">
            {START_HERE.map((s) => (
              <li key={s.href}>
                <Link href={s.href} className="font-medium text-accent hover:underline">
                  {s.label}
                </Link>
              </li>
            ))}
          </ul>
        </EmptyState>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              {onTrack && <AmrStill picture={AMR_CLEAR_ROAD} size="sm" decorative />}
              <p className="min-w-0 flex-1 text-sm font-medium text-text" aria-live="polite">
                {verdict}
              </p>
            </div>
            <ActionRow>
              <AiPromptGenerator config={promptConfig} />
              <ExportButton filename="team-health" markdown={markdown} clipboardText={markdown} />
            </ActionRow>
          </div>

          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {kpis.map((k) => (
              <KpiCard key={k.id} kpi={k} icon={ICON[k.id]} />
            ))}
          </div>

          <SectionCard title="Traffic lights" className="mb-6 border-border bg-surface-deep">
            <ul className="mb-5 flex flex-wrap gap-4" aria-label="Each KPI's light">
              {kpis.map((k) => (
                <li key={k.id} className="flex w-20 flex-col items-center gap-2">
                  <KpiLight
                    status={k.status}
                    emptyLabel={k.hasData ? "Not enough data" : "No data"}
                  />
                  <span className="text-center text-xs leading-tight text-sub">{k.name}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs uppercase tracking-wider text-sub">Overall</p>
                <p className="text-xs text-sub">
                  {overall.counted === 0
                    ? "No KPI has a light yet."
                    : `Average of ${overall.counted} ${overall.counted === 1 ? "KPI" : "KPIs"} (green 100, amber 50, red 0)${
                        overall.counted < overall.total
                          ? `; ${overall.total - overall.counted} without data`
                          : ""
                      }.`}
                </p>
                {note && <p className="mt-1 text-sm text-text [overflow-wrap:anywhere]">{note}</p>}
              </div>
              {overall.score !== null && overall.status && (
                <div className="flex items-center gap-3 sm:gap-4">
                  {/* Smaller on a phone, where a wide one pushed "100%" out of the card. */}
                  <Gauge
                    value={overall.score}
                    bands={OVERALL_BANDS}
                    className="h-[4.5rem] sm:h-24"
                  />
                  <div>
                    <p
                      className={cn(
                        "font-data text-4xl font-bold leading-none",
                        STATUS_TEXT[overall.status]
                      )}
                    >
                      {overall.score}%
                    </p>
                    <p className={cn("mt-1 text-sm", STATUS_TEXT[overall.status])}>
                      {STATUS_LABEL[overall.status]}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </SectionCard>

          <SectionCard
            title="Thresholds and windows"
            icon={SlidersHorizontal}
            className="mb-6 border-border bg-surface-deep"
          >
            <p className="mb-3 text-xs text-sub">
              Where each light turns amber and red, for your team. The agent&apos;s summary uses the
              same limits.
            </p>
            <ThresholdsForm
              settings={settings}
              values={values}
              custom={!isDefaultSettings(settings)}
              onSave={saveSettings}
              onReset={resetSettings}
              onUndoReset={undoReset}
            />
          </SectionCard>

          <div className="mb-6">
            <DashboardAdvanced kpis={kpis} signals={signals} />
          </div>
        </>
      )}

      <FullInsightsPanel />
    </ToolPageWrapper>
  );
}
