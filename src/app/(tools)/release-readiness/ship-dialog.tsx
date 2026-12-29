"use client";

/**
 * The dialogs that date a step in a release's life: Ship (the day it went
 * out, today unless moved back, and the gates still open) and Mark rolled
 * back (the day it was reverted). They replace the browser's confirm(),
 * which recorded today whatever the real day was. Focus opens on Cancel, so
 * Enter alone never ships; Enter in the date field confirms.
 */

import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InkArt } from "@/components/ink/ink-art";
import { useItemForm } from "@/components/shared/item-form";
import { useDraftDay } from "@/hooks/use-today";
import { ROCKET_BACK, ROCKET_READY } from "@/lib/ink/drawings/options/release-readiness";
import type { InkDrawing } from "@/lib/ink/types";
import type { Release } from "@/lib/stores/workspace-types";
import { rollbackDateError, shipDateError, type GateResult } from "@/lib/releases/auto-gates";
import { plural } from "@/lib/charts/chart-text";
import { GateArt } from "./release-art";
import { FixesField, type FixableRelease } from "./release-fields";
import { nameOf } from "./text";

interface DayDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  art: InkDrawing;
  description: ReactNode;
  fieldLabel: string;
  /** The day the field opens on. */
  initial: string;
  min?: string;
  max: string;
  /** The field's error, or null when the day is fine. */
  validate: (day: string) => string | null;
  confirmLabel: string;
  /** "destructive" for a step that undoes a ship. */
  confirmVariant?: "default" | "destructive";
  onConfirm: (day: string) => void;
  /** What goes under the day, for the day picked so far. */
  children?: (day: string) => ReactNode;
}

function DayDialog({ open, onOpenChange, ...props }: DayDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-md"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          cancelRef.current?.focus();
        }}
      >
        {/* Mounted while open only, so each opening starts from `initial`. */}
        <DayForm {...props} cancelRef={cancelRef} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function DayForm({
  title,
  art,
  description,
  fieldLabel,
  initial,
  min,
  max,
  validate,
  confirmLabel,
  confirmVariant = "default",
  onConfirm,
  children,
  cancelRef,
  onClose,
}: Omit<DayDialogProps, "open" | "onOpenChange"> & {
  cancelRef: React.RefObject<HTMLButtonElement>;
  onClose: () => void;
}) {
  const form = useItemForm<{ day: string }, string, "day">({
    initial: { day: initial },
    validate: ({ day }) => {
      const error = validate(day);
      return error ? { ok: false, errors: { day: error } } : { ok: true, values: day };
    },
    onSave: (day) => {
      onConfirm(day);
      onClose();
    },
    resetOnSave: false,
  });
  const { draft, update, errors, formRef, submit } = form;
  useDraftDay(form, "day", initial);
  return (
    <form ref={formRef} onSubmit={submit} noValidate className="grid gap-4">
      <div className="flex items-start gap-3">
        <InkArt drawing={art} still rich className="h-16 w-16 shrink-0 sm:h-20 sm:w-20" />
        <DialogHeader className="min-w-0 flex-1 text-left">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
      </div>
      <Field label={fieldLabel} error={errors.day} required className="max-w-xs">
        {(p) => (
          <Input
            {...p}
            type="date"
            min={min}
            max={max}
            value={draft.day}
            onChange={(e) => update({ day: e.target.value })}
          />
        )}
      </Field>
      {children?.(draft.day)}
      <DialogFooter className="gap-2 sm:gap-0">
        <Button ref={cancelRef} type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant={confirmVariant}>
          {confirmLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Ship `release`: on a day up to today, listing what is still open (gates and
 * why, stories not done), and whether it was an unplanned fix.
 */
export function ShipDialog({
  release,
  open,
  onOpenChange,
  today,
  openGates,
  unfinished,
  fixable,
  onShip,
}: {
  release: Release;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: string;
  openGates: readonly GateResult[];
  /** "2 of its 10 stories aren't done: …", or null. */
  unfinished: string | null;
  /** The earlier releases it may have been a fix for; none hides the question. */
  fixable: readonly FixableRelease[];
  onShip: (day: string, fixes?: string) => void;
}) {
  const name = nameOf(release);
  const [fixes, setFixes] = useState(release.fixes ?? "");
  // Moving the day back past the release it fixed takes that answer back.
  const fixesOn = (day: string) =>
    fixable.some((r) => r.id === fixes && r.since > day) ? "" : fixes;
  return (
    <DayDialog
      open={open}
      onOpenChange={(o) => {
        // The next opening starts from what the release says, not an abandoned pick.
        if (!o) setFixes(release.fixes ?? "");
        onOpenChange(o);
      }}
      title={`Ship ${name}?`}
      art={ROCKET_READY}
      description={
        openGates.length === 0
          ? `Every gate passes${unfinished ? `, but ${unfinished}` : ""}. Pick the day it went out; it can be an earlier day.`
          : `${plural(openGates.length, "gate")} ${openGates.length === 1 ? "is" : "are"} still open. It ships anyway, and the open ${openGates.length === 1 ? "gate is" : "gates are"} kept with it.${unfinished ? ` Also, ${unfinished}.` : ""} Pick the day it went out.`
      }
      fieldLabel="Shipped on"
      initial={today}
      max={today}
      validate={(day) => shipDateError(day, today)}
      confirmLabel={
        openGates.length === 0
          ? `Ship ${name}${unfinished ? " anyway" : ""}`
          : `Ship with ${plural(openGates.length, "gate")} open`
      }
      onConfirm={(day) => onShip(day, fixesOn(day) || undefined)}
    >
      {(day) => (
        <>
          {fixable.some((r) => r.since <= day) && (
            <FixesField value={fixesOn(day)} onChange={setFixes} releases={fixable} day={day} />
          )}
          {openGates.length > 0 && (
            <div className="space-y-1">
              <p className="text-sm font-medium text-text">Still open</p>
              <ul className="space-y-1 text-sm text-sub">
                {openGates.map((g) => (
                  <li key={g.id} className="flex items-center gap-2">
                    <GateArt passed={false} className="h-8 w-8" />
                    <span className="min-w-0 break-words">
                      <span className="text-text">{g.label}</span>
                      {g.check?.passed === false && <span>: {g.check.detail}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </DayDialog>
  );
}

/** Mark `release` rolled back: on a day from its ship day to today. */
export function RollbackDialog({
  release,
  open,
  onOpenChange,
  today,
  onRollBack,
}: {
  release: Release;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: string;
  onRollBack: (day: string) => void;
}) {
  const shipped = release.shippedDate?.slice(0, 10);
  return (
    <DayDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Mark ${nameOf(release)} rolled back?`}
      art={ROCKET_BACK}
      description="It still went out, so it keeps counting in % on time and the skipped gates. Pick the day it was rolled back."
      fieldLabel="Rolled back on"
      initial={today}
      min={shipped}
      max={today}
      validate={(day) => rollbackDateError(day, shipped, today)}
      confirmLabel="Mark rolled back"
      confirmVariant="destructive"
      onConfirm={onRollBack}
    />
  );
}
