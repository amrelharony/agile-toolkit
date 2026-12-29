"use client";

/**
 * Growth plan: steps grouped To do, Doing, Done and Dropped, an own-step
 * form, "Ideas for an area" (a catalogue to browse: each area's three
 * ideas from the check's bands, with "Add", or "On your plan" once added),
 * evidence on each step, and Undo on every delete. A plan keeps at most
 * SM_OPEN_STEPS_MAX steps open. Done dates the step, logs it and Amr
 * cheers in the same tick; every status change is announced once.
 */

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import Link from "@/components/motion/transition-link";
import { Lightbulb, ListTodo, Plus, Trash2 } from "lucide-react";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { InkArt } from "@/components/ink/ink-art";
import { InkTick } from "@/components/ink/ink-tick";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { AmrBeside } from "@/components/shared/amr-still";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { cheer } from "@/lib/celebrate/cheer";
import { getToolById } from "@/lib/constants/tools";
import { SM_GROWTH_ACTIONS } from "@/lib/history/event-actions";
import { PLAN_PLANTS } from "@/lib/ink/drawings/options/sm-growth";
import { AMR_WATERING } from "@/lib/mascot/pictures/watering";
import {
  GROWTH_PLAN_FULL,
  SM_EVIDENCE_MAX,
  SM_EVIDENCE_TEXT_MAX,
  SM_GROWTH_TOOL,
  SM_OPEN_STEPS_MAX,
  SM_STATUS_LABELS,
  SM_STEP_TEXT_MAX,
  addStepProblem,
  dayText,
  ideaOf,
  ideasFor,
  isOnPlan,
  isOpenStep,
  newEvidenceId,
  newStepId,
  openStepCount,
  pastDayProblem,
  validateEvidence,
  validateGrowthStep,
  withStatus,
  type GrowthStepDraft,
  type GrowthStepField,
  type GrowthStepValues,
} from "@/lib/sm-growth/model";
import type { SmGrowthStep, SmGrowthStepStatus } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { cn } from "@/lib/utils";
import { isExampleId } from "@/lib/utils/example-id";
import type { Validation } from "@/lib/utils/form";
import { todayLocalISO } from "@/lib/utils/formatters";
import { undoable } from "@/lib/utils/undoable";
import { DayField } from "../health-check/day-field";
import { SELECT_CLASS } from "./fields";
import { SmGrowthSavedLine } from "./saved-line";
import { SM_TOAST_IDS, patchStep, storedStep, ws } from "./writes";

type Log = (action: string, payload: Record<string, unknown>) => void;

const GROUPS: readonly SmGrowthStepStatus[] = ["todo", "doing", "done", "dropped"];

/** Said when a step is already on the plan in that area. */
export const STEP_ON_PLAN = "That step is already on your plan.";
/** Said in place of the evidence form once a step holds the most it keeps. */
export const EVIDENCE_FULL = `This step holds ${SM_EVIDENCE_MAX} pieces of evidence, the most it keeps.`;

const SOURCE_NOTES: Partial<Record<SmGrowthStep["source"], string>> = {
  ai: "Suggested by Amr",
  fallback: "Suggested without AI",
  idea: "From the ideas",
};

/** The moves a step offers from its status, in order. */
const MOVES: Readonly<Record<SmGrowthStepStatus, { to: SmGrowthStepStatus; label: string }[]>> = {
  todo: [
    { to: "doing", label: "Start" },
    { to: "done", label: "Done" },
    { to: "dropped", label: "Drop" },
  ],
  doing: [
    { to: "done", label: "Done" },
    { to: "todo", label: "Back to To do" },
    { to: "dropped", label: "Drop" },
  ],
  done: [{ to: "todo", label: "Reopen" }],
  dropped: [{ to: "todo", label: "Reopen" }],
};

/** A slip of plain paper: a tint under it would be a second sign beside its plant. */
const SLIP = { "--note": "var(--card)" } as CSSProperties;

