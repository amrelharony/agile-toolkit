"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "@/components/motion/transition-link";
import {
  ArrowRight,
  CalendarPlus,
  PieChart,
  Plus,
  RefreshCw,
  Settings2,
  Target,
  Users,
} from "lucide-react";
import { turnOf } from "@/components/ink/heading-icon";
import { InkArt } from "@/components/ink/ink-art";
import { MiniDial } from "@/components/ink/mini-dial";
import { PersonBadge } from "@/components/ink/person-badge";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import {
  useNextStepPreview,
  type NextStepPreviewProps,
} from "@/components/tool-frame/next-step-preview";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { AdvancedAnalysis } from "@/components/shared/advanced-analysis";
import { CalloutAlert } from "@/components/shared/callout-alert";
import { EmptyState } from "@/components/shared/empty-state";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { ResetButton } from "@/components/shared/reset-button";
import { SectionCard } from "@/components/shared/section-card";
import { SmartInput } from "@/components/shared/smart-input";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SprintPicker, nextSprintName } from "@/components/sprints/sprint-picker";
import { NewSprintDialog } from "@/components/sprints/new-sprint-dialog";
import {
  ExampleNotice,
  LoadExampleButton,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { focusAfterClearingExample } from "@/components/tool-frame/after-clear-example";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import { generateCapacityPrompts } from "@/lib/ai-prompts/capacity-planner";
import { bayesianForecastConfidence } from "@/lib/analytics/forecasting-bayesian";
import { changeText, lastChange } from "@/lib/analytics/changepoint";
import { plural } from "@/lib/charts/chart-text";
import { enoughData } from "@/lib/analytics/min-sample";
import { CAPACITY_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { nib } from "@/lib/ink/draft";
import { DAYS_OFF, TEAM } from "@/lib/ink/drawings/options/capacity-planner";
import { AMR_CALENDAR } from "@/lib/mascot/pictures/calendar";
import { AMR_NO_TEAM } from "@/lib/mascot/pictures/no-team";
import { usePredictedDefault } from "@/lib/predictions/use-predicted-default";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  CapacityMember,
  CapacityPlan,
  Sprint,
  TeamMember,
} from "@/lib/stores/workspace-types";
import {
  CAPACITY_PLAN_ID,
  appliedDaysOff,
  capacityPlanIdFor,
  countedPlan,
  effectiveHours,
  forecastContext,
  forecastHint,
  isBlankMember,
  planCapacity,
  pointsForecast,
  type ForecastContext,
} from "@/lib/sprints/capacity";
import { sprintLength, type SprintLength } from "@/lib/sprints/cadence";
import { averageVelocity, completedSprints } from "@/lib/sprints/hub-view";
import {
  DEFAULT_VELOCITY_WINDOW,
  countsForVelocity,
  sprintsByEndDate,
} from "@/lib/sprints/metrics";
import { comparablePoints } from "@/lib/sprints/next-sprint";
import { useCeremonyCadence } from "@/lib/sprints/use-ceremony-cadence";
import { sprintHref, useSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { useTeamRoster, useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/utils/toast";
import { undoable } from "@/lib/utils/undoable";
import { buildExampleMembers } from "./example";
import { HoursJug, JugMark } from "./hours-jug";
import { toMarkdown } from "./markdown";
import { MemberAddForm, MemberRow } from "./member-row";
import {
  MAX_SPRINT_DAYS,
  capacityVerdict,
  configPutBack,
  emptyPlan,
  fmt,
  forecastSentence,
  hoursBreakdown,
  interruptionLabel,
  isUntouchedConfig,
  membersPutBack,
  lastPlanFor,
  planAsIs,
  planFromSource,
  sprintLengthText,
  validateCommitment,
} from "./model";
import { NumberField } from "./number-field";
import { PointsPile } from "./points-pile";
import { revertRosterSync, syncFromRoster, type RosterSyncResult } from "./roster-sync";

const TOOL_ID = "capacity-planner";
const NO_PLANS: CapacityPlan[] = [];

/* -------------------------------------------------------------------------- */
/*  Plan documents                                                            */
/* -------------------------------------------------------------------------- */

// One synced CapacityPlan document per sprint (`capacityPlanIdFor`), and the
// `capacity-planner:current` plan for a team with no sprints, which agents
// still write (tool.capacity_planner.*). Every write reads the stored
// document at that moment, so two tabs editing different rows don't clobber
// each other.

function readPlan(id: string): CapacityPlan | undefined {
  return (useWorkspaceStore.getState().capacityPlans ?? []).find((p) => p.id === id);
}

const savePlan = (plan: CapacityPlan) => useWorkspaceStore.getState().upsertCapacityPlan(plan);

/** `member` with `updates`, where an undefined value removes the field. */
function withUpdates(member: CapacityMember, updates: Partial<CapacityMember>): CapacityMember {
  const next = { ...member, ...updates };
  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined) delete (next as Record<string, unknown>)[key];
  }
  return next;
}

/** Focus what `get` returns once React has re-rendered: the control pressed goes with what it changed. */
function focusSoon(get: () => HTMLElement | null | undefined): void {
  setTimeout(() => get()?.focus(), 0);
}

/** A name short enough for a one-line toast. */
function shortName(name: string, max = 40): string {
  const t = name.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/**
 * The rows kept at a capacity the Team page no longer gives: "Kept as
 * planned, though the Team page differs: Delta 50% (Team page 80%)." Empty
 * when none differ.
 */
function differsText(differs: RosterSyncResult["differs"]): string {
  if (differs.length === 0) return "";
  const rows = differs.map((d) => `${d.name} ${d.planned}% (Team page ${d.roster}%)`);
  return `Kept as planned, though the Team page differs: ${rows.join(", ")}.`;
}

/** "Synced 3 people from the team", with what happened to which rows. */
function syncToastText({ added, changed, differs }: RosterSyncResult): {
  label: string;
  description: string;
} {
  const n = added.length + changed.length;
  const parts: string[] = [];
  if (added.length > 0) {
    parts.push(`${added.length} new ${added.length === 1 ? "row" : "rows"}`);
  }
  if (changed.length > 0) {
    parts.push(
      `${changed.length} existing ${changed.length === 1 ? "row" : "rows"} linked or renamed`
    );
  }
  return {
    label: `Synced ${n} ${n === 1 ? "person" : "people"} from the team`,
    description: [`${parts.join(", ")}.`, differsText(differs)].filter(Boolean).join(" "),
  };
}

/* -------------------------------------------------------------------------- */
/*  Page                                                                      */
/* -------------------------------------------------------------------------- */

export function CapacityPlannerClient() {
  const hydrated = useWorkspaceHydrated();
  // The plan's editor holds the example; the next step says it reads your own data while it shows.
  const [preview, setPreview] = useState(false);
  return (
    <ToolPageWrapper
      toolId={TOOL_ID}
      title="Sprint Capacity Planner"
      description="Calculate your team's effective sprint capacity based on availability, time off, ceremony overhead, and focus factor."
      category="Sprint Planning & Estimation"
      nextStep={{ preview }}
    >
      {hydrated ? (
        <CapacityPlanner onPreviewChange={setPreview} />
      ) : (
        <WorkspaceLoading tall>Loading the capacity plan…</WorkspaceLoading>
      )}
    </ToolPageWrapper>
  );
}

/**
 * Which plan is on screen: the selected sprint's own plan (one per sprint,
 * so days off and holidays stay with their sprint), or the general plan.
 * The general plan is the only one a team without sprints has, and it stays
 * one click away once sprints exist: Sprint Planning falls back to it for
 * every sprint without its own plan, and agents write it
 * (tool.capacity_planner.*), so it must be visible and editable. A sprint
 * without a plan asks how to start; nothing is created until the user picks.
 */
function CapacityPlanner({ onPreviewChange }: NextStepPreviewProps) {
  const { sprints, selected, select } = useSelectedSprint();
  const [cadence] = useCeremonyCadence();
  const plans = useWorkspaceStore((s) => s.capacityPlans) ?? NO_PLANS;
  const [creating, setCreating] = useState(false);
  const [showGeneral, setShowGeneral] = useState(false);
  const topRow = useRef<HTMLDivElement>(null);
  const focusPicker = () =>
    focusSoon(() => topRow.current?.querySelector<HTMLElement>('[role="combobox"]'));

  // The sprint whose plan is on screen; none for the general plan.
  const sprint = showGeneral ? undefined : selected;
  const planId = capacityPlanIdFor(sprint?.id);
  const stored = plans.find((p) => p.id === planId);
  const length = useMemo(() => sprintLength(sprint, cadence), [sprint, cadence]);
  const velocity = useMemo(
    () => averageVelocity(completedSprints(sprints), sprint?.id),
    [sprints, sprint?.id]
  );
  const forecast = useMemo<ForecastContext>(
    () =>
      forecastContext({
        plans,
        sprints,
        sprintId: sprint?.id,
        cadence,
        velocitySprintIds: velocity.sprintIds,
      }),
    [cadence, plans, sprints, sprint?.id, velocity.sprintIds]
  );
  const general = plans.find((p) => p.id === CAPACITY_PLAN_ID);
  // Shown, not saved, until the first edit.
  const generalDefault = useMemo(
    () => emptyPlan(undefined, length.workingDays),
    [length.workingDays]
  );

  return (
    <div className="space-y-6">
      <div ref={topRow} className="flex flex-wrap items-end gap-x-3 gap-y-2">
        {/* With no sprints it is an empty box that pushes New sprint in from the edge. */}
        {sprints.length > 0 && (
          <SprintPicker
            sprints={[...sprints]}
            selectedId={selected?.id}
            onSelect={(id) => {
              setShowGeneral(false);
              select(id);
            }}
            label="Plan for"
            allowCreate={false}
          />
        )}
        {selected && (
          <Button
            type="button"
            variant={showGeneral ? "default" : "outline"}
            size="sm"
            aria-pressed={showGeneral}
            onClick={() => setShowGeneral((on) => !on)}
          >
            General plan
          </Button>
        )}
        <Button type="button" variant="outline" size="sm" onClick={() => setCreating(true)}>
          <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
          New sprint
        </Button>
        <p className="min-w-0 basis-full text-xs text-sub sm:basis-auto sm:flex-1">
          {sprint
            ? `One plan per sprint: Sprint Planning reads ${sprint.name}'s plan for its forecast.`
            : selected
              ? "Your general plan, not tied to a sprint: Sprint Planning uses it for any sprint without its own plan, and agents update it."
              : "Your general plan, not tied to a sprint. Create a sprint to keep one plan per sprint."}
        </p>
      </div>

      {sprint && !stored ? (
        <StartPlan
          sprint={sprint}
          sprints={sprints}
          plans={plans}
          length={length}
          general={general}
          onOpenGeneral={() => {
            setShowGeneral(true);
            focusPicker();
          }}
          onStarted={focusPicker}
        />
      ) : (
        <PlanEditor
          // A fresh editor per plan: drafts and the reset snapshot belong to one plan.
          key={planId}
          plan={stored ?? generalDefault}
          sprint={sprint}
          sprints={sprints}
          length={length}
          velocity={velocity.average}
          forecast={forecast}
          onPreviewChange={onPreviewChange}
        />
      )}

      <NewSprintDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={(created: Sprint) => {
          setShowGeneral(false);
          select(created.id);
        }}
        defaultName={nextSprintName(sprints)}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  A sprint with no plan yet                                                 */
/* -------------------------------------------------------------------------- */

function StartPlan({
  sprint,
  sprints,
  plans,
  length,
  general,
  onOpenGeneral,
  onStarted,
}: {
  sprint: Sprint;
  sprints: Sprint[];
  plans: CapacityPlan[];
  length: SprintLength;
  general: CapacityPlan | undefined;
  onOpenGeneral: () => void;
  /** The plan takes this prompt's place, buttons and all. */
  onStarted: () => void;
}) {
  const { log } = useHistoryLogger(TOOL_ID);
  const source = useMemo(() => lastPlanFor(plans, sprints, sprint), [plans, sprints, sprint]);
  const counted = general ? countedPlan(general) : undefined;
  const generalHours =
    counted && counted.members.length > 0 ? planCapacity(counted).totalHours : null;
  const days = `${length.workingDays} working ${length.workingDays === 1 ? "day" : "days"}`;
  // No sprint has a plan of its own yet, so the general plan is the one the
  // team has been keeping for the sprint in hand: offer it unchanged, days
  // off included, for a sprint that is running or coming up.
  const asIs =
    source?.plan.id === CAPACITY_PLAN_ID &&
    (sprint.status === "active" || sprint.status === "planned");

  const start = (plan: CapacityPlan, how: string) => {
    undoable({
      label: `Started ${sprint.name}'s capacity plan`,
      description: how,
      apply: () => {
        savePlan(plan);
        log(CAPACITY_ACTIONS.PLAN_STARTED, { sprintId: sprint.id, started: how });
      },
      revert: () => useWorkspaceStore.getState().removeCapacityPlan(plan.id),
    });
    onStarted();
  };

  return (
    <EmptyState
      picture={AMR_CALENDAR}
      icon={CalendarPlus}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          {source && asIs && (
            <Button
              type="button"
              onClick={() =>
                start(planAsIs(source.plan, sprint.id), "Your general plan, as it was")
              }
            >
              Use your general plan as is
            </Button>
          )}
          {source && (
            <Button
              type="button"
              variant={asIs ? "outline" : "default"}
              onClick={() =>
                start(
                  planFromSource(source.plan, sprint.id, length.workingDays),
                  `Copied from ${source.label}`
                )
              }
            >
              Start from your last plan
            </Button>
          )}
          <Button
            type="button"
            variant={source ? "outline" : "default"}
            onClick={() => start(emptyPlan(sprint.id, length.workingDays), "Empty")}
          >
            Start empty
          </Button>
          {!source && (
            <LoadExampleButton
              onLoad={() => {
                savePlan({
                  ...emptyPlan(sprint.id, length.workingDays),
                  members: buildExampleMembers(),
                });
                onStarted();
              }}
            />
          )}
        </div>
      }
    >
      <h2 className="font-display text-lg font-semibold text-text">
        {sprint.name} has no capacity plan yet
      </h2>
      <p className="mx-auto mt-1 max-w-prose text-sm">
        {source
          ? `“Start from your last plan” copies ${source.label}: ${plural(source.plan.members.filter((m) => !isBlankMember(m) && !isExampleId(m.id)).length, "person", "people")}, their availability and the settings. Days off start at 0, and the length comes from ${sprint.name} (${days}).`
          : `Add who's on the team, their availability and days off. The length comes from ${sprint.name} (${days}).`}
        {asIs &&
          ` “Use your general plan as is” keeps everything in it, days off and sprint length included.`}
      </p>
      {generalHours !== null && (
        <p className="mx-auto mt-2 max-w-prose text-xs">
          Until then, Sprint Planning uses your general plan ({fmt(generalHours)} hours).{" "}
          <button
            type="button"
            onClick={onOpenGeneral}
            className="min-touch-coarse rounded text-accent underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Open the general plan
          </button>
        </p>
      )}
    </EmptyState>
  );
}

/* -------------------------------------------------------------------------- */
/*  The plan                                                                  */
/* -------------------------------------------------------------------------- */

const CONFIDENCE_TONE: Record<"high" | "medium" | "low", string> = {
  high: "border-success/40 bg-success/10 text-success",
  medium: "border-warning/40 bg-warning/10 text-warning",
  low: "border-border bg-surface text-sub",
};

const CONFIDENCE_LEVEL = { low: 1, medium: 2, high: 3 } as const;

/** Three posts, painted up to the level the word beside them names. */
function ConfidencePosts({ level }: { level: 1 | 2 | 3 }) {
  return (
    <svg viewBox="0 0 24 20" className="h-5 w-6 shrink-0" aria-hidden="true" focusable="false">
      {[1, 2, 3].map((n) => (
        <rect
          key={n}
          x={n * 8 - 6.8}
          y={18 - n * 5.4}
          width={5}
          height={n * 5.4}
          rx={1.4}
          fill={n <= level ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth={1.4}
        />
      ))}
    </svg>
  );
}

function SummaryCard({
  label,
  value,
  unit,
  art,
}: {
  label: string;
  value: string | number;
  unit?: string;
  /** What the figure counts, drawn: the jug and the dial show how much of it. */
  art: ReactNode;
}) {
  // Two to a row on a phone (about 150 px each): a little less padding, the
  // label free to wrap ("Avg / Availability") and the unit free to drop under
  // a long value. From `sm` up the tile is as it was.
  return (
    <Card className="taped border-border bg-surface" style={turnOf(label, 7)}>
      <CardContent className="p-4 sm:p-5">
        {/* min-w-min: where a word is wider than the space beside the picture (present mode), the label goes under it whole. */}
        <div className="mb-3 flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Paper leaves out two of the four by itself, so it leaves out them all. */}
          <span className="flex shrink-0 print:hidden">{art}</span>
          <span className="min-w-min flex-1 text-sm text-sub">{label}</span>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="font-data text-2xl font-bold text-text sm:text-3xl">{value}</span>
          {unit && <span className="text-sm text-sub">{unit}</span>}
        </div>
      </CardContent>
    </Card>
  );
}

function PlanEditor({
  plan,
  sprint,
  sprints,
  length,
  velocity,
  forecast,
  onPreviewChange,
}: NextStepPreviewProps & {
  /** The stored plan, or the general plan's unsaved default. */
  plan: CapacityPlan;
  sprint: Sprint | undefined;
  sprints: Sprint[];
  length: SprintLength;
  velocity: number | null;
  /** What the points forecast measures this plan against (lib/sprints/capacity). */
  forecast: ForecastContext;
}) {
  const { members, config } = plan;
  useNextStepPreview(hasExampleItems(members), onPreviewChange);
  const { log } = useHistoryLogger(TOOL_ID);
  const roster = useTeamRoster();
  const exportRef = useRef<HTMLDivElement>(null);
  // Not a ref: a clear made after this one would write over what its Undo needs.
  let resetSnapshot: CapacityPlan | null = null;
  // Rows that were blank when the plan opened: an older plan's starter row,
  // which "No team yet" and the example replace. A row emptied while editing
  // isn't one, so the prompt never appears above a row being typed in and
  // the example never takes someone's row away.
  const [starterIds] = useState(() => new Set(plan.members.filter(isBlankMember).map((m) => m.id)));
  const isStarter = (m: CapacityMember) => starterIds.has(m.id) && isBlankMember(m);
  // A plan with no team puts Team Members first: adding someone is the first
  // thing to do, and on a phone the form sat four screens down, under the
  // totals, the breakdown, the forecast and the settings (all zero or waiting
  // for a team). Until someone works in this editor the order follows the
  // team, so a team that arrives from elsewhere (the synced plan landing on a
  // new device, an agent, another tab) gets the usual order. From the first
  // edit or focus here it holds for the rest of the visit: the card doesn't
  // jump away from under the person typing in it when the first member lands,
  // and the next visit has the usual order.
  const [heldOrder, setHeldOrder] = useState<boolean | null>(null);
  const teamFirst = heldOrder ?? members.every(isBlankMember);
  const holdOrder = () => setHeldOrder((held) => held ?? teamFirst);

  /** The plan as stored now; the unsaved default before the first edit. */
  const current = () => readPlan(plan.id) ?? plan;
  const write = (change: (p: CapacityPlan) => CapacityPlan) => savePlan(change(current()));

  const addMember = (values: Omit<CapacityMember, "id">) => {
    holdOrder();
    const member: CapacityMember = { id: crypto.randomUUID(), ...values };
    write((p) => ({ ...p, members: [...p.members, member] }));
    log(CAPACITY_ACTIONS.MEMBER_ADDED, { memberId: member.id, name: member.name });
  };

  /** Put a removed member back at their old position; a no-op if already back. */
  const restoreMember = (member: CapacityMember, index: number) =>
    write((p) => {
      if (p.members.some((m) => m.id === member.id)) return p;
      const next = [...p.members];
      next.splice(Math.min(index, next.length), 0, member);
      return { ...p, members: next };
    });

  const removeMember = (id: string) => {
    holdOrder();
    const list = current().members;
    const index = list.findIndex((m) => m.id === id);
    const member = list[index];
    if (!member) return;
    undoable({
      label: member.name.trim()
        ? `Removed “${shortName(member.name)}”`
        : "Removed an unnamed member",
      apply: () => {
        write((p) => ({ ...p, members: p.members.filter((m) => m.id !== id) }));
        log(CAPACITY_ACTIONS.MEMBER_REMOVED, { memberId: id, name: member.name });
      },
      revert: () => restoreMember(member, index),
    });
    focusSoon(() => {
      const rows = exportRef.current?.querySelectorAll<HTMLElement>("[data-remove-member]");
      return rows?.length
        ? rows[Math.min(index, rows.length - 1)]
        : exportRef.current?.querySelector<HTMLElement>("form input");
    });
  };

  const updateMember = (id: string, updates: Partial<CapacityMember>) => {
    holdOrder();
    write((p) => ({
      ...p,
      members: p.members.map((m) => (m.id === id ? withUpdates(m, updates) : m)),
    }));
  };

  // Config changes (length, events, focus, hours) also go to the history drawer.
  const updateConfig = (updates: Partial<CapacityPlan["config"]>) => {
    holdOrder();
    write((p) => ({ ...p, config: { ...p.config, ...updates } }));
    log(CAPACITY_ACTIONS.CONFIG_UPDATED, updates as Record<string, unknown>);
  };

  const hasMembers = members.some((m) => !isStarter(m));

  const loadExample = () => {
    holdOrder();
    write((p) => ({
      ...p,
      members: [...buildExampleMembers(), ...p.members.filter((m) => !isStarter(m))],
    }));
  };

  const clearExample = () => {
    holdOrder();
    const prev = current();
    // "Load an example" on a sprint with no plan made this plan. With nothing
    // of the user's in it (no one else, settings as they started), clearing
    // takes the plan away again: the sprint asks how to start, and Sprint
    // Planning stops reading an empty plan in place of the general one.
    const remove =
      Boolean(prev.sprintId) &&
      prev.members.every((m) => isExampleId(m.id)) &&
      isUntouchedConfig(prev.config, length.workingDays);
    undoable({
      label: "Cleared the example",
      apply: () =>
        remove
          ? useWorkspaceStore.getState().removeCapacityPlan(prev.id)
          : write((p) => ({ ...p, members: p.members.filter((m) => !isExampleId(m.id)) })),
      revert: () =>
        write((p) => ({
          ...p,
          members: membersPutBack(p.members, prev.members, (m) => isExampleId(m.id)),
        })),
    });
    focusAfterClearingExample();
  };

  // "Sync from team": a row for everyone on the Team page that has none yet,
  // matched by teamMemberId or name. Never removes a row or changes a planned
  // capacity (it names those the Team page differs on); a second run is a
  // no-op. One Undo takes back the whole sync (see revertRosterSync).
  const syncFromTeam = () => {
    holdOrder();
    const before = current();
    const result = syncFromRoster(before.members, useWorkspaceStore.getState().teamMembers ?? []);
    if (result.added.length === 0 && result.changed.length === 0) {
      toast(
        ["Everyone on the team already has a row.", differsText(result.differs)]
          .filter(Boolean)
          .join(" ")
      );
      return;
    }
    const { label, description } = syncToastText(result);
    undoable({
      label,
      description,
      apply: () => {
        savePlan({ ...before, members: result.members });
        for (const m of result.added) {
          log(CAPACITY_ACTIONS.MEMBER_ADDED, {
            memberId: m.id,
            name: m.name,
            teamMemberId: m.teamMemberId,
            source: "team",
          });
        }
      },
      revert: () => write((p) => ({ ...p, members: revertRosterSync(p.members, result) })),
    });
  };

  // The totals, the breakdown and the forecast count only the members who
  // count (a blank row is nobody), as Sprint Planning does.
  const counted = useMemo(() => countedPlan(plan), [plan]);
  const summary = useMemo(() => planCapacity(counted), [counted]);
  const breakdown = useMemo(() => hoursBreakdown(counted), [counted]);
  const hoursById = useMemo(
    () => new Map(summary.perMember.map((m) => [m.id, m.effectiveHours])),
    [summary]
  );
  const hoursOf = (m: CapacityMember) => hoursById.get(m.id) ?? 0;
  // The days off the hours take: none past the end of a sprint shortened under them.
  const daysOffOf = (m: CapacityMember) => appliedDaysOff(m, config);
  const fullMemberHours = effectiveHours({ availability: 100, daysOff: 0 }, config);
  /** How full the jug is: what is left of full time. */
  const share = breakdown.fullTime > 0 ? breakdown.capacity / breakdown.fullTime : 0;
  // A sprint's commitment is the one Sprint Planning records on the sprint.
  const committed = sprint ? committedPoints(sprint) : null;

  /* -- Export --------------------------------------------------------------- */

  const csvData = useMemo(
    () => ({
      headers: ["Name", "Role", "Description", "Availability %", "Days Off", "Effective Hours"],
      rows: counted.members.map((m) => [
        m.name || "(unnamed)",
        m.role || "(no role)",
        m.description ?? "",
        m.availability,
        appliedDaysOff(m, counted.config),
        hoursById.get(m.id) ?? 0,
      ]),
    }),
    [counted, hoursById]
  );

  const jsonData = useMemo(
    () => ({
      sprintId: sprint?.id,
      sprintConfig: config,
      members: counted.members.map((m) => ({
        name: m.name || "(unnamed)",
        role: m.role || "(no role)",
        description: m.description,
        availability: m.availability,
        daysOff: appliedDaysOff(m, counted.config),
        effectiveHours: hoursById.get(m.id) ?? 0,
      })),
      totalCapacityHours: summary.totalHours,
    }),
    [sprint?.id, config, counted, hoursById, summary]
  );

  const clipboardText = useMemo(
    () =>
      [
        sprint ? `Sprint Capacity Planner — ${sprint.name}` : "Sprint Capacity Planner",
        `Sprint: ${config.sprintDays} days | Ceremony: ${config.ceremonyOverhead}% | Focus: ${config.focusFactor} | Hours/day: ${config.hoursPerDay}`,
        "",
        ...counted.members.map((m) => {
          const off = appliedDaysOff(m, counted.config);
          return `${m.name || "(unnamed)"} (${m.role || "N/A"}) - ${m.availability}% avail, ${fmt(off)} ${off === 1 ? "day" : "days"} off => ${hoursById.get(m.id) ?? 0}h`;
        }),
        "",
        `Total Capacity: ${summary.totalHours} hours`,
      ].join("\n"),
    [sprint, config, counted, hoursById, summary]
  );

  const markdown = useMemo(
    () =>
      toMarkdown({
        members,
        config,
        sprintName: sprint?.name,
        velocity,
        forecast,
        // A sprint's plan reports the sprint's commitment, not a second one.
        ...(sprint ? { committed: committed === null ? "" : fmt(committed) } : {}),
      }),
    [members, config, sprint, velocity, forecast, committed]
  );

  const promptConfig = useMemo(
    // The counted plan, as the cards and exports read it.
    () => ({
      toolName: "Capacity Planner",
      prompts: generateCapacityPrompts({ members: counted.members, config: counted.config }),
    }),
    [counted]
  );

  // Team Members and the per-person breakdown: after the settings, or first
  // while the plan has no team (see teamFirst).
  const team = (
    <>
      {/* ---- Team members ---- */}
      <SectionCard
        title="Team Members"
        icon={Users}
        titleSize="lg"
        headerClassName="pb-4"
        contentClassName="space-y-4"
        actions={
          <>
            <AiPromptGenerator config={promptConfig} />
            <ExportButton
              filename={sprint ? `sprint-capacity-${sprint.name}` : "sprint-capacity"}
              clipboardText={clipboardText}
              csvData={csvData}
              jsonData={jsonData}
              markdown={markdown}
              targetRef={exportRef}
            />
          </>
        }
      >
        {/* In the body, not the card's header: several buttons in a row don't fit a phone. */}
        <div className="flex flex-wrap gap-2">
          <SyncButton roster={roster} onSync={syncFromTeam} />
          <ResetButton
            variant="danger-ghost"
            title="Reset the capacity plan?"
            description={`All ${members.length} team member${members.length === 1 ? " is" : "s are"} removed and the sprint settings go back to their defaults.`}
            confirmLabel="Reset plan"
            doneLabel="Reset the capacity plan"
            onReset={() => {
              holdOrder();
              resetSnapshot = current();
              savePlan(emptyPlan(sprint?.id, length.workingDays));
              log(CAPACITY_ACTIONS.CAPACITY_RESET, sprint ? { sprintId: sprint.id } : {});
            }}
            onUndo={() => {
              const prev = resetSnapshot;
              if (!prev) return;
              write((p) => ({
                ...prev,
                members: membersPutBack(p.members, prev.members),
                config: configPutBack(p.config, prev.config, length.workingDays),
              }));
            }}
          />
        </div>

        {!hasMembers && (
          <EmptyState
            picture={AMR_NO_TEAM}
            padding="md"
            action={<LoadExampleButton onLoad={loadExample} />}
          >
            No team yet. Add each member&apos;s availability and days off to see the sprint&apos;s
            real capacity.
          </EmptyState>
        )}

        {members.map((m) => (
          <MemberRow
            key={m.id}
            member={m}
            effectiveHours={hoursOf(m)}
            counted={!isBlankMember(m)}
            sprintDays={config.sprintDays}
            roster={roster}
            onUpdate={(updates) => updateMember(m.id, updates)}
            onRemove={() => removeMember(m.id)}
          />
        ))}

        <MemberAddForm sprintDays={config.sprintDays} roster={roster} onAdd={addMember} />

        {/* The end of a sum: a line under the column, two under the result. */}
        <div className="relative flex items-center gap-3 border-t-2 border-text px-1 pt-4">
          <JugMark share={share} />
          <span className="text-sm font-medium text-sub">Sprint Total</span>
          <div className="relative ml-auto flex items-baseline gap-1.5 pb-2.5">
            <SumLines />
            <span className="font-data text-2xl font-bold text-accent">
              {fmt(summary.totalHours)}
            </span>
            <span className="text-sm text-sub">hours</span>
          </div>
        </div>
      </SectionCard>

      {/* ---- Per-person breakdown ---- */}
      {members.some((m) => m.name) && (
        // By its own width: beside the site's open menu a tablet has room for one card across.
        <div className="@container">
          <h2 className="mb-4 font-display text-lg font-semibold text-text">
            Per-Person Breakdown
          </h2>
          <div className="grid grid-cols-1 gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
            {members
              .filter((m) => m.name)
              .map((m) => {
                const hours = hoursOf(m);
                const off = daysOffOf(m);
                // Share of what a fully available person with no days off gets.
                const pct = fullMemberHours > 0 ? (hours / fullMemberHours) * 100 : 0;
                return (
                  <Card key={m.id} className="border-border bg-surface print:break-inside-avoid">
                    <CardContent className="p-4">
                      <div className="mb-2 flex items-start justify-between gap-2">
                        <PersonBadge name={m.name} className="h-9 w-9 text-sm" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-text">{m.name}</p>
                          {m.role && <p className="text-xs text-sub">{m.role}</p>}
                          {m.description && (
                            <p className="mb-0.5 mt-0.5 whitespace-pre-wrap break-words text-xs text-sub">
                              {m.description}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 font-data text-xl font-bold text-accent">
                          {fmt(hours)}h
                        </span>
                      </div>
                      <div
                        className="meter"
                        role="progressbar"
                        aria-label={`${m.name}: share of a full sprint`}
                        aria-valuenow={Math.round(Math.min(pct, 100))}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div
                          className="meter-fill transition-[width] duration-300"
                          style={{ width: `${Math.min(pct, 100)}%` }}
                        />
                        <AwayPart days={off} of={config.sprintDays} />
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-xs text-sub">
                        <span>{m.availability}% avail</span>
                        <span>
                          {fmt(off)} day{off !== 1 ? "s" : ""} off
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
          </div>
        </div>
      )}
    </>
  );

  return (
    // Focus anywhere in the editor holds the order (see teamFirst): a half-typed
    // name in the add form stays put when a team arrives from elsewhere.
    <div className="space-y-6" onFocusCapture={holdOrder}>
      {hasExampleItems(members) && <ExampleNotice onClear={clearExample} />}
      <div ref={exportRef} className="space-y-6">
        {teamFirst && team}

        {/* ---- Summary ---- */}
        {/* Two to a row on a phone: one column stacked four tiles, 855 px. */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <SummaryCard
            label="Total Capacity"
            value={fmt(summary.totalHours)}
            unit="hours"
            art={<JugMark share={share} />}
          />
          <SummaryCard
            label="Team Size"
            value={counted.members.length}
            unit={counted.members.length === 1 ? "member" : "members"}
            art={<InkArt drawing={TEAM} still rich className="h-11 w-11 shrink-0" />}
          />
          <SummaryCard
            label="Avg Availability"
            value={fmt(summary.avgAvailability)}
            unit="%"
            art={
              <MiniDial
                left={summary.avgAvailability / 100}
                color="var(--accent)"
                className="h-11 w-11"
              />
            }
          />
          <SummaryCard
            label="Total Days Off"
            value={fmt(summary.totalDaysOff)}
            unit={summary.totalDaysOff === 1 ? "day" : "days"}
            art={<InkArt drawing={DAYS_OFF} still rich className="h-11 w-11 shrink-0" />}
          />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <HoursBreakdownCard breakdown={breakdown} config={config} />
          <ForecastCard
            plan={counted}
            sprint={sprint}
            sprints={sprints}
            velocity={velocity}
            forecast={forecast}
            committed={sprint ? committed : typedPoints(config.pointsCommitted)}
          />
        </div>

        {/* ---- Sprint configuration ---- */}
        <SectionCard
          title="Sprint Configuration"
          contentClassName="@container/config"
          icon={Settings2}
          titleSize="lg"
          headerClassName="pb-4"
        >
          <div className="grid grid-cols-1 gap-4 @[24rem]/config:grid-cols-2 @[46rem]/config:grid-cols-4">
            <NumberField
              label="Sprint length"
              value={config.sprintDays}
              onCommit={(v) => updateConfig({ sprintDays: v })}
              rule={{
                name: "sprint length",
                min: 1,
                max: MAX_SPRINT_DAYS,
                unit: " days",
                one: " day",
              }}
              step={1}
              suffix="days"
              hint={
                <SprintLengthHint
                  length={length}
                  sprintName={sprint?.name}
                  current={config.sprintDays}
                  onUse={() => updateConfig({ sprintDays: length.workingDays })}
                />
              }
            />
            <NumberField
              label="Ceremony overhead"
              value={config.ceremonyOverhead}
              onCommit={(v) => updateConfig({ ceremonyOverhead: v })}
              rule={{ name: "ceremony overhead", min: 0, max: 100, unit: "%" }}
              step={1}
              suffix="%"
              hint="Time in the Scrum events: planning, daily, refinement, review, retro."
            />
            <NumberField
              label="Focus factor"
              value={config.focusFactor}
              onCommit={(v) => updateConfig({ focusFactor: v })}
              rule={{ name: "focus factor", min: 0, max: 1 }}
              step={0.05}
              hint="The share of the hours left after the events that goes to sprint work. It covers everything else: support, other meetings, switching."
            />
            <NumberField
              label="Hours per day"
              value={config.hoursPerDay}
              onCommit={(v) => updateConfig({ hoursPerDay: v })}
              rule={{
                name: "length of a working day",
                min: 1,
                max: 24,
                unit: " hours",
                one: " hour",
              }}
              step={0.5}
              suffix="hrs"
            />
          </div>
          {sprint ? (
            <SprintCommitment sprint={sprint} points={committed} />
          ) : (
            <PointsCommitted
              value={config.pointsCommitted ?? ""}
              label="Points committed (next sprint)"
              onChange={(pointsCommitted) => updateConfig({ pointsCommitted })}
            />
          )}
        </SectionCard>

        {!teamFirst && team}
      </div>
    </div>
  );
}

/** "Sync from team", or a link to set the team up while the roster is empty. */
function SyncButton({ roster, onSync }: { roster: readonly TeamMember[]; onSync: () => void }) {
  if (roster.length === 0) {
    return (
      <Button asChild size="sm" variant="ghost" className="gap-1.5">
        <Link href="/team" title="Add your team once and sync it here">
          <Users className="h-4 w-4" aria-hidden="true" />
          Set up team
        </Link>
      </Button>
    );
  }
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={onSync}
      title="Add a row for everyone on the Team page"
      className="gap-1.5"
    >
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
      Sync from team
    </Button>
  );
}

/** Where the sprint length came from, with "Use N days" when the plan says otherwise. */
function SprintLengthHint({
  length,
  sprintName,
  current,
  onUse,
}: {
  length: SprintLength;
  sprintName?: string;
  current: number;
  onUse: () => void;
}) {
  return (
    <span className="flex flex-col items-start gap-1">
      <span className="max-w-full">{sprintLengthText(length, sprintName)}</span>
      {current !== length.workingDays && (
        <button
          type="button"
          onClick={onUse}
          className="min-touch-coarse rounded text-accent underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Use {length.workingDays} {length.workingDays === 1 ? "day" : "days"}
        </button>
      )}
    </span>
  );
}

const RESULT_LINES = `${nib("M1 2.4Q50 1.4 99 2.6", 1.9, 3)}${nib("M2 6.4Q52 7.4 98 6", 1.9, 8)}`;

/** Two pen strokes under a sum's result. */
function SumLines() {
  return (
    <svg
      viewBox="0 0 100 9"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-2 w-full"
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-fill-ink" d={RESULT_LINES} />
    </svg>
  );
}

/** The days off as the dashed end of a person's tube, as long as their share of the sprint. */
function AwayPart({ days, of }: { days: number; of: number }) {
  if (!(days > 0) || !(of > 0)) return null;
  return (
    <div
      className="ml-auto h-full flex-none rounded-[2px] border border-dashed border-sub"
      style={{ width: `${Math.min(1, days / of) * 100}%` }}
      data-days-off={days}
    />
  );
}

/** From full time to capacity, one deduction per line, with the verdict on top. */
function HoursBreakdownCard({
  breakdown: b,
  config,
}: {
  breakdown: ReturnType<typeof hoursBreakdown>;
  config: CapacityPlan["config"];
}) {
  const rows: [string, number][] = [
    [`Days off (${fmt(b.daysOff)} ${b.daysOff === 1 ? "day" : "days"})`, b.daysOffHours],
    ["Time away from the team (availability)", b.availabilityHours],
    [
      `Scrum events (${fmt(config.ceremonyOverhead)}% of the hours people are here)`,
      b.ceremonyHours,
    ],
    [interruptionLabel(config.focusFactor), b.interruptionHours],
  ];
  return (
    <SectionCard title="Where the hours go" icon={PieChart} className="print:break-inside-avoid">
      <p className="mb-3 text-sm font-medium text-text" data-field="verdict">
        {capacityVerdict(b)}
      </p>
      <HoursJug breakdown={b} />
      <table className="w-full text-sm">
        <caption className="sr-only">
          Hours from full time down to the sprint&apos;s capacity
        </caption>
        <tbody className="divide-y divide-border">
          <tr>
            <th scope="row" className="py-1.5 pr-3 text-left font-normal text-text">
              Full time ({b.people} × {fmt(b.sprintDays)} days × {fmt(b.hoursPerDay)} h)
            </th>
            <td className="py-1.5 text-right font-data text-text">{fmt(b.fullTime)}</td>
          </tr>
          {rows.map(([label, hours]) => (
            <tr key={label}>
              <th scope="row" className="py-1.5 pr-3 text-left font-normal text-sub">
                − {label}
              </th>
              <td className="py-1.5 text-right font-data text-sub">
                {hours > 0 ? `−${fmt(hours)}` : "0"}
              </td>
            </tr>
          ))}
          <tr>
            <th scope="row" className="py-1.5 pr-3 text-left font-semibold text-text">
              Capacity for sprint work
            </th>
            <td className="py-1.5 text-right font-data font-semibold text-accent">
              {fmt(b.capacity)}
            </td>
          </tr>
        </tbody>
      </table>
      <p className="mt-3 text-xs text-sub">
        The focus factor applies to the hours left after the Scrum events, so the events aren&apos;t
        counted twice.
      </p>
    </SectionCard>
  );
}

/** A change this many sprints ago is history: the forecast card doesn't bring it up any more. */
const RECENT_CHANGE = 10;

/** The points this capacity suggests, the way to Sprint Planning, and the velocity checks. */
function ForecastCard({
  plan,
  sprint,
  sprints,
  velocity,
  forecast,
  committed,
}: {
  plan: CapacityPlan;
  sprint: Sprint | undefined;
  sprints: Sprint[];
  velocity: number | null;
  forecast: ForecastContext;
  /** The points committed so far; null for none. */
  committed: number | null;
}) {
  const [cadence] = useCeremonyCadence();
  // Every finished sprint, oldest first by end date, for the checks below:
  // points a working day when they differ in length, or a move to shorter
  // sprints reads as a team that slowed down.
  const { values: history, perDay } = useMemo(
    () => comparablePoints(sprintsByEndDate(sprints.filter(countsForVelocity)), sprints, cadence),
    [sprints, cadence]
  );
  // A lasting change in pace, and the sprints since: what says how steady it is now.
  const change = useMemo(() => lastChange(history), [history]);
  const since = change && enoughData(history.length - change.index, "forecast") ? change.index : 0;
  const steady = history.slice(since);
  const confident = enoughData(steady.length, "forecast");
  const confidence = confident ? bayesianForecastConfidence(steady) : null;
  const ago = change ? history.length - change.index : 0;
  const changed = change
    ? `Velocity ${changeText(change)} points a ${perDay ? "working day" : "sprint"} ${plural(ago, "sprint")} ago`
    : null;
  const hint = forecastHint(plan, velocity, forecast);
  const suggested = useMemo(
    () => pointsForecast(plan, velocity, forecast),
    [plan, velocity, forecast]
  );

  return (
    <SectionCard title="Points forecast" icon={Target} className="print:break-inside-avoid">
      <p className="mb-3 text-sm text-text" data-field="forecast">
        {forecastSentence(plan, velocity, forecast)}
      </p>
      <PointsPile forecast={suggested} velocity={velocity} committed={committed} />
      {hint && (
        <p className="mt-2 text-xs text-sub" data-field="forecast-hint">
          {hint}
        </p>
      )}
      {changed && ago <= RECENT_CHANGE && (
        <p className="mt-2 text-xs text-sub">
          {changed}. The forecast averages the last {DEFAULT_VELOCITY_WINDOW}, all of them since.
        </p>
      )}
      <Link
        href={sprintHref("/sprint-planning", sprint?.id)}
        className="mt-3 inline-flex max-w-full items-center gap-1 text-sm font-medium text-accent [overflow-wrap:anywhere] hover:underline pointer-coarse:min-h-11"
      >
        {sprint ? `Plan ${sprint.name} in Sprint Planning` : "Open Sprint Planning"}
        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </Link>
      <AdvancedAnalysis summary="Velocity checks" className="mt-4">
        {confidence ? (
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-sub">Forecast confidence</span>
            <div
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-md border px-3 font-mono text-xs uppercase tracking-wider",
                CONFIDENCE_TONE[confidence]
              )}
              title={`Bayesian forecast confidence from ${steady.length} finished sprints`}
            >
              <ConfidencePosts level={CONFIDENCE_LEVEL[confidence]} />
              {confidence}
            </div>
            <p className="text-xs text-sub">
              How steady velocity has been across {steady.length} finished sprints
              {since > 0 ? " since it changed" : ""}.
            </p>
          </div>
        ) : (
          <NotEnoughData
            have={history.length}
            need="forecast"
            unit={["finished sprint", "finished sprints"]}
            action="Finish"
            what="how steady the forecast is"
            amr
          />
        )}
        {enoughData(history.length, "changePoint") ? (
          changed ? (
            <CalloutAlert tone="warning">
              <div>
                <div className="mb-0.5 font-semibold text-text">{changed}</div>
                <div className="text-sub">
                  The sprints before that say little about the next one. The forecast above leaves
                  them out: it averages the last {DEFAULT_VELOCITY_WINDOW}.
                </div>
              </div>
            </CalloutAlert>
          ) : (
            <p className="text-xs text-sub">
              No clear lasting change in velocity over {history.length} sprints. On a history this
              short, only a large one would show.
            </p>
          )
        ) : (
          <NotEnoughData
            have={history.length}
            need="changePoint"
            unit={["finished sprint", "finished sprints"]}
            action="Finish"
            what="whether velocity has shifted"
          />
        )}
      </AdvancedAnalysis>
    </SectionCard>
  );
}

/** The general plan's commitment as a number; null while none is typed. */
function typedPoints(value: string | undefined): number | null {
  const text = String(value ?? "").trim();
  const n = Number(text);
  return text !== "" && Number.isFinite(n) && n >= 0 ? n : null;
}

/** The points committed to `sprint` in Sprint Planning; null while a planned sprint has none. */
function committedPoints(sprint: Sprint): number | null {
  return sprint.status === "planned" && !(sprint.pointsPlanned > 0) ? null : sprint.pointsPlanned;
}

/**
 * A sprint's commitment, read from the sprint. Sprint Planning records it
 * there when the team commits; a second number typed here could disagree
 * with it while both claimed to be the commitment.
 */
function SprintCommitment({ sprint, points }: { sprint: Sprint; points: number | null }) {
  return (
    <div className="mt-5 max-w-prose space-y-1.5">
      <p className="flex items-center gap-1.5 text-sm text-text">
        <Target className="h-3.5 w-3.5" aria-hidden="true" />
        Commitment
      </p>
      <p className="text-sm text-sub" data-field="commitment">
        {points === null
          ? `${sprint.name} isn't committed yet.`
          : `${fmt(points)} ${points === 1 ? "point" : "points"} committed to ${sprint.name}.`}{" "}
        <Link
          href={sprintHref("/sprint-planning", sprint.id)}
          className="text-accent underline-offset-2 hover:underline"
        >
          {points === null ? "Commit in Sprint Planning" : "Change it in Sprint Planning"}
        </Link>
      </p>
    </div>
  );
}

/**
 * The general plan's commitment, typed, with the predicted default as a ghost
 * value. Saved on blur or Enter, once it is a number: saved on every key, a
 * typed "1e" cleared it.
 */
function PointsCommitted({
  value,
  label,
  onChange,
}: {
  value: string;
  label: string;
  onChange: (value: string) => void;
}) {
  const predicted = usePredictedDefault<number>(TOOL_ID, "pointsCommitted", 0);
  const [draft, setDraft] = useTypedDraft(value);
  const [error, setError] = useState<string>();
  useEffect(() => setError(undefined), [value]);
  const commit = (input: HTMLInputElement) => {
    const checked = validateCommitment(input.value, value, input.validity?.badInput === true);
    setError(checked.ok ? undefined : checked.error);
    if (checked.ok && checked.value !== value) onChange(checked.value);
  };
  return (
    <div className="mt-5 space-y-1.5 @[46rem]/config:w-[calc(50%_-_0.5rem)]">
      <Label
        htmlFor="capacity-points-committed"
        className="flex items-center gap-1.5 text-sm text-text"
      >
        <Target className="h-3.5 w-3.5" aria-hidden="true" />
        {label}
      </Label>
      <SmartInput<number>
        predicted={predicted}
        onAccept={(v) => {
          setDraft(String(v));
          setError(undefined);
          onChange(String(v));
        }}
        render={({ ghost, chip, onTab }) => (
          <div>
            <Input
              id="capacity-points-committed"
              type="number"
              inputMode="decimal"
              min={0}
              value={draft}
              placeholder={ghost ?? "e.g. 30"}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "capacity-points-committed-error" : undefined}
              onKeyDown={(e) => {
                onTab(e);
                if (e.key === "Enter") commit(e.currentTarget);
              }}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={(e) => commit(e.currentTarget)}
              className="font-data"
            />
            {error && (
              <p
                id="capacity-points-committed-error"
                role="alert"
                className="mt-1 text-xs text-danger"
              >
                {error}
              </p>
            )}
            {chip}
          </div>
        )}
      />
    </div>
  );
}
