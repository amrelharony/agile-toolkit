"use client";

/**
 * Interrupt Buffer's pieces: the gauge, the buffer's form, the interrupt
 * form (with Ask Amr for its kind and size), the Emergency Procedure and the
 * sprint history.
 */

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Save } from "lucide-react";
import { AiButton } from "@/components/ai";
import { InkArt } from "@/components/ink/ink-art";
import { StepLink, StepMark } from "@/components/ink/ink-circle";
import { Meter } from "@/components/ink/meter";
import { PoleFlag } from "@/components/ink/ruler";
import { AmrBeside } from "@/components/shared/amr-still";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { INTERRUPT_KINDS, TOOL_TEXT_MAX, type Sprint } from "@/lib/stores/workspace-types";
import { interruptClassifyTask } from "@/lib/ai/tasks/interrupt-buffer.lite";
import { AMR_OVER_CAPACITY } from "@/lib/mascot/pictures/over-capacity";
import {
  BUFFER_FORM_TEXT,
  BUFFER_PCT_MAX,
  EMERGENCY_STEPS,
  INTERRUPT_KIND_LABEL,
  INTERRUPT_SIZE_MAX,
  bufferDraftFor,
  pointsText,
  validateBufferDraft,
  validateInterruptDraft,
  type BufferDraft,
  type BufferHistoryRow,
  type InterruptBufferStatus,
  type InterruptDraft,
  type InterruptField,
  type InterruptValues,
} from "@/lib/sprints/interrupts";
import {
  bufferPaceText,
  bufferRecordText,
  type BufferPace,
  type BufferRecord,
} from "@/lib/sprints/buffer-use";
import type { SprintInterruptBuffer } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { savedDay } from "@/lib/utils/formatters";
import { sameStored } from "@/lib/utils/put-back";
import {
  AlarmBell,
  Bucket,
  KindMark,
  PlanStrip,
  STEP_ART,
  SprintTube,
  notches,
} from "./interrupt-art";
import type { EmergencyRun } from "./store";

export const NATIVE_SELECT =
  "flex h-11 pointer-fine:md:h-9 w-full rounded-md border border-input bg-card px-3 text-base pointer-fine:md:text-sm text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

const STATE_LABEL: Record<InterruptBufferStatus["state"], string> = {
  none: "No buffer to weigh against",
  ok: "Within the buffer",
  watch: "Nearly used up",
  over: "Over the buffer",
};

/** "Tuesday 22 December" */
const longDay = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

/** The gauge's label: a buffer used to the last point says so, not "nearly". */
export function bufferStateLabel(status: InterruptBufferStatus): string {
  return status.state === "watch" && status.leftPoints === 0
    ? "Used up"
    : STATE_LABEL[status.state];
}

/** Today on the tube: a flag as far along it as the sprint has gone. */
function DayFlag({ pace }: { pace: BufferPace }) {
  const left = pace.sprintShare > 0.75;
  return (
    <span
      className="absolute bottom-0 h-[1.875rem] w-0"
      // The tube's border and padding: the flag stands on the same scale as the paint in it.
      style={{ left: `calc(3.5px + ${pace.sprintShare} * (100% - 7px))` }}
      data-day={pace.sprintShare}
    >
      {/* A strip of paper behind the pole: ink on dark paint can't be seen. */}
      <span className="absolute bottom-[3.5px] -left-[2.5px] h-[9px] w-[5px] bg-card" />
      <PoleFlag color="var(--card)" className="absolute bottom-0 -left-[3.5px] h-[1.875rem] w-5" />
      <span
        className={cn(
          "absolute top-0 whitespace-nowrap text-xs leading-none text-sub",
          left ? "right-1.5" : "left-[1.125rem]"
        )}
      >
        Day {pace.day}
      </span>
    </span>
  );
}