const EMPTY_STEP: GrowthStepDraft = { area: "", text: "", due: "" };

export interface PlanTabProps {
  instrument: AssessmentInstrument | null;
  status: "loading" | "ready" | "failed";
  retry?: () => void;
  /** The plan's steps, read through `readSteps`. */
  steps: readonly SmGrowthStep[];
  /** Local YYYY-MM-DD ("" while prerendering). */
  today: string;
  log: Log;
  /** A step to bring into view and focus (`?step=`), then cleared. */
  focusStepId: string | null;
  onFocused: () => void;
}

export function PlanTab({
  instrument,
  status,
  retry,
  steps,
  today,
  log,
  focusStepId,
  onFocused,
}: PlanTabProps) {
  const announce = useAnnounce();
  const formHeadingRef = useRef<HTMLSpanElement>(null);
  const [focusTo, setFocusTo] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // A step to focus: one the page asked for (`?step=`), or one just moved or after a delete.
  const target = focusTo ?? focusStepId;
  useEffect(() => {
    if (!target) return;
    const el =
      target === "form"
        ? formHeadingRef.current
        : document.querySelector<HTMLElement>(
            `[data-step-heading="${target.replace(/["\\]/g, "\\$&")}"]`
          );
    if (!el) return;
    el.focus();
    el.scrollIntoView?.({ block: "nearest" });
    setFocusTo(null);
    if (focusStepId) onFocused();
    // The list shows once the areas have loaded: try again then.
  }, [target, focusStepId, onFocused, steps, instrument]);

  if (status === "failed") {
    return (
      <div className="flex flex-wrap items-center gap-2" role="alert">
        <p className="text-sm text-danger">Couldn&apos;t load the areas.</p>
        {retry && (
          <Button type="button" size="sm" variant="outline" onClick={retry}>
            Try again
          </Button>
        )}
      </div>
    );
  }
  if (!instrument) {
    return (
      <p role="status" className="text-sm text-sub">
        Loading the plan…
      </p>
    );
  }

  const areas = instrument.dimensions;
  const areaLabel = (id: string) => areas.find((d) => d.id === id)?.label ?? id;
  const real = (id: string) => !isExampleId(id);

  const add = (values: GrowthStepValues, source: SmGrowthStep["source"]) => {
    const at = new Date().toISOString();
    const step: SmGrowthStep = {
      id: newStepId(),
      area: values.area,
      text: values.text,
      source,
      status: "todo",
      ...(values.due ? { due: values.due } : {}),
      createdAt: at,
      updatedAt: at,
    };
    ws().upsertSmGrowthStep(step);
    log(SM_GROWTH_ACTIONS.STEP_ADDED, { stepId: step.id, area: step.area, source });
    undoable({
      label: "Added the step",
      id: SM_TOAST_IDS.stepAdded,
      apply: () => {},
      revert: () => ws().removeSmGrowthStep(step.id),
    });
    announce(`Added "${cutText(step.text, 60)}" to To do.`);
    setProblem(null);
  };

  /** Adds an idea as a step; true when it went on the plan. */
  const addIdea = (text: string, area: string): boolean => {
    const refused = addStepProblem(steps, { area, text });
    if (refused === "full") {
      setProblem(GROWTH_PLAN_FULL);
      return false;
    }
    if (refused === "duplicate") return false;
    add({ area, text }, "idea");
    return true;
  };

  const move = (step: SmGrowthStep, to: SmGrowthStepStatus) => {
    if (isOpenStep({ status: to }) && !isOpenStep(step) && real(step.id)) {
      if (openStepCount(steps) >= SM_OPEN_STEPS_MAX) {
        setProblem(GROWTH_PLAN_FULL);
        return;
      }
    }
    const day = todayLocalISO();
    const written = patchStep(step.id, (s) => withStatus(s, to, day));
    if (!written) return;
    setProblem(null);
    if (real(step.id)) {
      if (to === "done") {
        log(SM_GROWTH_ACTIONS.STEP_DONE, { stepId: step.id, area: step.area });
        cheer(SM_GROWTH_TOOL, "done");
      } else {
        log(SM_GROWTH_ACTIONS.STEP_UPDATED, { stepId: step.id, status: to });
      }
    }
    announce(`Moved "${cutText(step.text, 60)}" to ${SM_STATUS_LABELS[to]}.`);
    setFocusTo(step.id);
  };

  const remove = (step: SmGrowthStep) => {
    const removed = storedStep(step.id);
    if (!removed) return;
    // Focus goes to the step after it in its group, else the one before, else the form.
    const group = steps.filter((s) => s.status === step.status);
    const at = group.findIndex((s) => s.id === step.id);
    const next = group[at + 1] ?? group[at - 1];
    undoable({
      label: `Deleted "${cutText(step.text, 60)}"`,
      id: SM_TOAST_IDS.stepDeleted,
      apply: () => ws().removeSmGrowthStep(removed.id),
      revert: () => {
        if (!storedStep(removed.id)) ws().upsertSmGrowthStep(removed);
      },
    });
    if (real(removed.id)) log(SM_GROWTH_ACTIONS.STEP_REMOVED, { stepId: removed.id });
    setFocusTo(next ? next.id : "form");
  };

  const addEvidence = (step: SmGrowthStep, day: string, text: string): boolean => {
    const written = patchStep(step.id, (s) => {
      const evidence = s.evidence ?? [];
      if (evidence.length >= SM_EVIDENCE_MAX) return s;
      return { ...s, evidence: [...evidence, { id: newEvidenceId(), day, text }] };
    });
    if (!written) return false;
    if (real(step.id)) log(SM_GROWTH_ACTIONS.EVIDENCE_ADDED, { stepId: step.id });
    announce("Added the evidence.");
    return true;
  };

  return (
    <div className="min-w-0 space-y-6">
      <SmGrowthSavedLine />
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}

      {steps.length === 0 && (
        <AmrBeside picture={AMR_WATERING}>
          <p className="text-sm text-sub">
            No steps yet. Use Add step below, pick one from Show the ideas, or Keep a focus line
            from your check&apos;s summary.
          </p>
        </AmrBeside>
      )}

      {GROUPS.map((status) => {
        const group = steps.filter((s) => s.status === status);
        if (group.length === 0) return null;
        return (
          <section
            key={status}
            aria-label={SM_STATUS_LABELS[status]}
            className="@container min-w-0 space-y-3"
          >
            <div className="flex min-w-0 items-center gap-3">
              <InkArt
                drawing={PLAN_PLANTS[status]}
                still
                rich
                className="ink-slot h-14 w-14 shrink-0"
              />
              <h3 className="text-base font-semibold text-text">
                {SM_STATUS_LABELS[status]}{" "}
                <span className="text-sm text-sub">({group.length})</span>
              </h3>
            </div>
            <ul className="grid min-w-0 items-start gap-4 @[46rem]:grid-cols-2">
              {group.map((step) => (
                <StepCard
                  key={step.id}
                  step={step}
                  areaLabel={areaLabel(step.area)}
                  toolId={ideaOf(instrument, step)?.toolId}
                  today={today}
                  onMove={(to) => move(step, to)}
                  onDelete={() => remove(step)}
                  onEvidence={(day, text) => addEvidence(step, day, text)}
                />
              ))}
            </ul>
          </section>
        );
      })}

      <SectionCard
        title={
          <span ref={formHeadingRef} tabIndex={-1} className="outline-none">
            Add a step
          </span>
        }
        icon={ListTodo}
        contentClassName="space-y-4"
      >
        <StepForm areas={areas} steps={steps} onAdd={(v) => add(v, "own")} />
      </SectionCard>

      <IdeasPanel instrument={instrument} steps={steps} onAdd={addIdea} />
    </div>
  );
}

