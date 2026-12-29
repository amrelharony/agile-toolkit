"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { AmrStill } from "@/components/shared/amr-still";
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
import { InkArt } from "@/components/ink/ink-art";
import { Meter } from "@/components/ink/meter";
import { PersonBadge } from "@/components/ink/person-badge";
import { SeverityTag } from "@/components/ink/severity-tag";
import { Tally } from "@/components/ink/tally";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Pencil, Plus, Trash2, Bug } from "lucide-react";
import { SmartInput } from "@/components/shared/smart-input";
import { useClientToday } from "@/hooks/use-client-today";
import { usePredictedDefault } from "@/lib/predictions/use-predicted-default";
import { generateVulnPrompts } from "@/lib/ai-prompts/vuln-burndown";
import { useShallow } from "zustand/react/shallow";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  Vulnerability as Vuln,
  VulnSeverity as Severity,
  VulnStatus as Status,
} from "@/lib/stores/workspace-types";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { VULN_ACTIONS } from "@/lib/history/event-actions";
import { SEVERITY_SCALE } from "@/lib/utils/severity-color";
import { pressedByKeyboard } from "@/lib/utils/focus-soon";
import { putBack } from "@/lib/utils/put-back";
import { typedNumber } from "@/lib/utils/typed-number";
import { keptNote } from "@/lib/utils/undo-note";
import { removeWithUndo, undoable } from "@/lib/utils/undoable";
import { todayIso } from "@/lib/sprints/series";
import {
  SEVERITY_SLA,
  ageDays,
  byUrgency,
  fixTimeText,
  isOverdue,
  missedDeadline,
  openOverTime,
  shorterDeadline,
  suggestedSla,
  vulnSummary,
  vulnVerdict,
} from "@/lib/vulns/burndown";
import { fmt, plural } from "@/lib/charts/chart-text";
import { focusAfterRemoval } from "../sprint-goal/focus";
import { AMR_CLEAR_ROAD } from "@/lib/mascot/pictures/clear-road";
import { AMR_VULN_BURNDOWN } from "@/lib/mascot/pictures/vuln-burndown";
import { AMR_WAITING_TOO_LONG } from "@/lib/mascot/pictures/waiting-too-long";
import {
  BURST,
  FUSE_LONG,
  GLOBE_MARK,
  HOLES,
  HOLES_USED,
  PATCHED,
  TROWEL,
  WALL_SOUND,
} from "@/lib/ink/drawings/options/vuln-burndown";
import type { InkDrawing } from "@/lib/ink/types";
import { outlined } from "@/lib/ink/unpainted";
import { Fuse } from "./fuse";
import {
  RiskFields,
  SeveritySelect,
  SlaSuggestion,
  UseSlaButton,
  VulnEditor,
  foundError,
  vulnLabel,
} from "./vuln-fields";

// Recharts loads with the chart, not the page; ChartCard's fixed-height box
// reserves the space while it does.
const OpenVulnsChart = dynamic(
  part(() => import("./charts").then((m) => m.OpenVulnsChart)),
  {
    ssr: false,
  }
);

/* ── Types ──────────────────────────────────────────────────────────────── */

interface VulnState {
  vulns: Vuln[];
}

const DEFAULT_STATE: VulnState = { vulns: [] };

const VB_ID = "vulnBurndown:current"; // MUST match VB_ID in vuln-burndown.ts.

// Synced workspace singleton (was isolated usePersisted/localStorage), so MCP
// vuln writes round-trip into the UI. Drop-in [state, setState].
function useVulnBurndown(): [VulnState, (u: VulnState | ((p: VulnState) => VulnState)) => void] {
  const doc = useWorkspaceStore(
    useShallow((s) => (s.vulnBurndowns ?? []).find((d) => d.id === VB_ID))
  );
  const upsert = useWorkspaceStore((s) => s.upsertVulnBurndown);
  const state: VulnState = doc ? { vulns: doc.vulns } : DEFAULT_STATE;
  const setState = (u: VulnState | ((p: VulnState) => VulnState)) => {
    const cur = (useWorkspaceStore.getState().vulnBurndowns ?? []).find((d) => d.id === VB_ID);
    const curState: VulnState = cur ? { vulns: cur.vulns } : DEFAULT_STATE;
    const next = typeof u === "function" ? u(curState) : u;
    upsert({ id: VB_ID, vulns: next.vulns });
  };
  return [state, setState];
}

const SEVERITY_COLOR: Record<Severity, string> = SEVERITY_SCALE;

