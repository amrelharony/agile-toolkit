"use client";

import { useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Repeat, Plus, Trash2, ListChecks } from "lucide-react";
import { StepMark } from "@/components/ink/ink-circle";
import { Meter } from "@/components/ink/meter";
import { PoleFlag } from "@/components/ink/ruler";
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
import {
  loggedPair,
  loggedText,
  missingResults,
  progressText,
} from "@/lib/model-migration/results";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { MODEL_MIGRATION_ACTIONS } from "@/lib/history/event-actions";
import { cutText } from "@/lib/utils/cut-text";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { removeWithUndo } from "@/lib/utils/undoable";
import { AMR_ALL_DONE } from "@/lib/mascot/pictures/all-done";
import { cn } from "@/lib/utils";
import { ChangeBar, MovePicture } from "./move-picture";

/** More places than this on the meter are a comb, not a count. */
const MAX_PLACES = 20;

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

/** The path between two steps' marks: inked once the first of them is done, dotted before. */
function Path({ done, className }: { done: boolean; className: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute left-[1.1875rem] border-l-2",
        done ? "border-text" : "border-dotted border-sub",
        className
      )}
    />
  );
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
  // The step being worked on: the first one still open.
  const now = steps.findIndex((s) => !s.done);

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
          <MovePicture from={fromModel} to={toModel} />
          {/* Disabled until hydration: text typed earlier would be lost. */}
          <ReadyFieldset>
            <div className="@container">
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] items-end gap-2">
                {/* BUG-RD3-model-migration-1: blur-commit so typing in any of
                  these four fields doesn't write the entire migration
                  state to localStorage per keystroke. */}
                <Field label="From model">
                  {(control) => (
                    <BlurInput {...control} value={fromModel} onCommit={setFromModel} />
                  )}
                </Field>
                <Field label="To model">
                  {(control) => <BlurInput {...control} value={toModel} onCommit={setToModel} />}
                </Field>
                <div className="min-w-0">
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
                  <ChangeBar typed={evalDeltaPct} least={5} helps="up" />
                </div>
                <div className="min-w-0">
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
                  <ChangeBar typed={costDeltaPct} least={50} unit="%" helps="down" />
                </div>
              </div>
            </div>
          </ReadyFieldset>
          {logged && (
            <p className="mt-2 text-xs text-sub [overflow-wrap:anywhere]">{loggedText(logged)}</p>
          )}
          <Meter
            value={done}
            max={steps.length}
            fill="bg-success"
            places={steps.length <= MAX_PLACES ? steps.length : undefined}
            flag={steps.length}
            className="mr-3 mt-3"
          />
          <div className="mt-2 flex items-center gap-3 text-xs text-sub">
            {/* Not beside "No results recorded": ticks alone aren't done. */}
            {done > 0 &&
              done === steps.length &&
              missingResults({ evalDeltaPct, costDeltaPct }, logged).length === 0 && (
                <AmrStill picture={AMR_ALL_DONE} size="sm" decorative />
              )}
            <span className="min-w-0">
              {progressText(done, steps.length, { evalDeltaPct, costDeltaPct }, logged)}
            </span>
          </div>
        </SectionCard>

        <SectionCard
          title="Migration steps"
          icon={ListChecks}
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
            {steps.map((s, i) => (
              <li
                key={s.id}
                className="relative flex items-center justify-between gap-2 p-1.5 rounded hover:bg-surface-deep"
              >
                {i > 0 && <Path done={steps[i - 1].done} className="-top-0.5 bottom-1/2" />}
                {i < steps.length - 1 && <Path done={s.done} className="-bottom-0.5 top-1/2" />}
                <button
                  onClick={() => {
                    toggleStep(s.id);
                    log(MODEL_MIGRATION_ACTIONS.STEP_TOGGLED, { id: s.id });
                  }}
                  aria-pressed={s.done}
                  className="relative flex min-w-0 items-center gap-2.5 flex-1 text-left"
                >
                  <StepMark
                    decorative
                    state={s.done ? "done" : i === now ? "now" : "next"}
                    seed={i + 1}
                  >
                    {i === steps.length - 1 ? (
                      <PoleFlag className="ml-1 h-4 w-2.5" />
                    ) : (
                      i === now && (
                        <span className="h-2 w-2 rounded-full bg-text [print-color-adjust:exact]" />
                      )
                    )}
                  </StepMark>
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