/* ── The own-step form ──────────────────────────────────────────────── */

function StepForm({
  areas,
  steps,
  onAdd,
}: {
  areas: AssessmentInstrument["dimensions"];
  steps: readonly SmGrowthStep[];
  onAdd: (values: GrowthStepValues) => void;
}) {
  const ids = areas.map((d) => d.id);
  const validate = (d: GrowthStepDraft): Validation<GrowthStepValues, GrowthStepField> => {
    const checked = validateGrowthStep(d, ids);
    if (!checked.ok) return checked;
    const refused = addStepProblem(steps, checked.values);
    if (refused === "duplicate") return { ok: false, errors: { text: STEP_ON_PLAN } };
    if (refused === "full") return { ok: false, errors: { text: GROWTH_PLAN_FULL } };
    return checked;
  };
  const form = useItemForm<GrowthStepDraft, GrowthStepValues, GrowthStepField>({
    initial: EMPTY_STEP,
    validate,
    onSave: (values) => onAdd(values),
  });
  return (
    <ItemForm form={form} submitLabel="Add step" submitIcon={<Plus aria-hidden="true" />}>
      <Field label="Area" error={form.errors.area} className="min-w-0">
        {(props) => (
          <select
            {...props}
            value={form.draft.area}
            onChange={(e) => form.update({ area: e.target.value })}
            className={SELECT_CLASS}
          >
            <option value="">Pick an area</option>
            {areas.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field
        label="Step"
        error={form.errors.text}
        hint={`Something to try in a sprint or two, up to ${SM_STEP_TEXT_MAX} characters.`}
        className="min-w-0"
      >
        {(props) => (
          <Input
            {...props}
            value={form.draft.text}
            maxLength={SM_STEP_TEXT_MAX}
            placeholder="e.g. try one open question per 1:1"
            onChange={(e) => form.update({ text: e.target.value })}
          />
        )}
      </Field>
      <Field label="Due (optional)" error={form.errors.due} className="min-w-0 max-w-xs">
        {(props) => (
          <Input
            {...props}
            type="date"
            value={form.draft.due}
            onChange={(e) => form.update({ due: e.target.value })}
          />
        )}
      </Field>
    </ItemForm>
  );
}

/* ── Ideas for an area ──────────────────────────────────────────────── */

function IdeasPanel({
  instrument,
  steps,
  onAdd,
}: {
  instrument: AssessmentInstrument;
  steps: readonly SmGrowthStep[];
  /** True when the idea went on the plan. */
  onAdd: (text: string, area: string) => boolean;
}) {
  const [open, setOpen] = useState(false);
  const [area, setArea] = useState(instrument.dimensions[0]?.id ?? "");
  const pickId = useId();
  const panelId = useId();
  const ideas = ideasFor(instrument, area);
  // An added idea's Add button gives way to "On your plan": focus goes there,
  // not to the page's top.
  const addedRefs = useRef(new Map<string, HTMLSpanElement>());
  const [focusIdea, setFocusIdea] = useState<string | null>(null);
  useEffect(() => {
    if (!focusIdea) return;
    addedRefs.current.get(focusIdea)?.focus();
    setFocusIdea(null);
  }, [focusIdea, steps]);
  const label = instrument.dimensions.find((d) => d.id === area)?.label ?? "";
  return (
    <SectionCard title="Ideas for an area" icon={Lightbulb} contentClassName="space-y-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? "Hide the ideas" : "Show the ideas"}
      </Button>
      <div id={panelId} hidden={!open} className="min-w-0 space-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={pickId} className="text-xs font-medium text-sub">
            Ideas for
          </label>
          <select
            id={pickId}
            value={area}
            onChange={(e) => setArea(e.target.value)}
            className={SELECT_CLASS}
          >
            {instrument.dimensions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </div>
        <ul className="min-w-0 space-y-2" aria-label={`Ideas for ${label}`}>
          {ideas.map((idea) => {
            const tool = idea.toolId ? getToolById(idea.toolId) : undefined;
            const added = isOnPlan(steps, idea.area, idea.text);
            return (
              <li
                key={idea.text}
                className="flex min-w-0 flex-wrap items-start justify-between gap-2 rounded-lg border border-border bg-card p-3"
              >
                <div className="min-w-0 flex-1 basis-56 space-y-1">
                  <p className="text-xs font-medium text-sub">{idea.band}</p>
                  <p className="break-words text-sm text-text">{idea.text}</p>
                  {tool && (
                    <Link
                      href={tool.path}
                      className="min-touch-coarse text-xs text-accent underline"
                      aria-label={`Open ${tool.name}, for: ${idea.text}`}
                    >
                      Open {tool.name}
                    </Link>
                  )}
                </div>
                {added ? (
                  <span
                    ref={(el) => {
                      if (el) addedRefs.current.set(idea.text, el);
                      else addedRefs.current.delete(idea.text);
                    }}
                    tabIndex={-1}
                    className="text-xs text-success outline-none"
                  >
                    On your plan<span className="sr-only">: {idea.text}</span>
                  </span>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1"
                    aria-label={`Add: ${idea.text}`}
                    onClick={() => {
                      if (onAdd(idea.text, idea.area)) setFocusIdea(idea.text);
                    }}
                  >
                    <Plus aria-hidden="true" />
                    Add
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </SectionCard>
  );
}

/* ── One step ───────────────────────────────────────────────────────── */

function StepCard({
  step,
  areaLabel,
  toolId,
  today,
  onMove,
  onDelete,
  onEvidence,
}: {
  step: SmGrowthStep;
  areaLabel: string;
  toolId?: string;
  today: string;
  onMove: (to: SmGrowthStepStatus) => void;
  onDelete: () => void;
  onEvidence: (day: string, text: string) => boolean;
}) {
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const evidenceButtonRef = useRef<HTMLButtonElement>(null);
  // The form closed (saved or cancelled): focus goes back to the button that opened it.
  const closeEvidence = () => {
    setEvidenceOpen(false);
    evidenceButtonRef.current?.focus();
  };
  const short = cutText(step.text, 60);
  const tool = toolId ? getToolById(toolId) : undefined;
  const open = isOpenStep(step);
  const overdue = open && step.due !== undefined && today !== "" && step.due < today;
  const evidence = step.evidence ?? [];
  // One knot without its thread looks like a button to press.
  const strung = evidence.length > 1;
  const note = SOURCE_NOTES[step.source];
  return (
    <li className="ink-note min-w-0 space-y-2 p-3 print:break-inside-avoid" style={SLIP}>
      <div className="flex min-w-0 items-start gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <p
            className="break-words text-sm font-medium text-text outline-none"
            tabIndex={-1}
            data-step-heading={step.id}
          >
            {step.text}
          </p>
          <p className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-xs text-sub">
            <span className="min-w-0">{areaLabel}</span>
            {step.due && (
              <span className={overdue ? "text-danger" : undefined}>
                Due {dayText(step.due)}
                {overdue ? " (overdue)" : ""}
              </span>
            )}
            {step.status === "done" && step.doneAt && <span>Done {dayText(step.doneAt)}</span>}
            {note && <span>{note}</span>}
            {isExampleId(step.id) && <span>Example</span>}
          </p>
        </div>
        {step.status === "done" ? (
          <InkTick still className="h-8 w-8" />
        ) : (
          open && step.due && <CalendarLeaf date={step.due} tone={overdue ? "danger" : undefined} />
        )}
      </div>
      {step.why && <p className="break-words text-xs text-sub">Why: {step.why}</p>}

      {evidence.length > 0 && (
        <ul
          className={cn(
            "min-w-0 space-y-2 text-sm text-text",
            strung && "ink-thread [--knot:0.85rem]"
          )}
          aria-label={`Evidence for: ${short}`}
        >
          {evidence.map((e) => (
            <li key={e.id} className={cn("flex min-w-0 items-start gap-2.5", strung && "pl-7")}>
              <CalendarLeaf date={e.day} small />
              <span className="min-w-0 flex-1 self-center break-words">
                <span className="text-sub">{dayText(e.day)}:</span> {e.text}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {MOVES[step.status].map((m) => (
          <Button
            key={m.to}
            type="button"
            size="sm"
            variant={m.to === "done" ? "default" : "outline"}
            aria-label={`${m.label}: ${short}`}
            onClick={() => onMove(m.to)}
          >
            {m.label}
          </Button>
        ))}
        <Button
          ref={evidenceButtonRef}
          type="button"
          size="sm"
          variant="ghost"
          aria-expanded={evidenceOpen}
          aria-label={`Add evidence: ${short}`}
          onClick={() => setEvidenceOpen((o) => !o)}
        >
          Add evidence
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="gap-1 text-sub"
          aria-label={`Delete: ${short}`}
          onClick={onDelete}
        >
          <Trash2 aria-hidden="true" />
          Delete
        </Button>
      </div>

      <p className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-xs">
        {tool && (
          <Link
            href={tool.path}
            className="min-touch-coarse text-accent underline"
            aria-label={`Open ${tool.name}, for: ${short}`}
          >
            Open {tool.name}
          </Link>
        )}
        <Link
          href="/sm-notebook"
          className="min-touch-coarse text-accent underline"
          aria-label={`Write it in your notebook: ${short}`}
        >
          Write it in your notebook
        </Link>
      </p>

      {evidenceOpen &&
        (evidence.length >= SM_EVIDENCE_MAX ? (
          <p className="text-xs text-sub">{EVIDENCE_FULL}</p>
        ) : (
          <EvidenceForm
            today={today}
            label={short}
            onAdd={(day, text) => {
              const ok = onEvidence(day, text);
              if (ok) closeEvidence();
              return ok;
            }}
            onCancel={closeEvidence}
          />
        ))}
    </li>
  );
}

function EvidenceForm({
  today,
  label,
  onAdd,
  onCancel,
}: {
  today: string;
  label: string;
  onAdd: (day: string, text: string) => boolean;
  onCancel: () => void;
}) {
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [day, setDay] = useState("");
  const [dayProblem, setDayProblem] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    textRef.current?.focus();
  }, []);
  const save = () => {
    const now = todayLocalISO();
    const checked = validateEvidence({ day: day || now, text }, now);
    const why = dayProblem ?? (checked.ok ? null : (checked.errors.text ?? checked.errors.day));
    if (why || !checked.ok) {
      setError(why ?? "Check the evidence.");
      textRef.current?.focus();
      return;
    }
    if (onAdd(checked.values.day, checked.values.text)) {
      setText("");
      setDay("");
      setError(null);
    }
  };
  return (
    <div className="min-w-0 space-y-3 border-t border-border pt-3">
      {today && (
        <DayField
          label={
            <>
              Day<span className="sr-only">, for: {label}</span>
            </>
          }
          value={day || today}
          max={today}
          problem={(d) => pastDayProblem(d, today)}
          onChange={setDay}
          onProblem={setDayProblem}
        />
      )}
      <Field
        label={`What you tried, for: ${label}`}
        error={error ?? undefined}
        hint={`Up to ${SM_EVIDENCE_TEXT_MAX} characters.`}
        className="min-w-0"
      >
        {(props) => (
          <Textarea
            {...props}
            ref={textRef}
            value={text}
            rows={2}
            maxLength={SM_EVIDENCE_TEXT_MAX}
            placeholder="e.g. what I tried and what changed"
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={save}>
          Save evidence
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
