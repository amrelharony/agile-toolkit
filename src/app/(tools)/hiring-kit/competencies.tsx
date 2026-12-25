"use client";

import { useRef, useState } from "react";
import { MessageSquarePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { questionFlags } from "@/lib/hiring/flags";
import { HIRING_KIND_LABEL, competencyRoomProblem, questionsOf } from "@/lib/hiring/model";
import {
  restoreCompetency,
  restoreQuestion,
  withCompetency,
  withCompetencyChanged,
  withQuestionChanged,
  withoutCompetency,
  withoutQuestion,
  type CompetencyValues,
  type RemovedCompetency,
  type RemovedQuestion,
} from "@/lib/hiring/model";
import { newCompetencyId } from "@/lib/hiring/ids";
import { HIRING_KIT_ACTIONS } from "@/lib/history/event-actions";
import type { HiringCompetency, HiringPlan, HiringQuestion } from "@/lib/stores/workspace-types";
import { CompetencyForm, WEIGHT_OPTIONS } from "./competency-form";
import { FlagList } from "./flag-list";
import type { HiringHandle } from "./hiring-handle";
import { QuestionForm } from "./question-form";
import { GapChips } from "./gap-chips";

/** Focus an element the next frame, once React has drawn it. */
const focusSoon = (find: () => HTMLElement | null | undefined) =>
  setTimeout(() => find()?.focus(), 0);

/**
 * The plan's competencies, each a card with its weight, why it matters,
 * its score anchors and its questions (with the question checks), plus
 * Add a competency and the Skills Matrix's gaps. On a locked plan only
 * why a competency matters and a question's follow-ups can change.
 */
export function CompetenciesSection({
  plan,
  locked,
  handle,
  onAddQuestions,
}: {
  plan: HiringPlan;
  locked: boolean;
  handle: HiringHandle;
  /** Open "Add questions" on this competency. */
  onAddQuestions: (competencyId: string) => void;
}) {
  const announce = useAnnounce();
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const room = competencyRoomProblem(plan);
  const numbers = new Map(plan.questions.map((q, i) => [q.id, i + 1]));

  /** Add a competency; `done` gets its id once it is in the plan. */
  const add = (values: CompetencyValues & { bankId?: string }, done?: (id: string) => void) => {
    const id = newCompetencyId();
    const out = handle.write(plan.id, (p) => withCompetency(p, values, id));
    setProblem(out);
    if (out) return false;
    handle.log(plan.id, HIRING_KIT_ACTIONS.PLAN_UPDATED, { planId: plan.id });
    announce(`Added ${values.name}.`);
    done?.(id);
    return true;
  };
  /** The new competency's heading: where focus goes once a chip has become it. */
  const focusHeading = (id: string) =>
    focusSoon(() => document.querySelector<HTMLElement>(`[data-competency-heading="${id}"]`));

  return (
    <section aria-labelledby="hiring-competencies" className="space-y-3">
      <h3 id="hiring-competencies" className="font-display text-base text-text">
        Competencies
      </h3>
      {plan.competencies.length === 0 && (
        <p className="text-sm text-sub">
          No competency yet. Add the ones the role needs, each with a weight.
        </p>
      )}
      <ul className="space-y-3">
        {plan.competencies.map((c) => (
          <CompetencyCard
            key={c.id}
            plan={plan}
            competency={c}
            locked={locked}
            handle={handle}
            numbers={numbers}
            onAddQuestions={onAddQuestions}
            onRemoved={(nextId) =>
              focusSoon(() =>
                nextId
                  ? document.querySelector<HTMLElement>(`[data-competency-heading="${nextId}"]`)
                  : addRef.current
              )
            }
          />
        ))}
      </ul>
      {problem && (
        <p role="status" className="text-sm text-warning">
          {problem}
        </p>
      )}
      {!locked && (
        <div className="space-y-3">
          {adding && !room ? (
            <CompetencyForm
              ref={nameRef}
              others={plan.competencies}
              locked={false}
              submitLabel="Add competency"
              onSave={(values) =>
                add(values, () => {
                  setAdding(false);
                  focusSoon(() => addRef.current);
                })
              }
              onCancel={() => {
                setAdding(false);
                focusSoon(() => addRef.current);
              }}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                ref={addRef}
                type="button"
                variant="outline"
                size="sm"
                aria-disabled={room ? true : undefined}
                aria-describedby={room ? "hiring-competency-room" : undefined}
                onClick={() => {
                  if (room) return;
                  setAdding(true);
                  focusSoon(() => nameRef.current);
                }}
              >
                <Plus aria-hidden="true" />
                Add a competency
              </Button>
              {room && (
                <span id="hiring-competency-room" className="text-xs text-sub">
                  {room}
                </span>
              )}
            </div>
          )}
          {!room && (
            <GapChips
              taken={plan.competencies.map((c) => c.name)}
              // The pressed chip goes (and the whole list with the last one),
              // so focus moves to the competency it became.
              onAdd={(name, why) => add({ name, why, weight: 2 }, focusHeading)}
            />
          )}
        </div>
      )}
    </section>
  );
}

function CompetencyCard({
  plan,
  competency: c,
  locked,
  handle,
  numbers,
  onAddQuestions,
  onRemoved,
}: {
  plan: HiringPlan;
  competency: HiringCompetency;
  locked: boolean;
  handle: HiringHandle;
  numbers: ReadonlyMap<string, number>;
  onAddQuestions: (competencyId: string) => void;
  onRemoved: (nextId: string | null) => void;
}) {
  const announce = useAnnounce();
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const addQuestionsRef = useRef<HTMLButtonElement>(null);
  const questions = questionsOf(plan, c.id);

  /** Null once saved, else why not (shown under the card). */
  const change = (values: CompetencyValues, opened?: HiringCompetency): string | null => {
    const out = handle.write(plan.id, (p) => withCompetencyChanged(p, c.id, values, opened));
    setProblem(out);
    if (out) return out;
    handle.log(plan.id, HIRING_KIT_ACTIONS.PLAN_UPDATED, { planId: plan.id });
    return null;
  };

  const remove = () => {
    const at = plan.competencies.findIndex((x) => x.id === c.id);
    const next = plan.competencies[at + 1] ?? plan.competencies[at - 1] ?? null;
    let removed: RemovedCompetency | null = null;
    const out = handle.undoable({
      planId: plan.id,
      id: `hiring-competency-${c.id}-${Date.now()}`,
      label: `Removed ${c.name}`,
      description:
        questions.length > 0
          ? `Its ${questions.length === 1 ? "question goes" : `${questions.length} questions go`} too.`
          : undefined,
      change: (p) => {
        const r = withoutCompetency(p, c.id);
        if (!r) return null;
        removed = r.removed;
        return r.plan;
      },
      revert: (p) => (removed ? restoreCompetency(p, removed) : p),
    });
    if (out) {
      setProblem(out);
      return;
    }
    handle.log(plan.id, HIRING_KIT_ACTIONS.PLAN_UPDATED, { planId: plan.id });
    onRemoved(next?.id ?? null);
  };

  return (
    <li className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-start gap-2">
        <h4
          tabIndex={-1}
          data-competency-heading={c.id}
          className="min-w-0 flex-1 basis-40 font-medium text-text"
        >
          {c.name}
        </h4>
        {locked ? (
          <span className="text-xs text-sub">Weight {c.weight} of 3</span>
        ) : (
          <ToggleGroup
            label={`Weight for ${c.name}`}
            size="sm"
            options={WEIGHT_OPTIONS}
            value={c.weight}
            onValueChange={(weight) => {
              // The weight already chosen: nothing to write or log.
              if (weight === c.weight) return;
              change({
                name: c.name,
                weight,
                ...(c.why ? { why: c.why } : {}),
                ...(c.low ? { low: c.low } : {}),
                ...(c.high ? { high: c.high } : {}),
              });
            }}
          />
        )}
        <span className="flex items-center">
          <IconButton
            ref={editRef}
            label={`Edit ${c.name}`}
            icon={<Pencil aria-hidden="true" />}
            onClick={() => setEditing((v) => !v)}
          />
          {!locked && (
            <IconButton
              label={`Remove ${c.name}`}
              icon={<Trash2 aria-hidden="true" />}
              onClick={remove}
            />
          )}
        </span>
      </div>
      {c.why && <p className="text-sm text-sub">{c.why}</p>}
      {(c.low || c.high) && (
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          {c.low && (
            <div className="min-w-0">
              <dt className="text-xs font-semibold text-sub">Weak answer</dt>
              <dd className="text-text">{c.low}</dd>
            </div>
          )}
          {c.high && (
            <div className="min-w-0">
              <dt className="text-xs font-semibold text-sub">Strong answer</dt>
              <dd className="text-text">{c.high}</dd>
            </div>
          )}
        </dl>
      )}
      {editing && (
        <CompetencyForm
          current={c}
          others={plan.competencies.filter((x) => x.id !== c.id)}
          locked={locked}
          submitLabel="Save"
          onSave={(values, opened) => {
            // Refused (the plan was locked or removed meanwhile): the form
            // stays open with the warning under it, and nothing says Saved.
            if (change({ ...values, weight: c.weight }, opened)) return false;
            setEditing(false);
            announce(`Saved ${values.name}.`);
            focusSoon(() => editRef.current);
          }}
          onCancel={() => {
            setEditing(false);
            focusSoon(() => editRef.current);
          }}
        />
      )}
      {problem && (
        <p role="status" className="text-sm text-warning">
          {problem}
        </p>
      )}

      {questions.length === 0 ? (
        <p className="text-sm text-sub">No question asks about this yet.</p>
      ) : (
        <ol className="space-y-2" aria-label={`Questions for ${c.name}`}>
          {questions.map((q, i) => (
            <QuestionItem
              key={q.id}
              plan={plan}
              question={q}
              number={numbers.get(q.id) ?? 0}
              locked={locked}
              handle={handle}
              onRemoved={() =>
                focusSoon(() => {
                  const next = questions[i + 1] ?? questions[i - 1];
                  return next
                    ? document.querySelector<HTMLElement>(`[data-question-edit="${next.id}"]`)
                    : addQuestionsRef.current;
                })
              }
            />
          ))}
        </ol>
      )}
      {!locked && (
        <Button
          ref={addQuestionsRef}
          type="button"
          variant="ghost"
          size="sm"
          className="h-auto max-w-full whitespace-normal py-1.5 text-left [overflow-wrap:anywhere] md-fine:h-auto"
          onClick={() => onAddQuestions(c.id)}
        >
          <MessageSquarePlus aria-hidden="true" />
          Add questions for {c.name}
        </Button>
      )}
    </li>
  );
}

function QuestionItem({
  plan,
  question: q,
  number,
  locked,
  handle,
  onRemoved,
}: {
  plan: HiringPlan;
  question: HiringQuestion;
  number: number;
  locked: boolean;
  handle: HiringHandle;
  onRemoved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const flags = questionFlags(q.text);

  const remove = () => {
    let removed: RemovedQuestion | null = null;
    const out = handle.undoable({
      planId: plan.id,
      id: `hiring-question-${q.id}-${Date.now()}`,
      label: `Removed question ${number}`,
      change: (p) => {
        const r = withoutQuestion(p, q.id);
        if (!r) return null;
        removed = r.removed;
        return r.plan;
      },
      revert: (p) => (removed ? restoreQuestion(p, removed) : p),
    });
    if (out) {
      setProblem(out);
      return;
    }
    handle.log(plan.id, HIRING_KIT_ACTIONS.PLAN_UPDATED, { planId: plan.id });
    onRemoved();
  };

  return (
    <li className="min-w-0 space-y-1.5 rounded-md border border-border bg-surface p-2.5">
      <div className="flex items-start gap-2">
        <span className="shrink-0 text-xs font-semibold tabular-nums text-sub">{number}.</span>
        <p className="min-w-0 flex-1 text-sm text-text">{q.text}</p>
        <span className="flex shrink-0 items-center">
          <IconButton
            ref={editRef}
            data-question-edit={q.id}
            label={`Edit question ${number}`}
            icon={<Pencil aria-hidden="true" />}
            onClick={() => setEditing((v) => !v)}
          />
          {!locked && (
            <IconButton
              label={`Remove question ${number}`}
              icon={<Trash2 aria-hidden="true" />}
              onClick={remove}
            />
          )}
        </span>
      </div>
      <p className="text-xs text-sub">
        {HIRING_KIND_LABEL[q.kind]}
        {q.bankId ? " · from the bank" : ""}
      </p>
      <FlagList flags={flags} />
      {q.lookFor.length > 0 && (
        <div className="min-w-0 text-xs">
          <p className="font-semibold text-sub">Listen for</p>
          <ul className="list-disc space-y-0.5 pl-4 text-text">
            {q.lookFor.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </div>
      )}
      {(q.followUps ?? []).length > 0 && (
        <div className="min-w-0 text-xs">
          <p className="font-semibold text-sub">Follow-ups</p>
          <ul className="list-disc space-y-0.5 pl-4 text-text">
            {(q.followUps ?? []).map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </div>
      )}
      {editing && (
        <QuestionForm
          current={q}
          locked={locked}
          submitLabel="Save"
          onSave={(values, opened) => {
            const out = handle.write(plan.id, (p) => withQuestionChanged(p, q.id, values, opened));
            setProblem(out);
            if (out) return;
            handle.log(plan.id, HIRING_KIT_ACTIONS.PLAN_UPDATED, { planId: plan.id });
            setEditing(false);
            focusSoon(() => editRef.current);
          }}
          onCancel={() => {
            setEditing(false);
            focusSoon(() => editRef.current);
          }}
        />
      )}
      {problem && (
        <p role="status" className="text-sm text-warning">
          {problem}
        </p>
      )}
    </li>
  );
}
