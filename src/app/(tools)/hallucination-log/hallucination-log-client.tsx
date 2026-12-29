"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useShallow } from "zustand/react/shallow";
import { AlertOctagon, Plus, Trash2, CheckCircle2, Beaker, RotateCcw } from "lucide-react";
import { ChartSketch } from "@/components/charts/chart-sketch";
import { Balloon } from "@/components/ink/balloon";
import { turnOf } from "@/components/ink/heading-icon";
import { InkArt } from "@/components/ink/ink-art";
import { InkTick } from "@/components/ink/ink-tick";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ChartFigure } from "@/components/shared/chart-card";
import { SectionCard } from "@/components/shared/section-card";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { LongText } from "@/components/shared/long-text";
import { part } from "@/components/shared/page-part";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useRequiredBoxes } from "@/hooks/use-required-boxes";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { removeRowWithUndo } from "@/lib/stores/remove-row";
import type { Hallucination, HallucinationRerun, Workspace } from "@/lib/stores/workspace-types";
import { generateHallucinationLogPrompts } from "@/lib/ai-prompts/hallucination-log";
import { causeCounts, causesText, severityText } from "@/lib/hallucinations/causes";
import { cn } from "@/lib/utils";
import { undoable } from "@/lib/utils/undoable";
import { RerunAnswer, SavedRerun, rerunResultText } from "./rerun-answer";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { HALLUCINATION_ACTIONS } from "@/lib/history/event-actions";
import { emitSignal } from "@/lib/signals/signal-bus";
import { useActiveLlm } from "@/lib/llm/use-active-llm";
import type { AiRunResult } from "@/components/shared/ai-run-panel";
import { markedToFit } from "@/lib/llm/ending";
import { toast } from "@/lib/utils/toast";
import { useIsOwner } from "@/lib/auth/use-is-owner";
import { focusSoon, pressedByKeyboard } from "@/lib/utils/focus-soon";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { formatDate, savedDay } from "@/lib/utils/formatters";
import { SeverityTag } from "@/components/ink/severity-tag";
import { IncidentPlate, SEVERITY_PLATE, TILE_ART, WaveStrips, WavyMargin } from "./incident-marks";
import { ResolveDialog, resolveActionId } from "./resolve-dialog";

// Lazy-load — keeps the adapter chunks async for users who only paste
// in hallucinations they spotted in production.
const AiRunPanel = dynamic(
  part(() => import("@/components/shared/ai-run-panel")),
  {
    ssr: false,
    loading: () => (
      <div className="text-xs text-sub p-2 border border-border rounded">Loading panel…</div>
    ),
  }
);

// Recharts loads with each chart, not the page. The fixed-height boxes
// around them reserve the space while the chunk loads.
const chartPlaceholder = () => <ChartSketch />;
const SeverityCountsChart = dynamic(
  part(() => import("./charts").then((m) => m.SeverityCountsChart)),
  {
    ssr: false,
    loading: chartPlaceholder,
  }
);
const CauseCountsChart = dynamic(
  part(() => import("./charts").then((m) => m.CauseCountsChart)),
  {
    ssr: false,
    loading: chartPlaceholder,
  }
);

const SEVERITIES: Hallucination["severity"][] = ["low", "medium", "high", "critical"];
const CAUSES: NonNullable<Hallucination["rootCause"]>[] = [
  "rag-miss",
  "prompt",
  "model",
  "context-window",
  "other",
];
/**
 * Free-text fields hold this many characters apiece — that's already 32 KB just
 * for the three. Without the cap a single mega-paste could bloat localStorage
 * past the 5 MB origin quota and silently lose every other tool's state on the
 * next write.
 */
const MAX = 8000;

/**
 * An answer as the log keeps it. One that isn't whole, because our own output
 * limit or this cap cut it, isn't a hallucination: it says so at its end.
 */
const kept = (answer: string, note?: string) => markedToFit(answer, MAX, note);

