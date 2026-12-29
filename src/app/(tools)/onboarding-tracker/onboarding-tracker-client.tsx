"use client";

import dynamic from "next/dynamic";
import { useMemo, useRef, useState } from "react";
import { AlertTriangle, Clock, TrendingUp, UserPlus } from "lucide-react";
import { ChartSketch } from "@/components/charts/chart-sketch";
import { Ruler, type RulerMark } from "@/components/ink/ruler";
import { Tally } from "@/components/ink/tally";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ActionRow } from "@/components/shared/action-row";
import { StatCard } from "@/components/shared/stat-card";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { CalloutAlert } from "@/components/shared/callout-alert";
import { AmrStill } from "@/components/shared/amr-still";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { ChartFigure } from "@/components/shared/chart-card";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { ResetButton } from "@/components/shared/reset-button";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { part } from "@/components/shared/page-part";
import { ExampleNotice, LoadExampleButton } from "@/components/tool-frame/example-data";
import { useToday } from "@/hooks/use-today";
import { usePersisted } from "@/lib/utils/use-persisted";
import { removeWithUndo } from "@/lib/utils/undoable";
import { putBackDoc } from "@/lib/utils/put-back-doc";
import { keptNote } from "@/lib/utils/undo-note";
import { focusBeside } from "@/lib/utils/focus-soon";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { ONBOARDING_TRACKER_ACTIONS } from "@/lib/history/event-actions";
import { generateOnboardingTrackerPrompts } from "@/lib/ai-prompts/onboarding-tracker";
import { AMR_WAITING_TOO_LONG } from "@/lib/mascot/pictures/waiting-too-long";
import { AMR_WELCOME_IN } from "@/lib/mascot/pictures/welcome-in";
import { addToRoster, findRosterMember, useTeamRoster } from "@/lib/team/use-team-roster";
import { useShallow } from "zustand/react/shallow";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Workspace } from "@/lib/stores/workspace-types";
import { buildExample } from "./example";
import {
  activeAside,
  markStatText,
  onboardingCsvRows,
  onboardingToMarkdown,
  rampText,
  stillWaitingText,
} from "./markdown";
import {
  STORAGE_KEY,
  TEMPLATES_KEY,
  memberFor,
  milestonesFrom,
  normalizeOnboardees,
  normalizeTemplates,
  onboardingStats,
  onboardingVerdict,
  rampCurve,
  templatesOf,
  withRosterNames,
  type MarkStat,
  type Milestone,
  type MilestoneMark,
  type MilestoneTemplate,
  type Onboardee,
} from "./model";
import { PersonCard } from "./person-card";
import { PersonForm, type PersonValues } from "./person-form";
import { TemplateSection } from "./template-section";

// Recharts loads with the ramp curve, not the page.
const RampCurveChart = dynamic(
  part(() => import("./charts").then((m) => m.RampCurveChart)),
  {
    ssr: false,
    loading: () => <ChartSketch />,
  }
);

type ListUpdate<T> = (list: readonly T[]) => T[];

const noLog = () => undefined;

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

/** An average KPI's value: the mean once MIN_SAMPLE.average people reached it. */
const avgValue = (s: MarkStat) => (s.avg !== null ? `${s.avg.toFixed(1)}d` : "—");
/** An average with its place on the days to its target, which the template sets. */
function AvgDays({
  stat,
  mark,
  templates,
}: {
  stat: MarkStat;
  mark: MilestoneMark;
  templates: readonly MilestoneTemplate[];
}) {
  const target = templates.find((t) => t.marks === mark)?.targetDays;
  const marks: RulerMark[] = [];
  if (target) marks.push({ kind: "flag", at: target, color: "var(--success)" });
  if (stat.avg !== null) marks.push({ kind: "now", at: stat.avg });
  return (
    <>
      {avgValue(stat)}
      {stat.avg !== null && (
        <Ruler
          max={Math.max(target ?? 0, stat.avg) * 1.15}
          ticks={0}
          marks={marks}
          className="px-1"
        />
      )}
    </>
  );
}

