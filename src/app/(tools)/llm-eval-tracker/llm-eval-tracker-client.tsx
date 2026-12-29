"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useShallow } from "zustand/react/shallow";
import { Brain, Plus, Trash2, AlertTriangle, TrendingDown, Beaker, Sparkles } from "lucide-react";
import { ChartSketch } from "@/components/charts/chart-sketch";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SectionCard } from "@/components/shared/section-card";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { part } from "@/components/shared/page-part";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { StatCard } from "@/components/shared/stat-card";
import { Meter } from "@/components/ink/meter";
import { Ruler } from "@/components/ink/ruler";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { removeRowWithUndo } from "@/lib/stores/remove-row";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { LLMEval, Workspace } from "@/lib/stores/workspace-types";
import {
  REGRESSION_MIN_RUNS,
  SERIES_BOUNDARY_NOTE,
  checkedSeries,
  detectRegressions,
  dropText,
  evalSamples,
  modelChangeLabel,
} from "@/lib/analytics/eval-regression";
import {
  DATASETS,
  HOLDS,
  RUNS,
  SCORE,
  SLIPPED,
  UNCHECKED,
} from "@/lib/ink/drawings/options/llm-eval-tracker";
import { EVAL_CASES_MAX, scoreRange, validCases } from "@/lib/evals/compare";
import { generateLLMEvalPrompts } from "@/lib/ai-prompts/llm-eval-tracker";
import { comparableRuns, gradedRun, leftOutText } from "@/lib/evals/runs";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { LLM_EVAL_ACTIONS } from "@/lib/history/event-actions";
import { emitSignal } from "@/lib/signals/signal-bus";
import { useActiveLlm } from "@/lib/llm/use-active-llm";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import type { AiRunResult } from "@/components/shared/ai-run-panel";
import { toast } from "@/lib/utils/toast";
import { savedDay } from "@/lib/utils/formatters";
import { rangeText, VersionCompare } from "./version-compare";

// Lazy-loaded — the BYOK adapter chunks should never land in the eager
// bundle of users who only manually log scores.
const AiRunPanel = dynamic(
  part(() => import("@/components/shared/ai-run-panel")),
  {
    ssr: false,
    loading: () => (
      <div className="text-xs text-sub p-2 border border-border rounded">Loading panel…</div>
    ),
  }
);

// Recharts loads with the score chart, not the page.
const ScoreOverTimeChart = dynamic(
  part(() => import("./charts").then((m) => m.ScoreOverTimeChart)),
  {
    ssr: false,
    loading: () => <ChartSketch />,
  }
);