/** What lives with the risk, in a quiet line. */
const HOLES_LEFT: Record<Severity, InkDrawing> = {
  critical: outlined(HOLES.critical),
  high: outlined(HOLES.high),
  medium: outlined(HOLES.medium),
  low: outlined(HOLES.low),
};

/** The hole it is, with what comes through it; bricked up once it is fixed. */
const wallOf = (v: Vuln): InkDrawing =>
  v.status === "resolved"
    ? PATCHED
    : v.status === "accepted"
      ? HOLES_LEFT[v.severity]
      : (v.exploited ? HOLES_USED : HOLES)[v.severity];

/** Deadlines counted out one by one up to here; more are a share. */
const COUNTED_DEADLINES = 12;

const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In Progress" },
  { value: "resolved", label: "Resolved" },
  { value: "accepted", label: "Accepted" },
];

/** Whole days between two "YYYY-MM-DD" days. */
const dayGap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/* ── Main client ────────────────────────────────────────────────────────── */

export function VulnBurndownClient() {
  const [state, setState] = useVulnBurndown();
  const { log } = useHistoryLogger("vuln-burndown");
  const chartRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // "" in the first HTML, built on another day: a date box's latest day
  // would stay stuck on it.
  const day = useClientToday();
  const today = day || todayIso();

  // Add-form draft state (string-draft for numeric SLA).
  const [cve, setCve] = useState("");
  const [severity, setSeverity] = useState<Severity>("high");
  const [slaDraft, setSlaDraft] = useState<string>(String(SEVERITY_SLA.high));
  const [owner, setOwner] = useState("");
  const [description, setDescription] = useState("");
  // Blank until picked: it then follows today past midnight.
  const [foundOn, setFoundOn] = useState("");
  const [exploited, setExploited] = useState(false);
  const [exposed, setExposed] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const suggested = suggestedSla(severity, { exploited, exposed });

  // Track explicit user edits to SLA so severity-change auto-snap doesn't
  // clobber an intentional value. The previous heuristic (compare to set of
  // default values) collided whenever a user picked a value that happened to
  // match another severity's default (e.g. typed 30 under "low").
  //
  // R11-fix: track which severities have a user-set override instead of
  // a single bool. The previous code reset the bool to false after one
  // severity change — so picking custom for one severity, switching to
  // another, then BACK to the first re-clobbered the custom value.
  // Now: a per-severity Set survives across switches; the override
  // sticks until the user explicitly switches back to the default.
  const slaOverriddenRef = useRef<Set<typeof severity>>(new Set());

  useEffect(() => {
    if (slaOverriddenRef.current.has(severity)) return;
    setSlaDraft(String(suggested));
  }, [severity, suggested]);

  const tidySla = () => {
    const n = typedNumber(slaDraft);
    if (!Number.isFinite(n) || n < 1) {
      // Reset to severity default and treat as unmodified again.
      slaOverriddenRef.current.delete(severity);
      setSlaDraft(String(suggested));
    } else {
      setSlaDraft(String(Math.round(n)));
    }
  };

  const addVuln = () => {
    const sla = typedNumber(slaDraft);
    if (!Number.isFinite(sla) || sla < 1 || foundError(foundOn || today, today)) return;
    const v: Vuln = {
      id: crypto.randomUUID(),
      cve: cve.trim() || undefined,
      severity,
      status: "open",
      openedAt: foundOn || today,
      slaTargetDays: Math.round(sla),
      owner: owner.trim() || undefined,
      description: description.trim() || undefined,
      ...(exploited ? { exploited } : {}),
      ...(exposed ? { exposed } : {}),
    };
    setState((s) => ({ vulns: [v, ...s.vulns] }));
    log(VULN_ACTIONS.VULN_ADDED, {
      vulnId: v.id,
      cve: v.cve,
      severity: v.severity,
      slaTargetDays: v.slaTargetDays,
      owner: v.owner,
      description: v.description,
    });
    setCve("");
    setFoundOn("");
    setExploited(false);
    setExposed(false);
    setOwner("");
    setDescription("");
  };

  const update = (id: string, patch: Partial<Vuln>) => {
    setState((s) => ({
      vulns: s.vulns.map((v) => (v.id === id ? { ...v, ...patch } : v)),
    }));
  };

  /** Close a row's form and give focus back to the button that opened it. */
  const closeEdit = (id: string) => {
    setEditing(null);
    document.getElementById(`vuln-edit-${id}`)?.focus();
  };

  /** Edit from the row's form: the risk, the dates, the deadline and the owner. */
  const saveEdit = (before: Vuln, patch: Partial<Vuln>) => {
    undoable({
      label: `Updated “${vulnLabel(before)}”`,
      kind: "success",
      apply: () => update(before.id, patch),
      revert: () =>
        undoOn(before.id, (v) =>
          putBack(v, before, { ...before, ...patch }, undefined, keptNote(`“${vulnLabel(before)}”`))
        ),
      // Edited twice, one Undo takes back both.
      id: `vuln-edit:${before.id}`,
    });
    closeEdit(before.id);
    log(VULN_ACTIONS.VULN_UPDATED, { vulnId: before.id, fields: Object.keys(patch) });
  };

  /** An Undo on one item, given as it is by then; nothing when it has been removed since. */
  const undoOn = (id: string, fn: (now: Vuln) => Vuln) =>
    setState((s) => ({ vulns: s.vulns.map((v) => (v.id === id ? fn(v) : v)) }));

  // Resolved is stamped with today, also the second time: a vulnerability
  // fixed, found open again and fixed for good took until now, and keeping
  // the first date cut that stretch out of its fix time. A misclick goes
  // back with Undo, date and all.
  const setStatus = (id: string, status: Status) => {
    const prev = state.vulns.find((v) => v.id === id);
    if (!prev || prev.status === status) return;
    const patch = { status, resolvedAt: status === "resolved" ? today : prev.resolvedAt };
    const next = { ...prev, ...patch };
    undoable({
      label: `“${vulnLabel(prev)}” is now ${STATUS_OPTIONS.find((o) => o.value === status)?.label.toLowerCase()}`,
      kind: "success",
      apply: () => update(id, patch),
      // The status and its day; what was edited since stays.
      revert: () =>
        undoOn(id, (v) =>
          v.status === status ? putBack(v, prev, v, ["status", "resolvedAt"]) : v
        ),
      // Its latest status is the one that can be taken back.
      id: `vuln-status:${id}`,
      chain: false,
    });
    if (status === "resolved") {
      log(VULN_ACTIONS.VULN_RESOLVED, {
        vulnId: id,
        cve: prev.cve,
        ageDays: ageDays(next, today),
      });
    } else {
      log(VULN_ACTIONS.VULN_UPDATED, { vulnId: id, fields: ["status"] });
    }
  };

  // Deleted at once, with Undo: the vuln goes back exactly as it was, at its
  // old place in the list.
  const remove = (v: Vuln) => {
    removeWithUndo<Vuln>({
      label: `Deleted “${vulnLabel(v)}”`,
      update: (fn) => setState((s) => ({ vulns: fn(s.vulns) })),
      match: (x) => x.id === v.id,
    });
    log(VULN_ACTIONS.VULN_REMOVED, { vulnId: v.id, cve: v.cve });
  };

  /* ── Aggregations ───────────────────────────────────────────────────── */

  const summary = useMemo(() => vulnSummary(state.vulns, today), [state.vulns, today]);

  // BUG-T9-vuln-burndown-3: separately count vulns that were ACCEPTED
  // (risk-acknowledged, no fix) but are now ≥2× past their SLA target.
  // Surfacing this prevents accepted vulns from aging silently forever
  // when the original acceptance assumed a much shorter exposure
  // window than what actually transpired.
  const acceptedStale = useMemo(
    () =>
      state.vulns.filter((v) => v.status === "accepted" && ageDays(v, today) > v.slaTargetDays * 2)
        .length,
    [state.vulns, today]
  );

  const criticalHigh = useMemo(
    () =>
      state.vulns.filter(
        (v) =>
          (v.severity === "critical" || v.severity === "high") &&
          (v.status === "open" || v.status === "in_progress")
      ).length,
    [state.vulns]
  );

  const chartData = useMemo(() => openOverTime(state.vulns, today), [state.vulns, today]);
  const weekly = chartData.length > 1 && dayGap(chartData[0].date, chartData[1].date) > 1;

  // Smart-default predictor for the SLA-days-for-critical input. The
  // predictor (when registered) suggests a target based on workspace history;
  // the fallback mirrors the static default for critical so chip appears with
  // confidence "none" silently when no predictor is registered.
  const slaCriticalPrediction = usePredictedDefault<number>(
    "vuln-burndown",
    "slaDaysCritical",
    SEVERITY_SLA.critical
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "Vulnerability Burn-Down",
      prompts: generateVulnPrompts({
        vulns: [...state.vulns].sort(byUrgency(today)).map((v) => ({
          cve: v.cve,
          severity: v.severity,
          status: v.status,
          ageDays: ageDays(v, today),
          slaTargetDays: v.slaTargetDays,
          slaBreached: missedDeadline(v, today),
          exploited: v.exploited,
          exposed: v.exposed,
          owner: v.owner,
          description: v.description,
        })),
        summary,
        criticalHigh,
      }),
    }),
    [state.vulns, summary, criticalHigh, today]
  );

  return (
    <ToolPageWrapper
      toolId="vuln-burndown"
      title="Vulnerability Burn-Down"
      description="Track open vulnerabilities by severity over time with SLA aging and stacked-area burn-down chart."
      category="Security & Compliance"
    >
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="vuln-burndown"
          csvData={{
            headers: [
              "CVE",
              "Severity",
              "Status",
              "Opened",
              "Resolved",
              "Age (d)",
              "SLA Target (d)",
              "SLA Breached",
              "Known exploited",
              "Internet-facing",
              "Owner",
              "Description",
            ],
            rows: state.vulns.map((v) => [
              v.cve ?? "",
              v.severity,
              v.status,
              v.openedAt,
              // Opened again it isn't fixed, though it keeps the day of the last fix.
              v.status === "resolved" ? (v.resolvedAt ?? "") : "",
              ageDays(v, today),
              v.slaTargetDays,
              missedDeadline(v, today) ? "YES" : "no",
              v.exploited ? "YES" : "no",
              v.exposed ? "YES" : "no",
              v.owner ?? "",
              v.description ?? "",
            ]),
          }}
          jsonData={state}
          targetRef={chartRef}
        />
      </ActionRow>

      {state.vulns.length > 0 && (
        <div className="mb-4 flex items-center gap-3">
          {(summary.active === 0 || summary.overdue > 0) && (
            <AmrStill
              picture={summary.active === 0 ? AMR_CLEAR_ROAD : AMR_WAITING_TOO_LONG}
              size="sm"
              decorative
            />
          )}
          <p className="min-w-0 text-sm font-medium text-text" data-testid="vuln-verdict">
            {vulnVerdict(summary)}
          </p>
        </div>
      )}

      <KpiGrid cols={[2, 2, 2, 4]}>
        <StatCard
          variant="compact"
          art={summary.active > 0 ? HOLES.medium : WALL_SOUND}
          label="Open"
          value={summary.active}
          valueClassName="text-accent"
        />
        <StatCard
          variant="compact"
          art={summary.overdue > 0 ? BURST : FUSE_LONG}
          label="Overdue now"
          value={summary.overdue}
          tone={summary.overdue > 0 ? "danger" : "default"}
        />
        <StatCard
          variant="compact"
          art={TROWEL}
          label="Half fixed within"
          value={summary.fixTime.medianDays === null ? "—" : fmt(summary.fixTime.medianDays)}
          unit={
            summary.fixTime.medianDays === null
              ? undefined
              : summary.fixTime.medianDays === 1
                ? "day"
                : "days"
          }
          hint={fixTimeText(summary.fixTime)}
        />
        <StatCard
          variant="compact"
          art={criticalHigh > 0 ? HOLES.critical : WALL_SOUND}
          label="Critical + high open"
          value={criticalHigh}
          tone={criticalHigh > 0 ? "warning" : "default"}
        />
        {summary.deadlines.due > 0 && (
          <StatCard
            variant="compact"
            label="Deadlines kept"
            value={
              <>
                <span className="block">
                  {`${summary.deadlines.kept} of ${summary.deadlines.due}`}
                </span>
                {summary.deadlines.due <= COUNTED_DEADLINES ? (
                  <Tally
                    shape="slip"
                    count={summary.deadlines.kept}
                    of={summary.deadlines.due}
                    className="mt-1 flex"
                  />
                ) : (
                  <Meter
                    value={summary.deadlines.kept}
                    max={summary.deadlines.due}
                    small
                    className="my-2"
                  />
                )}
              </>
            }
            hint="Of the ones whose deadline has passed."
          />
        )}
        {/* BUG-T9-vuln-burndown-3: surface accepted-past-SLA so a
            risk acceptance doesn't quietly age past the original
            assumption (2× the SLA target days). */}
        {acceptedStale > 0 && (
          <StatCard
            variant="compact"
            art={HOLES_LEFT.high}
            label="Accepted, past 2× SLA"
            value={acceptedStale}
            tone="warning"
          />
        )}
      </KpiGrid>

      <SectionCard title="Log a vulnerability" icon={Bug} className="mb-6 bg-surface border-border">
        {/* Disabled until hydration: text typed earlier would be lost. */}
        <ReadyFieldset>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1">
              <Label htmlFor="vuln-cve" className="text-xs text-sub">
                CVE (optional)
              </Label>
              <Input
                id="vuln-cve"
                value={cve}
                onChange={(e) => setCve(e.target.value)}
                placeholder="CVE-2024-12345"
                className="bg-bg border-border font-data"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="vuln-severity" className="text-xs text-sub">
                Severity
              </Label>
              <div className="flex items-center gap-2">
                {/* The picture its card will have. */}
                <InkArt
                  drawing={(exploited ? HOLES_USED : HOLES)[severity]}
                  still
                  rich
                  className="h-10 w-10 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <SeveritySelect id="vuln-severity" value={severity} onChange={setSeverity} />
                </div>
              </div>
            </div>
            {/* Blur only tidies what was typed; the box and the buttons inside are the controls. */}
            {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
            <div
              className="space-y-1"
              onBlur={(e) => {
                // Not yet on the way to the button below: setting the box right
                // takes that button away, and the focus with it.
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) tidySla();
              }}
            >
              <Label htmlFor="vuln-sla" className="text-xs text-sub">
                SLA target (days)
              </Label>
              {severity === "critical" ? (
                <SmartInput<number>
                  predicted={slaCriticalPrediction}
                  onAccept={(v) => {
                    slaOverriddenRef.current.add(severity);
                    setSlaDraft(String(v));
                  }}
                  render={({ ghost, chip, onTab }) => (
                    <>
                      <Input
                        id="vuln-sla"
                        aria-describedby="vuln-sla-hint"
                        type="text"
                        inputMode="numeric"
                        value={slaDraft}
                        placeholder={ghost ?? "e.g. 7"}
                        onKeyDown={onTab}
                        onChange={(e) => {
                          slaOverriddenRef.current.add(severity);
                          setSlaDraft(e.target.value);
                        }}
                        className="bg-bg border-border font-data"
                      />
                      {chip}
                    </>
                  )}
                />
              ) : (
                <Input
                  id="vuln-sla"
                  aria-describedby="vuln-sla-hint"
                  type="text"
                  inputMode="numeric"
                  value={slaDraft}
                  onChange={(e) => {
                    slaOverriddenRef.current.add(severity);
                    setSlaDraft(e.target.value);
                  }}
                  placeholder="e.g. 30"
                  className="bg-bg border-border font-data"
                />
              )}
              <p id="vuln-sla-hint" className="text-xs text-sub">
                <SlaSuggestion days={suggested} foundOn={foundOn || today} today={today} />
              </p>
              {typedNumber(slaDraft) !== suggested && (
                <UseSlaButton
                  days={suggested}
                  onUse={() => {
                    slaOverriddenRef.current.delete(severity);
                    setSlaDraft(String(suggested));
                    if (pressedByKeyboard()) document.getElementById("vuln-sla")?.focus();
                  }}
                />
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="vuln-owner" className="text-xs text-sub">
                Owner (optional)
              </Label>
              <Input
                id="vuln-owner"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                placeholder="Team or DRI"
                className="bg-bg border-border"
              />
            </div>
            <RiskFields
              idPrefix="vuln"
              today={day}
              foundOn={foundOn || day}
              onFoundOn={setFoundOn}
              exploited={exploited}
              onExploited={setExploited}
              exposed={exposed}
              onExposed={setExposed}
            />
            <div className="col-span-full space-y-1">
              <Label htmlFor="vuln-description" className="text-xs text-sub">
                Description (optional)
              </Label>
              <Textarea
                id="vuln-description"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Affected component, exploit details, observed impact..."
                className="bg-bg border-border text-sm"
              />
            </div>
            <div className="flex items-end">
              <Button
                onClick={addVuln}
                className="gap-2 w-full bg-accent text-bg hover:bg-accent/90"
              >
                <Plus className="w-4 h-4" />
                Add vuln
              </Button>
            </div>
          </div>
        </ReadyFieldset>
      </SectionCard>

      {chartData.length > 0 && (
        <ChartCard
          title="Open vulns over time (by severity)"
          icon={Bug}
          height={300}
          chartContainerRef={chartRef}
          className="mb-6"
          summary={`${plural(summary.active, "vulnerability", "vulnerabilities")} open today; the most at once was ${Math.max(...chartData.map((d) => d.total))}, ${weekly ? "read once a week" : "day by day"}. Accepted risks are left out.`}
          table={{
            columns: [weekly ? "Week ending" : "Day", "Critical", "High", "Medium", "Low", "Total"],
            rows: chartData.map((d) => [d.date, d.critical, d.high, d.medium, d.low, d.total]),
          }}
        >
          <OpenVulnsChart data={chartData} colors={SEVERITY_COLOR} />
        </ChartCard>
      )}

      <div ref={listRef} className="space-y-2">
        {state.vulns
          .slice()
          .sort(byUrgency(today))
          .map((v, at) => {
            const age = ageDays(v, today);
            const breaching = isOverdue(v, today);
            const suggested = shorterDeadline(v);
            return (
              <Card key={v.id} className="bg-surface border-border">
                <CardContent className="p-3 space-y-2">
                  <div className="flex gap-3">
                    <InkArt
                      drawing={wallOf(v)}
                      still
                      rich
                      className="h-10 w-10 shrink-0 sm:h-12 sm:w-12"
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-start gap-2">
                        {/* The fuses of the list stand under each other, to compare. */}
                        <div className="min-w-0 flex-1 basis-64 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <SeverityTag severity={v.severity}>
                              <span className="capitalize">{v.severity}</span>
                            </SeverityTag>
                            {v.exploited && (
                              <Badge
                                variant="outline"
                                className="border-danger/40 text-xs text-danger"
                              >
                                Exploited
                              </Badge>
                            )}
                            {v.exposed && (
                              <Badge variant="outline" className="gap-1 text-xs text-sub">
                                <InkArt drawing={GLOBE_MARK} still className="h-4 w-4 shrink-0" />
                                Internet-facing
                              </Badge>
                            )}
                            {v.cve && (
                              <span className="min-w-0 font-data text-xs text-text">{v.cve}</span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="flex items-center gap-1.5">
                              <Fuse age={age} sla={v.slaTargetDays} status={v.status} />
                              <span
                                className={
                                  "font-data text-xs " + (breaching ? "text-danger" : "text-sub")
                                }
                                title={`Age ${age}d / SLA ${v.slaTargetDays}d`}
                              >
                                {age}d / {v.slaTargetDays}d
                                {breaching && <span className="sr-only"> (past SLA)</span>}
                              </span>
                            </span>
                            {suggested !== null && (
                              <span className="text-xs text-danger">
                                Suggested: {plural(suggested, "day")}
                              </span>
                            )}
                            {v.owner && (
                              <span className="flex min-w-0 items-center gap-1.5 text-xs text-sub">
                                <PersonBadge name={v.owner} className="h-7 w-7 shrink-0" />
                                <span className="min-w-0 break-words">@{v.owner}</span>
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="ml-auto flex items-center gap-2">
                          <Select
                            value={v.status}
                            onValueChange={(s) => setStatus(v.id, s as Status)}
                          >
                            <SelectTrigger
                              className="h-8 w-36 bg-bg border-border text-xs capitalize"
                              aria-label={`Status for ${vulnLabel(v)}`}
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
                            id={`vuln-edit-${v.id}`}
                            onClick={() => setEditing(editing === v.id ? null : v.id)}
                            aria-expanded={editing === v.id}
                            aria-label={`Edit ${vulnLabel(v)}`}
                            className="text-sub hover:text-text min-touch-coarse"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            data-remove-vuln
                            onClick={() => {
                              remove(v);
                              focusAfterRemoval(listRef, "[data-remove-vuln]", at, () =>
                                document.getElementById("vuln-cve")
                              );
                            }}
                            className="text-sub hover:text-danger min-touch-coarse"
                            aria-label={`Remove ${vulnLabel(v)}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                      {v.description && (
                        <div className="text-xs text-sub whitespace-pre-wrap break-words">
                          {v.description}
                        </div>
                      )}
                    </div>
                  </div>
                  {editing === v.id && (
                    <VulnEditor
                      vuln={v}
                      today={today}
                      onSave={(patch) => saveEdit(v, patch)}
                      onCancel={() => closeEdit(v.id)}
                    />
                  )}
                </CardContent>
              </Card>
            );
          })}
        {state.vulns.length === 0 && (
          <EmptyState picture={AMR_VULN_BURNDOWN} icon={Bug}>
            No vulnerabilities tracked. Log one above to start the burn-down.
          </EmptyState>
        )}
      </div>
    </ToolPageWrapper>
  );
}
