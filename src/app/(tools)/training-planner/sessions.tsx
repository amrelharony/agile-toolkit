"use client";

/**
 * Sessions logged: each time the plan ran, with how many came, the ROTI
 * (its average from 3 answers) and what to change next time. "Log a
 * session" adds one, logged once as it's made (with Amr's cheer and Undo);
 * editing it later is a plain change. Save round on the ROTI opens its new session
 * here, so people, notes and modules can be added. Deletes have Undo.
 */

import { useEffect, useRef, useState } from "react";
import { ClipboardCheck, Pencil, Trash2 } from "lucide-react";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { FistOfFive, type Fingers } from "@/components/ink/hand-sign";
import { Meter } from "@/components/ink/meter";
import { Tally } from "@/components/ink/tally";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useDraftDay } from "@/hooks/use-today";
import { cheer } from "@/lib/celebrate/cheer";
import { TRAINING_PLANNER_ACTIONS } from "@/lib/history/event-actions";
import { TOOL_LIST_MAX, type TrainingDelivery } from "@/lib/stores/workspace-types";
import {
  PEOPLE_MAX,
  ROTI_COUNT_MAX,
  ROTI_MIN_ANSWERS,
  TRAINING_CHANGE_MAX,
  dayLabel,
  deliveryFrom,
  newTrainingItemId,
  rotiAverage,
  rotiResponses,
  validateDelivery,
  type DeliveryDraft,
  type DeliveryField,
  type DeliveryValues,
} from "@/lib/training/model";
import { ROTI_POINT_LABELS } from "@/lib/training/parts";
import { focusSoon } from "@/lib/utils/focus-soon";
import { followList, itself } from "@/lib/utils/follow-list";
import { followUntouched } from "@/lib/utils/follow-untouched";
import { unitAfter } from "@/lib/utils/unit-after";
import { undoable } from "@/lib/utils/undoable";
import type { PlanHandle } from "./plan-handle";

const SOURCE_TEXT: Record<TrainingDelivery["source"], string> = {
  room: "ROTI from a live round",
  count: "ROTI counted",
  typed: "typed in",
};

/** A session in one line: its day, how many came and the ROTI. */
export function deliveryLine(d: TrainingDelivery): string {
  const n = rotiResponses(d.roti);
  const average = rotiAverage(d.roti);
  return [
    dayLabel(d.date),
    d.people !== undefined ? `${d.people} ${unitAfter(d.people, "people")}` : "",
    d.roti
      ? average !== null
        ? `ROTI ${average.toFixed(1)} of 4 from ${n} ${n === 1 ? "answer" : "answers"}`
        : `ROTI: not enough answers (fewer than ${ROTI_MIN_ANSWERS})`
      : "",
    SOURCE_TEXT[d.source],
  ]
    .filter(Boolean)
    .join(" · ");
}

const draftOf = (d: TrainingDelivery | null, today: string): DeliveryDraft => ({
  date: d?.date ?? today,
  people: d?.people !== undefined ? String(d.people) : "",
  roti: (d?.roti ?? [0, 0, 0, 0, 0]).map((n) => (d?.roti ? String(n) : "")),
  change: d?.change ?? "",
  moduleIds: d?.moduleIds ?? [],
});