export function HallucinationLogClient() {
  const list = useWorkspaceStore((s) => s.hallucinations ?? []);
  const upsert = useWorkspaceStore((s) => s.upsertHallucination);
  const removeOne = useWorkspaceStore((s) => s.removeHallucination);
  const { log } = useHistoryLogger("hallucination-log");
  // Only the owner's data leaves the browser (cloud sync is owner-only).
  const isOwner = useIsOwner();
  const exportRef = useRef<HTMLDivElement>(null);
  const actualRef = useRef<HTMLTextAreaElement>(null);

  const [feature, setFeature] = useState("");
  const [input, setInput] = useState("");
  const [actual, setActual] = useState("");
  const [expected, setExpected] = useState("");
  const [severity, setSeverity] = useState<Hallucination["severity"]>("medium");
  const [rootCause, setRootCause] = useState<NonNullable<Hallucination["rootCause"]> | "">("");
  // BYOK reproduce state. When the user clicks "Reproduce with BYOK", we
  // expand an AiRunPanel below the Input textarea that sends the input alone
  // to the active provider. Its answer fills Actual only while that is
  // empty: an answer pasted there is the evidence being logged, so a rerun
  // is kept beside it (it used to replace it, with no way back). Both are
  // capped at the same 8000-char ceiling the manual flow enforces.
  const [reproduceOpen, setReproduceOpen] = useState(false);
  const [rerun, setRerun] = useState<(HallucinationRerun & { input: string }) | null>(null);
  const llm = useActiveLlm();
  // A rerun of an input that has changed since says nothing about this one.
  const shownRerun = rerun && rerun.input === input.trim() ? rerun : null;
  // AiRunPanel always calls the latest handler, so this can read the form.
  function handleReproduceResult(result: AiRunResult) {
    const answer = result.text.trim();
    if (!answer) {
      toast.error(result.note ?? "Provider returned an empty response");
      return;
    }
    const text = kept(answer, result.note);
    // The input can be edited while the answer comes in. Kept with the input
    // it answers, it isn't taken for the evidence of another question.
    const asked = result.prompt.trim();
    if (asked === input.trim() && !actual.trim()) {
      setActual(text);
      if (result.note) toast.warning("Auto-filled Actual response. The answer was cut short.");
      else toast.success("Auto-filled Actual response");
      return;
    }
    setRerun({
      input: asked,
      text,
      at: new Date().toISOString(),
      model: result.model ?? llm.model ?? undefined,
    });
  }

  /** The rerun becomes the answer being logged; Undo brings the pasted one back. */
  function replaceWithRerun() {
    if (!shownRerun) return;
    const before = actual;
    const byKeyboard = pressedByKeyboard();
    undoable({
      label: "Actual response replaced by the rerun",
      apply: () => {
        setActual(shownRerun.text);
        setRerun(null);
      },
      // Only while the form still holds the rerun: not over text typed since,
      // or into the next incident.
      revert: () => {
        setActual((now) => (now === shownRerun.text ? before : now));
        setRerun((now) => now ?? shownRerun);
      },
    });
    if (!byKeyboard) return;
    focusSoon(() => {
      // From its start: a long answer would show only its last lines.
      actualRef.current?.setSelectionRange(0, 0);
      return actualRef.current;
    });
  }

  const needs = useRequiredBoxes(
    exportRef,
    { input, actual },
    { input: "Enter what was sent to the model.", actual: "Enter what the model answered." }
  );

  function add() {
    if (!needs.filled()) return;
    const item: Hallucination = {
      id: crypto.randomUUID(),
      feature: feature.trim().slice(0, 200) || undefined,
      input: input.trim().slice(0, MAX),
      actual: kept(actual.trim()),
      expected: expected.trim().slice(0, MAX) || undefined,
      rerun: shownRerun
        ? {
            text: shownRerun.text,
            at: shownRerun.at,
            model: shownRerun.model,
            result: shownRerun.result,
          }
        : undefined,
      severity,
      rootCause: rootCause || undefined,
      loggedAt: new Date().toISOString(),
    };
    upsert(item);
    log(HALLUCINATION_ACTIONS.HALLUCINATION_LOGGED, { id: item.id, severity });
    emitSignal({
      kind: "hallucination.logged",
      at: item.loggedAt,
      toolId: "hallucination-log",
      payload: item,
    });
    setInput("");
    setActual("");
    setRerun(null);
    setExpected("");
    setFeature("");
    setRootCause("");
    // The next incident isn't as bad as this one until somebody says so.
    setSeverity("medium");
  }

  // The incident whose resolve dialog is open.
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const resolving = resolvingId ? (list.find((x) => x.id === resolvingId) ?? null) : null;

  /** The incident as stored now, not as this render saw it. */
  const stored = (id: string) =>
    (useWorkspaceStore.getState().hallucinations ?? []).find((x) => x.id === id);

  // Closing takes a note (the resolve dialog), like the agent's
  // mark_resolved, which requires fixApplied: a bare timestamp said
  // nothing about what fixed it.
  function resolve(id: string, fixApplied: string) {
    const item = stored(id);
    if (!item) return;
    const next: Hallucination = { ...item, fixApplied, resolvedAt: new Date().toISOString() };
    upsert(next);
    log(HALLUCINATION_ACTIONS.HALLUCINATION_RESOLVED, { id });
    emitSignal({
      kind: "hallucination.resolved",
      at: next.resolvedAt!,
      toolId: "hallucination-log",
      payload: next,
    });
  }

  /** Back to open. The earlier fixApplied stays, shown as the earlier resolution. */
  function reopen(id: string) {
    const item = stored(id);
    if (!item?.resolvedAt) return;
    const { resolvedAt: _resolvedAt, ...rest } = item;
    void _resolvedAt;
    upsert(rest);
    log(HALLUCINATION_ACTIONS.HALLUCINATION_REOPENED, { id });
    // Reopen unmounts with the click; focus goes to the check icon that
    // takes its place (same id) rather than falling to the page.
    requestAnimationFrame(() => document.getElementById(resolveActionId(id))?.focus());
  }

  function remove({ id, feature, input }: Hallucination) {
    removeRowWithUndo({
      name: feature || input,
      lists: ["hallucinations"],
      remove: () => removeOne(id),
    });
    log(HALLUCINATION_ACTIONS.HALLUCINATION_REMOVED, { id });
  }

  const open = useMemo(() => list.filter((x) => !x.resolvedAt), [list]);
  const resolved = list.length - open.length;
  const criticalOpen = open.filter((x) => x.severity === "critical").length;

  const severityCounts = useMemo(() => {
    const counts: Record<Hallucination["severity"], number> = {
      low: 0,
      medium: 0,
      high: 0,
      critical: 0,
    };
    for (const x of open) counts[x.severity]++;
    return SEVERITIES.map((s) => ({ severity: s, count: counts[s] }));
  }, [open]);

  const severityChart = severityText(severityCounts);
  const causes = useMemo(() => causeCounts(list), [list]);
  const causesChart = causesText(causes);
  const causesTitle = open.length > 0 ? "Open by root cause" : "Closed by root cause";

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
        hallucinations: s.hallucinations,
        llmEvals: s.llmEvals,
        models: s.models,
      })
    )
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "Hallucination Log",
      prompts: generateHallucinationLogPrompts({ items: list }, workspace),
    }),
    [list, workspace]
  );

  const csvData = {
    headers: [
      "Date",
      "Feature",
      "Severity",
      "Root Cause",
      "Input",
      "Actual",
      "Rerun",
      "Rerun result",
      "Expected",
      "Resolved",
      "Fix applied",
    ],
    rows: list.map((x) => [
      savedDay(x.loggedAt),
      x.feature ?? "",
      x.severity,
      x.rootCause ?? "",
      x.input,
      x.actual,
      x.rerun?.text ?? "",
      rerunResultText(x.rerun),
      x.expected ?? "",
      x.resolvedAt ?? "",
      x.fixApplied ?? "",
    ]),
  };

  return (
    <ToolPageWrapper
      toolId="hallucination-log"
      title="Hallucination Log"
      description="Track AI quality incidents — input, expected, actual, severity, root cause, and resolution. Charts surface the loudest cause categories."
    >
      <div ref={exportRef} className="space-y-6">
        <div className="@container">
          <div className="grid grid-cols-2 @2xl:grid-cols-4 gap-3">
            <KPI label="Total" count={list.length} art="total" />
            <KPI
              label="Open"
              count={open.length}
              art="open"
              tone={open.length > 0 ? "danger" : "ok"}
            />
            <KPI label="Resolved" count={resolved} art="resolved" tone="ok" />
            <KPI
              label="Critical open"
              count={criticalOpen}
              art="critical"
              tone={criticalOpen > 0 ? "danger" : "ok"}
            />
          </div>
        </div>

        <SectionCard title="Log new hallucination" icon={Plus}>
          {/* Disabled until hydration: text typed earlier would be lost. */}
          <ReadyFieldset className="@container">
            <div className="grid grid-cols-1 gap-2 @lg:grid-cols-3">
              <Input
                placeholder="Feature (optional)"
                aria-label="Feature (optional)"
                value={feature}
                onChange={(e) => setFeature(e.target.value)}
              />
              <Select
                value={severity}
                onValueChange={(v) => setSeverity(v as Hallucination["severity"])}
              >
                <SelectTrigger aria-label="Severity">
                  <SelectValue placeholder="Severity" />
                </SelectTrigger>
                <SelectContent>
                  {SEVERITIES.map((s) => (
                    <SelectItem key={s} value={s}>
                      <span className="flex items-center gap-2 capitalize">
                        <InkArt drawing={SEVERITY_PLATE[s]} still className="h-6 w-6 shrink-0" />
                        {s}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={rootCause || "unknown"}
                onValueChange={(v) =>
                  setRootCause(
                    v === "unknown" ? "" : (v as NonNullable<Hallucination["rootCause"]>)
                  )
                }
              >
                <SelectTrigger aria-label="Root cause">
                  <SelectValue placeholder="Root cause" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unknown">Unknown</SelectItem>
                  {CAUSES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Field
              label="Input (what was sent to the model)"
              hideLabel
              error={needs.missing.input}
              className="mt-2"
            >
              {(field) => (
                <Textarea
                  {...field}
                  aria-required
                  placeholder="Input (what was sent to the model)"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  rows={2}
                />
              )}
            </Field>
            {/* Reproduce strip — sits between Input and Actual so the user
                can run the input through their BYOK provider. The output
                fills an empty Actual field, or shows beside a filled one. */}
            <div className="mt-2 flex items-center gap-2 flex-wrap">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setReproduceOpen((v) => !v)}
                disabled={!llm.isReady || input.trim().length === 0}
                title={
                  !llm.isReady
                    ? "Configure an AI provider in settings to reproduce hallucinations"
                    : input.trim().length === 0
                      ? "Type the Input above first"
                      : reproduceOpen
                        ? "Hide reproduce panel"
                        : "Run the input through your BYOK provider"
                }
                aria-expanded={reproduceOpen}
                className="gap-1"
              >
                <Beaker className="w-3.5 h-3.5" aria-hidden="true" />
                {reproduceOpen ? "Hide reproduce" : "Reproduce with BYOK"}
              </Button>
              {!llm.isReady && (
                <button
                  type="button"
                  onClick={llm.openSettings}
                  className="text-xs text-sub hover:text-accent underline"
                >
                  AI settings →
                </button>
              )}
              {llm.isReady && (
                <span role="status" className="text-xs text-sub">
                  {shownRerun
                    ? "Your answer stays. The rerun is under it."
                    : rerun
                      ? "The last rerun was for another input, so it isn’t used here."
                      : "Fills “Actual” if it’s empty. An answer already there stays, and the new one shows under it."}
                </span>
              )}
            </div>
            {reproduceOpen && llm.isReady && input.trim().length > 0 && (
              <AiRunPanel
                prompt={input}
                toolName="Hallucination reproduce"
                plain
                onResult={handleReproduceResult}
              />
            )}
            <Field
              label="Actual response (the bad output)"
              hideLabel
              error={needs.missing.actual}
              className="mt-2"
            >
              {(field) => (
                <Textarea
                  {...field}
                  ref={actualRef}
                  aria-required
                  placeholder="Actual response (the bad output)"
                  value={actual}
                  onChange={(e) => setActual(e.target.value)}
                  rows={2}
                />
              )}
            </Field>
            {shownRerun && (
              <RerunAnswer
                rerun={shownRerun}
                onResult={(result) => setRerun({ ...shownRerun, result })}
                onUse={replaceWithRerun}
              />
            )}
            <Textarea
              placeholder="Expected (optional — what should have happened)"
              aria-label="Expected (optional)"
              value={expected}
              onChange={(e) => setExpected(e.target.value)}
              className="mt-2"
              rows={2}
            />
            {/* BUG-T3-hallucination-log-2: privacy disclosure. The Input
                and Actual fields end up in localStorage and (for the owner)
                in Supabase. Customer prompts pasted here become durable PII
                unless the user knows that. */}
            <p className="text-xs text-sub mt-2 italic">
              Logged in this browser{isOwner ? " and synced to your cloud workspace" : ""}.
              Don&rsquo;t paste customer-identifiable prompts or responses — redact PII first.
            </p>
            <Button onClick={add} className="mt-3 gap-1">
              <Plus className="w-4 h-4" />
              Log incident
            </Button>
          </ReadyFieldset>
        </SectionCard>

        {list.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {open.length > 0 && (
              <SectionCard title="Open by severity" icon={AlertOctagon}>
                <ChartFigure
                  label="Open by severity"
                  summary={severityChart.summary}
                  table={severityChart.table}
                  plotClassName="-mx-2 h-56"
                >
                  <SeverityCountsChart data={severityCounts} />
                </ChartFigure>
              </SectionCard>
            )}
            {/* Stays when nothing is open: which causes keep coming up is
                what the log is for. */}
            <SectionCard title={causesTitle} icon={AlertOctagon}>
              <ChartFigure
                label={causesTitle}
                summary={causesChart.summary}
                table={causesChart.table}
                plotClassName="-mx-2 h-56"
              >
                <CauseCountsChart data={causes} />
              </ChartFigure>
            </SectionCard>
          </div>
        )}

        {list.length > 0 && (
          <SectionCard
            title={`Incidents (${list.length})`}
            icon={AlertOctagon}
            actions={
              <>
                <AiPromptGenerator config={promptConfig} />
                <ExportButton
                  filename="hallucination-log"
                  csvData={csvData}
                  jsonData={list}
                  targetRef={exportRef}
                />
              </>
            }
          >
            <WaveStrips />
            <ul className="space-y-3">
              {[...list]
                // BUG-RD3-hallucination-log-1: NaN-safe sort. A corrupted
                // `loggedAt` parses to NaN, and `NaN - NaN = NaN`, which
                // produces a non-transitive comparator → V8 falls back to
                // an unstable order for affected rows (and the "most
                // recent first" expectation is broken). Sentinel-treat
                // unparseable timestamps as -Infinity so they sink to the
                // bottom predictably.
                .sort((a, b) => {
                  const ta = new Date(b.loggedAt).getTime();
                  const tb = new Date(a.loggedAt).getTime();
                  const safeA = Number.isFinite(ta) ? ta : -Infinity;
                  const safeB = Number.isFinite(tb) ? tb : -Infinity;
                  return safeA - safeB;
                })
                .map((x) => (
                  <li
                    key={x.id}
                    className={cn(
                      "ink-box grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 gap-y-2 p-3 text-sm",
                      x.resolvedAt && "bg-success/5"
                    )}
                  >
                    <IncidentPlate incident={x} />
                    {/* On a phone the cause and the feature go under the plate and the
                        buttons. Places by name: on paper there is no plate before them. */}
                    <span className="contents min-w-0 sm:col-start-2 sm:flex sm:min-h-10 sm:flex-wrap sm:items-center sm:gap-x-2 sm:gap-y-1">
                      <span className="col-start-2 flex min-h-9 items-center sm:contents">
                        <SeverityTag severity={x.severity} />
                      </span>
                      {(x.rootCause || x.feature) && (
                        <span className="col-span-3 row-start-2 flex flex-wrap items-center gap-x-2 gap-y-1 sm:contents">
                          {x.rootCause && <span className="text-xs text-sub">{x.rootCause}</span>}
                          {x.feature && (
                            <span className="min-w-0 text-xs text-text">{x.feature}</span>
                          )}
                        </span>
                      )}
                    </span>
                    <span className="col-start-3 row-start-1 flex h-9 items-center gap-2 sm:h-10">
                      {x.resolvedAt ? (
                        <Button
                          id={resolveActionId(x.id)}
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => reopen(x.id)}
                          className="min-touch-coarse h-7 gap-1 px-2 text-xs text-sub hover:text-text"
                          aria-label={`Reopen: ${x.feature || x.input.slice(0, 40)}`}
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          Reopen
                        </Button>
                      ) : (
                        <button
                          id={resolveActionId(x.id)}
                          type="button"
                          onClick={() => setResolvingId(x.id)}
                          className="text-success hover:text-success min-touch-coarse inline-flex items-center justify-center"
                          aria-label={`Mark resolved: ${x.feature || x.input.slice(0, 40)}`}
                        >
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        data-remove-row
                        onClick={(e) =>
                          removeFocusedRow(
                            e.currentTarget,
                            () => remove(x),
                            () => exportRef.current?.querySelector<HTMLElement>("input")
                          )
                        }
                        className="text-sub hover:text-danger min-touch-coarse inline-flex items-center justify-center"
                        aria-label={`Remove hallucination: ${x.feature || x.input.slice(0, 40)}`}
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </span>
                    {/* What was asked, and under each other what came back and what should have. */}
                    <div className="col-span-3 grid items-start gap-x-4 sm:col-span-2 sm:col-start-2 sm:grid-cols-2">
                      <Balloon tail="left" className="min-w-0 px-3 py-2">
                        <p className="text-xs text-sub [overflow-wrap:anywhere]">
                          <span className="text-text">In:</span>{" "}
                          <LongText text={x.input} max={200} of="the input" />
                        </p>
                      </Balloon>
                      <div className="min-w-0">
                        <Balloon
                          tail="right"
                          tone={x.resolvedAt ? undefined : "danger"}
                          className="py-2 pl-7 pr-3"
                        >
                          <WavyMargin settled={Boolean(x.resolvedAt)} />
                          <p className="text-xs text-sub [overflow-wrap:anywhere]">
                            <span className="text-text">Out:</span>{" "}
                            <LongText text={x.actual} max={200} of="the response" />
                          </p>
                        </Balloon>
                        {x.rerun && <SavedRerun rerun={x.rerun} />}
                        {x.expected && (
                          <div className="flex items-start gap-1 pl-1.5 pr-3">
                            <InkTick still className="-mt-0.5" />
                            <p className="min-w-0 text-xs text-success [overflow-wrap:anywhere]">
                              Expected:{" "}
                              <LongText text={x.expected} max={200} of="the expected answer" />
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                    {x.resolvedAt ? (
                      <p className="col-span-3 text-xs text-sub break-words sm:col-span-2 sm:col-start-2">
                        <span className="text-text font-medium">
                          Resolved {formatDate(x.resolvedAt)}
                          {x.fixApplied ? ":" : ", no fix recorded."}
                        </span>{" "}
                        {x.fixApplied && (
                          <LongText text={x.fixApplied} max={400} of="the resolution" />
                        )}
                      </p>
                    ) : (
                      x.fixApplied && (
                        <p className="col-span-3 text-xs text-sub break-words sm:col-span-2 sm:col-start-2">
                          <span className="text-text font-medium">Earlier resolution:</span>{" "}
                          <LongText text={x.fixApplied} max={400} of="the earlier resolution" />
                        </p>
                      )
                    )}
                  </li>
                ))}
            </ul>
          </SectionCard>
        )}
      </div>
      <ResolveDialog item={resolving} onResolve={resolve} onClose={() => setResolvingId(null)} />
    </ToolPageWrapper>
  );
}

/** The number stays the label's next sibling: the tests read a tile that way. */
function KPI({
  label,
  count,
  art,
  tone = "default",
}: {
  label: string;
  count: number;
  art: keyof typeof TILE_ART;
  tone?: "default" | "ok" | "danger";
}) {
  const colorClass =
    tone === "danger" ? "text-danger" : tone === "ok" ? "text-success" : "text-text";
  return (
    <Card
      className="taped border-border bg-surface"
      data-tone={tone === "danger" ? "danger" : tone === "ok" ? "success" : undefined}
      style={turnOf(label, 7)}
    >
      <CardContent className="p-3 sm:p-4">
        <InkArt
          drawing={TILE_ART[art][count > 0 ? 1 : 0]}
          still
          rich
          className="float-right -mr-1 -mt-1 ml-2 h-12 w-12"
        />
        <div className="text-xs text-sub">{label}</div>
        <div className={`mt-1 font-data text-2xl font-semibold leading-tight ${colorClass}`}>
          {count}
        </div>
      </CardContent>
    </Card>
  );
}
