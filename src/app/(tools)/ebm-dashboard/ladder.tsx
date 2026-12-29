"use client";

/**
 * The goal ladder: the strategic goal (typed here, with why it matters),
 * the intermediate goal (the active Product Goal) and the immediate
 * tactical goal (the sprint's). The framework's own names, our wording.
 */

import { useRef, useState, type ReactNode } from "react";
import Link from "@/components/motion/transition-link";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { focusSoon } from "@/lib/utils/focus-soon";
import { GoalMark, MountainSlice, SLICE_PARTS, type SlicePart } from "./mountain";
import {
  STRATEGIC_GOAL_MAX,
  STRATEGIC_WHY_MAX,
  validateStrategicGoal,
  type GoalLadder,
  type StrategicDraft,
} from "@/lib/ebm/model";

/** A goal, level with its slice of the mountain. */
function Rung({ part, set, children }: { part: SlicePart; set: boolean; children: ReactNode }) {
  return (
    <div className="flex min-h-[4.5rem]">
      <MountainSlice part={part} set={set} lead className="hidden w-72 shrink-0 @xl:block" />
      <div className="flex w-14 shrink-0 justify-center pt-3 @xl:hidden">
        <GoalMark part={part} set={set} className="h-9 w-9" />
      </div>
      {children}
    </div>
  );
}
const RUNG_WORDS = "min-w-0 flex-1 space-y-1 self-center py-3 pr-3 @xl:pl-3";

export function LadderCard({
  ladder,
  onSave,
}: {
  ladder: GoalLadder;
  /** Why it wasn't saved, or null: a refused goal stays in its form, under the reason. */
  onSave: (values: { goal?: string; why?: string }) => string | null;
}) {
  const [editing, setEditing] = useState(false);
  const goalRef = useRef<HTMLDivElement>(null);
  /** The button and the form take each other's place: focus the one now shown. */
  const show = (on: boolean) => {
    setEditing(on);
    focusSoon(() => goalRef.current?.querySelector<HTMLElement>("textarea, button"));
  };
  const set: Record<SlicePart, boolean> = {
    summit: !!ladder.strategic,
    camp: !!ladder.intermediate,
    foot: !!ladder.tactical,
  };
  return (
    <section
      aria-label="Goals"
      className="overflow-hidden rounded-lg border border-border @container [--mark:var(--tool-pigment,var(--pigment-accent))]"
    >
      <div className="border-b border-border @xl:hidden">
        {SLICE_PARTS.map((part) => (
          <MountainSlice
            key={part}
            part={part}
            set={set[part]}
            className={part === "summit" ? "h-20" : "h-14"}
          />
        ))}
      </div>
      <Rung part="summit" set={set.summit}>
        <div ref={goalRef} className={RUNG_WORDS}>
          <h3 className="text-xs font-medium text-sub">Strategic goal</h3>
          {editing ? (
            <StrategicForm
              initial={{ goal: ladder.strategic?.goal ?? "", why: ladder.strategic?.why ?? "" }}
              onSave={(v) => {
                const refused = onSave(v);
                if (!refused) show(false);
                return refused;
              }}
              onCancel={() => show(false)}
            />
          ) : (
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p
                  className={cn(
                    "break-words text-text",
                    ladder.strategic ? "text-base font-semibold" : "text-sm"
                  )}
                >
                  {ladder.strategic?.goal ??
                    "Not written yet: the change in the world the product is for."}
                </p>
                {ladder.strategic?.why && (
                  <p className="break-words text-xs text-sub">Why: {ladder.strategic.why}</p>
                )}
              </div>
              <Button type="button" size="sm" variant="outline" onClick={() => show(true)}>
                {ladder.strategic ? "Edit" : "Write it"}
                <span className="sr-only"> the strategic goal</span>
              </Button>
            </div>
          )}
        </div>
      </Rung>
      <Rung part="camp" set={set.camp}>
        <div className={RUNG_WORDS}>
          <h3 className="text-xs font-medium text-sub">Intermediate goal: the Product Goal</h3>
          {ladder.intermediate ? (
            <p className="break-words text-sm text-text">{ladder.intermediate.statement}</p>
          ) : (
            <p className="text-sm text-sub">
              No Product Goal is active.{" "}
              <Link href="/product-goal" className="text-accent hover:underline">
                Write one
              </Link>
            </p>
          )}
        </div>
      </Rung>
      <Rung part="foot" set={set.foot}>
        <div className={RUNG_WORDS}>
          <h3 className="text-xs font-medium text-sub">
            Immediate tactical goal: the sprint&apos;s
          </h3>
          <p className="break-words text-sm text-text">
            {ladder.tactical
              ? `${ladder.tactical.goal} (${ladder.tactical.sprintName})`
              : "No sprint goal yet."}
          </p>
        </div>
      </Rung>
    </section>
  );
}

function StrategicForm({
  initial,
  onSave,
  onCancel,
}: {
  initial: StrategicDraft;
  onSave: (values: { goal?: string; why?: string }) => string | null;
  onCancel: () => void;
}) {
  const [refused, setRefused] = useState<string | null>(null);
  const form = useItemForm<StrategicDraft, { goal?: string; why?: string }, keyof StrategicDraft>({
    initial,
    validate: validateStrategicGoal,
    onSave: (values) => setRefused(onSave(values)),
    resetOnSave: false,
  });
  const { draft, update, errors } = form;
  return (
    <ItemForm form={form} submitLabel="Save the goal" onCancel={onCancel}>
      <Field label="Strategic goal" hint="Leave it blank to clear it." error={errors.goal}>
        {(props) => (
          <Textarea
            {...props}
            rows={2}
            maxLength={STRATEGIC_GOAL_MAX}
            value={draft.goal}
            onChange={(e) => update({ goal: e.target.value })}
          />
        )}
      </Field>
      <Field label="Why it matters" error={errors.why}>
        {(props) => (
          <Textarea
            {...props}
            rows={2}
            maxLength={STRATEGIC_WHY_MAX}
            value={draft.why}
            onChange={(e) => update({ why: e.target.value })}
          />
        )}
      </Field>
      {refused && (
        <p role="alert" className="text-sm text-danger">
          {refused}
        </p>
      )}
    </ItemForm>
  );
}
