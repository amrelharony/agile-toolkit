"use client";

import { useEffect, useId, useMemo, useRef, useState, type ComponentProps } from "react";
import dynamic from "next/dynamic";
import { useShallow } from "zustand/react/shallow";
import { Cpu, Plus, Trash2, Beaker, Sparkles } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SectionCard } from "@/components/shared/section-card";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { part } from "@/components/shared/page-part";
import { Meter } from "@/components/ink/meter";
import { Button } from "@/components/ui/button";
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
import { removeRowWithUndo } from "@/lib/stores/remove-row";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ModelEntry, Workspace } from "@/lib/stores/workspace-types";
import { generateModelComparisonPrompts } from "@/lib/ai-prompts/model-comparison";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { MODEL_COMPARISON_ACTIONS } from "@/lib/history/event-actions";
import { useLlmStore } from "@/lib/stores/llm-store";
import { useLlmUiStore } from "@/lib/stores/llm-ui-store";
import { PROVIDER_META, findModel } from "@/lib/llm/pricing";
import type { ProviderId } from "@/lib/llm/types";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { undoable } from "@/lib/utils/undoable";
import { toast } from "@/lib/utils/toast";
import { cn } from "@/lib/utils";
import { focusFirstInvalid, hasErrors, parseNumber, requiredErrors } from "@/lib/utils/form";
import {
  MODEL_METRIC_FIELDS,
  MODEL_METRIC_LABELS,
  modelMetricProblems,
  modelRowProblems,
  type ModelMetricField,
  type ModelMetricProblems,
} from "@/lib/metrics/model-entry";
import {
  changedSince,
  replacementRow,
  rowToReplace,
  undoReplacementRow,
  type ModelFormFields,
} from "./replace";
import { CostMap, MAP_MIN, onMap } from "./cost-map";
import { ColumnBar, Figure, columnMarks } from "./table-marks";

// Lazy-load the run panel so the OpenAI/Anthropic/Gemini/GLM adapter chunks
// stay out of the eager bundle for users who never touch Live Compare.
const AiRunPanel = dynamic(
  part(() => import("@/components/shared/ai-run-panel")),
  {
    ssr: false,
    loading: () => (
      <div className="text-xs text-sub p-2 border border-border rounded">Loading panel…</div>
    ),
  }
);

const STATUSES: ModelEntry["status"][] = ["production", "evaluation", "experimental", "deprecated"];

const STATUS_STAMP: Record<ModelEntry["status"], string> = {
  production: "text-success",
  evaluation: "text-info",
  experimental: "text-warning",
  deprecated: "text-sub line-through",
};

/**
 * A measurement field of Add model: a number input with its message under it.
 * `onUnreadable` hears, on every input event, whether the browser can't read
 * the text as a number (validity.badInput: "1e", "--3", "0.8.9"). The field
 * then shows the text while its value is "", which would otherwise pass for
 * a blank "not measured"; React's onChange may not even fire, as the value
 * stays "". Only badInput counts, not :invalid, which a valid 12.7 in a field
 * without a step would also match (stepMismatch).
 */