export function LLMEvalTrackerClient() {
  const evals = useWorkspaceStore((s) => s.llmEvals ?? []);
  const upsertLLMEval = useWorkspaceStore((s) => s.upsertLLMEval);
  const removeLLMEval = useWorkspaceStore((s) => s.removeLLMEval);
  const { log } = useHistoryLogger("llm-eval-tracker");
  const exportRef = useRef<HTMLDivElement>(null);

  const [model, setModel] = useState("");
  const [dataset, setDataset] = useState("");
  const [score, setScore] = useState("");
  const [promptVersion, setPromptVersion] = useState("");
  const [cases, setCases] = useState("");
  /** Test cases holds text the browser can't read as a number ("1e"): its value is "" then. */
  const [casesUnreadable, setCasesUnreadable] = useState(false);
  /** After a refused Log: why shows under the form and updates as it is filled in. */
  const [attempted, setAttempted] = useState(false);
  const formErrorId = useId();
  const formRef = useRef<HTMLDivElement>(null);

  // --- Live Eval Run state ---
  // BYOK active provider/model — single shot here (A/B comparison lives in
  // /model-comparison's Live Compare section). Reads from the same hook the
  // header chip uses so it auto-updates when settings change.
  const llm = useActiveLlm();
  const [liveDataset, setLiveDataset] = useState("");
  const [livePromptVersion, setLivePromptVersion] = useState("");
  const [livePrompt, setLivePrompt] = useState("");
  const [liveScore, setLiveScore] = useState("");
  /** The last run: its prompt, its answer once it has one, and what that was graded for. */
  const [lastRun, setLastRun] = useState<{
    prompt: string;
    answer?: AiRunResult;
    gradedFor?: string;
  } | null>(null);
  // The answer a score typed now is about: the one to this very prompt. Dataset
  // and version may be filled in after the run, so they count from the grade
  // on: a score for another of them needs a run of its own.
  const gradingFor = `${liveDataset.trim()}\n${livePromptVersion.trim()}`;
  const liveAnswer =
    lastRun?.prompt === livePrompt && (lastRun.gradedFor ?? gradingFor) === gradingFor
      ? lastRun.answer
      : undefined;
  const liveNote = liveAnswer?.note;
  // A grade belongs to the model that answered. The provider may have passed
  // the request on, and the settings may have changed since the run.
  const liveModel = liveAnswer?.model ?? llm.model;
  // The answer goes with the panel: when the prompt is cleared or the key removed.
  const hasPanel = llm.isReady && livePrompt.trim().length > 0;
  useEffect(() => {
    if (!hasPanel) setLastRun(null);
  }, [hasPanel]);
  const liveScoreRef = useRef<HTMLInputElement>(null);
  /** The run that answers graded in a row go into, and their grades. */
  const [liveRun, setLiveRun] = useState<{ id: string; grades: number[] } | null>(null);
  // Still open while it is in the log and the form is about the same thing:
  // another dataset, version or model starts a new run.
  const openRun =
    liveRun &&
    evals.find(
      (e) =>
        e.id === liveRun.id &&
        e.model === liveModel &&
        e.dataset === liveDataset.trim() &&
        (e.promptVersion ?? "") === livePromptVersion.trim()
    );
  // A handful of answers graded by hand isn't compared with full runs.
  const { runs: checkedRuns, leftOut } = useMemo(() => comparableRuns(evals), [evals]);
  const leftOutNote = leftOutText(leftOut);

  /** The next grade starts a run of its own. The buttons go, so focus moves to the score. */
  function closeLiveRun() {
    setLiveRun(null);
    liveScoreRef.current?.focus();
  }

  /** Takes the last grade off the open run; the run goes with its only one. */
  function undoLiveGrade() {
    if (!openRun || !liveRun) return;
    const grades = liveRun.grades.slice(0, -1);
    if (grades.length === 0) {
      remove(openRun);
      closeLiveRun();
      return;
    }
    upsertLLMEval({ ...openRun, ...gradedRun(grades) });
    setLiveRun({ id: openRun.id, grades });
  }

  function logLiveScore() {
    const sc = parseFloat(liveScore);
    if (!liveDataset.trim()) {
      toast.error("Set a dataset name first");
      return;
    }
    if (!Number.isFinite(sc) || sc < 0 || sc > 1) {
      toast.error("Score must be a number between 0 and 1");
      return;
    }
    if (!liveModel) {
      toast.error("No active AI provider");
      return;
    }
    // One graded answer isn't a run of the test set: it joins the answers
    // graded just before it, and the run says how many there are.
    const grades = [...(openRun && liveRun ? liveRun.grades : []), sc];
    const item: LLMEval = {
      ...openRun,
      id: openRun?.id ?? crypto.randomUUID(),
      // Use the actual provider model id so future analytics can match
      // against MODELS_BY_PROVIDER. The user typed nothing; it comes from the
      // reply, or from the BYOK store for a grade without a run.
      model: liveModel,
      ...(liveAnswer?.requestedModel ? { requestedModel: liveAnswer.requestedModel } : {}),
      ...(liveAnswer?.modelVersion ? { modelVersion: liveAnswer.modelVersion } : {}),
      ...(liveNote ? { notes: liveNote } : {}),
      dataset: liveDataset.trim(),
      ...gradedRun(grades),
      promptVersion: livePromptVersion.trim() || undefined,
      recordedAt: openRun?.recordedAt ?? new Date().toISOString(),
    };
    upsertLLMEval(item);
    setLiveRun({ id: item.id, grades });
    log(LLM_EVAL_ACTIONS.EVAL_LOGGED, { model: item.model, score: item.score });
    emitSignal({
      kind: "llmEval.recorded",
      at: item.recordedAt,
      toolId: "llm-eval-tracker",
      payload: item,
    });
    toast.success(
      grades.length === 1
        ? `Logged ${(item.score * 100).toFixed(0)}% for ${item.model} on ${item.dataset}`
        : `${grades.length} answers graded for ${item.model} on ${item.dataset}: ${(item.score * 100).toFixed(0)}% on average`
    );
    setLastRun((run) => run && { ...run, gradedFor: gradingFor });
    // Clear only the score so the user can iterate (re-run, re-grade) on
    // the same prompt without re-typing dataset + prompt + version.
    setLiveScore("");
  }

  function entryError(): string | null {
    const sc = parseFloat(score);
    if (!model.trim()) return "Enter the model that was tested.";
    if (!dataset.trim()) return "Enter the dataset it was tested on.";
    if (!Number.isFinite(sc) || sc < 0 || sc > 1) {
      return sc > 1 && sc <= 100
        ? `Enter the score from 0 to 1: ${sc}% is ${sc / 100}.`
        : "Enter a score from 0 to 1.";
    }
    if (casesUnreadable || (cases.trim() && validCases(Number(cases)) === undefined)) {
      return "Test cases is a whole number, 1 or more. Leave it empty if you don't know.";
    }
    return null;
  }
  const formError = attempted ? entryError() : null;

  function addEval() {
    if (entryError()) {
      setAttempted(true);
      return;
    }
    setAttempted(false);
    const sc = parseFloat(score);
    const item: LLMEval = {
      id: crypto.randomUUID(),
      model: model.trim(),
      dataset: dataset.trim(),
      score: sc,
      cases: validCases(Number(cases)),
      promptVersion: promptVersion.trim() || undefined,
      recordedAt: new Date().toISOString(),
    };
    upsertLLMEval(item);
    log(LLM_EVAL_ACTIONS.EVAL_LOGGED, { model: item.model, score: item.score });
    emitSignal({
      kind: "llmEval.recorded",
      at: item.recordedAt,
      toolId: "llm-eval-tracker",
      payload: item,
    });
    setScore("");
  }

  function remove({ id, model, dataset }: LLMEval) {
    removeRowWithUndo({
      name: `${model} on ${dataset}`,
      lists: ["llmEvals"],
      remove: () => removeLLMEval(id),
    });
    log(LLM_EVAL_ACTIONS.EVAL_REMOVED, { id });
  }

  const samples = useMemo(() => evalSamples(checkedRuns), [checkedRuns]);
  const regressionFindings = useMemo(() => detectRegressions(samples), [samples]);
  const checked = checkedSeries(samples);

  // Emit `llmEval.regressionDetected` exactly once per (group, delta) so
  // downstream tools (hallucination-log, model-migration) can react.
  //
  // R5: previously the dedupe set was a useRef → cleared on every hard
  // reload, so the same regression re-fired (and re-notified downstream
  // consumers) at every page load. Persist the dedupe set in
  // localStorage so it survives reloads. Cap the persisted set at a
  // reasonable size — old entries roll off naturally.
  const DEDUPE_KEY = "agile-toolkit:llm-eval:emitted-regressions:v1";
  const DEDUPE_CAP = 500;
  const emittedRegressionsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(DEDUPE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed))
          emittedRegressionsRef.current = new Set(
            parsed.filter((x): x is string => typeof x === "string")
          );
      }
    } catch {
      /* corrupted or quota — fresh start */
    }
  }, []);
  useEffect(() => {
    let added = false;
    for (const f of regressionFindings) {
      // R11-fix: include the recent + baseline means in the key so
      // re-deletion / re-detection of the same group+delta combo
      // doesn't silently swallow a fresh regression. The previous
      // `${group}|${delta.toFixed(3)}` key was identical for any
      // regression that happened to land on the same delta rounding
      // (e.g. deleting then re-adding a regressing eval pair with
      // similar but distinct values produced a hash collision; the
      // second regression never emitted a signal).
      const key = [
        f.group,
        f.delta.toFixed(3),
        f.recentMean.toFixed(3),
        f.baselineMean.toFixed(3),
      ].join("|");
      if (emittedRegressionsRef.current.has(key)) continue;
      emittedRegressionsRef.current.add(key);
      added = true;
      emitSignal({
        kind: "llmEval.regressionDetected",
        at: new Date().toISOString(),
        toolId: "llm-eval-tracker",
        payload: f,
      });
    }
    if (added && typeof window !== "undefined") {
      try {
        // Cap by keeping only the most recent N entries (Set preserves
        // insertion order so this is "newest N").
        const arr = Array.from(emittedRegressionsRef.current);
        const capped = arr.length > DEDUPE_CAP ? arr.slice(arr.length - DEDUPE_CAP) : arr;
        if (capped.length !== arr.length) emittedRegressionsRef.current = new Set(capped);
        window.localStorage.setItem(DEDUPE_KEY, JSON.stringify(capped));
      } catch {
        /* SecurityError / quota — silently drop */
      }
    }
  }, [regressionFindings]);

  // Build chart data: one series per dataset, x = chronological index.
  // Recharts treats `dataKey` as a lodash get-path (a.b.c reaches point.a.b.c),
  // so any user-typed dataset name with a `.` or `[` would silently fail to
  // resolve. We assign each dataset a synthetic sanitized key and keep a
  // parallel label lookup for the legend / tooltips.
  const datasetSeries = useMemo(() => {
    const names = Array.from(new Set(evals.map((e) => e.dataset)));
    return names.map((name, i) => ({ key: `ds${i}`, label: name }));
  }, [evals]);

  const chartData = useMemo(() => {
    const keyByName = new Map(datasetSeries.map((d) => [d.label, d.key]));
    const sorted = [...evals].sort(
      (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime()
    );
    return sorted.map((e, i) => {
      const point: Record<string, string | number> = {
        idx: i + 1,
        date: savedDay(e.recordedAt),
      };
      const k = keyByName.get(e.dataset);
      if (k) point[k] = e.score;
      return point;
    });
  }, [evals, datasetSeries]);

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
        llmEvals: s.llmEvals,
        prompts: s.prompts,
        hallucinations: s.hallucinations,
        models: s.models,
      })
    )
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "LLM Eval Tracker",
      prompts: generateLLMEvalPrompts({ evals, regressions: regressionFindings }, workspace),
    }),
    [evals, regressionFindings, workspace]
  );

  const csvData = {
    headers: [
      "Date",
      "Model",
      "Dataset",
      "Prompt Version",
      "Score",
      "Test Cases",
      "Model Asked For",
      "Model Version",
      "Note",
    ],
    rows: evals.map((e) => [
      savedDay(e.recordedAt),
      e.model,
      e.dataset,
      e.promptVersion ?? "",
      e.score,
      e.cases ?? "",
      e.requestedModel ?? "",
      e.modelVersion ?? "",
      e.notes ?? "",
    ]),
  };

  // The newest run that speaks for its dataset, or else the newest of all.
  const latest = (checkedRuns.length > 0 ? checkedRuns : evals).reduce<LLMEval | null>(
    (last, e) =>
      last && new Date(last.recordedAt).getTime() >= new Date(e.recordedAt).getTime() ? last : e,
    null
  );

  return (
    <ToolPageWrapper
      toolId="llm-eval-tracker"
      title="LLM Eval Tracker"
      description="Log eval scores per (model, dataset, prompt-version). Charts show drift over time and surface statistically-significant regressions."
    >
      <div ref={exportRef} className="space-y-6">
        {/* KPI row */}
        <div className="@container">
          <div className="grid grid-cols-2 @[48rem]:grid-cols-4 gap-3">
            <StatCard
              variant="compact"
              label="Total runs"
              value={String(evals.length)}
              art={RUNS}
            />
            <StatCard
              variant="compact"
              label="Datasets"
              value={String(datasetSeries.length)}
              art={DATASETS}
            />
            <StatCard
              variant="compact"
              label="Latest score"
              value={
                latest ? (
                  <>
                    {`${(latest.score * 100).toFixed(1)}%`}
                    <Meter small value={latest.score * 100} className="mt-1" />
                  </>
                ) : (
                  "—"
                )
              }
              hint={latest?.dataset}
              art={SCORE}
              className="[overflow-wrap:anywhere]"
            />
            <StatCard
              variant="compact"
              label="Regressions"
              value={checked > 0 ? String(regressionFindings.length) : "—"}
              tone={regressionFindings.length > 0 ? "danger" : checked > 0 ? "success" : "default"}
              art={regressionFindings.length > 0 ? SLIPPED : checked > 0 ? HOLDS : UNCHECKED}
              hint={
                checked > 0
                  ? undefined
                  : `Checked from ${REGRESSION_MIN_RUNS} runs of one version on a dataset`
              }
            />
          </div>
        </div>

        {leftOutNote && <p className="text-xs text-sub">{leftOutNote}</p>}

        {/* Regression alerts */}
        {regressionFindings.length > 0 && (
          <SectionCard title="Detected regressions" icon={TrendingDown} iconClassName="text-danger">
            <ul className="space-y-2 text-sm @container">
              {regressionFindings.map((f) => {
                const modelChange = modelChangeLabel(f);
                return (
                  <li
                    key={f.group}
                    className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border border-danger/30 bg-danger/5 rounded p-2"
                  >
                    <span className="min-w-0 text-text [overflow-wrap:anywhere]">
                      <span className="font-mono text-xs text-sub">{f.group}</span>
                      {modelChange && <span className="text-xs text-sub"> ({modelChange})</span>}
                      {" — "}
                      {(f.baselineMean * 100).toFixed(1)}% → {(f.recentMean * 100).toFixed(1)}%
                    </span>
                    <Ruler
                      ticks={4}
                      marks={[
                        {
                          kind: "move",
                          from: f.baselineMean * 100,
                          to: f.recentMean * 100,
                        },
                        { kind: "before", at: f.baselineMean * 100 },
                        { kind: "now", at: f.recentMean * 100, color: "var(--danger)" },
                      ]}
                      className="-mx-2 w-full max-w-72 @xl:mx-0 @xl:ml-auto @xl:w-48"
                    />
                    <span className="text-xs text-danger">{dropText(f)}</span>
                  </li>
                );
              })}
            </ul>
            {/* Grouping without the model is the documented design (guide:
                "log a new prompt version when you switch models"); say so
                where the drop is read, so a model switch isn't mistaken for
                a same-model slide. */}
            <p className="mt-2 text-xs text-sub">{SERIES_BOUNDARY_NOTE}</p>
          </SectionCard>
        )}

        {/* Live Eval Run (BYOK) — close the loop: write a prompt, run it via
            your active provider, grade the output, auto-log the score. Sits
            above the manual entry card because once you've configured a
            provider this is the faster path. */}
        <SectionCard title="Live Eval Run (BYOK)" icon={Beaker}>
          <p className="text-xs text-sub mb-3">
            Run a prompt against your active BYOK provider, read the streamed output, then grade it.
            The score is logged against the provider&apos;s actual model id, so it lines up with the
            rest of your eval history. Answers you grade one after another are saved as one run,
            until you change the dataset, the prompt version or the model.
          </p>
          {!llm.isReady ? (
            <div className="flex flex-col items-start gap-2 p-4 border border-dashed border-border rounded text-sub text-sm">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-accent" />
                No BYOK provider configured yet.
              </span>
              <Button size="sm" variant="outline" onClick={llm.openSettings} className="gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Open AI settings
              </Button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
                <Input
                  placeholder="Dataset name (e.g. faithfulness-v2)"
                  aria-label="Dataset name"
                  value={liveDataset}
                  onChange={(e) => setLiveDataset(e.target.value)}
                />
                <Input
                  placeholder="Prompt version (optional, e.g. greet@1.4.0)"
                  aria-label="Prompt version (optional)"
                  value={livePromptVersion}
                  onChange={(e) => setLivePromptVersion(e.target.value)}
                />
              </div>
              <Textarea
                value={livePrompt}
                onChange={(e) => setLivePrompt(e.target.value)}
                placeholder="The prompt to test…"
                aria-label="Prompt to test"
                rows={4}
                className="font-mono text-xs"
              />
              {/* AiRunPanel renders only when a prompt is typed, otherwise
                  it would show a Run button that no-ops on empty input. */}
              {hasPanel && (
                <div className="mt-3">
                  <AiRunPanel
                    prompt={livePrompt}
                    toolName="LLM Eval Tracker (live)"
                    onStart={() => setLastRun({ prompt: livePrompt })}
                    onResult={(answer) => setLastRun((run) => run && { ...run, answer })}
                  />
                </div>
              )}
              {liveNote && (
                <p className="mt-3 text-xs text-text">
                  Your score will be saved with this note: {liveNote}
                </p>
              )}
              {/* Grade strip — always visible so the user grasps the full
                  flow at a glance, even before they've run anything. */}
              <div className="mt-3 flex items-end gap-2 flex-wrap">
                <div className="flex flex-col gap-1 min-w-[8rem]">
                  <label
                    htmlFor="live-eval-score"
                    className="text-xs uppercase tracking-wider text-sub font-mono"
                  >
                    Score 0–1
                  </label>
                  <Input
                    ref={liveScoreRef}
                    id="live-eval-score"
                    type="number"
                    step="0.001"
                    min="0"
                    max="1"
                    placeholder="0.85"
                    value={liveScore}
                    onChange={(e) => setLiveScore(e.target.value)}
                  />
                </div>
                <Button onClick={logLiveScore} className="gap-1.5">
                  <Plus className="w-4 h-4" />
                  Log score for {liveAnswer?.model ?? llm.providerName ?? "active provider"}
                </Button>
                <span className="min-w-0 text-xs text-sub">
                  Model: <span className="font-mono">{liveModel ?? "—"}</span>
                  {liveAnswer?.requestedModel && `, asked for ${liveAnswer.requestedModel}`}
                </span>
              </div>
              {openRun && liveRun && (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-sub">
                  <span className="[overflow-wrap:anywhere]">
                    Graded so far: {liveRun.grades.length}{" "}
                    {liveRun.grades.length === 1 ? "answer" : "answers"},{" "}
                    {(openRun.score * 100).toFixed(1)}% on average, saved as one run on “
                    {openRun.dataset}”.
                  </span>
                  <Button size="sm" variant="outline" onClick={undoLiveGrade}>
                    Undo last grade
                  </Button>
                  <Button size="sm" variant="outline" onClick={closeLiveRun}>
                    Start a new run
                  </Button>
                </div>
              )}
            </>
          )}
        </SectionCard>

        {/* Add new eval */}
        <SectionCard title="Log eval run" icon={Plus} contentClassName="@container">
          {/* Disabled until hydration: text typed earlier would be lost. */}
          <ReadyFieldset>
            <div
              ref={formRef}
              className="grid grid-cols-1 gap-2 @[30rem]:grid-cols-2 @[42rem]:grid-cols-3"
            >
              <Input
                placeholder="Model (e.g. gpt-6-luna)"
                aria-label="Model"
                value={model}
                onChange={(e) => setModel(e.target.value)}
              />
              <Input
                placeholder="Dataset (e.g. faithfulness-v2)"
                aria-label="Dataset"
                value={dataset}
                onChange={(e) => setDataset(e.target.value)}
              />
              <Input
                placeholder="Prompt version (optional)"
                aria-label="Prompt version (optional)"
                value={promptVersion}
                onChange={(e) => setPromptVersion(e.target.value)}
              />
              <Input
                type="number"
                step="0.001"
                min="0"
                max="1"
                placeholder="Score 0–1"
                aria-label="Score 0–1"
                value={score}
                onChange={(e) => setScore(e.target.value)}
              />
              <Input
                type="number"
                step="1"
                min="1"
                max={EVAL_CASES_MAX}
                placeholder="Test cases (optional)"
                aria-label="Test cases (optional)"
                value={cases}
                onChange={(e) => setCases(e.target.value)}
                onInput={(e) => setCasesUnreadable(e.currentTarget.validity.badInput)}
              />
              <Button
                onClick={addEval}
                className="gap-1"
                aria-describedby={formError ? formErrorId : undefined}
              >
                <Plus className="w-4 h-4" /> Log
              </Button>
            </div>
          </ReadyFieldset>
          {/* Always there, so a screen reader hears the reason when it appears. */}
          <p id={formErrorId} role="alert" className="mt-2 text-sm text-danger empty:hidden">
            {formError}
          </p>
          <p className="mt-2 text-xs text-sub">
            With the number of test cases, the page can say how far the score can be trusted.
          </p>
        </SectionCard>

        <VersionCompare evals={evals} />

        {/* Chart */}
        {chartData.length > 0 && (
          <SectionCard
            title="Score over time"
            icon={Brain}
            actions={
              <>
                <AiPromptGenerator config={promptConfig} />
                <ExportButton
                  filename="llm-evals"
                  csvData={csvData}
                  jsonData={evals}
                  targetRef={exportRef}
                />
              </>
            }
          >
            <div className="-mx-2 h-72">
              <ScoreOverTimeChart data={chartData} series={datasetSeries} />
            </div>
          </SectionCard>
        )}

        {/* Table */}
        {evals.length > 0 && (
          <SectionCard title={`Eval log (${evals.length})`} icon={AlertTriangle}>
            <div className="table-wrap-responsive">
              <table className="w-full min-w-full md:min-w-[600px] text-sm">
                <thead>
                  <tr className="text-left text-xs text-sub uppercase">
                    <th className="p-2">Date</th>
                    <th className="p-2">Model</th>
                    <th className="p-2">Dataset</th>
                    <th className="p-2">Prompt v</th>
                    <th className="p-2 text-right">Score</th>
                    <th className="p-2 text-right">Cases</th>
                    <th className="p-2 text-right">Likely</th>
                    <th className="p-2 w-10">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[...evals]
                    .sort(
                      (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
                    )
                    .map((e) => (
                      <tr key={e.id} className="border-t border-border">
                        <td className="p-2 font-mono text-xs">{savedDay(e.recordedAt)}</td>
                        <td className="p-2">
                          <div className="max-w-56 break-words">
                            {e.model}
                            {(e.requestedModel || e.modelVersion) && (
                              <span className="block text-xs text-sub">
                                {e.requestedModel
                                  ? `asked for ${e.requestedModel}`
                                  : e.modelVersion}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-2 text-sub">
                          <div className="max-w-56 break-words">
                            {e.dataset}
                            {e.notes && <span className="block text-xs">{e.notes}</span>}
                          </div>
                        </td>
                        <td className="p-2 font-mono text-xs">
                          <span className="block max-w-56 break-words">
                            {e.promptVersion ?? "—"}
                          </span>
                        </td>
                        <td className="p-2 text-right font-mono">
                          {(e.score * 100).toFixed(1)}%
                          <Meter small value={e.score * 100} className="ml-auto mt-0.5 w-14" />
                        </td>
                        <td className="p-2 text-right font-mono">{e.cases ?? "—"}</td>
                        <td className="whitespace-nowrap p-2 text-right font-mono">
                          {rangeText(scoreRange(e.score, validCases(e.cases))) ?? "—"}
                        </td>
                        <td className="p-2">
                          <button
                            type="button"
                            data-remove-row
                            onClick={(click) =>
                              removeFocusedRow(
                                click.currentTarget,
                                () => remove(e),
                                () => formRef.current?.querySelector<HTMLElement>("input")
                              )
                            }
                            className="text-sub hover:text-danger min-touch-coarse inline-flex items-center justify-center"
                            aria-label={`Remove eval: ${e.model} on ${e.dataset}`}
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        )}
      </div>
    </ToolPageWrapper>
  );
}
