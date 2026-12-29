"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChartSketch } from "@/components/charts/chart-sketch";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ActionRow } from "@/components/shared/action-row";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { StatCard } from "@/components/shared/stat-card";
import { SectionCard } from "@/components/shared/section-card";
import { EmptyState } from "@/components/shared/empty-state";
import { part } from "@/components/shared/page-part";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Siren, Activity, CheckCircle2, ShieldAlert } from "lucide-react";
import { Meter } from "@/components/ink/meter";
import { CRACKED, RECOVERY, REPORTS, SIREN } from "@/lib/ink/drawings/options/incident-commander";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { INCIDENT_ACTIONS } from "@/lib/history/event-actions";
import {
  focusFirstInvalid,
  focusInView,
  unreadableInputs,
  unreadableMessage,
} from "@/lib/utils/form";
import { putBack } from "@/lib/utils/put-back";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { undoable } from "@/lib/utils/undoable";
import { useHydrated } from "@/hooks/use-hydrated";
import { useRequiredBoxes } from "@/hooks/use-required-boxes";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { generateIncidentCommanderPrompts } from "@/lib/ai-prompts/incident-commander";
import { enoughData } from "@/lib/analytics/min-sample";
import { mannKendall } from "@/lib/analytics/trend-test";
import {
  minutesText,
  recoveryMinutes,
  recoverySummary,
  startError,
  statusPatch,
  urgentText,
  weeklyStarts,
} from "@/lib/incidents/recovery";
import { withSeverity } from "@/lib/incidents/severity";
import { AMR_NO_INCIDENT } from "@/lib/mascot/pictures/no-incident";
import type { Incident, IncidentStatus, Severity, TimelineEntry } from "./types";
import {
  SEVERITY_BADGE_CLASS,
  SEVERITY_LABEL,
  SEVERITY_MATRIX,
  STATUS_BADGE_CLASS,
} from "./constants";
import { mttrHours, nowIso, statusEntryText, toLocalInput } from "./helpers";
import { useIncidentCommander } from "./use-incident-commander";
import { ActiveIncidentCard } from "./components/active-incident-card";
import { LadderRails, LadderStep, UrgentMonth, WeekLine } from "./components/incident-art";
import { SeveritySelect } from "./components/severity-select";
import { focusAfterRemoval } from "../sprint-goal/focus";
import { pText } from "@/lib/analytics/p-text";

// Recharts loads with the survival chart, not the page.
const RecoveryChart = dynamic(
  part(() => import("./charts").then((m) => m.RecoveryChart)),
  {
    ssr: false,
    loading: () => <ChartSketch />,
  }
);

interface IncidentDraft {
  title: string;
  severity: Severity;
  commander: string;
  scribe: string;
  description: string;
  /** A datetime-local value; blank means now. */
  startedAt: string;
}

function emptyDraft(): IncidentDraft {
  return {
    title: "",
    severity: "sev3",
    commander: "",
    scribe: "",
    description: "",
    startedAt: "",
  };
}

const shortTitle = ({ title }: Incident) => (title.length > 40 ? `${title.slice(0, 39)}…` : title);

