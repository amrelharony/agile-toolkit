"use client";

import { useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Repeat, Plus, Trash2, CheckCircle2, Circle } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AmrStill } from "@/components/shared/amr-still";
import { SectionCard } from "@/components/shared/section-card";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { BlurInput } from "@/components/shared/blur-fields";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { useRequiredBoxes } from "@/hooks/use-required-boxes";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Workspace, ModelMigration } from "@/lib/stores/workspace-types";
import { MIGRATION_ID, defaultMigration } from "@/lib/model-migration/default-migration";
import { generateModelMigrationPrompts } from "@/lib/ai-prompts/model-migration";
import { loggedPair, loggedText, progressText } from "@/lib/model-migration/results";
import { Field } from "@/components/ui/field";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { MODEL_MIGRATION_ACTIONS } from "@/lib/history/event-actions";

const MIGRATION_ID = "modelMigration:current"; // MUST match MIGRATION_ID in model-migration.ts.

// The starter list of a new migration; a saved one keeps its own steps. The
// prompt is adapted before the last round of tests, so what users get in the
// canary is the pair that was tested. The canary ends when enough answers
// have been judged, not at a share or a number of days: 1% for a week is 70
// requests at 1,000 a day, which can't show a 3-point drop.
const DEFAULT_STEPS = [
  "Run the eval suite on the current model, as the baseline",
  "Run the eval suite on the new model with today's prompt",
  "Adapt the prompt to the new model",
  "Run the eval suite again on the new model with the final prompt",
  "Compare cost per request, with the final prompt",
  "Compare latency p50/p95, with the final prompt",
  "Compare answers to golden inputs side by side, with the final prompt",
  "Canary: a small share of traffic, until enough answers are judged on both models in the same days. Little traffic? Replay saved requests through both models instead",
  "Roll to 100% with a feature-flag fallback",
  "Deprecate the old model in the registry",
];

// Deterministic IDs for the default step list so SSR and the first client
// render don't produce different UUIDs (a hydration mismatch). User-added
// steps still get a fresh `crypto.randomUUID()`.
function defaultSteps(): ModelMigrationStep[] {
  return DEFAULT_STEPS.map((t, i) => ({ id: `default-step-${i}`, text: t, done: false }));
}

// Stable module-level default so the UI shows the starter checklist before
// anything is persisted, and the reference stays constant across renders (no
// re-render loop in the prompt useMemo).
const defaultMigration: ModelMigration = {
  id: MIGRATION_ID,
  fromModel: "",
  toModel: "",
  evalDeltaPct: "",
  costDeltaPct: "",
  steps: defaultSteps(),
};

// Synced workspace singleton (was isolated localStorage), so MCP migration
// writes round-trip into the UI. The returned setters mirror the old store API.
function useMigration() {
  const stored = useWorkspaceStore(
    useShallow((s) => (s.modelMigrations ?? []).find((m) => m.id === MIGRATION_ID))
  );
  const upsert = useWorkspaceStore((s) => s.upsertModelMigration);
  const migration = stored ?? defaultMigration;
  const mutate = (fn: (cur: ModelMigration) => ModelMigration) => {
    const cur =
      (useWorkspaceStore.getState().modelMigrations ?? []).find((m) => m.id === MIGRATION_ID) ??
      defaultMigration;
    upsert({ ...fn(cur), id: MIGRATION_ID });
  };
  return {
    fromModel: migration.fromModel,
    toModel: migration.toModel,
    evalDeltaPct: migration.evalDeltaPct,
    costDeltaPct: migration.costDeltaPct,
    steps: migration.steps,
    setFromModel: (v: string) => mutate((c) => ({ ...c, fromModel: v })),
    setToModel: (v: string) => mutate((c) => ({ ...c, toModel: v })),
    setEvalDelta: (v: string) => mutate((c) => ({ ...c, evalDeltaPct: v })),
    setCostDelta: (v: string) => mutate((c) => ({ ...c, costDeltaPct: v })),
    addStep: (text: string) =>
      mutate((c) => ({
        ...c,
        steps: [...c.steps, { id: crypto.randomUUID(), text, done: false }],
      })),
    toggleStep: (id: string) =>
      mutate((c) => ({
        ...c,
        steps: c.steps.map((s) => (s.id === id ? { ...s, done: !s.done } : s)),
      })),
    removeStep: ({ id, text }: ModelMigration["steps"][number]) =>
      removeWithUndo<ModelMigration["steps"][number]>({
        label: `Deleted “${text.length > 40 ? `${cutText(text, 39)}…` : text}”`,
        update: (fn) => mutate((c) => ({ ...c, steps: fn(c.steps) })),
        match: (s) => s.id === id,
      }),
  };
}

