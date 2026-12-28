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
import { EmptyState } from "@/components/shared/empty-state";
import { part } from "@/components/shared/page-part";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useClientToday } from "@/hooks/use-client-today";
import { Plus, Trash2, Eye, Clock, Layers, Pencil } from "lucide-react";
import { ageDays } from "@/lib/analytics/backlog";
import {
  a11yFixTimeText,
  a11ySummary,
  a11yVerdict,
  byUrgency,
  issueLabel,
  missedHint,
  openByDay,
} from "@/lib/a11y/issues";
import { countsForNoLevel, criterionText, findCriterion } from "@/lib/a11y/wcag";
import { plural } from "@/lib/charts/chart-text";
import { putBack } from "@/lib/utils/put-back";
import { keptNote } from "@/lib/utils/undo-note";
import { removeWithUndo, undoable } from "@/lib/utils/undoable";
import { generateA11yPrompts } from "@/lib/ai-prompts/a11y-tracker";
import { useShallow } from "zustand/react/shallow";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  A11yIssue,
  A11ySeverity as Severity,
  A11yStatus as Status,
} from "@/lib/stores/workspace-types";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { A11Y_ACTIONS } from "@/lib/history/event-actions";
import { AMR_A11Y } from "@/lib/mascot/pictures/a11y";
import { SEVERITY_SCALE } from "@/lib/utils/severity-color";
import { tint } from "@/lib/utils/theme-color";
import { todayLocalISO } from "@/lib/utils/formatters";
import { useRequiredBoxes } from "@/hooks/use-required-boxes";
import { focusAfterRemoval } from "../sprint-goal/focus";
import { CriterionInput, FoundOnField, IssueEditor, foundError } from "./issue-editor";

// Recharts loads with the chart, not the page. ChartCard reserves the
// chart's height while the chunk loads.
const A11yOpenIssuesChart = dynamic(
  part(() => import("./charts").then((m) => m.A11yOpenIssuesChart)),
  {
    ssr: false,
  }
);

/* ── Types ──────────────────────────────────────────────────────────────── */

interface A11yState {
  issues: A11yIssue[];
}

const DEFAULT_STATE: A11yState = { issues: [] };

const AT_ID = "a11yTracker:current"; // MUST match AT_ID in a11y-tracker.ts.

// Synced workspace singleton (was isolated usePersisted/localStorage), so MCP
// issue writes round-trip into the UI. Drop-in [state, setState].
function useA11yTracker(): [A11yState, (u: A11yState | ((p: A11yState) => A11yState)) => void] {
  const doc = useWorkspaceStore(
    useShallow((s) => (s.a11yTrackers ?? []).find((d) => d.id === AT_ID))
  );
  const upsert = useWorkspaceStore((s) => s.upsertA11yTracker);
  const state: A11yState = doc ? { issues: doc.issues } : DEFAULT_STATE;
  const setState = (u: A11yState | ((p: A11yState) => A11yState)) => {
    const cur = (useWorkspaceStore.getState().a11yTrackers ?? []).find((d) => d.id === AT_ID);
    const curState: A11yState = cur ? { issues: cur.issues } : DEFAULT_STATE;
    const next = typeof u === "function" ? u(curState) : u;
    upsert({ id: AT_ID, issues: next.issues });
  };
  return [state, setState];
}

const SEVERITY_OPTIONS: { value: Severity; label: string }[] = [
  { value: "critical", label: "Critical" },
  { value: "serious", label: "Serious" },
  { value: "moderate", label: "Moderate" },
  { value: "minor", label: "Minor" },
];

const SEVERITY_COLOR: Record<Severity, string> = {
  critical: SEVERITY_SCALE.critical,
  serious: SEVERITY_SCALE.high,
  moderate: SEVERITY_SCALE.medium,
  minor: SEVERITY_SCALE.low,
};

const SEVERITY_RANK: Record<Severity, number> = {
  critical: 4,
  serious: 3,
  moderate: 2,
  minor: 1,
};

const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In Progress" },
  { value: "resolved", label: "Resolved" },
];