export function IncidentCommanderClient() {
  const [state, setState] = useIncidentCommander();
  const { log } = useHistoryLogger("incident-commander");
  const [draft, setDraft] = useState<IncidentDraft>(emptyDraft);
  const [now, setNow] = useState<number>(() => Date.now());
  const hydrated = useHydrated();

  // Live MTTR ticker for active incidents — updates every 10s.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(id);
  }, []);

  const formRef = useRef<HTMLDivElement>(null);
  const needs = useRequiredBoxes(formRef, { title: draft.title }, { title: "Name the incident." });
  // A start with a part missing: its box gives "", which is saved as now.
  const [startUnread, setStartUnread] = useState<string | null>(null);
  const draftStartError = draft.startedAt ? startError(draft.startedAt, now + 60_000) : startUnread;
  // The buttons that move or remove an incident go with it: focus follows it.
  const { refFor, returnTo } = useReturnFocus();
  const cardsRef = useRef<HTMLDivElement>(null);
  const titleBox = () => document.getElementById("ic-title");

  const addIncident = () => {
    // Bound user-controlled strings before persisting. Incident commander
    // boards run live; a runaway paste could trash multi-week incident
    // history if localStorage's 5 MB quota is exceeded.
    const title = draft.title.trim().slice(0, 240);
    if (!needs.filled()) return;
    const [unread] = unreadableInputs(formRef.current);
    setStartUnread(unread ? unreadableMessage(unread) : null);
    if (unread) return focusInView(unread);
    if (draft.startedAt && draftStartError) return focusFirstInvalid(formRef.current);
    const incident: Incident = {
      id: crypto.randomUUID(),
      title,
      severity: draft.severity,
      status: "active",
      openedAt: draft.startedAt ? new Date(draft.startedAt).toISOString() : nowIso(),
      commander: draft.commander.trim().slice(0, 120) || undefined,
      scribe: draft.scribe.trim().slice(0, 120) || undefined,
      description: draft.description.trim().slice(0, 4000) || undefined,
      timeline: [],
    };
    setState((s) => ({ incidents: [incident, ...s.incidents] }));
    log(INCIDENT_ACTIONS.INCIDENT_OPENED, {
      incidentId: incident.id,
      title: incident.title,
      severity: incident.severity,
      commander: incident.commander,
      scribe: incident.scribe,
      description: incident.description,
    });
    setDraft(emptyDraft());
  };

  const patchIncident = (id: string, fn: (i: Incident) => Incident) =>
    setState((s) => ({ incidents: s.incidents.map((i) => (i.id === id ? fn(i) : i)) }));

  // Each change below takes back only its own fields and line on Undo: the
  // incident goes on meanwhile, and what others set or wrote since stays.
  const markStatus = (id: string, status: IncidentStatus) => {
    const prev = state.incidents.find((i) => i.id === id);
    if (!prev || prev.status === status) return;
    // Stamps when it was mitigated and resolved. A slip would stop the clock
    // at the wrong time, so it can be undone.
    const at = nowIso();
    const patch = statusPatch(prev, status, at);
    // A change goes on the timeline, under the commander who declares it.
    const entry: TimelineEntry = {
      id: crypto.randomUUID(),
      ts: at,
      author: prev.commander ?? "anonymous",
      text: statusEntryText(status),
    };
    undoable({
      label: `“${shortTitle(prev)}” is now ${status}`,
      kind: "success",
      apply: () => patchIncident(id, (i) => ({ ...i, ...patch, timeline: [...i.timeline, entry] })),
      // Only this change: its own line, its status and its times. What was
      // logged since stays, and so does a status set since.
      revert: () =>
        patchIncident(id, (i) => ({
          ...putBack(
            i,
            prev,
            { ...prev, ...patch },
            i.status === status ? ["status", "mitigatedAt", "resolvedAt"] : ["mitigatedAt"]
          ),
          timeline: i.timeline.filter((e) => e.id !== entry.id),
        })),
      // Its latest status is the one that can be taken back: the first one
      // undone before it would leave a mitigated incident with no time.
      id: `incident-status:${id}`,
      chain: false,
    });
    if (status === "resolved") {
      // Its card goes. It can be reopened from the list, when it is on it.
      returnTo(recent.some((i) => i.id === id) ? `reopen:${id}` : "title", { keepPlace: true });
      log(INCIDENT_ACTIONS.INCIDENT_RESOLVED, { incidentId: id });
    } else {
      if (prev.status === "resolved") returnTo(`resolve:${id}`, { keepPlace: true });
      log(INCIDENT_ACTIONS.INCIDENT_UPDATED, { incidentId: id, status });
    }
  };

  /** The first level is a guess, so it moves as the team learns more. */
  const setSeverity = (id: string, severity: Severity) => {
    const prev = state.incidents.find((i) => i.id === id);
    if (!prev || prev.severity === severity) return;
    const note = { id: crypto.randomUUID(), ts: nowIso(), author: prev.commander ?? "anonymous" };
    undoable({
      label: `“${shortTitle(prev)}” is now ${SEVERITY_LABEL[severity]}`,
      kind: "success",
      // Changed twice, one Undo goes back to the first level.
      id: `incident-severity:${id}`,
      apply: () => patchIncident(id, (i) => withSeverity(i, severity, note) ?? i),
      revert: () =>
        patchIncident(id, (i) => ({
          ...putBack(i, prev, { ...prev, severity }),
          timeline: i.timeline.filter((e) => e.id !== note.id),
        })),
    });
    log(INCIDENT_ACTIONS.INCIDENT_UPDATED, { incidentId: id, severity });
  };

  /** Trouble often starts before anyone declares it, so the start can be moved. */
  const setStart = (id: string, openedAt: string) => {
    const prev = state.incidents.find((i) => i.id === id);
    if (!prev || prev.openedAt === openedAt) return;
    undoable({
      label: `Moved the start of “${shortTitle(prev)}”`,
      kind: "success",
      apply: () => patchIncident(id, (i) => ({ ...i, openedAt })),
      revert: () => patchIncident(id, (i) => putBack(i, prev, { ...prev, openedAt })),
      // Moved twice, one Undo goes back to the first start.
      id: `incident-start:${id}`,
    });
    log(INCIDENT_ACTIONS.INCIDENT_UPDATED, { incidentId: id, fields: ["openedAt"] });
  };

  // Deleting an incident (with its whole timeline) was instant and
  // permanent; it now offers Undo.
  const removeIncident = (id: string) => {
    const index = state.incidents.findIndex((i) => i.id === id);
    const inc = state.incidents[index];
    if (!inc) return;
    undoable({
      label: `Deleted “${shortTitle(inc)}”`,
      apply: () => {
        setState((s) => ({ incidents: s.incidents.filter((i) => i.id !== id) }));
        log(INCIDENT_ACTIONS.INCIDENT_RESET, { incidentId: id, title: inc.title });
      },
      // Back at its old position (unless something already put it back).
      revert: () =>
        setState((s) => {
          if (s.incidents.some((i) => i.id === id)) return s;
          const incidents = [...s.incidents];
          incidents.splice(Math.min(index, incidents.length), 0, inc);
          return { incidents };
        }),
    });
  };

  const assignRole = (id: string, role: "commander" | "scribe", value: string) => {
    const trimmed = value.trim();
    setState((s) => ({
      incidents: s.incidents.map((i) => (i.id === id ? { ...i, [role]: trimmed || undefined } : i)),
    }));
    log(INCIDENT_ACTIONS.ROLE_ASSIGNED, {
      incidentId: id,
      role,
      value: trimmed || null,
    });
  };

  const addTimelineEntry = (id: string, author: string, text: string) => {
    // Cap each timeline entry — long incidents can accumulate hundreds, and
    // a paste-bomb in one entry would otherwise pin the timeline scroll
    // view and dominate the export.
    const trimmedText = text.trim().slice(0, 2000);
    if (!trimmedText) return;
    const entry: TimelineEntry = {
      id: crypto.randomUUID(),
      ts: nowIso(),
      author: author.trim().slice(0, 80) || "anonymous",
      text: trimmedText,
    };
    setState((s) => ({
      incidents: s.incidents.map((i) =>
        i.id === id ? { ...i, timeline: [...i.timeline, entry] } : i
      ),
    }));
    log(INCIDENT_ACTIONS.TIMELINE_LOGGED, {
      incidentId: id,
      entryId: entry.id,
      author: entry.author,
    });
  };

  const active = useMemo(
    () => state.incidents.filter((i) => i.status !== "resolved"),
    [state.incidents]
  );
  const recent = useMemo(
    () =>
      [...state.incidents]
        .sort((a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime())
        .slice(0, 10),
    [state.incidents]
  );

  // Bucket `now` to the hour so bySeverity recomputes only when the
  // hour rolls over, not every 10s tick (which would invalidate downstream
  // memos like promptConfig on every interval fire).
  const nowHourBucket = Math.floor(now / 3600000);

  // Severity counts over the last 30 days.
  const bySeverity = useMemo<Record<Severity, number>>(() => {
    const cutoff = nowHourBucket * 3600000 - 30 * 24 * 60 * 60 * 1000;
    const counts: Record<Severity, number> = {
      sev1: 0,
      sev2: 0,
      sev3: 0,
      sev4: 0,
    };
    for (const i of state.incidents) {
      if (new Date(i.openedAt).getTime() >= cutoff) counts[i.severity] += 1;
    }
    return counts;
  }, [state.incidents, nowHourBucket]);

  // Read to the minute, so the 10-second tick doesn't rework it each time.
  const nowMinute = Math.floor(now / 60_000) * 60_000;
  const recovery = useMemo(
    () => recoverySummary(state.incidents, nowMinute),
    [state.incidents, nowMinute]
  );

  const incidentTrend = useMemo(() => {
    const weeks = weeklyStarts(state.incidents, nowHourBucket * 3600000);
    return enoughData(weeks.length, "trend") ? { ...mannKendall(weeks), weeks } : null;
  }, [state.incidents, nowHourBucket]);

  // The recovery times in the list share one scale: the longest among them.
  const longestRecovery = useMemo(
    () => Math.max(0, ...recent.map((i) => recoveryMinutes(i) ?? 0)),
    [recent]
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "Incident Commander",
      prompts: generateIncidentCommanderPrompts({
        incidents: state.incidents.map((i) => ({
          title: i.title,
          severity: i.severity,
          status: i.status,
          openedAt: i.openedAt,
          resolvedAt: i.resolvedAt,
          commander: i.commander,
          scribe: i.scribe,
          description: i.description,
          timelineCount: i.timeline.length,
        })),
        openCount: active.length,
        recovery: urgentText(recovery.urgent),
        bySeverity,
      }),
    }),
    [state.incidents, active.length, recovery, bySeverity]
  );

  return (
    <ToolPageWrapper
      toolId="incident-commander"
      title="Incident Commander"
      description="Live-incident scaffolding with severity matrix, comms templates, and timeline log. Built for engineering leaders."
      category="Incidents & Reliability"
    >
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="incident-commander"
          csvData={{
            headers: [
              "Title",
              "Severity",
              "Status",
              "Started",
              "Mitigated",
              "Resolved",
              "Commander",
              "Scribe",
              "Timeline #",
              "Recovery (min)",
              "MTTR (h)",
              "Description",
            ],
            rows: state.incidents.map((i) => [
              i.title,
              i.severity,
              i.status,
              i.openedAt,
              i.mitigatedAt ?? "",
              i.resolvedAt ?? "",
              i.commander ?? "",
              i.scribe ?? "",
              i.timeline.length,
              recoveryMinutes(i) ?? "",
              mttrHours(i)?.toFixed(2) ?? "",
              i.description ?? "",
            ]),
          }}
          jsonData={state}
        />
      </ActionRow>

      <KpiGrid cols={4} gap="lg">
        <StatCard
          variant="compact"
          art={SIREN}
          label="Open"
          value={active.length}
          hint="active or mitigated"
          tone={active.length > 0 ? "danger" : "default"}
        />
        <StatCard
          variant="compact"
          art={RECOVERY}
          label="Half recover within"
          value={recovery.urgent.median === null ? "—" : minutesText(recovery.urgent.median)}
          hint={urgentText(recovery.urgent)}
        />
        <StatCard
          variant="compact"
          art={CRACKED}
          label="SEV-1/2 (30d)"
          value={
            <span className="flex flex-wrap items-end gap-x-3 gap-y-1">
              {bySeverity.sev1 + bySeverity.sev2}
              {bySeverity.sev1 + bySeverity.sev2 > 0 && (
                <UrgentMonth incidents={state.incidents} now={nowHourBucket * 3600000} />
              )}
            </span>
          }
          hint={`${bySeverity.sev1} sev1 · ${bySeverity.sev2} sev2`}
          tone={bySeverity.sev1 + bySeverity.sev2 > 0 ? "warning" : "default"}
        />
        <StatCard
          variant="compact"
          art={REPORTS}
          label="Total (30d)"
          value={bySeverity.sev1 + bySeverity.sev2 + bySeverity.sev3 + bySeverity.sev4}
          hint="all severities"
        />
      </KpiGrid>

      {incidentTrend && (
        <div className="flex flex-wrap items-center gap-2 mb-4">
          {incidentTrend.significant ? (
            <span
              className={`inline-flex items-center gap-2 text-xs px-2 py-1 rounded-md border ${
                incidentTrend.trend === "up"
                  ? "border-danger/40 text-danger bg-danger/10"
                  : "border-success/40 text-success bg-success/10"
              }`}
            >
              <WeekLine weeks={incidentTrend.weeks} />
              Weekly incidents trending {incidentTrend.trend} significantly
              <span className="opacity-60">· {pText(incidentTrend.pValue, 3)}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 text-xs px-2 py-1 rounded-md border border-border text-sub bg-surface">
              <WeekLine weeks={incidentTrend.weeks} />
              Weekly incident trend: no significant change
            </span>
          )}
        </div>
      )}

      {recovery.all.recovered > 0 && (
        <SectionCard title="How long recovery takes" icon={Activity} className="mb-6">
          <p className="mb-3 text-xs text-sub">
            From the start until mitigated, or resolved when it was never marked mitigated.
            Incidents that started in the last 12 months; one still active counts as not recovered
            yet.
          </p>
          {enoughData(recovery.all.incidents, "distribution") && (
            <div className="mb-3 h-40 -mx-2" aria-hidden="true">
              <RecoveryChart data={recovery.curve} />
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Recovery time by severity</caption>
              <thead>
                <tr className="border-b border-border text-sub">
                  <th scope="col" className="py-2 pr-3">
                    Severity
                  </th>
                  <th scope="col" className="py-2 pr-3">
                    Recovered
                  </th>
                  <th scope="col" className="py-2 pr-3">
                    Half within
                  </th>
                  <th scope="col" className="py-2">
                    9 in 10 within
                  </th>
                </tr>
              </thead>
              <tbody className="font-data">
                {[...recovery.rows, { ...recovery.all, severity: null }].map((r) => (
                  <tr key={r.severity ?? "all"} className="border-b border-border last:border-b-0">
                    <th scope="row" className="py-2 pr-3 font-medium text-text">
                      {r.severity ? SEVERITY_LABEL[r.severity] : "All"}
                    </th>
                    <td className="py-2 pr-3">
                      {r.recovered} of {r.incidents}
                    </td>
                    <td className="py-2 pr-3">{r.median === null ? "—" : minutesText(r.median)}</td>
                    <td className="py-2">{r.p90 === null ? "—" : minutesText(r.p90)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-sub">
            A dash means fewer than five incidents, or too many still active. A few long incidents
            move these times by chance, so read the incidents before calling a change progress.
          </p>
        </SectionCard>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6">
        <SectionCard title="Declare an incident" icon={Plus} titleSize="lg">
          {/* Disabled until hydration: text typed earlier would be lost. */}
          <ReadyFieldset>
            <div ref={formRef} className="space-y-3">
              <div>
                <Label htmlFor="ic-title" className="text-xs text-sub">
                  Title
                </Label>
                <Input
                  id="ic-title"
                  ref={refFor("title")}
                  aria-invalid={needs.missing.title ? true : undefined}
                  aria-describedby={needs.missing.title ? "ic-title-error" : undefined}
                  value={draft.title}
                  onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") addIncident();
                  }}
                  placeholder="e.g. Checkout 500s spiking"
                  className="bg-surface border-border"
                />
                {needs.missing.title && (
                  <p id="ic-title-error" role="alert" className="mt-1.5 text-xs text-danger">
                    {needs.missing.title}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label htmlFor="ic-sev" className="text-xs text-sub">
                    Severity
                  </Label>
                  <SeveritySelect
                    id="ic-sev"
                    value={draft.severity}
                    onChange={(severity) => setDraft((d) => ({ ...d, severity }))}
                  />
                </div>
                <div>
                  <Label htmlFor="ic-cmd" className="text-xs text-sub">
                    Commander
                  </Label>
                  <Input
                    id="ic-cmd"
                    value={draft.commander}
                    onChange={(e) => setDraft((d) => ({ ...d, commander: e.target.value }))}
                    placeholder="optional"
                    className="bg-surface border-border"
                  />
                </div>
                <div>
                  <Label htmlFor="ic-scribe" className="text-xs text-sub">
                    Scribe
                  </Label>
                  <Input
                    id="ic-scribe"
                    value={draft.scribe}
                    onChange={(e) => setDraft((d) => ({ ...d, scribe: e.target.value }))}
                    placeholder="optional"
                    className="bg-surface border-border"
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="ic-desc" className="text-xs text-sub">
                  Description (optional)
                </Label>
                <Textarea
                  id="ic-desc"
                  value={draft.description}
                  onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                  rows={2}
                  placeholder="What's the user-visible symptom? Any blast-radius hints?"
                  className="bg-surface border-border resize-none text-xs"
                />
              </div>
              <Field
                label="Started (blank for now)"
                hint="Set it when the trouble began before you declared it."
                error={draftStartError ?? undefined}
              >
                {(props) => (
                  <Input
                    {...props}
                    type="datetime-local"
                    // Not in the server HTML: its minute can be over by hydration.
                    max={hydrated ? toLocalInput(new Date(now).toISOString()) : undefined}
                    value={draft.startedAt}
                    onChange={(e) => {
                      setStartUnread(null);
                      setDraft((d) => ({ ...d, startedAt: e.target.value }));
                    }}
                    className="bg-surface border-border font-data"
                  />
                )}
              </Field>
              <Button
                onClick={addIncident}
                className="gap-2 bg-accent text-bg hover:bg-accent/90 w-full"
              >
                <Siren className="w-4 h-4" aria-hidden="true" />
                Declare incident
              </Button>
            </div>
          </ReadyFieldset>
        </SectionCard>

        <SectionCard title="Severity matrix" icon={ShieldAlert} titleSize="lg">
          {/* A ladder: the worse it is, the higher its rung. */}
          <ul className="relative isolate pb-3 pt-1 text-xs">
            <LadderRails />
            {SEVERITY_MATRIX.map((m, i) => (
              <li key={m.sev} className="flex min-h-[4.75rem] items-center gap-3 print:min-h-0">
                <LadderStep severity={m.sev} index={i} />
                <Badge
                  variant="outline"
                  className={`${SEVERITY_BADGE_CLASS[m.sev]} font-data shrink-0`}
                >
                  {SEVERITY_LABEL[m.sev]}
                </Badge>
                <span className="py-2 text-sub">
                  <span className="block text-text">
                    {m.effect[0].toUpperCase() + m.effect.slice(1)}
                  </span>
                  {m.rule}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-sub">
            Between two? Take the higher one. You can change it on the incident as you learn more.
          </p>
        </SectionCard>
      </div>

      {active.length === 0 ? (
        <EmptyState picture={AMR_NO_INCIDENT} icon={CheckCircle2} className="mb-6">
          No active incidents. When a new one is declared it will appear here with timeline log and
          comms templates.
        </EmptyState>
      ) : (
        <div ref={cardsRef} className="space-y-4 mb-6">
          {active.map((incident, index) => (
            <ActiveIncidentCard
              key={incident.id}
              incident={incident}
              now={now}
              onSetSeverity={setSeverity}
              onMarkStatus={markStatus}
              onSetStart={setStart}
              onAssignRole={assignRole}
              onRemove={(id) => {
                removeIncident(id);
                focusAfterRemoval(cardsRef, "[data-delete-incident]", index, titleBox);
              }}
              resolveRef={refFor(`resolve:${incident.id}`)}
              onAddTimelineEntry={addTimelineEntry}
            />
          ))}
        </div>
      )}

      {recent.length > 0 && (
        <SectionCard title="Recent incidents" titleSize="lg">
          <div className="overflow-x-auto -mx-4 px-4">
            <table className="w-full text-xs min-w-full md:min-w-[640px] print:min-w-0">
              <thead>
                <tr className="text-left text-sub border-b border-border">
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2 pr-3">Severity</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Started</th>
                  <th className="py-2 pr-3">Recovery</th>
                  <th className="py-2 pr-3">Commander</th>
                  <th className="py-2 pr-3 w-10 print:hidden"></th>
                </tr>
              </thead>
              <tbody>
                {recent.map((i) => {
                  const m = recoveryMinutes(i);
                  return (
                    <tr key={i.id} className="border-b border-border">
                      {/* The one place a resolved incident's title can be read. */}
                      <td className="min-w-40 py-2 pr-3 text-text [overflow-wrap:anywhere]">
                        {i.title}
                      </td>
                      <td className="py-2 pr-3">
                        {i.status === "resolved" ? (
                          <SeveritySelect
                            label={`Severity of ${i.title}`}
                            value={i.severity}
                            onChange={(severity) => setSeverity(i.id, severity)}
                            picture={false}
                            className="h-7 w-24 px-2 font-data text-xs"
                          />
                        ) : (
                          <Badge
                            variant="outline"
                            className={`${SEVERITY_BADGE_CLASS[i.severity]} font-data`}
                          >
                            {SEVERITY_LABEL[i.severity]}
                          </Badge>
                        )}
                      </td>
                      <td className="py-2 pr-3">
                        <Badge variant="outline" className={STATUS_BADGE_CLASS[i.status]}>
                          {i.status}
                        </Badge>
                      </td>
                      <td className="py-2 pr-3 font-data text-sub">
                        {new Date(i.openedAt).toLocaleString()}
                      </td>
                      <td className="py-2 pr-3 font-data">
                        {m === null ? "—" : minutesText(m)}
                        {m !== null && longestRecovery > 0 && (
                          <Meter small value={m} max={longestRecovery} className="mt-1 w-20" />
                        )}
                      </td>
                      <td className="py-2 pr-3 text-sub">{i.commander ?? "—"}</td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap print:hidden">
                        {i.status === "resolved" && (
                          <Button
                            ref={refFor(`reopen:${i.id}`)}
                            variant="ghost"
                            size="sm"
                            onClick={() => markStatus(i.id, "active")}
                            aria-label={`Reopen ${i.title}`}
                            className="h-7 px-2 text-xs text-sub hover:text-text min-touch-coarse"
                          >
                            Reopen
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          data-remove-row
                          onClick={(e) =>
                            removeFocusedRow(e.currentTarget, () => removeIncident(i.id), titleBox)
                          }
                          aria-label={`Remove ${i.title}`}
                          className="h-7 w-7 p-0 text-sub hover:text-danger"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </ToolPageWrapper>
  );
}
