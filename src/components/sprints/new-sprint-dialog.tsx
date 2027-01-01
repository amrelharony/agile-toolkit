"use client";

import { useEffect, useRef, useState } from "react";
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
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Sprint } from "@/lib/stores/workspace-types";
import { cadenceOf, lastDayProblem } from "@/lib/sprints/cadence";
import { isExampleSprintId } from "@/lib/sprints/example";
import { nextSprintDates } from "@/lib/sprints/next-sprint";
import { endDateFor, statusFromDates } from "@/lib/sprints/series";
import { createSprint } from "@/lib/sprints/store";

export interface NewSprintDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the saved sprint. */
  onCreated: (sprint: Sprint) => void;
  /** Suggested name, e.g. "Sprint 7". */
  defaultName?: string;
  /** Suggested planned points, e.g. the recent velocity; empty when absent. */
  defaultPoints?: number;
  /** Where focus goes on closing when the button that opened it went with the page's empty state. */
  fallbackFocus?: () => readonly HTMLElement[];
}

interface Errors {
  name?: string;
  start?: string;
  end?: string;
  points?: string;
}

/**
 * Create a shared sprint: name, dates and planned points. Every sprint tool
 * and the Sprint Metrics hub see it at once. Its status follows its dates
 * (planned, active, or completed for one entered after the fact).
 *
 * It suggests the dates itself, after the team's last sprint and on its
 * rhythm, so they are the same on every page. Each page used to bring its
 * own: Velocity followed the last sprint, and the others started today, on
 * a Friday the one that was ending still ran on.
 */
export function NewSprintDialog({
  open,
  onOpenChange,
  onCreated,
  defaultName = "",
  defaultPoints,
  fallbackFocus,
}: NewSprintDialogProps) {
  const [name, setName] = useState(defaultName);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [points, setPoints] = useState("");
  const pointsInput = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<Errors>({});

  // Fresh suggestions each time it opens.
  useEffect(() => {
    if (!open) return;
    // Read once, as it opens: a sprint synced in later doesn't reset what is typed.
    const workspace = useWorkspaceStore.getState();
    const own = workspace.sprints.filter((s) => !isExampleSprintId(s.id));
    const { start: first, lengthDays } = nextSprintDates(own, cadenceOf(workspace));
    setName(defaultName);
    setStart(first);
    setEnd(endDateFor(first, lengthDays));
    setPoints(
      typeof defaultPoints === "number" && Number.isFinite(defaultPoints) && defaultPoints >= 0
        ? String(defaultPoints)
        : ""
    );
    setErrors({});
    // On opening only: a suggestion that moves on (the day after midnight)
    // never takes back what was typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: Errors = {};
    const trimmed = name.trim();
    if (!trimmed) next.name = "Give the sprint a name.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) next.start = "Pick the first day of the sprint.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) next.end = "Pick the last day of the sprint.";
    else if (!next.start) next.end = lastDayProblem(start, end) ?? undefined;
    const planned = points.trim() === "" ? 0 : Number(points);
    // A number box gives text it can't read ("5-", "1e") as blank: not a plan of 0.
    if (pointsInput.current?.validity?.badInput || !Number.isFinite(planned) || planned < 0) {
      next.points = "Enter 0 or more points.";
    }
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    const status = statusFromDates({ startDate: start, endDate: end });
    const sprint = createSprint({
      name: trimmed,
      startDate: start,
      endDate: end,
      pointsPlanned: planned,
      status,
    });
    onCreated(sprint);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" fallbackFocus={fallbackFocus}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>New sprint</DialogTitle>
            <DialogDescription>
              Shared by Burndown, Burnup, Velocity, Sprint Comparison and Sprint Metrics.
            </DialogDescription>
          </DialogHeader>
          <Field label="Name" required error={errors.name}>
            {(control) => (
              <Input
                {...control}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Sprint 7"
                maxLength={80}
                autoFocus
              />
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="First day" required error={errors.start}>
              {(control) => (
                <Input
                  {...control}
                  type="date"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              )}
            </Field>
            <Field
              label="Last day"
              required
              error={errors.end}
              hint="Reserve this day for review and retrospective. Delivery forecasts count the working days before it."
            >
              {(control) => (
                <Input
                  {...control}
                  type="date"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                />
              )}
            </Field>
          </div>
          <Field
            label="Planned points"
            hint="What the team committed to. You can change it later."
            error={errors.points}
          >
            {(control) => (
              <Input
                {...control}
                ref={pointsInput}
                type="number"
                inputMode="decimal"
                min={0}
                value={points}
                onChange={(e) => setPoints(e.target.value)}
                placeholder="0"
              />
            )}
          </Field>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Create sprint</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
