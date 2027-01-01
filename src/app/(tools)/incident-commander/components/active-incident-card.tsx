"use client";

/**
 * Card for one active/mitigated incident: elapsed-time clock, its severity,
 * commander/scribe assignment (saved on blur, once typed in), copyable Slack
 * + email comms templates, the timeline log, and mitigate/resolve/delete
 * controls.
 */

import { useRef, useState } from "react";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Siren, Clock, CheckCircle2 } from "lucide-react";
import { CopyButton } from "@/components/ui/copy-button";
import type { Incident, IncidentStatus, Severity } from "../types";
import { SEVERITY_BADGE_CLASS, SEVERITY_LABEL, STATUS_BADGE_CLASS } from "../constants";
import { formatDuration, nextUpdateLine, toLocalInput } from "../helpers";
import { recoveredAt, startError } from "@/lib/incidents/recovery";
import { SeveritySelect } from "./severity-select";
import { focusPastDisabled } from "@/lib/utils/focus-soon";
import { useRequiredBoxes } from "@/hooks/use-required-boxes";

export function ActiveIncidentCard({
  incident,
  now,
  onSetSeverity,
  onMarkStatus,
  onAssignRole,
  onSetStart,
  onRemove,
  onAddTimelineEntry,
  resolveRef,
}: {
  incident: Incident;
  now: number;
  onSetSeverity: (id: string, severity: Severity) => void;
  onMarkStatus: (id: string, status: IncidentStatus) => void;
  onAssignRole: (id: string, role: "commander" | "scribe", value: string) => void;
  onSetStart: (id: string, openedAt: string) => void;
  onRemove: (id: string) => void;
  onAddTimelineEntry: (id: string, author: string, text: string) => void;
  /** Its "Mark resolved" button, for the focus of an incident reopened. */
  resolveRef?: (el: HTMLElement | null) => void;
}) {
  const [author, setAuthor] = useState("");
  const [entryText, setEntryText] = useState("");
  const entryRef = useRef<HTMLDivElement>(null);
  const entryNeeds = useRequiredBoxes(entryRef, { entryText }, { entryText: "Say what happened." });
  // Typed here, saved on leaving the field; null shows the saved name. A box
  // left without typing in it saves nothing: it would write the name it was
  // opened with over the one another tab has set since.
  const [roleDraft, setRoleDraft] = useState<{ commander?: string; scribe?: string }>({});
  const saveRole = (role: "commander" | "scribe") => {
    const typed = roleDraft[role];
    if (typed !== undefined && typed.trim() !== (incident[role] ?? "")) {
      onAssignRole(incident.id, role, typed);
    }
    setRoleDraft((d) => ({ ...d, [role]: undefined }));
  };

  // The clock stops when users are well again.
  const over = recoveredAt(incident);
  const elapsedMs = (over ? Date.parse(over) : now) - Date.parse(incident.openedAt);

  // Typed here, saved on leaving the field; null shows the saved start.
  const [startDraft, setStartDraft] = useState<string | null>(null);
  const start = startDraft ?? toLocalInput(incident.openedAt);
  const badStart =
    startDraft === null ? null : startError(startDraft, now, over, incident.timeline);
  const saveStart = () => {
    if (startDraft === null || badStart) return;
    if (startDraft !== toLocalInput(incident.openedAt)) {
      onSetStart(incident.id, new Date(startDraft).toISOString());
    }
    setStartDraft(null);
  };

  const slackTemplate =
    `:rotating_light: ${SEVERITY_LABEL[incident.severity]} INCIDENT — ${incident.title}\n` +
    `Status: ${incident.status}\n` +
    `Commander: ${incident.commander ?? "(unassigned)"} · Scribe: ${incident.scribe ?? "(unassigned)"}\n` +
    `Started: ${new Date(incident.openedAt).toLocaleString()}\n` +
    `Updates will follow in this thread.`;

  const emailTemplate =
    `Subject: [${SEVERITY_LABEL[incident.severity]}] ${incident.title}\n\n` +
    `Team,\n\nWe are currently responding to a ${SEVERITY_LABEL[incident.severity]} incident: ${incident.title}.\n` +
    `Incident commander: ${incident.commander ?? "TBD"}.\n` +
    `Scribe: ${incident.scribe ?? "TBD"}.\n` +
    `Status: ${incident.status}.\n\n` +
    nextUpdateLine(incident);

  const submitEntry = () => {
    if (!entryNeeds.filled()) return;
    onAddTimelineEntry(incident.id, author, entryText);
    setEntryText("");
  };

  return (
    <SectionCard
      title={incident.title}
      icon={Siren}
      iconClassName={
        incident.severity === "sev1" || incident.severity === "sev2"
          ? "text-danger"
          : "text-warning"
      }
      titleSize="lg"
      titleSuffix={
        <span className="flex items-center gap-2">
          <Badge
            variant="outline"
            className={`${SEVERITY_BADGE_CLASS[incident.severity]} font-data`}
          >
            {SEVERITY_LABEL[incident.severity]}
          </Badge>
          <Badge variant="outline" className={STATUS_BADGE_CLASS[incident.status]}>
            {incident.status}
          </Badge>
        </span>
      }
      actions={
        <div className="flex items-center gap-2">
          <span className="font-data text-sm text-accent">
            <Clock className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />
            <span className="sr-only">{over ? "Recovered after: " : "Elapsed time: "}</span>
            {formatDuration(elapsedMs)}
          </span>
        </div>
      }
    >
      <div className="space-y-4">
        {incident.description && (
          <p className="text-xs text-sub whitespace-pre-wrap break-words">{incident.description}</p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <Label htmlFor={`ic-${incident.id}-severity`} className="text-xs text-sub">
              Severity
            </Label>
            <SeveritySelect
              id={`ic-${incident.id}-severity`}
              value={incident.severity}
              onChange={(severity) => onSetSeverity(incident.id, severity)}
            />
          </div>
          <div>
            <Label htmlFor={`ic-${incident.id}-commander`} className="text-xs text-sub">
              Commander
            </Label>
            <Input
              id={`ic-${incident.id}-commander`}
              value={roleDraft.commander ?? incident.commander ?? ""}
              onChange={(e) => setRoleDraft((d) => ({ ...d, commander: e.target.value }))}
              onBlur={() => saveRole("commander")}
              placeholder="Assign commander…"
              className="bg-surface border-border"
            />
          </div>
          <div>
            <Label htmlFor={`ic-${incident.id}-scribe`} className="text-xs text-sub">
              Scribe
            </Label>
            <Input
              id={`ic-${incident.id}-scribe`}
              value={roleDraft.scribe ?? incident.scribe ?? ""}
              onChange={(e) => setRoleDraft((d) => ({ ...d, scribe: e.target.value }))}
              onBlur={() => saveRole("scribe")}
              placeholder="Assign scribe…"
              className="bg-surface border-border"
            />
          </div>
          <Field label="Started" error={badStart ?? undefined}>
            {(props) => (
              <Input
                {...props}
                type="datetime-local"
                max={toLocalInput(new Date(now).toISOString())}
                value={start}
                onChange={(e) => setStartDraft(e.target.value)}
                onBlur={saveStart}
                className="bg-surface border-border font-data"
              />
            )}
          </Field>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-md border border-border bg-bg p-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs uppercase tracking-wider text-sub">Slack template</span>
              <CopyButton
                text={slackTemplate}
                variant="ghost"
                size="sm"
                announcement="Slack template copied"
                errorMessage="Couldn't copy the slack template"
                aria-label="Copy Slack template"
                className="h-6 px-2 text-xs text-sub hover:text-accent [&_svg]:size-3"
              />
            </div>
            <pre className="text-xs text-text whitespace-pre-wrap break-words font-data">
              {slackTemplate}
            </pre>
          </div>
          <div className="rounded-md border border-border bg-bg p-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs uppercase tracking-wider text-sub">Email template</span>
              <CopyButton
                text={emailTemplate}
                variant="ghost"
                size="sm"
                announcement="Email template copied"
                errorMessage="Couldn't copy the email template"
                aria-label="Copy email template"
                className="h-6 px-2 text-xs text-sub hover:text-accent [&_svg]:size-3"
              />
            </div>
            <pre className="text-xs text-text whitespace-pre-wrap break-words font-data">
              {emailTemplate}
            </pre>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs uppercase tracking-wider text-sub">
              Timeline ({incident.timeline.length})
            </span>
          </div>
          {incident.timeline.length === 0 && (
            <p className="text-xs text-sub italic mb-2">
              No entries yet. Log status updates as the incident unfolds.
            </p>
          )}
          {incident.timeline.length > 0 && (
            <ul className="space-y-1.5 mb-3 max-h-48 overflow-y-auto pr-2">
              {incident.timeline.map((e) => (
                <li key={e.id} className="text-xs border-l-2 border-accent/40 pl-2">
                  <span className="font-data text-sub mr-2">
                    {new Date(e.ts).toLocaleTimeString()}
                  </span>
                  <span className="text-accent mr-2">{e.author}:</span>
                  <span className="text-text whitespace-pre-wrap break-words">{e.text}</span>
                </li>
              ))}
            </ul>
          )}
          <div ref={entryRef} className="flex flex-col sm:flex-row gap-2">
            <Input
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="Author"
              className="bg-surface border-border sm:w-32"
              aria-label="Timeline entry author"
            />
            <Input
              value={entryText}
              onChange={(e) => setEntryText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") submitEntry();
              }}
              placeholder="Status update…"
              className="bg-surface border-border flex-1"
              aria-label="Timeline entry text"
              aria-invalid={entryNeeds.missing.entryText ? true : undefined}
              aria-describedby={
                entryNeeds.missing.entryText ? `ic-${incident.id}-entry-error` : undefined
              }
            />
            <Button onClick={submitEntry} className="gap-2 bg-accent text-bg hover:bg-accent/90">
              <Plus className="w-4 h-4" aria-hidden="true" /> Entry
            </Button>
          </div>
          {entryNeeds.missing.entryText && (
            <p
              id={`ic-${incident.id}-entry-error`}
              role="alert"
              className="mt-1.5 text-xs text-danger"
            >
              {entryNeeds.missing.entryText}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
          {incident.status !== "mitigated" && incident.status !== "resolved" && (
            <Button
              variant="outline"
              size="sm"
              onClick={(e) => {
                // Back to active takes its place, and the other way round.
                focusPastDisabled(e.currentTarget);
                onMarkStatus(incident.id, "mitigated");
              }}
              className="border-border text-sub hover:border-warning/50 hover:text-warning"
            >
              Mark mitigated
            </Button>
          )}
          {incident.status === "mitigated" && (
            <Button
              variant="outline"
              size="sm"
              onClick={(e) => {
                focusPastDisabled(e.currentTarget);
                onMarkStatus(incident.id, "active");
              }}
              className="border-border text-sub hover:text-text"
            >
              Back to active
            </Button>
          )}
          {incident.status !== "resolved" && (
            <Button
              ref={resolveRef}
              size="sm"
              onClick={() => onMarkStatus(incident.id, "resolved")}
              className="gap-2 bg-success/15 text-success hover:bg-success/20 border border-success/40"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              Mark resolved
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            data-delete-incident
            onClick={() => onRemove(incident.id)}
            className="ml-auto text-sub hover:text-danger"
            aria-label={`Delete ${incident.title}`}
          >
            <Trash2 className="w-4 h-4 mr-1" aria-hidden="true" /> Delete
          </Button>
        </div>
      </div>
    </SectionCard>
  );
}