export function ModelMigrationClient() {
  // One workspace-backed hook (was 12 granular zustand selectors). Reads are
  // memoised by useShallow on the singleton doc; setters write the whole doc
  // back via upsert. BlurInput already commits on blur (not per keystroke).
  const {
    fromModel,
    toModel,
    evalDeltaPct,
    costDeltaPct,
    steps,
    setFromModel,
    setToModel,
    setEvalDelta,
    setCostDelta,
    addStep: addStepFn,
    toggleStep,
    removeStep,
  } = useMigration();
  const { log } = useHistoryLogger("model-migration");
  const exportRef = useRef<HTMLDivElement>(null);
  const [newStep, setNewStep] = useState("");
  const stepFormRef = useRef<HTMLDivElement>(null);
  const needs = useRequiredBoxes(stepFormRef, { step: newStep }, { step: "Enter the step." });

  function addNewStep() {
    if (!needs.filled()) return;
    addStepFn(newStep.trim());
    log(MODEL_MIGRATION_ACTIONS.STEP_ADDED, { text: newStep.trim() });
    setNewStep("");
  }

  const done = steps.filter((s) => s.done).length;
  const pct = steps.length === 0 ? 0 : Math.round((done / steps.length) * 100);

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

  // Both models' scores from the LLM Eval Tracker, which count as the eval result.
  const logged = useMemo(
    () => loggedPair(workspace.llmEvals ?? [], fromModel, toModel),
    [workspace.llmEvals, fromModel, toModel]
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "Model Upgrade Migration Tracker",
      prompts: generateModelMigrationPrompts(
        {
          fromModel,
          toModel,
          evalDeltaPct,
          costDeltaPct,
          steps,
        },
        workspace
      ),
    }),
    [fromModel, toModel, evalDeltaPct, costDeltaPct, steps, workspace]
  );

  // The page holds one migration and the next one overwrites it (the guide
  // says to export it when you're done), so the JSON is the whole migration:
  // both models, both deltas as typed and the steps in order. The CSV stays
  // the checklist and is labelled and named as one; the deltas stay out of it
  // because the CSV formula guard would turn a typed "+2.1" into "'+2.1".
  const migrationJson: ModelMigration = {
    id: MIGRATION_ID,
    fromModel,
    toModel,
    evalDeltaPct,
    costDeltaPct,
    steps,
  };
  const csvData = {
    headers: ["Step", "Done"],
    rows: steps.map((s) => [s.text, s.done ? "yes" : "no"]),
  };

  return (
    <ToolPageWrapper
      toolId="model-migration"
      title="Model Upgrade Migration Tracker"
      description="A checklist + parity-test log for moving between LLM versions: eval change, cost change, golden answers, rollout plan."
    >
      <div ref={exportRef} className="space-y-4">
        <SectionCard title="Migration overview" icon={Repeat}>
          {/* Disabled until hydration: text typed earlier would be lost. */}
          <ReadyFieldset>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {/* BUG-RD3-model-migration-1: blur-commit so typing in any of
                  these four fields doesn't write the entire migration
                  state to localStorage per keystroke. */}
              <Field label="From model">
                {(control) => <BlurInput {...control} value={fromModel} onCommit={setFromModel} />}
              </Field>
              <Field label="To model">
                {(control) => <BlurInput {...control} value={toModel} onCommit={setToModel} />}
              </Field>
              <Field label="Eval change (points)">
                {(control) => (
                  <BlurInput
                    {...control}
                    placeholder="e.g. +2.1"
                    value={evalDeltaPct}
                    onCommit={setEvalDelta}
                  />
                )}
              </Field>
              <Field label="Cost change per request (%)">
                {(control) => (
                  <BlurInput
                    {...control}
                    placeholder="e.g. -18"
                    value={costDeltaPct}
                    onCommit={setCostDelta}
                  />
                )}
              </Field>
            </div>
          </ReadyFieldset>
          {logged && (
            <p className="mt-2 text-xs text-sub [overflow-wrap:anywhere]">{loggedText(logged)}</p>
          )}
          <div className="mt-3 w-full bg-surface-deep h-2 rounded overflow-hidden">
            <div className="h-2 bg-success" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-2 text-xs text-sub">
            {progressText(done, steps.length, { evalDeltaPct, costDeltaPct }, logged)}
          </div>
        </SectionCard>

        <SectionCard
          title="Migration steps"
          actions={
            <>
              <AiPromptGenerator config={promptConfig} />
              <ExportButton
                filename="model-migration"
                csvData={csvData}
                csvLabel="Export checklist (CSV)"
                csvFilename="model-migration-checklist"
                jsonData={migrationJson}
                targetRef={exportRef}
              />
            </>
          }
        >
          <ul className="space-y-1">
            {steps.map((s) => (
              <li
                key={s.id}
                className="flex items-center justify-between gap-2 p-1.5 rounded hover:bg-surface-deep"
              >
                <button
                  onClick={() => {
                    toggleStep(s.id);
                    log(MODEL_MIGRATION_ACTIONS.STEP_TOGGLED, { id: s.id });
                  }}
                  aria-pressed={s.done}
                  className="flex min-w-0 items-center gap-2 flex-1 text-left [&>svg]:shrink-0"
                >
                  {s.done ? (
                    <CheckCircle2 className="w-4 h-4 text-success" />
                  ) : (
                    <Circle className="w-4 h-4 text-sub" />
                  )}
                  <span
                    className={`min-w-0 text-sm ${s.done ? "text-sub line-through" : "text-text"}`}
                  >
                    {s.text}
                  </span>
                </button>
                <button
                  data-remove-row
                  onClick={(e) =>
                    removeFocusedRow(
                      e.currentTarget,
                      () => removeStep(s),
                      () => stepFormRef.current?.querySelector<HTMLElement>("input")
                    )
                  }
                  aria-label={`Remove step ${s.text}`}
                  className="text-sub hover:text-danger min-touch-coarse inline-flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
          {/* Disabled until hydration: text typed earlier would be lost. */}
          <ReadyFieldset>
            <div ref={stepFormRef} className="flex items-start gap-2 mt-3">
              <Field
                label="New step"
                hideLabel
                error={needs.missing.step}
                className="min-w-0 flex-1"
              >
                {(field) => (
                  <Input
                    {...field}
                    aria-required
                    placeholder="Add step…"
                    value={newStep}
                    onChange={(e) => setNewStep(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") addNewStep();
                    }}
                  />
                )}
              </Field>
              <Button onClick={addNewStep} aria-label="Add step" className="gap-1">
                <Plus className="w-4 h-4" />
                Add
              </Button>
            </div>
          </ReadyFieldset>
        </SectionCard>
      </div>
    </ToolPageWrapper>
  );
}