export function Sessions({
  handle,
  today,
  openId,
  onOpened,
}: {
  handle: PlanHandle;
  /** Today, local YYYY-MM-DD ("" while prerendering). */
  today: string;
  /** A session to open for editing (Save round's new one). */
  openId: string | null;
  onOpened: () => void;
}) {
  const { plan } = handle;
  const deliveries = [...(plan.deliveries ?? [])].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
  );
  /** The form: a new session ("new"), one being edited (its id), or closed. */
  const [editing, setEditing] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const logRef = useRef<HTMLButtonElement>(null);
  const newForm = useRef<HTMLDivElement>(null);
  /** Each session's Edit button, to go back to when its form closes. */
  const editButtons = useRef(new Map<string, HTMLButtonElement>());
  const full = deliveries.length >= TOOL_LIST_MAX.trainingDeliveries;

  useEffect(() => {
    if (!openId) return;
    setEditing(openId);
    onOpened();
  }, [openId, onOpened]);

  // The button that opens a new session's form gives way to it, or is in the run's panel far above.
  useEffect(() => {
    if (editing === "new") focusSoon(() => newForm.current?.querySelector("input"));
  }, [editing]);

  /** Close the form, putting focus back on what opened it. */
  const closeForm = (id: string | null) => {
    setEditing(null);
    setTimeout(() => ((id ? editButtons.current.get(id) : null) ?? logRef.current)?.focus(), 0);
  };

  const editingDelivery =
    editing && editing !== "new" ? deliveries.find((d) => d.id === editing) : null;

  const save = (values: DeliveryValues) => {
    const moduleIds = new Set(plan.modules.map((m) => m.id));
    if (editingDelivery) {
      const w = handle.write((p, now) => ({
        ...p,
        deliveries: (p.deliveries ?? []).map((d) =>
          d.id === editingDelivery.id
            ? deliveryFrom(values, {
                id: d.id,
                source: d.source,
                now: d.createdAt,
                moduleIds,
              })
            : d
        ),
        updatedAt: now,
      }));
      if (!w.ok) {
        setNote(w.message);
        return;
      }
      handle.log(TRAINING_PLANNER_ACTIONS.PLAN_UPDATED, { planId: plan.id });
      handle.announce("Session saved.");
    } else {
      let made: TrainingDelivery | null = null;
      const w = handle.write((p, now) => {
        if ((p.deliveries ?? []).length >= TOOL_LIST_MAX.trainingDeliveries) return null;
        made = deliveryFrom(values, { id: newTrainingItemId(), source: "typed", now, moduleIds });
        return { ...p, deliveries: [...(p.deliveries ?? []), made], updatedAt: now };
      });
      const added = made as TrainingDelivery | null;
      if (!w.ok || !added) {
        setNote(w.ok ? null : (w.message ?? "A plan keeps 24 sessions at most."));
        return;
      }
      undoable({
        id: `training-session-new-${added.id}`,
        label: `Logged the session on ${dayLabel(added.date)}`,
        // Written just above.
        apply: () => {},
        revert: () => {
          handle.write((p, now) =>
            (p.deliveries ?? []).some((d) => d.id === added.id)
              ? {
                  ...p,
                  deliveries: (p.deliveries ?? []).filter((d) => d.id !== added.id),
                  updatedAt: now,
                }
              : null
          );
        },
      });
      handle.log(TRAINING_PLANNER_ACTIONS.DELIVERY_LOGGED, {
        people: added.people ?? null,
        responses: rotiResponses(added.roti),
        source: "typed",
      });
      if (!handle.example) cheer("training-planner", "done");
      handle.announce(`Session on ${dayLabel(added.date)} logged.`);
    }
    setNote(null);
    setEditing(null);
    setTimeout(() => logRef.current?.focus(), 0);
  };

  const remove = (d: TrainingDelivery) => {
    const at = deliveries.findIndex((x) => x.id === d.id);
    undoable({
      id: `training-session-${d.id}`,
      label: `Deleted the session on ${dayLabel(d.date)}`,
      apply: () => {
        handle.write((p, now) => ({
          ...p,
          deliveries: (p.deliveries ?? []).filter((x) => x.id !== d.id),
          updatedAt: now,
        }));
        handle.log(TRAINING_PLANNER_ACTIONS.PLAN_UPDATED, { planId: plan.id });
      },
      revert: () => {
        handle.write((p, now) =>
          (p.deliveries ?? []).some((x) => x.id === d.id)
            ? null
            : { ...p, deliveries: [...(p.deliveries ?? []), d], updatedAt: now }
        );
      },
    });
    if (editing === d.id) setEditing(null);
    // Focus the next session's Edit, else Log a session.
    setTimeout(() => {
      const rows = document.querySelectorAll<HTMLButtonElement>(`[data-session-edit="${plan.id}"]`);
      (rows[Math.min(at, rows.length - 1)] ?? logRef.current)?.focus();
    }, 0);
  };

  return (
    <div className="space-y-3">
      {deliveries.length === 0 ? (
        <p className="text-sm text-sub">No session logged yet.</p>
      ) : (
        <ul className="space-y-2">
          {deliveries.map((d) => {
            const sameDay = deliveries.filter((x) => x.date === d.date);
            const name =
              sameDay.length > 1
                ? `the session on ${dayLabel(d.date)} (${sameDay.indexOf(d) + 1} of ${sameDay.length})`
                : `the session on ${dayLabel(d.date)}`;
            return (
              <li key={d.id} className="min-w-0 rounded-md border border-border bg-bg p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 basis-48 items-start gap-3">
                    <CalendarLeaf date={d.date} />
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="break-words text-sm text-text">{deliveryLine(d)}</p>
                      <SessionMarks session={d} />
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      ref={(el) => {
                        if (el) editButtons.current.set(d.id, el);
                        else editButtons.current.delete(d.id);
                      }}
                      data-session-edit={plan.id}
                      aria-label={`Edit ${name}`}
                      onClick={() => setEditing(d.id)}
                    >
                      <Pencil aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Delete ${name}`}
                      onClick={() => remove(d)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                </div>
                {d.change && (
                  <p className="ink-note taped mt-4 w-fit max-w-full break-words px-3 pb-2 pt-3 text-sm text-text">
                    To change: {d.change}
                  </p>
                )}
                {editing === d.id && (
                  <DeliveryForm
                    key={d.id}
                    handle={handle}
                    initial={draftOf(d, today)}
                    today={today}
                    submitLabel="Save session"
                    onSave={save}
                    onCancel={() => closeForm(d.id)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {editing === "new" ? (
        <div ref={newForm}>
          <DeliveryForm
            handle={handle}
            initial={draftOf(null, today)}
            adding
            today={today}
            submitLabel="Log the session"
            onSave={save}
            onCancel={() => closeForm(null)}
          />
        </div>
      ) : (
        <Button
          ref={logRef}
          type="button"
          variant="outline"
          size="sm"
          className="gap-1"
          disabled={full}
          onClick={() => setEditing("new")}
        >
          <ClipboardCheck aria-hidden="true" />
          Log a session
        </Button>
      )}
      {full && editing !== "new" && (
        <p className="text-xs text-sub">
          A plan keeps 24 sessions at most. Delete one to log another.
        </p>
      )}
      {note && (
        <p role="alert" className="text-sm text-danger">
          {note}
        </p>
      )}
    </div>
  );
}

/** Heads are counted up to here; past it the number says how many. */
const HEADS = 20;

/** Who came, and the ROTI on its scale of 0 to 4: none while too few have answered to show one. */
export function SessionMarks({ session }: { session: TrainingDelivery }) {
  const average = rotiAverage(session.roti);
  if (session.people === undefined && average === null) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2" aria-hidden="true">
      {session.people !== undefined && <Tally count={session.people} shape="head" limit={HEADS} />}
      {average !== null && (
        <span className="flex items-center gap-1.5 text-xs text-sub">
          0
          <Meter value={average} max={4} places={4} className="w-32" />4
        </span>
      )}
    </div>
  );
}

function DeliveryForm({
  handle,
  initial,
  adding = false,
  today,
  submitLabel,
  onSave,
  onCancel,
}: {
  handle: PlanHandle;
  initial: DeliveryDraft;
  /** A new session: its day starts on today. */
  adding?: boolean;
  today: string;
  submitLabel: string;
  onSave: (values: DeliveryValues) => void;
  onCancel: () => void;
}) {
  const form = useItemForm<DeliveryDraft, DeliveryValues, DeliveryField>({
    initial,
    validate: (d) => validateDelivery(d, today),
    onSave,
    resetOnSave: false,
    // Count by count and module by module: a save here must not put the old
    // ones back over another device's.
    follow: (d, was, now) => ({
      ...followUntouched(d, was, now),
      roti: d.roti.map((n, i) => (n === was.roti[i] ? now.roti[i] : n)),
      moduleIds: followList(d.moduleIds, was.moduleIds, now.moduleIds, itself),
    }),
  });
  const { draft, update, errors } = form;
  useDraftDay(form, adding ? "date" : null, today);
  const { plan } = handle;
  return (
    <ItemForm
      form={form}
      submitLabel={submitLabel}
      onCancel={onCancel}
      className="mt-3 space-y-3 rounded-md border border-border bg-card p-3"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Day it ran" error={errors.date} required className="min-w-0">
          {(props) => (
            <Input
              {...props}
              type="date"
              max={today || undefined}
              value={draft.date}
              onChange={(e) => update({ date: e.target.value })}
            />
          )}
        </Field>
        <Field label="How many came" error={errors.people} className="min-w-0">
          {(props) => (
            <Input
              {...props}
              type="number"
              inputMode="numeric"
              min={1}
              max={PEOPLE_MAX}
              value={draft.people}
              onChange={(e) => update({ people: e.target.value })}
            />
          )}
        </Field>
      </div>
      <fieldset className="min-w-0 space-y-2" data-invalid={errors.roti ? "true" : undefined}>
        <legend className="text-sm font-medium text-text">ROTI: how many answered each</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {ROTI_POINT_LABELS.map((label, i) => (
            <label key={label} className="block min-w-0 space-y-1 text-xs text-sub">
              {/* Five beside each other are too narrow for a hand and its words in one row. */}
              <span className="flex items-center gap-2 lg:block lg:space-y-1">
                <FistOfFive fingers={i as Fingers} className="h-9 w-9 shrink-0" />
                <span className="block min-w-0 break-words">{label}</span>
              </span>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                max={ROTI_COUNT_MAX}
                value={draft.roti[i]}
                onChange={(e) =>
                  update({ roti: draft.roti.map((v, j) => (j === i ? e.target.value : v)) })
                }
              />
            </label>
          ))}
        </div>
        {errors.roti && (
          <p role="alert" className="text-sm text-danger">
            {errors.roti}
          </p>
        )}
      </fieldset>
      <Field label="What to change next time" error={errors.change}>
        {(props) => (
          <Textarea
            {...props}
            rows={2}
            maxLength={TRAINING_CHANGE_MAX}
            value={draft.change}
            onChange={(e) => update({ change: e.target.value })}
            placeholder="e.g. more time for practice"
          />
        )}
      </Field>
      {plan.modules.length > 0 && (
        <fieldset className="min-w-0 space-y-1">
          <legend className="text-sm font-medium text-text">Modules run</legend>
          <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
            {plan.modules.map((m) => (
              <label
                key={m.id}
                className="flex min-h-11 min-w-0 items-center gap-2 text-sm text-text pointer-fine:md:min-h-9"
              >
                <input
                  type="checkbox"
                  checked={draft.moduleIds.includes(m.id)}
                  onChange={(e) =>
                    update({
                      moduleIds: e.target.checked
                        ? [...draft.moduleIds.filter((id) => id !== m.id), m.id]
                        : draft.moduleIds.filter((id) => id !== m.id),
                    })
                  }
                  className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                />
                <span className="min-w-0 break-words">{m.title}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </ItemForm>
  );
}