/** Buffer used against what it holds, as a bar; the overflow said in words. */
export function BufferGauge({
  status,
  pace = null,
}: {
  status: InterruptBufferStatus;
  /** Buffer used against sprint gone, while the sprint runs. */
  pace?: BufferPace | null;
}) {
  const share = status.usedShare;
  const width = share === null ? 0 : Math.min(100, Math.round(share * 100));
  const tone =
    status.state === "over" ? "bg-danger" : status.state === "watch" ? "bg-warning" : "bg-accent";
  const buffer = status.bufferPoints;
  const lines = useMemo(() => notches(buffer ?? 0), [buffer]);
  const kinds = INTERRUPT_KINDS.filter((k) => status.byKind[k] > 0);
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 sm:grid-rows-[auto_auto_1fr] sm:items-start sm:gap-x-6">
      <Bucket
        status={status}
        className="h-20 w-[3.9375rem] sm:row-span-3 sm:h-32 sm:w-[6.3125rem]"
      />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-text" data-field="buffer-state">
          {status.state === "over" && (
            <AlertTriangle className="mr-1 inline h-4 w-4 text-danger" aria-hidden="true" />
          )}
          {bufferStateLabel(status)}
        </p>
        {buffer !== null && (
          <p className="font-data text-sm text-sub">
            {status.usedPoints} / {buffer} pts
          </p>
        )}
      </div>
      {buffer !== null && (
        <div
          role="progressbar"
          aria-label="Buffer used"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={width}
          aria-valuetext={status.summary}
          // Room for the day's flag, there or not.
          className="relative col-span-2 pt-4 sm:col-span-1 sm:col-start-2"
        >
          <Meter
            // A buffer of 0 points holds nothing: the first point runs over.
            value={buffer > 0 ? status.usedPoints : status.over ? 2 : 0}
            max={buffer > 0 ? buffer : 1}
            fill={tone}
            className="[&_.meter]:h-4"
          >
            {lines.map((at) => (
              <span
                key={at}
                className={cn(
                  "absolute inset-y-0 w-px",
                  share !== null && at < share ? "bg-card" : "bg-border"
                )}
                style={{ left: `calc(2px + ${at} * (100% - 4px))` }}
              />
            ))}
          </Meter>
          {pace && <DayFlag pace={pace} />}
        </div>
      )}
      <div className="col-span-2 space-y-2 sm:col-span-1 sm:col-start-2">
        <div className="flex items-start justify-between gap-6">
          <p className="text-sm text-text" data-field="buffer-summary">
            {status.summary}
          </p>
          {status.over && status.leftPoints !== null && (
            <span
              className="shrink-0 pr-5 font-data text-sm font-semibold text-danger"
              aria-hidden="true"
            >
              +{Math.abs(status.leftPoints)}
            </span>
          )}
        </div>
        {pace && (
          <p
            className={cn("text-sm", pace.fast ? "font-medium text-warning" : "text-sub")}
            data-field="buffer-pace"
          >
            {bufferPaceText(pace, longDay)}
          </p>
        )}
        {status.total > 0 && (
          <p className="text-xs leading-7 text-sub">
            {kinds.map((k, i) => (
              <Fragment key={k}>
                {i > 0 && " "}
                <span className="mr-1 whitespace-nowrap">
                  <KindMark kind={k} className="mr-1 inline-block h-6 w-6 align-middle" />
                  {INTERRUPT_KIND_LABEL[k]} {status.byKind[k]}
                  {(i < kinds.length - 1 || status.emergencies > 0) && " ·"}
                </span>
              </Fragment>
            ))}
            {status.emergencies > 0 && (
              <>
                {" "}
                <span className="whitespace-nowrap">
                  <AlarmBell className="mr-1 inline-block h-6 w-6 align-middle" />
                  {status.emergencies} {status.emergencies === 1 ? "emergency" : "emergencies"}
                </span>
              </>
            )}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * The sprint's buffer: a share of its planned points, or points. Blank clears
 * it. Key it by the sprint: a number typed for one is not another's.
 */
export function BufferForm({
  sprint,
  record,
  onSave,
}: {
  sprint: Pick<Sprint, "id" | "name" | "interruptBuffer" | "pointsPlanned">;
  /** What earlier sprints needed, as a starting point. */
  record: BufferRecord | null;
  onSave: (buffer: SprintInterruptBuffer | undefined) => void;
}) {
  const form = useItemForm<BufferDraft, SprintInterruptBuffer | undefined, "value">({
    initial: () => bufferDraftFor(sprint),
    validate: validateBufferDraft,
    onSave: (values) => {
      onSave(values);
      // The box shows what was kept: the number rounded.
      form.reset(bufferDraftFor({ interruptBuffer: values }));
    },
    resetOnSave: false,
    // A buffer set elsewhere shows while nothing was typed here. The number and
    // its unit are one answer: a typed 25% must not turn into 25 points.
    follow: (draft, was, now) => (sameStored(draft, was) ? now : draft),
  });
  return (
    <ItemForm
      form={form}
      submitLabel="Save the buffer"
      submitIcon={<Save className="h-4 w-4" aria-hidden="true" />}
      className="@container space-y-3"
    >
      {/* By the form's own width: beside an open menu a tablet has little of it. */}
      <div className="grid gap-3 @xs:grid-cols-[minmax(0,12rem)_minmax(0,10rem)] @2xl:grid-cols-[minmax(0,12rem)_minmax(0,10rem)_minmax(0,1fr)]">
        <Field label={BUFFER_FORM_TEXT.mode}>
          {(control) => (
            <select
              {...control}
              className={NATIVE_SELECT}
              value={form.draft.mode}
              onChange={(e) => form.update({ mode: e.target.value as BufferDraft["mode"] })}
            >
              <option value="pct">{BUFFER_FORM_TEXT.modes.pct}</option>
              <option value="points">{BUFFER_FORM_TEXT.modes.points}</option>
            </select>
          )}
        </Field>
        <Field
          label={BUFFER_FORM_TEXT.value[form.draft.mode]}
          hint={form.draft.mode === "pct" ? `1 to ${BUFFER_PCT_MAX}%` : "0 or more"}
          error={form.errors.value}
        >
          {(control) => (
            <Input
              {...control}
              type="number"
              inputMode="decimal"
              min={0}
              max={form.draft.mode === "pct" ? BUFFER_PCT_MAX : undefined}
              step="any"
              value={form.draft.value}
              onChange={(e) => form.update({ value: e.target.value })}
            />
          )}
        </Field>
        <div className="@xs:col-span-2 @2xl:col-span-1 @2xl:pl-5 @2xl:pt-5">
          <PlanStrip
            planned={sprint.pointsPlanned}
            draft={form.draft}
            need={record ? record.average.points : null}
          />
        </div>
      </div>
      <p className="text-xs text-sub">
        {form.draft.mode === "pct"
          ? sprint.pointsPlanned > 0
            ? `A share of the ${sprint.pointsPlanned} points planned for ${sprint.name}.`
            : `${sprint.name} has no planned points yet: the share turns into points once it is planned.`
          : BUFFER_FORM_TEXT.empty}
        {record && ` ${bufferRecordText(record)}`}
      </p>
    </ItemForm>
  );
}

/** A new interrupt, or a change to one, with Ask Amr for its kind and size. */
export function InterruptForm({
  initial,
  submitLabel,
  onSave,
  onCancel,
  focusOnMount = false,
}: {
  initial: InterruptDraft;
  submitLabel: string;
  onSave: (values: InterruptValues) => void;
  onCancel?: () => void;
  focusOnMount?: boolean;
}) {
  const form = useItemForm<InterruptDraft, InterruptValues, InterruptField>({
    initial,
    validate: validateInterruptDraft,
    onSave,
    follow: true,
  });
  const [note, setNote] = useState("");
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusOnMount) titleRef.current?.focus();
  }, [focusOnMount]);
  return (
    <ItemForm
      form={form}
      className="@container [&>div:last-child]:items-start"
      submitLabel={submitLabel}
      onCancel={onCancel}
      footer={
        <AiButton
          task={interruptClassifyTask}
          label="Suggest the kind"
          fallbackLabel="Suggest the kind from the words"
          variant="outline"
          disabledReason={form.draft.title.trim() ? null : "Write what came in first."}
          input={() => ({ titles: [form.draft.title.trim().slice(0, 300)] })}
          onResult={(data, meta) => {
            const hit = data.items.find((i) => i.index === 0);
            if (!hit) {
              setNote("No suggestion for this one: pick the kind yourself.");
              return;
            }
            form.update({
              kind: hit.kind,
              ...(hit.size !== undefined && !form.draft.size.trim()
                ? { size: String(hit.size) }
                : {}),
            });
            const sized = hit.size !== undefined && !form.draft.size.trim();
            // It fills the form at once (nothing is saved until the form is): say so.
            setNote(
              `${meta.source === "ai" ? "Amr suggests" : "From the words"}: ${INTERRUPT_KIND_LABEL[hit.kind]}${
                hit.size !== undefined ? `, about ${pointsText(hit.size)}` : ""
              }. ${sized ? "Kind and size are" : "The kind is"} filled in, not saved yet: change ${sized ? "them" : "it"} if wrong.`
            );
          }}
        />
      }
    >
      <Field label="What came in" error={form.errors.title}>
        {(control) => (
          <Input
            {...control}
            ref={titleRef}
            maxLength={TOOL_TEXT_MAX.text}
            placeholder="e.g. Checkout fails for one bank"
            value={form.draft.title}
            onChange={(e) => form.update({ title: e.target.value })}
          />
        )}
      </Field>
      {/* Top-aligned, so the Size hint under its box doesn't push the Kind
          box out of line; the checkbox drops by a label's height to meet them. */}
      <div className="grid items-start gap-3 @xs:grid-cols-[minmax(0,15rem)_minmax(0,8rem)] @lg:grid-cols-[minmax(0,15rem)_minmax(0,8rem)_auto]">
        <Field label="Kind">
          {(control) => (
            <div className="flex items-center gap-2">
              <KindMark
                kind={form.draft.kind}
                className="h-11 w-11 pointer-fine:md:h-9 pointer-fine:md:w-9"
              />
              <select
                {...control}
                className={cn(NATIVE_SELECT, "min-w-0")}
                value={form.draft.kind}
                onChange={(e) => form.update({ kind: e.target.value as InterruptDraft["kind"] })}
              >
                {INTERRUPT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {INTERRUPT_KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </div>
          )}
        </Field>
        <Field label="Size in points" hint="If you know" error={form.errors.size}>
          {(control) => (
            <Input
              {...control}
              type="number"
              inputMode="decimal"
              min={0}
              max={INTERRUPT_SIZE_MAX}
              step="any"
              value={form.draft.size}
              onChange={(e) => form.update({ size: e.target.value })}
            />
          )}
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-sm text-text @lg:mt-[1.625rem] pointer-fine:md:min-h-9">
          <input
            type="checkbox"
            checked={form.draft.emergency}
            onChange={(e) => form.update({ emergency: e.target.checked })}
            className="h-4 w-4 accent-accent"
          />
          It couldn&apos;t wait
          <AlarmBell off={!form.draft.emergency} className="h-9 w-9" />
        </label>
      </div>
      <p role="status" className={cn("text-xs text-sub", !note && "sr-only")}>
        {note}
      </p>
    </ItemForm>
  );
}

/** The steps to take once the buffer is spent, ticked off as the team takes them. */
export function EmergencyPanel({
  run,
  onStart,
  onToggle,
}: {
  run: EmergencyRun | undefined;
  onStart: () => void;
  onToggle: (stepId: string) => void;
}) {
  // Start goes away once pressed: focus moves to the first step's box.
  const list = useRef<HTMLOListElement>(null);
  const started = useRef(false);
  useEffect(() => {
    if (!run || !started.current) return;
    started.current = false;
    list.current?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.focus();
  }, [run]);
  const isDone = (id: string) => run?.done.includes(id) ?? false;
  /** The first step still to take. */
  const next = EMERGENCY_STEPS.findIndex((step) => !isDone(step.id));
  return (
    <section
      aria-label="Emergency Procedure"
      className="@container space-y-3 rounded-lg border-2 border-danger bg-card p-4"
    >
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-text">
        <AlertTriangle className="h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
        The buffer is spent: Emergency Procedure
      </h3>
      {!run ? (
        <>
          <AmrBeside picture={AMR_OVER_CAPACITY}>
            <p className="text-sm text-text">
              Unplanned work now eats into the sprint goal. Take the steps below in order, with the
              Product Owner.
            </p>
          </AmrBeside>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              started.current = true;
              onStart();
            }}
          >
            Start the Emergency Procedure
          </Button>
        </>
      ) : (
        <p className="text-xs text-sub">
          Started {savedDay(run.startedAt)}. {run.done.length} of {EMERGENCY_STEPS.length} steps
          done.
        </p>
      )}
      <ol className="grid @lg:grid-cols-3 @lg:gap-y-5 @5xl:grid-cols-6" ref={list}>
        {EMERGENCY_STEPS.map((step, i) => {
          const done = isDone(step.id);
          const last = i === EMERGENCY_STEPS.length - 1;
          const art = STEP_ART[step.id];
          const picture = art && (
            <InkArt drawing={art} still className="h-12 w-12 shrink-0 @lg:my-2 @lg:h-14 @lg:w-14" />
          );
          const text = (
            <>
              <span className={cn("font-medium text-text", done && "line-through")}>
                {step.title}
              </span>
              <span className="block text-xs text-sub">{step.detail}</span>
            </>
          );
          return (
            <li key={step.id} className="flex gap-3 @lg:block">
              {/* The trail: across the row, or down the side of a phone. */}
              <span className="flex flex-col items-center gap-1 @lg:flex-row @lg:gap-1.5 @lg:pr-1.5">
                <StepMark
                  state={done ? "done" : run && i === next ? "now" : "next"}
                  seed={i + 1}
                  // Once the boxes are there to tick, the trail only shows how far it got.
                  decorative={Boolean(run)}
                >
                  {i + 1}
                  {!run && <span className="sr-only">.</span>}
                </StepMark>
                {!last && (
                  <>
                    <span
                      className={cn(
                        "min-h-3 flex-1 border-l-2 @lg:hidden",
                        done ? "border-text" : "border-dotted border-sub"
                      )}
                      aria-hidden="true"
                    />
                    <StepLink done={done} className="hidden @lg:block" />
                  </>
                )}
              </span>
              {run ? (
                <label className="flex min-w-0 flex-1 items-start gap-3 pb-4 text-sm @lg:block @lg:pb-0 @lg:pr-4">
                  {picture}
                  <span className="flex min-w-0 items-start gap-2">
                    <input
                      type="checkbox"
                      checked={done}
                      onChange={() => onToggle(step.id)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
                    />
                    <span className="min-w-0">{text}</span>
                  </span>
                </label>
              ) : (
                <div className="flex min-w-0 flex-1 items-start gap-3 pb-4 text-sm @lg:block @lg:pb-0 @lg:pr-4">
                  {picture}
                  <span className="block min-w-0">{text}</span>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Every sprint that kept a buffer or logged an interrupt. */
export function HistoryTable({ rows }: { rows: readonly BufferHistoryRow[] }) {
  // One scale for every sprint, or a long tube would say nothing.
  const max = useMemo(
    () => rows.reduce((n, r) => Math.max(n, r.status.bufferPoints ?? 0, r.status.usedPoints), 0),
    [rows]
  );
  return (
    <div className="@container overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">Interrupts by sprint</caption>
        <thead>
          <tr className="border-b border-border text-left text-xs text-sub">
            <th scope="col" className="py-1 pr-2 font-medium">
              Sprint
            </th>
            <th scope="col" className="py-1 pr-2 text-right font-medium">
              Buffer
            </th>
            <th scope="col" className="py-1 pr-2 text-right font-medium">
              Used
            </th>
            <th scope="col" className="py-1 text-right font-medium">
              Interrupts
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.sprint.id} className="border-b border-rule last:border-0">
              <th
                scope="row"
                // A long name wraps: on one line it pushed the numbers out of sight.
                className="py-1.5 pr-2 text-left font-normal text-text [overflow-wrap:anywhere]"
              >
                <div className="flex flex-col gap-x-4 gap-y-1 @xl:flex-row @xl:items-center">
                  <span className="@xl:w-40 @xl:shrink-0 @4xl:w-56">
                    {r.sprint.name}
                    {r.status.over && <span className="ml-1 text-xs text-danger">over</span>}
                  </span>
                  <SprintTube
                    buffer={r.status.bufferPoints}
                    used={r.status.usedPoints}
                    max={max}
                    className="min-w-0 @xl:flex-1"
                  />
                </div>
              </th>
              <td className="py-1.5 pr-2 text-right font-data text-text">
                {r.status.bufferPoints ?? "—"}
              </td>
              <td className="py-1.5 pr-2 text-right font-data text-text">{r.status.usedPoints}</td>
              <td className="py-1.5 text-right font-data text-text">{r.status.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
