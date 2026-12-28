"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ActionRow } from "@/components/shared/action-row";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { StatCard } from "@/components/shared/stat-card";
import { SectionCard } from "@/components/shared/section-card";
import { EmptyState } from "@/components/shared/empty-state";
import { useInlineEdit } from "@/components/shared/inline-item-editor";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Pencil, Trash2, Shield, AlertTriangle } from "lucide-react";
import { generateThreatModelPrompts } from "@/lib/ai-prompts/threat-model";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { THREAT_MODEL_ACTIONS } from "@/lib/history/event-actions";
import { AMR_THREAT_MODEL } from "@/lib/mascot/pictures/threat-model";
import { requiredErrors, type Validation } from "@/lib/utils/form";
import { todayLocalISO } from "@/lib/utils/formatters";
import { removeWithUndo } from "@/lib/utils/undoable";
import { useShallow } from "zustand/react/shallow";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useRequiredBoxes } from "@/hooks/use-required-boxes";
import { focusAfterRemoval } from "../sprint-goal/focus";
import type {
  Workspace,
  Threat,
  ThreatStride as Stride,
  ThreatStatus as Status,
} from "@/lib/stores/workspace-types";

/* ── Types ──────────────────────────────────────────────────────────────── */

interface ThreatModelState {
  threats: Threat[];
}

const DEFAULT_STATE: ThreatModelState = { threats: [] };

const TM_ID = "threatModel:current"; // MUST match TM_ID in threat-model.ts.

// Synced workspace singleton (was isolated usePersisted/localStorage), so MCP
// threat writes round-trip into the UI. Drop-in [state, setState] over the
// workspace store — the rest of the component is unchanged.
function useThreatModel(): [
  ThreatModelState,
  (u: ThreatModelState | ((p: ThreatModelState) => ThreatModelState)) => void,
] {
  const doc = useWorkspaceStore(
    useShallow((s) => (s.threatModels ?? []).find((d) => d.id === TM_ID))
  );
  const upsert = useWorkspaceStore((s) => s.upsertThreatModel);
  const state: ThreatModelState = doc ? { threats: doc.threats } : DEFAULT_STATE;
  const setState = (u: ThreatModelState | ((p: ThreatModelState) => ThreatModelState)) => {
    const cur = (useWorkspaceStore.getState().threatModels ?? []).find((d) => d.id === TM_ID);
    const curState: ThreatModelState = cur ? { threats: cur.threats } : DEFAULT_STATE;
    const next = typeof u === "function" ? u(curState) : u;
    upsert({ id: TM_ID, threats: next.threats });
  };
  return [state, setState];
}

const STRIDE_OPTIONS: { value: Stride; label: string }[] = [
  { value: "spoofing", label: "Spoofing" },
  { value: "tampering", label: "Tampering" },
  { value: "repudiation", label: "Repudiation" },
  { value: "information_disclosure", label: "Information Disclosure" },
  { value: "denial_of_service", label: "Denial of Service" },
  { value: "elevation_of_privilege", label: "Elevation of Privilege" },
];

const STRIDE_TAG: Record<Stride, string> = {
  spoofing: "S",
  tampering: "T",
  repudiation: "R",
  information_disclosure: "I",
  denial_of_service: "D",
  elevation_of_privilege: "E",
};

const STRIDE_LABEL: Record<Stride, string> = Object.fromEntries(
  STRIDE_OPTIONS.map((o) => [o.value, o.label])
) as Record<Stride, string>;

/**
 * Normalise a possibly-stale persisted category into a valid Stride.
 * A hand-edited localStorage payload (or a schema migration that left
 * an old category alias behind) used to render the badge as
 * "undefined · undefined" — masking the threat entirely. Default to
 * `spoofing` so the row remains visible and editable.
 */
function safeStride(value: unknown): Stride {
  if (typeof value === "string" && value in STRIDE_TAG) {
    return value as Stride;
  }
  return "spoofing";
}

const SEVERITY_COLOR: Record<number, string> = {
  1: "#34d399",
  2: "#a3e635",
  3: "#facc15",
  4: "#f59e0b",
  5: "#ef4444",
};