function MetricInput({
  error,
  onUnreadable,
  ...props
}: ComponentProps<typeof Input> & {
  error?: string;
  onUnreadable: (unreadable: boolean) => void;
}) {
  const errorId = useId();
  return (
    <div className="flex flex-col gap-1">
      <Input
        type="number"
        min="0"
        {...props}
        onInput={(e) => onUnreadable(e.currentTarget.validity.badInput)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
      />
      {error && (
        <p id={errorId} className="text-xs text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * "Not ranked: check input cost and eval score." for a row whose values
 * break a rule; a p95 below its p50 reads "check p50 and p95".
 */
function notRankedNote(problems: ModelMetricProblems): string | null {
  const labels = MODEL_METRIC_FIELDS.filter((f) => problems[f]).map((f) => MODEL_METRIC_LABELS[f]);
  if (labels.length === 0) return null;
  const list =
    labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
  return `Not ranked: check ${list}.`;
}

export function ModelComparisonClient() {
  const list = useWorkspaceStore((s) => s.models ?? []);
  const upsert = useWorkspaceStore((s) => s.upsertModel);
  const removeOne = useWorkspaceStore((s) => s.removeModel);
  const { log } = useHistoryLogger("model-comparison");
  const exportRef = useRef<HTMLDivElement>(null);

  const [name, setName] = useState("");
  const [vendor, setVendor] = useState("");
  const [inputCost, setInputCost] = useState("");
  const [outputCost, setOutputCost] = useState("");
  const [contextWin, setContextWin] = useState("");
  const [latencyP50, setLatencyP50] = useState("");
  const [latencyP95, setLatencyP95] = useState("");
  const [evalScore, setEvalScore] = useState("");
  const [status, setStatus] = useState<ModelEntry["status"]>("evaluation");
  // Failed Add attempts: from the first one, an empty name or vendor and
  // each measurement show why the model can't be saved, and the messages
  // follow the typing.
  const [attempt, setAttempt] = useState(0);
  const addFormRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (attempt > 0) focusFirstInvalid(addFormRef.current);
  }, [attempt]);
  // Fields holding text the browser can't read as a number (see MetricInput).
  const [unreadable, setUnreadable] = useState<Partial<Record<ModelMetricField, boolean>>>({});
  const trackUnreadable = (f: ModelMetricField) => (bad: boolean) =>
    setUnreadable((u) => (Boolean(u[f]) === bad ? u : { ...u, [f]: bad }));
  // A blank field is "not measured"; text that isn't a number, including
  // text the browser can't read (its value is ""), is NaN, an error.
  const read = (f: ModelMetricField, raw: string) => (unreadable[f] ? NaN : parseNumber(raw));
  const metrics = {
    inputCostPer1k: read("inputCostPer1k", inputCost),
    outputCostPer1k: read("outputCostPer1k", outputCost),
    contextWindow: read("contextWindow", contextWin),
    latencyP50Ms: read("latencyP50Ms", latencyP50),
    latencyP95Ms: read("latencyP95Ms", latencyP95),
    evalScore: read("evalScore", evalScore),
  };
  const metricErrors: ModelMetricProblems = attempt > 0 ? modelMetricProblems(metrics) : {};
  const missing = requiredErrors(
    { name, vendor },
    { name: "Enter the model's name.", vendor: "Enter the model's vendor." }
  );
  const shownMissing: typeof missing = attempt > 0 ? missing : {};

  // --- Live Compare state ---
  // Read configured providers from BYOK store. Shallow so we re-render only
  // when the set of configured providers changes, not on every active-provider
  // flip or token-budget tweak.
  const llmProviders = useLlmStore(useShallow((s) => s.providers));
  const openLlmSettings = useLlmUiStore((s) => s.openSettings);
  // Stable, deterministic provider order so the grid layout doesn't shuffle
  // between renders. We sort by ProviderId alphabetically for predictability.
  const configuredProviders = useMemo(() => {
    return (
      Object.entries(llmProviders) as [ProviderId, { apiKey: string; model: string } | undefined][]
    )
      .filter(([, cfg]) => !!cfg && cfg.apiKey.length > 0)
      .map(([id, cfg]) => ({ id, model: cfg!.model, apiKey: cfg!.apiKey }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }, [llmProviders]);

  // Per-provider selection. Default: ALL configured providers selected.
  // Re-derived when the configured set changes so a newly-added provider
  // shows up enabled, and a removed one stops contributing to runs.
  const [selectedProviders, setSelectedProviders] = useState<Set<ProviderId>>(
    () => new Set(configuredProviders.map((p) => p.id))
  );
  // Re-sync the selection if a provider was just configured/removed in
  // settings while this page is open. The prior implementation ran the
  // setState inside the render body, gated by a useRef sentinel — that
  // works, but it forces an extra render pass and React warns about
  // setState-during-render. Moved into useEffect keyed on the comma-
  // joined provider list; semantics unchanged.
  const configuredKey = configuredProviders.map((p) => p.id).join(",");
  useEffect(() => {
    setSelectedProviders((prev) => {
      const next = new Set(prev);
      // Drop selections for providers that no longer have a key. We iterate
      // via Array.from to side-step the project's ES3 downlevel-iteration
      // restriction on Set iteration.
      Array.from(next).forEach((id) => {
        if (!configuredProviders.some((p) => p.id === id)) next.delete(id);
      });
      // Add newly-configured providers as selected by default.
      configuredProviders.forEach((p) => {
        if (!prev.has(p.id)) next.add(p.id);
      });
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configuredKey]);

  const [livePrompt, setLivePrompt] = useState("");
  // Monotonic counter incremented on "Run all". Each AiRunPanel watches this
  // via its `runTrigger` prop — bumping it fires every panel in lockstep.
  const [runCounter, setRunCounter] = useState(0);

  function add() {
    // The shared rules (lib/metrics/model-entry), as add_model and
    // workspace.model.* apply them: nothing is saved while a measurement
    // breaks one, and what was typed stays so it can be fixed. A blank field
    // is not measured, and 0 (a free model, equal percentiles) is a value.
    // A model needs its name and vendor, so those can't be blank.
    if (hasErrors(modelMetricProblems(metrics)) || hasErrors(missing)) {
      setAttempt((a) => a + 1);
      return;
    }
    const fields: ModelFormFields = {
      name: name.trim(),
      vendor: vendor.trim(),
      ...metrics,
      status,
    };
    // Re-entering a model (same name and vendor) replaces its row, so
    // re-entering it genuinely triggers `model.upgraded`.
    // BUG-RD3-model-comparison-1: the previous code minted a fresh UUID
    // unconditionally, so `upsert(item)` always appended — leaving two
    // rows with the same name in the catalog every time a user "edited"
    // a model by re-entering it. The form warns while the row matches (see
    // `existing` below), and the replace can be undone.
    // FLOW-08: the replace keeps what the form doesn't hold (an agent's
    // notes), and neither it nor its Undo overwrites a change it didn't see.
    const prior = rowToReplace(list, fields.name, fields.vendor);
    const item: ModelEntry = prior
      ? replacementRow(prior, fields)
      : { id: crypto.randomUUID(), ...fields };
    if (prior) {
      const stored = () =>
        (useWorkspaceStore.getState().models ?? []).find((m) => m.id === prior.id);
      const now = stored();
      if (changedSince(prior, now)) {
        // The row moved on after this render (an agent, another device):
        // upsertModel would refuse the write, or bring back a row that was
        // removed. What was typed stays.
        toast.error(`Couldn't replace ${prior.name}`, {
          description: now
            ? "It changed while you were typing. Check the table, then replace it again."
            : "It was removed while you were typing. Check the table, then add it again.",
        });
        return;
      }
      let wrote: ModelEntry | undefined;
      undoable({
        label: `Replaced ${prior.name}`,
        description: "Its row now holds the values you just entered.",
        apply: () => {
          upsert(item);
          wrote = stored();
        },
        revert: () => {
          const now = stored();
          const back = wrote ? undoReplacementRow(prior, wrote, now) : null;
          if (!back) {
            toast.error(`Couldn't put back ${prior.name}`, {
              description: now
                ? "It changed after the replace, so it keeps the newer values."
                : "It was removed after the replace.",
            });
            return;
          }
          upsert(back);
        },
      });
    } else {
      upsert(item);
    }
    log(MODEL_COMPARISON_ACTIONS.MODEL_ADDED, { name: item.name });
    // FLOW-09: `model.upgraded` comes from the store bridge alone (a model
    // moving into production), as for set_status; a price edit or a
    // demotion isn't an upgrade.
    setName("");
    setVendor("");
    setInputCost("");
    setOutputCost("");
    setContextWin("");
    setLatencyP50("");
    setLatencyP95("");
    setEvalScore("");
    setAttempt(0);
  }

  // The model the typed name and vendor would replace, if any.
  const existing = rowToReplace(list, name, vendor);
  const replaceNoteId = useId();

  function remove({ id, name }: ModelEntry) {
    removeRowWithUndo({ name, lists: ["models"], remove: () => removeOne(id) });
    log(MODEL_COMPARISON_ACTIONS.MODEL_REMOVED, { id });
  }

  function toggleProvider(id: ProviderId) {
    setSelectedProviders((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const activeLiveProviders = configuredProviders.filter((p) => selectedProviders.has(p.id));
  // Disable Run all when nothing useful would happen: no prompt, no provider,
  // or all providers de-selected. Cheaper than letting the user click and
  // then realise the buttons inside the panels are also disabled.
  const canRunAll = livePrompt.trim().length > 0 && activeLiveProviders.length > 0;

  function runAll() {
    if (!canRunAll) return;
    // Single state bump fans out to every mounted AiRunPanel via runTrigger.
    setRunCounter((c) => c + 1);
    log(MODEL_COMPARISON_ACTIONS.MODEL_ADDED, {
      // Reuse an existing action verb — there's no dedicated "live-compared"
      // history action yet, and adding one would mean a Phase 19 schema bump
      // for a single log line. The activity feed still reads sensibly.
      name: `live-compare: ${activeLiveProviders.length} provider(s)`,
    });
  }

  // Sorted by eval score. A row with a value that breaks its rule (stored
  // before Add model checked, or imported) is kept and shown, but listed
  // after the ranked rows with a note, never ranked on that value.
  const problemsById = useMemo(() => new Map(list.map((m) => [m.id, modelRowProblems(m)])), [list]);
  const sorted = useMemo(() => {
    const ranked = (m: ModelEntry) => !hasErrors(problemsById.get(m.id) ?? {});
    return [...list].sort((a, b) => {
      const ra = ranked(a);
      if (ra !== ranked(b)) return ra ? -1 : 1;
      return ra ? (b.evalScore ?? 0) - (a.evalScore ?? 0) : 0;
    });
  }, [list, problemsById]);
  // The bars, the rings and the map are for the rows that are ranked.
  const ranked = useMemo(
    () => sorted.filter((m) => !hasErrors(problemsById.get(m.id) ?? {})),
    [sorted, problemsById]
  );
  const marks = useMemo(() => columnMarks(ranked), [ranked]);
  const offMap = sorted.filter((m) => !ranked.includes(m) || !onMap(m)).map((m) => m.name);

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
        models: s.models,
        llmEvals: s.llmEvals,
      })
    )
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "Model Comparison",
      prompts: generateModelComparisonPrompts({ items: list }, workspace),
    }),
    [list, workspace]
  );

  const csvData = {
    headers: [
      "Name",
      "Vendor",
      "Input/1k",
      "Output/1k",
      "Context",
      "p50ms",
      "p95ms",
      "Eval",
      "Status",
    ],
    rows: list.map((m) => [
      m.name,
      m.vendor,
      m.inputCostPer1k ?? "",
      m.outputCostPer1k ?? "",
      m.contextWindow ?? "",
      m.latencyP50Ms ?? "",
      m.latencyP95Ms ?? "",
      m.evalScore ?? "",
      m.status,
    ]),
  };

  return (
    <ToolPageWrapper
      toolId="model-comparison"
      title="Model Comparison Matrix"
      description="Compare LLMs side-by-side: cost per 1k tokens, latency, context window, eval score, and lifecycle status."
    >
      <div className="space-y-6" ref={exportRef}>
        {/* Live Compare — the headline BYOK feature. Sits above "Add model"
            because the catalog you maintain below is supposed to be informed
            by what you observe here. */}
        <SectionCard title="Live Compare (BYOK)" icon={Beaker}>
          <p className="text-xs text-sub mb-3">
            {configuredProviders.length === 0
              ? "Configure one or more BYOK providers to run the same prompt across them and see results side-by-side."
              : `Run any prompt against ${configuredProviders.length} configured provider${configuredProviders.length === 1 ? "" : "s"} in parallel and compare streaming output, time-to-first-token, and cost.`}
          </p>
          {configuredProviders.length === 0 ? (
            <div className="flex flex-col items-start gap-2 p-4 border border-dashed border-border rounded text-sub text-sm">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-accent" />
                No BYOK providers configured yet.
              </span>
              <Button size="sm" variant="outline" onClick={openLlmSettings} className="gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Open AI settings
              </Button>
            </div>
          ) : (
            <>
              <Textarea
                value={livePrompt}
                onChange={(e) => setLivePrompt(e.target.value)}
                placeholder="Paste or type a prompt to test across all selected providers…"
                aria-label="Prompt to test"
                rows={4}
                className="font-mono text-xs"
              />

              {/* Provider picker — checkboxes per configured provider. The
                  underlying control is a real <input type="checkbox"> for
                  free keyboard support; the label wraps it for click-anywhere
                  affordance. */}
              <div className="mt-3 flex flex-wrap gap-2">
                {configuredProviders.map((p) => {
                  const checked = selectedProviders.has(p.id);
                  const modelInfo = findModel(p.id, p.model);
                  return (
                    <label
                      key={p.id}
                      className={`inline-flex max-w-full items-center gap-2 text-xs px-2.5 py-1.5 rounded border cursor-pointer transition-colors ${
                        checked
                          ? "border-accent/40 bg-accent/5 text-text"
                          : "border-border bg-surface text-sub hover:text-text"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleProvider(p.id)}
                        className="shrink-0 accent-accent"
                      />
                      <span className="shrink-0 font-mono uppercase tracking-wider text-xs text-accent">
                        {PROVIDER_META[p.id].name}
                      </span>
                      <span className="min-w-0 text-sub normal-case">
                        {modelInfo?.label ?? p.model}
                      </span>
                    </label>
                  );
                })}
              </div>

              <div className="mt-3 flex items-center gap-3 flex-wrap">
                <Button
                  size="sm"
                  onClick={runAll}
                  disabled={!canRunAll}
                  className="gap-1.5 bg-accent text-bg hover:bg-accent/90 font-semibold disabled:opacity-50"
                >
                  <Beaker className="w-4 h-4" />
                  Run all ({activeLiveProviders.length})
                </Button>
                <span className="text-xs text-sub">
                  {activeLiveProviders.length === 0
                    ? "Select at least one provider."
                    : livePrompt.trim().length === 0
                      ? "Add a prompt above."
                      : `Each provider runs independently — total cost = sum of all panels.`}
                </span>
              </div>

              {activeLiveProviders.length > 0 && (
                <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3">
                  {activeLiveProviders.map((p) => (
                    <AiRunPanel
                      key={p.id}
                      prompt={livePrompt}
                      compact
                      runTrigger={runCounter}
                      providerOverride={{
                        provider: p.id,
                        model: p.model,
                        apiKey: p.apiKey,
                      }}
                      toolName="Model Comparison: Live"
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </SectionCard>

        <SectionCard title="Add model" icon={Plus} gateUntilHydrated contentClassName="@container">
          <div
            ref={addFormRef}
            className="grid grid-cols-1 gap-2 @[22rem]:grid-cols-2 @[40rem]:grid-cols-4"
          >
            <Field label="Model name" hideLabel error={shownMissing.name}>
              {(field) => (
                <Input
                  {...field}
                  aria-required
                  placeholder="Model name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              )}
            </Field>
            <Field label="Vendor" hideLabel error={shownMissing.vendor}>
              {(field) => (
                <Input
                  {...field}
                  aria-required
                  placeholder="Vendor"
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                />
              )}
            </Field>
            <MetricInput
              step="0.001"
              placeholder="Input $/1k tok"
              aria-label="Input cost ($ per 1k tokens)"
              value={inputCost}
              onChange={(e) => setInputCost(e.target.value)}
              onUnreadable={trackUnreadable("inputCostPer1k")}
              error={metricErrors.inputCostPer1k}
            />
            <MetricInput
              step="0.001"
              placeholder="Output $/1k tok"
              aria-label="Output cost ($ per 1k tokens)"
              value={outputCost}
              onChange={(e) => setOutputCost(e.target.value)}
              onUnreadable={trackUnreadable("outputCostPer1k")}
              error={metricErrors.outputCostPer1k}
            />
            <MetricInput
              min="1"
              step="1"
              placeholder="Context window"
              aria-label="Context window (tokens)"
              value={contextWin}
              onChange={(e) => setContextWin(e.target.value)}
              onUnreadable={trackUnreadable("contextWindow")}
              error={metricErrors.contextWindow}
            />
            <MetricInput
              placeholder="Latency p50 ms"
              aria-label="Latency p50 (ms)"
              value={latencyP50}
              onChange={(e) => setLatencyP50(e.target.value)}
              onUnreadable={trackUnreadable("latencyP50Ms")}
              error={metricErrors.latencyP50Ms}
            />
            <MetricInput
              placeholder="Latency p95 ms"
              aria-label="Latency p95 (ms)"
              value={latencyP95}
              onChange={(e) => setLatencyP95(e.target.value)}
              onUnreadable={trackUnreadable("latencyP95Ms")}
              error={metricErrors.latencyP95Ms}
            />
            <MetricInput
              step="0.001"
              max="1"
              placeholder="Eval score 0-1"
              aria-label="Eval score (0-1)"
              value={evalScore}
              onChange={(e) => setEvalScore(e.target.value)}
              onUnreadable={trackUnreadable("evalScore")}
              error={metricErrors.evalScore}
            />
            <Select value={status} onValueChange={(v) => setStatus(v as ModelEntry["status"])}>
              <SelectTrigger aria-label="Status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {existing && (
            <p id={replaceNoteId} role="status" className="mt-2 text-xs text-warning">
              {existing.name} is already in the table. Adding it again replaces that row with these
              values; you can undo.
            </p>
          )}
          <Button
            onClick={add}
            className="mt-3 gap-1"
            aria-describedby={existing ? replaceNoteId : undefined}
          >
            <Plus className="w-4 h-4" />
            {existing ? "Replace model" : "Add model"}
          </Button>
        </SectionCard>

        {list.length > 0 && (
          <SectionCard
            title={`Models (${list.length})`}
            titleSuffix={<span className="text-xs text-sub">sorted by eval score</span>}
            icon={Cpu}
            actions={
              <>
                <AiPromptGenerator config={promptConfig} />
                <ExportButton
                  filename="model-comparison"
                  csvData={csvData}
                  jsonData={list}
                  targetRef={exportRef}
                />
              </>
            }
          >
            {list.length - offMap.length >= MAP_MIN && <CostMap ranked={ranked} left={offMap} />}
            <div className="table-wrap-responsive">
              {/* On paper it has to fit the sheet: closer columns, and none for the bins. */}
              <table className="w-full min-w-full md:min-w-[800px] print:min-w-0 print:[&_:is(td,th)]:px-1 print:[&_:is(td,th):last-child]:hidden text-sm">
                <thead>
                  <tr className="text-left text-xs text-sub uppercase">
                    <th className="p-2">Model</th>
                    <th className="p-2">Vendor</th>
                    <th className="p-2 text-right">In $/1k</th>
                    <th className="p-2 text-right">Out $/1k</th>
                    <th className="p-2 text-right">Ctx</th>
                    <th className="p-2 text-right">p50</th>
                    <th className="p-2 text-right">p95</th>
                    <th className="p-2 text-right">Eval</th>
                    <th className="p-2">Status</th>
                    <th className="p-2 w-10">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((m) => {
                    const note = notRankedNote(problemsById.get(m.id) ?? {});
                    const figure = (field: ModelMetricField, text: string) => (
                      <Figure best={!note && marks.best[field] === m[field]}>{text}</Figure>
                    );
                    const bar = (field: ModelMetricField, from?: number) =>
                      !note &&
                      m[field] !== undefined && (
                        <ColumnBar value={m[field]} max={marks.max[field]} from={from} />
                      );
                    return (
                      <tr key={m.id} className="border-t border-border">
                        <td className="p-2 font-mono text-xs">
                          <span className="block max-w-56 break-words">{m.name}</span>
                          {note && (
                            <span className="block font-sans text-xs text-warning">{note}</span>
                          )}
                        </td>
                        <td className="p-2">
                          <span className="block max-w-56 break-words">{m.vendor}</span>
                        </td>
                        <td className="p-2 text-right font-mono text-xs">
                          {m.inputCostPer1k != null
                            ? figure("inputCostPer1k", `$${m.inputCostPer1k}`)
                            : "—"}
                          {bar("inputCostPer1k")}
                        </td>
                        <td className="p-2 text-right font-mono text-xs">
                          {m.outputCostPer1k != null
                            ? figure("outputCostPer1k", `$${m.outputCostPer1k}`)
                            : "—"}
                          {bar("outputCostPer1k")}
                        </td>
                        <td className="p-2 text-right font-mono text-xs">
                          {m.contextWindow != null
                            ? figure("contextWindow", m.contextWindow.toLocaleString())
                            : "—"}
                          {bar("contextWindow")}
                        </td>
                        <td className="p-2 text-right font-mono text-xs">
                          {m.latencyP50Ms != null
                            ? figure("latencyP50Ms", `${m.latencyP50Ms}ms`)
                            : "—"}
                          {bar("latencyP50Ms")}
                        </td>
                        <td className="p-2 text-right font-mono text-xs">
                          {m.latencyP95Ms != null
                            ? figure("latencyP95Ms", `${m.latencyP95Ms}ms`)
                            : "—"}
                          {bar("latencyP95Ms", m.latencyP50Ms)}
                        </td>
                        <td className="p-2 text-right font-mono">
                          {m.evalScore != null
                            ? figure("evalScore", `${(m.evalScore * 100).toFixed(0)}%`)
                            : "—"}
                          {!note && m.evalScore != null && (
                            <Meter
                              small
                              value={m.evalScore * 100}
                              className="ml-auto mt-1 w-14 print:w-9"
                            />
                          )}
                        </td>
                        <td className="p-2 text-xs">
                          <span className={cn("ink-stamp", STATUS_STAMP[m.status])}>
                            {m.status}
                          </span>
                        </td>
                        <td className="p-2">
                          <button
                            type="button"
                            data-remove-row
                            onClick={(e) =>
                              removeFocusedRow(
                                e.currentTarget,
                                () => remove(m),
                                () => addFormRef.current?.querySelector<HTMLElement>("input")
                              )
                            }
                            aria-label={`Remove ${m.name}`}
                            className="text-sub hover:text-danger min-touch-coarse inline-flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </SectionCard>
        )}
      </div>
    </ToolPageWrapper>
  );
}
