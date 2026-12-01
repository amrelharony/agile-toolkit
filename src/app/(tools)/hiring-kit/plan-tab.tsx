"use client";

import { forwardRef, useRef, useState } from "react";
import { Copy, Lock, Pencil, Trash2 } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { HIRING_LOCKED_TEXT } from "@/lib/hiring/lock";
import {
  HIRING_MAX,
  HIRING_STATUS_LABEL,
  HIRING_TEMPLATE_LABEL,
  validateHiringPlan,
  withStatus,
  type PlanDraft,
  type PlanValues,
} from "@/lib/hiring/model";
import { HIRING_KIT_ACTIONS } from "@/lib/history/event-actions";
import { HIRING_FAIRNESS_NOTE } from "@/lib/site/hiring-disclosure";
import {
  HIRING_PLAN_STATUSES,
  type HiringPlan,
  type HiringPlanStatus,
} from "@/lib/stores/workspace-types";
import { AddQuestions, type AddQuestionsHandle } from "./add-questions";
import { CompetenciesSection } from "./competencies";
import type { HiringHandle } from "./hiring-handle";
import { ReviewPanel } from "./review-panel";
import { StagesSection } from "./stages";

const STATUS_OPTIONS = HIRING_PLAN_STATUSES.map((s) => ({
  value: s,
  label: HIRING_STATUS_LABEL[s],
}));

/**
 * The Plan tab for one plan: its role, status and summary (with Save a copy
 * and Remove plan), the lock line on a locked plan, the competencies with
 * their questions, Add questions, Check the questions, the stages, and the
 * fairness note.
 */
export const PlanTab = forwardRef<
  HTMLHeadingElement,
  {
    plan: HiringPlan;
    locked: boolean;
    handle: HiringHandle;
    onCopy: () => void;
    onRemove: () => void;
  }
>(function PlanTab({ plan, locked, handle, onCopy, onRemove }, headingRef) {
  const announce = useAnnounce();
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const addQuestionsRef = useRef<AddQuestionsHandle>(null);

  const setStatus = (status: HiringPlanStatus) => {
    // Pressing the status already chosen changes nothing, so nothing is
    // written, logged (role_closed is a milestone) or announced.
    if (status === plan.status) return;
    const out = handle.write(plan.id, (p) => withStatus(p, status, new Date().toISOString()));
    setProblem(out);
    if (out) return;
    if (status === "closed") {
      // A milestone with no cheer. The Candidates tab adds its count and its removal offer.
      handle.log(plan.id, HIRING_KIT_ACTIONS.ROLE_CLOSED, { planId: plan.id });
    } else {
      handle.log(plan.id, HIRING_KIT_ACTIONS.PLAN_UPDATED, { planId: plan.id });
    }
    announce(`${plan.role} is now ${HIRING_STATUS_LABEL[status].toLowerCase()}.`);
  };

  return (
    <div className="space-y-6">
      <section aria-labelledby="hiring-plan-heading" className="space-y-3">
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-1 basis-56">
            <h2
              id="hiring-plan-heading"
              ref={headingRef}
              tabIndex={-1}
              className="font-display text-lg text-text outline-none"
            >
              {plan.role}
            </h2>
            <p className="text-xs text-sub">
              {HIRING_TEMPLATE_LABEL[plan.template]}
              {locked ? " · locked for scoring" : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Button
              ref={editRef}
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={editing}
              onClick={() => setEditing((v) => !v)}
            >
              <Pencil aria-hidden="true" />
              Edit role and summary
            </Button>
            {!locked && (
              <Button type="button" variant="ghost" size="sm" onClick={onCopy}>
                <Copy aria-hidden="true" />
                Save a copy
              </Button>
            )}
            <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
              <Trash2 aria-hidden="true" />
              Remove plan
            </Button>
          </div>
        </div>
        {plan.summary && <p className="text-sm text-text">{plan.summary}</p>}
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-sm text-text">Status</span>
          <ToggleGroup
            label="Status"
            options={STATUS_OPTIONS}
            value={plan.status}
            onValueChange={setStatus}
          />
        </div>
        {editing && (
          <RoleForm
            plan={plan}
            onSave={(values) => {
              const out = handle.write(plan.id, (p) => {
                const { summary: _s, ...rest } = p;
                void _s;
                return {
                  ...rest,
                  role: values.role,
                  ...(values.summary ? { summary: values.summary } : {}),
                };
              });
              setProblem(out);
              if (out) return;
              handle.log(plan.id, HIRING_KIT_ACTIONS.PLAN_UPDATED, { planId: plan.id });
              setEditing(false);
              setTimeout(() => editRef.current?.focus(), 0);
            }}
            onCancel={() => {
              setEditing(false);
              setTimeout(() => editRef.current?.focus(), 0);
            }}
          />
        )}
        {problem && (
          <p role="status" className="text-sm text-warning">
            {problem}
          </p>
        )}
        {locked && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-info/30 bg-info/10 px-4 py-3 text-sm text-text">
            <Lock className="h-4 w-4 shrink-0 text-info" aria-hidden="true" />
            <p className="min-w-0 flex-1 basis-56">{HIRING_LOCKED_TEXT}</p>
            <Button type="button" size="sm" variant="outline" onClick={onCopy}>
              <Copy aria-hidden="true" />
              Save a copy
            </Button>
          </div>
        )}
      </section>

      <CompetenciesSection
        plan={plan}
        locked={locked}
        handle={handle}
        onAddQuestions={(id) => addQuestionsRef.current?.show(id)}
      />
      {!locked && <AddQuestions ref={addQuestionsRef} plan={plan} handle={handle} />}
      <ReviewPanel plan={plan} locked={locked} handle={handle} />
      <StagesSection plan={plan} locked={locked} handle={handle} />
      <p className="border-t border-border pt-4 text-xs text-sub">{HIRING_FAIRNESS_NOTE}</p>
    </div>
  );
});

function RoleForm({
  plan,
  onSave,
  onCancel,
}: {
  plan: HiringPlan;
  onSave: (values: PlanValues) => void;
  onCancel: () => void;
}) {
  const form = useItemForm<PlanDraft, PlanValues, keyof PlanDraft>({
    initial: () => ({ role: plan.role, template: plan.template, summary: plan.summary ?? "" }),
    validate: validateHiringPlan,
    onSave,
    resetOnSave: false,
  });
  const { draft, update, errors } = form;
  return (
    <ItemForm
      form={form}
      submitLabel="Save"
      onCancel={onCancel}
      className="rounded-lg border border-border bg-surface p-3"
    >
      <Field label="Role" error={errors.role} required className="min-w-0">
        {(props) => (
          <Input
            {...props}
            value={draft.role}
            maxLength={HIRING_MAX.role}
            autoComplete="off"
            placeholder="e.g. Scrum Master, payments team"
            onChange={(e) => update({ role: e.target.value })}
          />
        )}
      </Field>
      <Field label="Summary" error={errors.summary} className="min-w-0">
        {(props) => (
          <Textarea
            {...props}
            rows={2}
            value={draft.summary}
            maxLength={HIRING_MAX.summary}
            placeholder="e.g. A team of six shipping payments"
            onChange={(e) => update({ summary: e.target.value })}
          />
        )}
      </Field>
    </ItemForm>
  );
}