/** How many it is from, and who is still waiting: they aren't in the mean. */
const avgHint = (s: MarkStat) => {
  const from =
    s.avg !== null
      ? `${s.n} people`
      : s.n === 0
        ? "no one yet"
        : `${s.n} of ${MIN_SAMPLE.average} needed`;
  return [from, stillWaitingText(s)].filter(Boolean).join("; ");
};

/**
 * Onboarding Speed Tracker: each new joiner's milestones from an editable
 * template, ticked as they're reached (and backdated to when), with the
 * time to a first PR and to productivity, and a ramp curve that counts each
 * day only for the people who have reached it.
 */
export function OnboardingTrackerClient() {
  const [stored, setStored] = usePersisted<unknown>(STORAGE_KEY, []);
  const [storedTemplates, setStoredTemplates] = usePersisted<unknown>(TEMPLATES_KEY, null);
  const { log } = useHistoryLogger("onboarding-tracker");
  const roster = useTeamRoster();
  const announce = useAnnounce();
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

  const today = useToday();

  // The example lives here only: nothing in it reaches the saved people,
  // nor the saved template (it gets a copy to try edits on).
  const [example, setExample] = useState<Onboardee[] | null>(null);
  const [exampleTemplates, setExampleTemplates] = useState<MilestoneTemplate[] | null>(null);
  const preview = example !== null;
  // Names as the roster has them now (a rename on the Team page shows).
  const onboardees = useMemo(
    () => (example ?? normalizeOnboardees(stored)).map((p) => withRosterNames(p, roster)),
    [example, stored, roster]
  );
  const templates = useMemo(
    () => (preview && exampleTemplates ? exampleTemplates : templatesOf(storedTemplates)),
    [preview, exampleTemplates, storedTemplates]
  );
  const customTemplates = !preview && normalizeTemplates(storedTemplates) !== null;
  // Fixed for the render an edit starts in, so its Undo goes back to the same place.
  const writePeople = preview
    ? (fn: ListUpdate<Onboardee>) => setExample((ex) => ex && fn(ex))
    : (fn: ListUpdate<Onboardee>) => setStored((prev: unknown) => fn(normalizeOnboardees(prev)));
  const record: typeof log = preview ? noLog : log;
  const writeTemplates = preview
    ? (fn: ListUpdate<MilestoneTemplate>) => setExampleTemplates((t) => t && fn(t))
    : (fn: ListUpdate<MilestoneTemplate>) =>
        setStoredTemplates((prev: unknown) => fn(templatesOf(prev)));

  /* ── Changes ──────────────────────────────────────────────────────── */

  const addOnboardee = (values: PersonValues) => {
    const member = findRosterMember(roster, values.name);
    const buddy = values.buddy ? findRosterMember(roster, values.buddy) : undefined;
    const person: Onboardee = {
      id: crypto.randomUUID(),
      name: member?.name ?? values.name,
      ...(member ? { memberId: member.id } : {}),
      ...(values.role ? { role: values.role } : {}),
      ...(values.buddy ? { buddy: buddy?.name ?? values.buddy } : {}),
      ...(buddy ? { buddyMemberId: buddy.id } : {}),
      startDate: values.startDate,
      milestones: milestonesFrom(templates, () => crypto.randomUUID()),
      ...(values.description ? { description: values.description } : {}),
    };
    writePeople((prev) => [person, ...prev]);
    record(ONBOARDING_TRACKER_ACTIONS.PERSON_ADDED, {
      personId: person.id,
      name: person.name,
      role: person.role,
    });
    announce(`Added ${person.name}`);
  };

  const patchPerson = (personId: string, fn: (p: Onboardee) => Onboardee) =>
    writePeople((prev) => prev.map((p) => (p.id === personId ? fn(p) : p)));

  const saveDetails = (person: Onboardee, values: PersonValues) => {
    const member = findRosterMember(roster, values.name);
    const buddy = values.buddy ? findRosterMember(roster, values.buddy) : undefined;
    patchPerson(person.id, (p) => ({
      ...p,
      name: member?.name ?? values.name,
      memberId: member?.id,
      role: values.role,
      buddy: values.buddy ? (buddy?.name ?? values.buddy) : undefined,
      buddyMemberId: buddy?.id,
      startDate: values.startDate,
      description: values.description,
    }));
    announce(`Saved ${values.name}`);
  };

  /** Around the Add form: where focus goes once the last person is removed. */
  const addRef = useRef<HTMLDivElement>(null);
  const removePerson = (person: Onboardee, button: HTMLElement) => {
    focusBeside(button.closest("[data-person]"), () => addRef.current?.querySelector("input"));
    removeWithUndo<Onboardee>({
      label: `Removed ${person.name}`,
      update: writePeople,
      match: (p) => p.id === person.id,
    });
    record(ONBOARDING_TRACKER_ACTIONS.PERSON_REMOVED, { personId: person.id, name: person.name });
    announce(`Removed ${person.name}`);
  };

  const patchMilestone = (person: Onboardee, milestoneId: string, patch: Partial<Milestone>) =>
    patchPerson(person.id, (p) => ({
      ...p,
      milestones: p.milestones.map((m) => (m.id === milestoneId ? { ...m, ...patch } : m)),
    }));

  const toggleMilestone = (person: Onboardee, milestone: Milestone) => {
    const wasCompleted = Boolean(milestone.completedAt);
    // Ticking says "reached today"; the date beside it backdates it.
    const completedAt = wasCompleted ? undefined : today;
    patchMilestone(person, milestone.id, { completedAt });
    if (!wasCompleted) {
      record(ONBOARDING_TRACKER_ACTIONS.MILESTONE_LOGGED, {
        personId: person.id,
        milestoneId: milestone.id,
        milestoneName: milestone.name,
        completedAt,
      });
      announce(`${milestone.name} reached for ${person.name}`);
    } else {
      // Un-ticking is logged too, so the history shows the rollback.
      record(ONBOARDING_TRACKER_ACTIONS.MILESTONE_UNCOMPLETED, {
        personId: person.id,
        milestoneId: milestone.id,
        milestoneName: milestone.name,
      });
      announce(`${milestone.name} not reached for ${person.name}`);
    }
  };

  const linkToRoster = (person: Onboardee) => {
    // Someone already linked (by id, or a name the roster has) is never
    // added a second time under an old name.
    const member = memberFor(roster, person.memberId, person.name) ?? addToRoster(person.name);
    patchPerson(person.id, (p) => ({ ...p, name: member.name, memberId: member.id }));
    announce(`Added ${member.name} to the team`);
  };

  const loadExample = () => {
    setExample(buildExample(today));
    setExampleTemplates([...templates]);
    announce("Loaded an example");
  };
  const clearExample = () => {
    setExample(null);
    setExampleTemplates(null);
  };

  // Clear all: the people go (the template stays); Undo puts them back.
  // Not a ref: a clear made after this one would write over what its Undo needs.
  let resetSnapshot: unknown = null;
  const reset = () => {
    resetSnapshot = stored;
    setStored([]);
    log(ONBOARDING_TRACKER_ACTIONS.ONBOARDING_RESET, { people: onboardees.length });
  };
  // Someone added since the clear stays.
  const undoReset = () => setStored((now: unknown) => putBackDoc(now, resetSnapshot ?? [], []));

  // Not a ref: a clear made after this one would write over what its Undo needs.
  let templateSnapshot: unknown = null;
  const restoreBuiltIns = () => {
    templateSnapshot = storedTemplates;
    setStoredTemplates(null);
  };
  // A milestone added to the built-ins since stays, beside the ones that come back.
  const undoRestoreBuiltIns = () =>
    setStoredTemplates((now: unknown) =>
      now === null
        ? templateSnapshot
        : putBackDoc(
            templatesOf(now),
            templatesOf(templateSnapshot),
            templatesOf(null),
            // After the write: this runs while the page renders.
            () => queueMicrotask(keptNote("the template"))
          )
    );

  /* ── Numbers ──────────────────────────────────────────────────────── */

  const stats = useMemo(() => onboardingStats(onboardees, today), [onboardees, today]);
  const verdict = onboardingVerdict(onboardees, today);
  const ramp = useMemo(() => rampCurve(onboardees, today), [onboardees, today]);
  const rampChart = rampText(ramp);
  const rampHasPoint = ramp.some((p) => p.avgPct !== null);
  const mostReached = ramp.reduce((max, p) => Math.max(max, p.reached), 0);
  const markdown = onboardingToMarkdown(onboardees, today);

  // The people as listed, and today: the prompt counts statuses and KPIs
  // with the page's own definitions (overdue and due soon apart; no average
  // below MIN_SAMPLE.average people).
  const promptConfig = useMemo(
    () => ({
      toolName: "Onboarding Speed Tracker",
      prompts: generateOnboardingTrackerPrompts({ onboardees, today }, workspace),
    }),
    [onboardees, today, workspace]
  );

  return (
    <ToolPageWrapper
      toolId="onboarding-tracker"
      title="Onboarding Speed Tracker"
      description="Track milestones, time-to-first-PR, and time-to-productivity for each new hire's ramp."
      category="Team Health & Maturity"
      nextStep={{ preview }}
    >
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="onboarding-tracker"
          markdown={markdown}
          csvData={{
            headers: [
              "Name",
              "Role",
              "Buddy",
              "Start date",
              "Description",
              "Milestone",
              "Target days",
              "Completed at",
              "Days to complete",
              "Notes",
            ],
            rows: onboardingCsvRows(onboardees),
          }}
          jsonData={onboardees}
        />
        <ResetButton
          label="Clear all"
          title="Remove every new joiner?"
          description={`${onboardees.length === 1 ? "1 person" : `${onboardees.length} people`} and their milestones. The milestone template stays.`}
          confirmLabel="Remove everyone"
          doneLabel="Removed every new joiner"
          onReset={reset}
          onUndo={undoReset}
          disabled={preview || onboardees.length === 0}
        />
      </ActionRow>

      {preview && (
        <div>
          <ExampleNotice onClear={clearExample} />
          <p className="-mt-2 mb-4 text-xs text-sub">
            Example: four new joiners at day 5, 20, 45 and 95. Nothing in it is saved, and your own
            people and milestone template stay as they are.
          </p>
        </div>
      )}

      <KpiGrid cols={4} gap="lg">
        <StatCard
          variant="compact"
          icon={UserPlus}
          label="Active onboardees"
          value={
            <>
              {stats.active}
              {stats.active > 0 && (
                <Tally shape="head" count={stats.active} limit={12} className="mt-1 flex" />
              )}
            </>
          }
          hint={activeAside(stats) || undefined}
          valueClassName="text-accent"
        />
        <StatCard
          variant="compact"
          icon={Clock}
          label="Avg time-to-first-PR"
          value={<AvgDays stat={stats.firstPr} mark="first-pr" templates={templates} />}
          hint={avgHint(stats.firstPr)}
        />
        <StatCard
          variant="compact"
          icon={TrendingUp}
          label="Avg time-to-productivity"
          value={<AvgDays stat={stats.productive} mark="productive" templates={templates} />}
          hint={avgHint(stats.productive)}
        />
        <StatCard
          variant="compact"
          icon={AlertTriangle}
          label="Overdue / due-soon milestones"
          value={
            <>
              {`${stats.overdue} / ${stats.dueSoon}`}
              {stats.overdue + stats.dueSoon > 0 && (
                <span className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5" aria-hidden="true">
                  {stats.overdue > 0 && (
                    <Tally shape="sheet" count={stats.overdue} tone="danger" limit={10} />
                  )}
                  {stats.dueSoon > 0 && (
                    <Tally shape="sheet" count={stats.dueSoon} tone="warning" limit={10} />
                  )}
                </span>
              )}
            </>
          }
          hint="past its target day / in the last fifth of its time"
          tone={stats.overdue > 0 ? "danger" : "default"}
        />
      </KpiGrid>

      {onboardees.length > 0 && <p className="mb-4 text-sm font-medium text-text">{verdict}</p>}

      {/* Due soon is no reason for a check-in: it comes round for everyone on plan. */}
      {stats.overdue > 0 && (
        // Amr stands where the warning sign was.
        <CalloutAlert tone="danger" icon={null} className="mb-4">
          <div className="flex items-center gap-3">
            <AmrStill picture={AMR_WAITING_TOO_LONG} size="sm" decorative />
            <div className="min-w-0">
              <strong>{stats.overdue}</strong>{" "}
              {plural(stats.overdue, "milestone is", "milestones are")} overdue: past the target day
              without completion. Consider a check-in.
            </div>
          </div>
        </CalloutAlert>
      )}

      <SectionCard title="Add a new joiner" icon={UserPlus} className="mb-4">
        <div ref={addRef}>
          <PersonForm
            initial={{ name: "", role: "", buddy: "", startDate: today, description: "" }}
            submitLabel="Add onboardee"
            onSave={addOnboardee}
            offerAddToRoster={!preview}
          />
        </div>
        <p className="mt-2 text-xs text-sub">
          {templates.length === 0
            ? "They start with no milestones: the template below is empty."
            : `They start with the ${templates.length} ${plural(templates.length, "milestone", "milestones")} of the template below.`}
        </p>
      </SectionCard>

      {onboardees.length === 0 ? (
        <EmptyState
          picture={AMR_WELCOME_IN}
          icon={UserPlus}
          action={<LoadExampleButton onLoad={loadExample} />}
        >
          No onboardees yet. Add your first new joiner above to start tracking their ramp.
        </EmptyState>
      ) : (
        <div className="space-y-3 mb-6">
          {onboardees.map((p) => (
            <PersonCard
              key={p.id}
              person={p}
              today={today}
              onRoster={Boolean(memberFor(roster, p.memberId, p.name))}
              offerAddToRoster={!preview}
              onToggle={(m) => toggleMilestone(p, m)}
              onPatchMilestone={(m, patch) => patchMilestone(p, m.id, patch)}
              onSaveDetails={(values) => saveDetails(p, values)}
              onAddToRoster={() => linkToRoster(p)}
              onRemove={(button) => removePerson(p, button)}
            />
          ))}
        </div>
      )}

      {onboardees.length > 0 && (
        <SectionCard title="Ramp curve" icon={TrendingUp} className="mb-4">
          {rampHasPoint ? (
            <ChartFigure
              label="Ramp curve"
              summary={rampChart.summary}
              table={rampChart.table}
              caption="Average milestones reached by day"
              plotClassName="h-64 -mx-2"
            >
              <RampCurveChart data={ramp} />
            </ChartFigure>
          ) : (
            <NotEnoughData
              // One of him on the page: the overdue notice above has him first.
              amr={stats.overdue === 0}
              have={mostReached}
              need="average"
              unit={["new joiner", "new joiners"]}
              what="the ramp curve (each day counts the people who have reached it)"
            />
          )}
          <p className="mt-3 text-xs text-sub">
            Time to first PR: {markStatText(stats.firstPr)}. Time to productivity:{" "}
            {markStatText(stats.productive)}.
          </p>
        </SectionCard>
      )}

      <TemplateSection
        templates={templates}
        custom={customTemplates}
        note={
          preview
            ? "While the example is shown, edits here change the example's copy of the template, not yours."
            : undefined
        }
        onChange={writeTemplates}
        onRestoreBuiltIns={restoreBuiltIns}
        onRestoreUndo={undoRestoreBuiltIns}
      />
    </ToolPageWrapper>
  );
}