const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "mitigating", label: "Mitigating" },
  { value: "mitigated", label: "Mitigated" },
  { value: "accepted", label: "Accepted" },
];

/* ── Local draft hook for editable text fields ──────────────────────────── */

function useDraftField(value: string, commit: (next: string) => void) {
  const [draft, setDraft] = useState(value);
  const lastRef = useRef(value);
  const draftRef = useRef(value);
  const inputRef = useRef<HTMLElement | null>(null);
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  }, [commit]);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  useEffect(() => {
    // Skip the resync if the user is currently typing into this field —
    // mid-edit clobbering would wipe in-progress text. We also skip if the
    // upstream value already matches what we last committed.
    const active = typeof document !== "undefined" ? document.activeElement : null;
    if (inputRef.current && active === inputRef.current) return;
    if (value === lastRef.current) return;
    setDraft(value);
    lastRef.current = value;
  }, [value]);
  // On unmount, flush any uncommitted draft so unmounting the row (e.g. via
  // re-sort) doesn't lose typing.
  useEffect(() => {
    return () => {
      if (draftRef.current !== lastRef.current) {
        commitRef.current(draftRef.current);
      }
    };
  }, []);
  const onBlur = () => {
    if (draft !== lastRef.current) {
      lastRef.current = draft;
      commit(draft);
    } else if (value !== draft) {
      // Changed in another tab while this box had the focus, and not typed in.
      lastRef.current = value;
      setDraft(value);
    }
  };
  return { draft, setDraft, onBlur, inputRef };
}

/* ── What a threat is: its service, category and severity ────────────────── */

type ThreatBasics = Pick<Threat, "service" | "category" | "severity">;

function validateBasics(d: ThreatBasics): Validation<ThreatBasics, "service"> {
  const service = d.service.trim();
  return service
    ? { ok: true, values: { ...d, service } }
    : { ok: false, errors: requiredErrors({ service }, { service: "Name the service." }) };
}