/** " (AA)" after a criterion, or that its level isn't known; nothing for a best practice. */
const levelText = (criterion: string): string => {
  const known = findCriterion(criterion);
  if (known) return ` (${known.level})`;
  return countsForNoLevel(criterion) ? "" : " (level not known)";
};

/** Longer histories are read once a week (lib/analytics/backlog). */
const isWeekly = (rows: { date: string }[]) =>
  rows.length > 1 && Date.parse(rows[1].date) - Date.parse(rows[0].date) > 86_400_000 * 2;

/* ── Main client ────────────────────────────────────────────────────────── */

export function A11yTrackerClient() {
  const [state, setState] = useA11yTracker();
  const { log } = useHistoryLogger("a11y-tracker");
  const chartRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  // "" in the first HTML, built on another day: a date box's latest day
  // would stay stuck on it.
  const day = useClientToday();
  const today = day || todayLocalISO();

  // Add-form draft state.
  const [component, setComponent] = useState("");
  const [wcagCriterion, setWcagCriterion] = useState("");
  const [severity, setSeverity] = useState<Severity>("serious");
  const [description, setDescription] = useState("");
  // Blank until picked: it then follows today past midnight.
  const [foundOn, setFoundOn] = useState("");
  const [editing, setEditing] = useState<string | null>(null);

  const needs = useRequiredBoxes(
    formRef,
    { component, wcagCriterion },
    { component: "Name the component.", wcagCriterion: "Enter a criterion." }
  );

  const addIssue = () => {
    if (!needs.filled() || foundError(foundOn || today, today)) return;
    const issue: A11yIssue = {
      id: crypto.randomUUID(),
      component: component.trim(),
      wcagCriterion: criterionText(wcagCriterion),
      severity,
      status: "open",
      openedAt: foundOn || today,
      description: description.trim() || undefined,
    };
    setState((s) => ({ issues: [issue, ...s.issues] }));
    log(A11Y_ACTIONS.ISSUE_ADDED, {
      issueId: issue.id,
      component: issue.component,
      wcagCriterion: issue.wcagCriterion,
      severity: issue.severity,
      description: issue.description,
    });
    setComponent("");
    setWcagCriterion("");
    setDescription("");
    setFoundOn("");
    setSeverity("serious");
  };

  const update = (id: string, patch: Partial<A11yIssue>) =>
    setState((s) => ({ issues: s.issues.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));

  /** An Undo on one issue, given as it is by then; nothing when it has been removed since. */
  const undoOn = (id: string, fn: (now: A11yIssue) => A11yIssue) =>
    setState((s) => ({ issues: s.issues.map((i) => (i.id === id ? fn(i) : i)) }));

  /** Close a row's form and give focus back to the button that opened it. */
  const closeEdit = (id: string) => {
    setEditing(null);
    document.getElementById(`a11y-edit-${id}`)?.focus();
  };

  const saveEdit = (before: A11yIssue, patch: Partial<A11yIssue>) => {
    undoable({
      label: `Updated “${issueLabel(before)}”`,
      kind: "success",
      apply: () => update(before.id, patch),
      revert: () =>
        undoOn(before.id, (i) =>
          putBack(
            i,
            before,
            { ...before, ...patch },
            undefined,
            keptNote(`“${issueLabel(before)}”`)
          )
        ),
      // Edited twice, one Undo takes back both.
      id: `a11y-edit:${before.id}`,
    });
    closeEdit(before.id);
    log(A11Y_ACTIONS.ISSUE_UPDATED, { issueId: before.id, fields: Object.keys(patch) });
  };

  // Resolved is stamped with today, also the second time: an issue fixed,
  // found again and fixed for good took until now. A misclick goes back with
  // Undo, date and all.
  const setStatus = (id: string, status: Status) => {
    const prev = state.issues.find((i) => i.id === id);
    if (!prev || prev.status === status) return;
    const resolvedAt = status === "resolved" ? today : prev.resolvedAt;
    undoable({
      label: `“${issueLabel(prev)}” is now ${STATUS_OPTIONS.find((o) => o.value === status)?.label.toLowerCase()}`,
      kind: "success",
      apply: () => update(id, { status, resolvedAt }),
      // The status and its day; what was edited since stays.
      revert: () =>
        undoOn(id, (i) =>
          i.status === status ? putBack(i, prev, i, ["status", "resolvedAt"]) : i
        ),
      // Its latest status is the one that can be taken back.
      id: `a11y-status:${id}`,
      chain: false,
    });
    if (status === "resolved") {
      log(A11Y_ACTIONS.ISSUE_RESOLVED, {
        issueId: id,
        component: prev.component,
        wcagCriterion: prev.wcagCriterion,
        ageDays: ageDays({ ...prev, status, resolvedAt }, today),
      });
    } else {
      log(A11Y_ACTIONS.ISSUE_UPDATED, { issueId: id, fields: ["status"] });
    }
  };

  // Deleted at once, with Undo: the issue goes back exactly as it was, at
  // its old place in the list.
  const remove = (i: A11yIssue) => {
    removeWithUndo<A11yIssue>({
      label: `Deleted “${issueLabel(i)}”`,
      update: (fn) => setState((s) => ({ issues: fn(s.issues) })),
      match: (x) => x.id === i.id,
    });
    log(A11Y_ACTIONS.ISSUE_REMOVED, {
      issueId: i.id,
      component: i.component,
      wcagCriterion: i.wcagCriterion,
    });
  };

  /* ── Aggregations ───────────────────────────────────────────────────── */

  const summary = useMemo(() => a11ySummary(state.issues, today), [state.issues, today]);
  const failing = summary.failing.A.length + summary.failing.AA.length;

  const bySeverity = useMemo(() => {
    const counts: Record<Severity, number> = {
      critical: 0,
      serious: 0,
      moderate: 0,
      minor: 0,
    };
    for (const i of state.issues) {
      if (i.status === "resolved") continue;
      counts[i.severity]++;
    }
    return counts;
  }, [state.issues]);

  const componentsAffected = useMemo(
    () => new Set(state.issues.filter((i) => i.status !== "resolved").map((i) => i.component)).size,
    [state.issues]
  );

  // Open issues by component (group by component, list issue count + worst severity).
  const componentRollup = useMemo(() => {
    const map = new Map<string, { count: number; worst: Severity }>();
    for (const i of state.issues) {
      if (i.status === "resolved") continue;
      const cur = map.get(i.component);
      if (!cur) {
        map.set(i.component, { count: 1, worst: i.severity });
      } else {
        cur.count++;
        if (SEVERITY_RANK[i.severity] > SEVERITY_RANK[cur.worst]) {
          cur.worst = i.severity;
        }
      }
    }
    return Array.from(map.entries())
      .map(([component, v]) => ({ component, ...v }))
      .sort((a, b) => {
        const r = SEVERITY_RANK[b.worst] - SEVERITY_RANK[a.worst];
        if (r !== 0) return r;
        return b.count - a.count;
      });
  }, [state.issues]);

  const chartData = useMemo(() => openByDay(state.issues, today), [state.issues, today]);
  const weekly = isWeekly(chartData);

  const promptConfig = useMemo(
    () => ({
      toolName: "Accessibility Audit Tracker",
      prompts: generateA11yPrompts({
        issues: [...state.issues].sort(byUrgency(today)).map((i) => ({
          component: i.component,
          wcagCriterion: i.wcagCriterion,
          severity: i.severity,
          status: i.status,
          level:
            findCriterion(i.wcagCriterion)?.level ??
            (countsForNoLevel(i.wcagCriterion) ? "none" : undefined),
          ageDays: ageDays(i, today),
          description: i.description,
        })),
        totalOpen: summary.open,
        bySeverity: { ...bySeverity },
        componentsAffected,
        verdict: a11yVerdict(summary),
        fixTime: a11yFixTimeText(summary.fixTime),
      }),
    }),
    [state.issues, summary, bySeverity, componentsAffected, today]
  );

  return (
    <ToolPageWrapper
      toolId="a11y-tracker"
      title="Accessibility Audit Tracker"
      description="Log WCAG issues by severity, see which 2.2 criteria and levels they miss, and watch the open ones go down over time."
      category="Security & Compliance"
    >
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="a11y-tracker"
          csvData={{
            headers: [
              "Component",
              "WCAG Criterion",
              "Criterion Name",
              "Level",
              "Severity",
              "Status",
              "Opened",
              "Resolved",
              "Age (d)",
              "Description",
            ],
            rows: state.issues.map((i) => [
              i.component,
              i.wcagCriterion,
              findCriterion(i.wcagCriterion)?.name ?? "",
              findCriterion(i.wcagCriterion)?.level ?? "",
              i.severity,
              i.status,
              i.openedAt,
              // Opened again it isn't fixed, though it keeps the day of the last fix.
              i.status === "resolved" ? (i.resolvedAt ?? "") : "",
              ageDays(i, today),
              i.description ?? "",
            ]),
          }}
          jsonData={state}
          targetRef={chartRef}
        />
      </ActionRow>

      {state.issues.length > 0 && (
        <p className="mb-4 text-sm font-medium text-text" data-testid="a11y-verdict">
          {a11yVerdict(summary)}
        </p>
      )}

      <KpiGrid cols={4}>
        <StatCard
          variant="compact"
          icon={Eye}
          label="Open issues"
          value={summary.open}
          valueClassName="text-accent"
        />
        <StatCard
          variant="compact"
          label="Critical / Serious"
          value={bySeverity.critical + bySeverity.serious}
          tone={bySeverity.critical + bySeverity.serious > 0 ? "danger" : "default"}
        />
        <StatCard
          variant="compact"
          label="A and AA criteria missed"
          value={failing === 0 && summary.noLevel > 0 ? "—" : failing}
          hint={missedHint(summary)}
          tone={failing > 0 ? "danger" : "default"}
        />
        <StatCard
          variant="compact"
          icon={Clock}
          label="Half fixed within"
          value={summary.fixTime.medianDays ?? "—"}
          unit={
            summary.fixTime.medianDays === null
              ? undefined
              : summary.fixTime.medianDays === 1
                ? "day"
                : "days"
          }
          hint={a11yFixTimeText(summary.fixTime)}
        />
      </KpiGrid>

      <SectionCard title="Log a11y issue" icon={Eye} className="mb-6 bg-surface border-border">
        {/* Disabled until hydration: text typed earlier would be lost. */}
        <ReadyFieldset>
          <div ref={formRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1">
              <Label htmlFor="a11y-component" className="text-xs text-sub">
                Component
              </Label>
              <Input
                id="a11y-component"
                value={component}
                onChange={(e) => setComponent(e.target.value)}
                placeholder="Header, ProductCard, Modal..."
                className="bg-bg border-border"
                aria-invalid={needs.missing.component ? true : undefined}
                aria-describedby={needs.missing.component ? "a11y-component-error" : undefined}
              />
              {needs.missing.component && (
                <p id="a11y-component-error" role="alert" className="text-xs text-danger">
                  {needs.missing.component}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="a11y-wcag" className="text-xs text-sub">
                WCAG criterion
              </Label>
              <CriterionInput
                id="a11y-wcag"
                value={wcagCriterion}
                onChange={setWcagCriterion}
                error={needs.missing.wcagCriterion}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="a11y-severity" className="text-xs text-sub">
                Severity
              </Label>
              <Select value={severity} onValueChange={(v) => setSeverity(v as Severity)}>
                <SelectTrigger id="a11y-severity" className="bg-bg border-border capitalize">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SEVERITY_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <FoundOnField today={day} value={foundOn || day} onChange={setFoundOn} />
            <div className="sm:col-span-2 lg:col-span-3 space-y-1">
              <Label htmlFor="a11y-description" className="text-xs text-sub">
                Description (optional)
              </Label>
              <Textarea
                id="a11y-description"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What fails, who's affected, repro steps..."
                className="bg-bg border-border text-sm"
              />
            </div>
            <div className="flex items-end sm:col-span-2 lg:col-span-1">
              <Button
                onClick={addIssue}
                className="gap-2 w-full bg-accent text-bg hover:bg-accent/90"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Add issue
              </Button>
            </div>
          </div>
        </ReadyFieldset>
      </SectionCard>

      {chartData.length > 0 && (
        <ChartCard
          title="Open issues over time (by severity)"
          icon={Eye}
          height={280}
          chartContainerRef={chartRef}
          className="mb-6"
          summary={`${plural(summary.open, "issue")} open today; the most at once was ${Math.max(...chartData.map((d) => d.total))}, read ${weekly ? "once a week" : "day by day"}.`}
          table={{
            columns: [
              weekly ? "Week ending" : "Day",
              "Critical",
              "Serious",
              "Moderate",
              "Minor",
              "Total",
            ],
            rows: chartData.map((d) => [
              d.date,
              d.critical,
              d.serious,
              d.moderate,
              d.minor,
              d.total,
            ]),
          }}
        >
          <A11yOpenIssuesChart data={chartData} severityColor={SEVERITY_COLOR} />
        </ChartCard>
      )}

      {componentRollup.length > 0 && (
        <SectionCard
          title="Open issues by component"
          titleSuffix={plural(componentsAffected, "component")}
          icon={Layers}
          className="mb-6 bg-surface border-border"
        >
          <ul className="divide-y divide-border">
            {componentRollup.map((c) => (
              <li
                key={c.component}
                className="flex items-center justify-between gap-3 py-2 text-xs"
              >
                <span className="text-text font-medium truncate">{c.component}</span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className="font-data text-sub">{c.count} open</span>
                  <Badge
                    variant="outline"
                    className="font-data text-xs capitalize"
                    style={{
                      color: SEVERITY_COLOR[c.worst],
                      borderColor: tint(SEVERITY_COLOR[c.worst], 40),
                    }}
                  >
                    worst: {c.worst}
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}

      <div ref={listRef} className="space-y-2">
        {state.issues
          .slice()
          .sort(byUrgency(today))
          .map((i, at) => (
            <Card key={i.id} className="bg-surface border-border">
              <CardContent className="p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className="font-data uppercase tracking-wider text-xs"
                    style={{
                      color: SEVERITY_COLOR[i.severity],
                      borderColor: tint(SEVERITY_COLOR[i.severity], 40),
                    }}
                  >
                    {i.severity}
                  </Badge>
                  <span className="min-w-0 font-data text-xs text-text">
                    WCAG {i.wcagCriterion}
                    {levelText(i.wcagCriterion)}
                  </span>
                  <span className="text-text font-medium text-sm flex-1 basis-40 min-w-0 [overflow-wrap:anywhere]">
                    {i.component}
                  </span>
                  <span className="text-xs text-sub font-data">{ageDays(i, today)}d</span>
                  <Select value={i.status} onValueChange={(v) => setStatus(i.id, v as Status)}>
                    <SelectTrigger
                      className="h-8 w-32 bg-bg border-border text-xs capitalize"
                      aria-label={`Status for ${issueLabel(i)}`}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUS_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    variant="ghost"
                    size="sm"
                    id={`a11y-edit-${i.id}`}
                    onClick={() => setEditing(editing === i.id ? null : i.id)}
                    aria-expanded={editing === i.id}
                    aria-label={`Edit ${issueLabel(i)}`}
                    className="text-sub hover:text-text min-touch-coarse"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    data-remove-issue
                    onClick={() => {
                      remove(i);
                      focusAfterRemoval(listRef, "[data-remove-issue]", at, () =>
                        document.getElementById("a11y-component")
                      );
                    }}
                    className="text-sub hover:text-danger min-touch-coarse"
                    aria-label={`Remove issue ${issueLabel(i)}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
                {i.description && (
                  <div className="text-xs text-sub whitespace-pre-wrap break-words">
                    {i.description}
                  </div>
                )}
                {editing === i.id && (
                  <IssueEditor
                    issue={i}
                    today={today}
                    onSave={(patch) => saveEdit(i, patch)}
                    onCancel={() => closeEdit(i.id)}
                  />
                )}
              </CardContent>
            </Card>
          ))}
        {state.issues.length === 0 && (
          <EmptyState picture={AMR_A11Y} icon={Eye}>
            No accessibility issues logged. Add a component + WCAG criterion above to start tracking
            remediation.
          </EmptyState>
        )}
      </div>
    </ToolPageWrapper>
  );
}
