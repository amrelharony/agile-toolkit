"use client";

/**
 * Set up an open space: its title, its theme as a question, a date, the
 * spaces sessions run in (a name and, if known, the seats) and the time
 * slots (a name, a start and a length). Checked with `validateOpenSpace`
 * before anything is saved, so the CRUD's caps hold here too. A new event
 * starts with four spaces and three slots to rename.
 */

import { useId, useRef, type RefObject } from "react";
import { Plus, X } from "lucide-react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { OPEN_SPACE_MAX } from "@/lib/open-space/model";
import type { OpenSpaceEvent } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import {
  validateOpenSpace,
  withStoredLanes,
  type SetupDraft,
  type SetupValues,
  type SlotDraft,
  type SpaceDraft,
} from "@/lib/open-space/setup";

/** A space's or slot's field label, over its box on every row. */
const FIELD_LABEL = "block text-xs text-sub";
/** A row's ×, level with the boxes under their labels (a label's line and its gap). */
const REMOVE_BUTTON = "mt-5";

export function SetupForm({
  initial,
  submitLabel,
  onSave,
  onCancel,
  editing,
  stored,
}: {
  initial: SetupDraft | (() => SetupDraft);
  submitLabel: string;
  onSave: (values: SetupValues) => void;
  onCancel?: () => void;
  /** An event that already has sessions: removing a lane sends its sessions back. */
  editing?: boolean;
  /**
   * The event as stored now, read when the draft is checked: a lane added
   * elsewhere while the form is open keeps its id from the form's new rows.
   */
  stored?: () => Pick<OpenSpaceEvent, "spaces" | "slots"> | null;
}) {
  const uid = useId();
  const form = useItemForm<SetupDraft, SetupValues, string>({
    initial,
    validate: (d) => validateOpenSpace(withStoredLanes(d, stored?.())),
    onSave: (values) => onSave(values),
    resetOnSave: !editing,
  });
  const { draft, update, errors } = form;
  const lastSpace = useRef<HTMLInputElement>(null);
  const lastSlot = useRef<HTMLInputElement>(null);
  const focusLater = (ref: RefObject<HTMLInputElement>) =>
    window.setTimeout(() => ref.current?.focus(), 0);

  const setSpace = (i: number, patch: Partial<SpaceDraft>) =>
    update({ spaces: draft.spaces.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const setSlot = (i: number, patch: Partial<SlotDraft>) =>
    update({ slots: draft.slots.map((s, j) => (j === i ? { ...s, ...patch } : s)) });

  return (
    <ItemForm form={form} submitLabel={submitLabel} onCancel={onCancel}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
        <Field label="Title" error={errors.title} required className="min-w-0">
          {(p) => (
            <Input
              {...p}
              value={draft.title}
              maxLength={OPEN_SPACE_MAX.title}
              placeholder="e.g. Guild day"
              onChange={(e) => update({ title: e.target.value })}
            />
          )}
        </Field>
        <Field
          label="Date"
          hint="Leave it empty if it isn't set yet."
          error={errors.date}
          className="min-w-0"
        >
          {(p) => (
            <Input
              {...p}
              type="date"
              value={draft.date}
              onChange={(e) => update({ date: e.target.value })}
            />
          )}
        </Field>
      </div>
      <Field
        label="Theme, as a question"
        hint="The question every session answers in its own way."
        error={errors.theme}
        required
        className="min-w-0"
      >
        {(p) => (
          <Input
            {...p}
            value={draft.theme}
            maxLength={OPEN_SPACE_MAX.theme}
            placeholder="e.g. What slows our releases down?"
            onChange={(e) => update({ theme: e.target.value })}
          />
        )}
      </Field>

      <fieldset className="min-w-0 space-y-2" aria-describedby={`${uid}-spaces-hint`}>
        <legend className="text-sm font-medium text-text">Spaces</legend>
        <p id={`${uid}-spaces-hint`} className="text-xs text-sub">
          Rooms or corners where sessions run, with their seats if you know them.
        </p>
        {errors.spaces && (
          <p role="alert" className="text-sm text-danger">
            {errors.spaces}
          </p>
        )}
        <ul className="space-y-2">
          {draft.spaces.map((s, i) => {
            const n = i + 1;
            const nameErr = errors[`space-${i}-name`];
            const seatsErr = errors[`space-${i}-seats`];
            return (
              // One row each: name, seats and its ×, with labels people can see.
              <li
                key={s.id ?? `new-${i}`}
                className="grid min-w-0 grid-cols-[minmax(0,1fr)_5.5rem_auto] items-start gap-2"
              >
                <div className="min-w-0 space-y-1">
                  <label htmlFor={`${uid}-space-${i}`} className={FIELD_LABEL}>
                    <span className="sr-only">Space {n} </span>
                    <span className="capitalize">name</span>
                  </label>
                  <Input
                    id={`${uid}-space-${i}`}
                    ref={i === draft.spaces.length - 1 ? lastSpace : undefined}
                    value={s.name}
                    maxLength={OPEN_SPACE_MAX.spaceName}
                    placeholder="e.g. Garden"
                    aria-invalid={nameErr ? true : undefined}
                    aria-describedby={nameErr ? `${uid}-space-${i}-err` : undefined}
                    onChange={(e) => setSpace(i, { name: e.target.value })}
                  />
                  {nameErr && (
                    <p id={`${uid}-space-${i}-err`} className="mt-1 text-xs text-danger">
                      {nameErr}
                    </p>
                  )}
                </div>
                <div className="min-w-0 space-y-1">
                  <label htmlFor={`${uid}-seats-${i}`} className={FIELD_LABEL}>
                    <span className="sr-only">Space {n} </span>
                    <span className="capitalize">seats</span>
                  </label>
                  <Input
                    id={`${uid}-seats-${i}`}
                    inputMode="numeric"
                    value={s.seats}
                    placeholder="e.g. 30"
                    aria-invalid={seatsErr ? true : undefined}
                    aria-describedby={seatsErr ? `${uid}-seats-${i}-err` : undefined}
                    onChange={(e) => setSpace(i, { seats: e.target.value })}
                  />
                  {seatsErr && (
                    <p id={`${uid}-seats-${i}-err`} className="mt-1 text-xs text-danger">
                      {seatsErr}
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={cn(
                    REMOVE_BUTTON,
                    "min-touch-coarse shrink-0 text-sub hover:text-danger"
                  )}
                  aria-label={`Remove space ${n}${s.name.trim() ? `, ${s.name.trim()}` : ""}`}
                  disabled={draft.spaces.length <= 1}
                  data-remove-row={draft.spaces.length > 1 || undefined}
                  onClick={(e) =>
                    removeFocusedRow(
                      e.currentTarget,
                      () => update({ spaces: draft.spaces.filter((_, j) => j !== i) }),
                      () => lastSpace.current
                    )
                  }
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1"
          disabled={draft.spaces.length >= OPEN_SPACE_MAX.spaces}
          onClick={() => {
            update({ spaces: [...draft.spaces, { name: "", seats: "" }] });
            focusLater(lastSpace);
          }}
        >
          <Plus aria-hidden="true" />
          Add a space
        </Button>
      </fieldset>

      <fieldset className="min-w-0 space-y-2" aria-describedby={`${uid}-slots-hint`}>
        <legend className="text-sm font-medium text-text">Time slots</legend>
        <p id={`${uid}-slots-hint`} className="text-xs text-sub">
          Up to {OPEN_SPACE_MAX.slots}: a second day runs as a second event. Start and minutes are
          optional; Now and next uses them.
        </p>
        {errors.slots && (
          <p role="alert" className="text-sm text-danger">
            {errors.slots}
          </p>
        )}
        <ul className="space-y-2">
          {draft.slots.map((s, i) => {
            const n = i + 1;
            const labelErr = errors[`slot-${i}-label`];
            const startErr = errors[`slot-${i}-start`];
            const minErr = errors[`slot-${i}-minutes`];
            return (
              // A phone puts the name and its × on one line, start and minutes
              // on the next (minutes as narrow as the seats, so the start's
              // clock fits); from sm, one row like the spaces'.
              <li
                key={s.id ?? `new-${i}`}
                className="grid min-w-0 grid-cols-[minmax(0,1fr)_5.5rem_auto] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_8.5rem_5.5rem_auto]"
              >
                <div className="col-span-2 min-w-0 space-y-1 sm:col-span-1">
                  <label htmlFor={`${uid}-slot-${i}`} className={FIELD_LABEL}>
                    <span className="sr-only">Slot {n} </span>
                    <span className="capitalize">name</span>
                  </label>
                  <Input
                    id={`${uid}-slot-${i}`}
                    ref={i === draft.slots.length - 1 ? lastSlot : undefined}
                    value={s.label}
                    maxLength={OPEN_SPACE_MAX.slotLabel}
                    placeholder="e.g. 10:00"
                    aria-invalid={labelErr ? true : undefined}
                    aria-describedby={labelErr ? `${uid}-slot-${i}-err` : undefined}
                    onChange={(e) => setSlot(i, { label: e.target.value })}
                  />
                  {labelErr && (
                    <p id={`${uid}-slot-${i}-err`} className="mt-1 text-xs text-danger">
                      {labelErr}
                    </p>
                  )}
                </div>
                <div className="col-start-1 row-start-2 min-w-0 space-y-1 sm:col-start-auto sm:row-start-auto">
                  <label htmlFor={`${uid}-start-${i}`} className={FIELD_LABEL}>
                    <span className="sr-only">Slot {n} </span>
                    <span className="capitalize">start</span>
                  </label>
                  <Input
                    id={`${uid}-start-${i}`}
                    type="time"
                    value={s.start}
                    aria-invalid={startErr ? true : undefined}
                    aria-describedby={startErr ? `${uid}-start-${i}-err` : undefined}
                    onChange={(e) => setSlot(i, { start: e.target.value })}
                  />
                  {startErr && (
                    <p id={`${uid}-start-${i}-err`} className="mt-1 text-xs text-danger">
                      {startErr}
                    </p>
                  )}
                </div>
                <div className="col-start-2 row-start-2 min-w-0 space-y-1 sm:col-start-auto sm:row-start-auto">
                  <label htmlFor={`${uid}-minutes-${i}`} className={FIELD_LABEL}>
                    <span className="sr-only">Slot {n} </span>
                    <span className="capitalize">minutes</span>
                  </label>
                  <Input
                    id={`${uid}-minutes-${i}`}
                    inputMode="numeric"
                    value={s.minutes}
                    placeholder="e.g. 45"
                    aria-invalid={minErr ? true : undefined}
                    aria-describedby={minErr ? `${uid}-minutes-${i}-err` : undefined}
                    onChange={(e) => setSlot(i, { minutes: e.target.value })}
                  />
                  {minErr && (
                    <p id={`${uid}-minutes-${i}-err`} className="mt-1 text-xs text-danger">
                      {minErr}
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={cn(
                    REMOVE_BUTTON,
                    "col-start-3 row-start-1 min-touch-coarse shrink-0 text-sub hover:text-danger sm:col-start-auto sm:row-start-auto"
                  )}
                  aria-label={`Remove slot ${n}${s.label.trim() ? `, ${s.label.trim()}` : ""}`}
                  disabled={draft.slots.length <= 1}
                  data-remove-row={draft.slots.length > 1 || undefined}
                  onClick={(e) =>
                    removeFocusedRow(
                      e.currentTarget,
                      () => update({ slots: draft.slots.filter((_, j) => j !== i) }),
                      () => lastSlot.current
                    )
                  }
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1"
          disabled={draft.slots.length >= OPEN_SPACE_MAX.slots}
          onClick={() => {
            update({ slots: [...draft.slots, { label: "", start: "", minutes: "" }] });
            focusLater(lastSlot);
          }}
        >
          <Plus aria-hidden="true" />
          Add a time slot
        </Button>
      </fieldset>
      {editing && (
        <p className="text-xs text-sub">
          Sessions in a space or a time slot you remove go back to Not placed yet.
        </p>
      )}
    </ItemForm>
  );
}