/** Edited in place of the row's first line, with the boxes of "New threat". */
function BasicsEditor({
  t,
  onSave,
  onCancel,
}: {
  t: Threat;
  onSave: (next: ThreatBasics) => void;
  onCancel: () => void;
}) {
  const form = useItemForm<ThreatBasics, ThreatBasics, "service">({
    // A category or severity that can't be read shows as the row shows it.
    initial: () => ({
      service: t.service,
      category: safeStride(t.category),
      severity: Math.min(5, Math.max(1, Number(t.severity) || 3)),
    }),
    validate: validateBasics,
    onSave,
    resetOnSave: false,
  });
  const { draft, update, errors, formRef } = form;
  useEffect(() => {
    formRef.current?.querySelector("input")?.focus();
  }, [formRef]);
  return (
    <div role="group" aria-label={`Edit ${t.service} threat`}>
      <ItemForm form={form} submitLabel="Save" onCancel={onCancel}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Service" error={errors.service} required>
            {(props) => (
              <Input
                {...props}
                value={draft.service}
                onChange={(e) => update({ service: e.target.value })}
                className="bg-bg border-border"
              />
            )}
          </Field>
          <Field label="STRIDE category">
            {(props) => (
              <Select
                value={draft.category}
                onValueChange={(v) => update({ category: v as Stride })}
              >
                <SelectTrigger {...props} className="bg-bg border-border">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STRIDE_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <div className="space-y-3">
            <span className="block text-sm font-medium leading-none text-text">
              Severity{" "}
              <span className="font-data">
                {draft.severity}
                <span
                  className="ml-2 inline-block w-2 h-2 rounded-full align-middle"
                  style={{ background: SEVERITY_COLOR[draft.severity] }}
                  aria-hidden="true"
                />
              </span>
            </span>
            <Slider
              value={[draft.severity]}
              onValueChange={(v) => update({ severity: v[0] ?? 3 })}
              min={1}
              max={5}
              step={1}
              aria-label="Severity"
              thumbProps={{ "aria-valuetext": `${draft.severity} of 5` }}
            />
          </div>
        </div>
      </ItemForm>
    </div>
  );
}

/* ── Per-row card ────────────────────────────────────────────────────────── */

function ThreatRow({
  t,
  update,
  logUpdate,
  remove,
}: {
  t: Threat;
  update: (id: string, patch: Partial<Threat>) => void;
  logUpdate: (id: string, fields: string[]) => void;
  remove: (id: string) => void;
}) {
  const mitigation = useDraftField(t.mitigation ?? "", (next) => {
    const trimmed = next.trim();
    update(t.id, { mitigation: trimmed.length ? trimmed : undefined });
    logUpdate(t.id, ["mitigation"]);
  });
  const description = useDraftField(t.description ?? "", (next) => {
    const trimmed = next.trim();
    update(t.id, { description: trimmed.length ? trimmed : undefined });
    logUpdate(t.id, ["description"]);
  });
  const edit = useInlineEdit();
  const saveBasics = (next: ThreatBasics) => {
    edit.stop({ refocus: true });
    // Only what was changed: the rest may have been changed elsewhere since.
    const fields = (["service", "category", "severity"] as const).filter((k) => next[k] !== t[k]);
    if (fields.length === 0) return;
    update(t.id, Object.fromEntries(fields.map((k) => [k, next[k]])));
    logUpdate(t.id, fields);
  };

  return (
    <Card className="bg-surface border-border">
      <CardContent className="p-3 space-y-2">
        {edit.editing ? (
          <BasicsEditor t={t} onSave={saveBasics} onCancel={() => edit.stop({ refocus: true })} />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {(() => {
              const cat = safeStride(t.category);
              return (
                <Badge
                  variant="outline"
                  className="font-data uppercase tracking-wider text-xs"
                  title={STRIDE_LABEL[cat]}
                >
                  {STRIDE_TAG[cat]} · {STRIDE_LABEL[cat]}
                </Badge>
              );
            })()}
            <span
              className="inline-flex items-center gap-1 text-xs"
              title={`Severity ${t.severity}`}
            >
              <span
                className="w-2.5 h-2.5 rounded-full inline-block"
                // Clamp the persisted severity into [1,5] before lookup.
                // A hand-edited localStorage payload (or stale schema)
                // with severity outside that range used to render an
                // invisible dot — defaulting to severity 3 keeps the
                // badge readable and lets the user repair from the UI.
                style={{
                  background:
                    SEVERITY_COLOR[
                      Math.min(5, Math.max(1, Number(t.severity) || 3)) as 1 | 2 | 3 | 4 | 5
                    ],
                }}
                aria-hidden="true"
              />
              <span className="font-data text-sub">SEV {t.severity}</span>
            </span>
            <span className="text-text font-medium text-sm flex-1 basis-40 min-w-0 [overflow-wrap:anywhere]">
              {t.service}
            </span>
            <Select
              value={t.status}
              onValueChange={(v) => {
                const status = v as Status;
                const patch: Partial<Threat> = { status };
                // Preserve mitigatedAt on transitions out of "mitigated" — the
                // historical timestamp is meaningful even if we re-open the
                // threat later. Only stamp on first transition in.
                if (status === "mitigated" && !t.mitigatedAt) {
                  patch.mitigatedAt = todayLocalISO();
                }
                update(t.id, patch);
                logUpdate(t.id, Object.keys(patch));
              }}
            >
              <SelectTrigger
                className="h-8 w-36 bg-bg border-border text-xs capitalize"
                aria-label={`Status for ${t.service}`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              ref={edit.triggerRef}
              variant="ghost"
              size="sm"
              onClick={edit.start}
              className="text-sub hover:text-text min-touch-coarse"
              aria-label={`Edit ${t.service} threat`}
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              data-remove-threat
              onClick={() => remove(t.id)}
              className="text-sub hover:text-danger min-touch-coarse"
              aria-label={`Remove ${t.service} threat`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </div>
        )}
        <Textarea
          ref={mitigation.inputRef as React.RefObject<HTMLTextAreaElement>}
          rows={2}
          value={mitigation.draft}
          onChange={(e) => mitigation.setDraft(e.target.value)}
          onBlur={mitigation.onBlur}
          placeholder="Mitigation plan..."
          aria-label={`Mitigation plan for ${t.service}`}
          className="bg-bg border-border text-sm"
        />
        <Textarea
          ref={description.inputRef as React.RefObject<HTMLTextAreaElement>}
          rows={2}
          value={description.draft}
          onChange={(e) => description.setDraft(e.target.value)}
          onBlur={description.onBlur}
          placeholder="Description (optional)..."
          aria-label={`Description for ${t.service}`}
          className="bg-bg border-border text-xs"
        />
      </CardContent>
    </Card>
  );
}

/* ── Main client component ──────────────────────────────────────────────── */

export function ThreatModelClient() {
  const [state, setState] = useThreatModel();
  const { log } = useHistoryLogger("threat-model");

  // Add-form draft fields
  const [service, setService] = useState("");
  const [category, setCategory] = useState<Stride>("spoofing");
  const [severity, setSeverity] = useState(3);
  const [mitigation, setMitigation] = useState("");
  const [description, setDescription] = useState("");

  const formRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const needs = useRequiredBoxes(formRef, { service }, { service: "Name the service." });

  const addThreat = () => {
    if (!needs.filled()) return;
    const threat: Threat = {
      id: crypto.randomUUID(),
      service: service.trim(),
      category,
      severity,
      status: "open",
      mitigation: mitigation.trim() || undefined,
      raisedAt: todayLocalISO(),
      description: description.trim() || undefined,
    };
    setState((s) => ({ threats: [threat, ...s.threats] }));
    log(THREAT_MODEL_ACTIONS.THREAT_ADDED, {
      threatId: threat.id,
      service: threat.service,
      category: threat.category,
      severity: threat.severity,
      description: threat.description,
    });
    setService("");
    setMitigation("");
    setDescription("");
    setSeverity(3);
  };

  const update = (id: string, patch: Partial<Threat>) => {
    setState((s) => ({
      threats: s.threats.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  };
  const logUpdate = (id: string, fields: string[]) => {
    log(THREAT_MODEL_ACTIONS.THREAT_UPDATED, { threatId: id, fields });
  };
  const remove = (id: string) => {
    const t = state.threats.find((x) => x.id === id);
    removeWithUndo<Threat>({
      label: t ? `Removed a threat to ${t.service}` : "Removed the threat",
      update: (fn) => setState((s) => ({ threats: fn(s.threats) })),
      match: (x) => x.id === id,
    });
    log(THREAT_MODEL_ACTIONS.THREAT_REMOVED, {
      threatId: id,
      service: t?.service,
      category: t?.category,
    });
  };

  /* ── Aggregations ───────────────────────────────────────────────────── */

  const services = useMemo(
    () => Array.from(new Set(state.threats.map((t) => t.service))).sort(),
    [state.threats]
  );

  const totalOpen = useMemo(
    () => state.threats.filter((t) => t.status === "open").length,
    [state.threats]
  );

  const bySeverity = useMemo(() => {
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const t of state.threats) {
      // BUG-RD3-threat-model-1: skip BOTH mitigated AND accepted so the
      // "Critical (4-5)" headline KPI uses the same denominator-eligibility
      // as `mitigationRate` and the `totalOpen` card the user reads next
      // to it. The prior code included accepted threats, so a SEV-5
      // marked "accepted" counted as Critical but not Open — a
      // confusing inconsistency between two cards in the same KPI row.
      if (t.status === "mitigated" || t.status === "accepted") continue;
      // BUG-T9-threat-model-1: clamp severity into 1..5 before bucketing.
      // Hand-edited / corrupted persisted rows can have severity 0, 6,
      // "high", etc. The badge code clamps for display but the aggregate
      // didn't, so the "Critical (4-5)" KPI would silently undercount.
      const raw = Number(t.severity);
      const clamped = Number.isFinite(raw) ? Math.min(5, Math.max(1, Math.round(raw))) : 3;
      counts[clamped] = (counts[clamped] ?? 0) + 1;
    }
    return counts;
  }, [state.threats]);

  const mitigationRate = useMemo(() => {
    // BUG-T9-threat-model-4: exclude "accepted" risks from BOTH numerator
    // and denominator. Accepted = we know about it, won't fix; including
    // them in the denominator drags the rate down arbitrarily and
    // discourages teams from honest acceptance decisions.
    const eligible = state.threats.filter((t) => t.status !== "accepted");
    if (eligible.length === 0) return 0;
    const mitigated = eligible.filter((t) => t.status === "mitigated").length;
    return mitigated / eligible.length;
  }, [state.threats]);

  const matrix = useMemo(() => {
    // Per-service x STRIDE category counts.
    const map = new Map<string, Record<Stride, number>>();
    for (const svc of services) {
      const row: Record<Stride, number> = {
        spoofing: 0,
        tampering: 0,
        repudiation: 0,
        information_disclosure: 0,
        denial_of_service: 0,
        elevation_of_privilege: 0,
      };
      map.set(svc, row);
    }
    for (const t of state.threats) {
      const row = map.get(t.service);
      // Same defensive normalisation as the badge — a stale category
      // would otherwise increment `row[undefined]` and silently inflate
      // the row's own count keyed by the literal string "undefined".
      if (row) row[safeStride(t.category)]++;
    }
    return map;
  }, [state.threats, services]);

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
      toolName: "Threat Model Registry",
      prompts: generateThreatModelPrompts(
        {
          threats: state.threats.map((t) => ({
            service: t.service,
            category: t.category,
            severity: t.severity,
            status: t.status,
            mitigation: t.mitigation,
            description: t.description,
          })),
          totalOpen,
          mitigationRate,
          servicesCount: services.length,
        },
        workspace
      ),
    }),
    [state.threats, totalOpen, mitigationRate, services.length, workspace]
  );

  return (
    <ToolPageWrapper
      toolId="threat-model"
      title="Threat Model Registry"
      description="Track STRIDE-categorized threats per service, mitigation status, and per-service coverage gaps."
      category="Security & Compliance"
    >
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="threat-model"
          csvData={{
            headers: [
              "Service",
              "Category",
              "Severity",
              "Status",
              "Mitigation",
              "Description",
              "Raised",
              "Mitigated",
            ],
            rows: state.threats.map((t) => [
              t.service,
              t.category,
              t.severity,
              t.status,
              t.mitigation ?? "",
              t.description ?? "",
              t.raisedAt,
              t.mitigatedAt ?? "",
            ]),
          }}
          jsonData={state}
        />
      </ActionRow>

      <KpiGrid cols={4}>
        <StatCard
          variant="compact"
          icon={AlertTriangle}
          label="Open threats"
          value={totalOpen}
          valueClassName="text-accent"
        />
        <StatCard
          variant="compact"
          label="Critical (4-5)"
          value={(bySeverity[4] ?? 0) + (bySeverity[5] ?? 0)}
          tone={(bySeverity[4] ?? 0) + (bySeverity[5] ?? 0) > 0 ? "danger" : "default"}
        />
        <StatCard variant="compact" label="Services with threats" value={services.length} />
        <StatCard
          variant="compact"
          label="Mitigation rate"
          value={`${(mitigationRate * 100).toFixed(0)}%`}
          tone={mitigationRate >= 0.6 ? "success" : "default"}
        />
      </KpiGrid>

      <SectionCard title="New threat" icon={Shield} className="mb-6 bg-surface border-border">
        {/* Disabled until hydration: text typed earlier would be lost. */}
        <ReadyFieldset>
          <div ref={formRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1">
              <Label htmlFor="threat-service" className="text-xs text-sub">
                Service
              </Label>
              <Input
                id="threat-service"
                value={service}
                onChange={(e) => setService(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addThreat()}
                placeholder="auth-api, billing-svc..."
                className="bg-bg border-border"
                aria-invalid={needs.missing.service ? true : undefined}
                aria-describedby={needs.missing.service ? "threat-service-error" : undefined}
              />
              {needs.missing.service && (
                <p id="threat-service-error" role="alert" className="text-xs text-danger">
                  {needs.missing.service}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="threat-category" className="text-xs text-sub">
                STRIDE category
              </Label>
              <Select value={category} onValueChange={(v) => setCategory(v as Stride)}>
                <SelectTrigger id="threat-category" className="bg-bg border-border">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STRIDE_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <span className="text-xs font-medium leading-none text-sub">
                Severity{" "}
                <span className="font-data text-text">
                  {severity}
                  <span
                    className="ml-2 inline-block w-2 h-2 rounded-full align-middle"
                    style={{ background: SEVERITY_COLOR[severity] }}
                    aria-hidden="true"
                  />
                </span>
              </span>
              <Slider
                value={[severity]}
                onValueChange={(v) => setSeverity(v[0] ?? 3)}
                min={1}
                max={5}
                step={1}
                aria-label="Severity"
                thumbProps={{ "aria-valuetext": `${severity} of 5` }}
              />
            </div>
            <div className="flex items-end">
              <Button
                onClick={addThreat}
                className="gap-2 w-full bg-accent text-bg hover:bg-accent/90"
              >
                <Plus className="w-4 h-4" />
                Add threat
              </Button>
            </div>
            <div className="sm:col-span-2 lg:col-span-2 space-y-1">
              <Label htmlFor="threat-mitigation" className="text-xs text-sub">
                Mitigation (optional)
              </Label>
              <Textarea
                id="threat-mitigation"
                rows={2}
                value={mitigation}
                onChange={(e) => setMitigation(e.target.value)}
                placeholder="Planned or applied control..."
                className="bg-bg border-border text-sm"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-2 space-y-1">
              <Label htmlFor="threat-description" className="text-xs text-sub">
                Description (optional)
              </Label>
              <Textarea
                id="threat-description"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Threat scenario, attack path, blast radius..."
                className="bg-bg border-border text-sm"
              />
            </div>
          </div>
        </ReadyFieldset>
      </SectionCard>

      {services.length > 0 && (
        <SectionCard
          title="STRIDE coverage matrix"
          icon={Shield}
          className="mb-6 bg-surface border-border"
        >
          {/* relative: a word only read aloud (sr-only) scrolls with its cell. Outside it, it
              made the page wider than a phone while presenting. */}
          <div className="relative overflow-x-auto">
            <table className="w-full text-xs font-data">
              <thead>
                <tr>
                  <th className="text-left text-sub font-medium pb-2 pr-3">Service</th>
                  {STRIDE_OPTIONS.map((o) => (
                    <th
                      key={o.value}
                      className="text-center text-sub font-medium pb-2 px-2"
                      title={o.label}
                    >
                      <span aria-hidden="true">{STRIDE_TAG[o.value]}</span>
                      <span className="sr-only">{o.label}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {services.map((svc) => {
                  const row = matrix.get(svc)!;
                  return (
                    <tr key={svc}>
                      <th
                        scope="row"
                        className="text-left font-normal text-text pr-3 py-1.5 truncate max-w-[180px]"
                      >
                        {svc}
                      </th>
                      {STRIDE_OPTIONS.map((o) => {
                        const count = row[o.value];
                        return (
                          <td key={o.value} className="text-center px-2 py-1.5">
                            <span
                              className={count === 0 ? "text-sub" : "text-accent font-semibold"}
                            >
                              {count === 0 ? (
                                <>
                                  <span aria-hidden="true">—</span>
                                  <span className="sr-only">0</span>
                                </>
                              ) : (
                                count
                              )}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-sub">
            A dash means no threat is logged in that category yet, not that it was reviewed and
            found clean.
          </p>
        </SectionCard>
      )}

      <div ref={listRef} className="space-y-2">
        {state.threats
          .slice()
          .sort((a, b) => b.severity - a.severity)
          .map((t, at) => (
            <ThreatRow
              key={t.id}
              t={t}
              update={update}
              logUpdate={logUpdate}
              remove={(id) => {
                remove(id);
                focusAfterRemoval(listRef, "[data-remove-threat]", at, () =>
                  document.getElementById("threat-service")
                );
              }}
            />
          ))}
        {state.threats.length === 0 && (
          <EmptyState picture={AMR_THREAT_MODEL} icon={Shield}>
            No threats logged yet. Add a service + STRIDE category above to start building the
            registry.
          </EmptyState>
        )}
      </div>
    </ToolPageWrapper>
  );
}
