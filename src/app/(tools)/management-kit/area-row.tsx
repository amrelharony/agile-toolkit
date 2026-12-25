"use client";

/**
 * One decision area on a delegation board. On a phone it is a row that
 * wraps: its text, the level chip ("5 Advise") and a seven-dot meter (an
 * image named "Level 5 of 7"); from md the meter's dots line up under the
 * board's 1–7 header. Under it: the last round (how many answered, the
 * spread, "Talk about this first" when the picks span three levels or
 * more and no level was agreed since), when it was agreed and the
 * check-again day (marked due once passed), and whether it went to the
 * Working Agreement.
 *
 * Its buttons: Agree a level (opens the level panel: Agreed level, Check
 * again by, Clear the level and Send to…), Edit and Delete, each named by
 * the area's text. Edit swaps the row for its form.
 */

import { useEffect, useId, useState } from "react";
import { Check, Pencil, Trash2 } from "lucide-react";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { DayInput } from "@/components/shared/day-input";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { ScalePicker, type ScaleStep } from "@/components/shared/scale-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DELEGATION_LEVELS, levelDef, levelStepName } from "@/lib/management-kit/decks";
import {
  areaEditOf,
  areaRuleDescription,
  areaRuleTitle,
  areaSendProblem,
  areaTextProblem,
  dayLabel,
  isCalendarDay,
  isOverdue,
  reviewIn,
  roundPicksText,
  spreadOf,
  stillToTalk,
  type AreaEdit,
} from "@/lib/management-kit/model";
import type { HandoffLink } from "@/lib/handoffs/types";
import {
  MANAGEMENT_KIT_MAX,
  TOOL_TEXT_MAX,
  type DelegationArea,
  type DelegationBoard,
  type DelegationLevel,
} from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { cutText } from "@/lib/utils/cut-text";
import { RULE_TEXT_MAX } from "@/lib/working-agreement/model";
import { AGREEMENT_RULE_LABEL, liveSentTo } from "./send-links";

export { AGREEMENT_RULE_LABEL, liveSentTo } from "./send-links";

const KIT_TOOL = "management-kit";

/**
 * The seven levels as the level picker's steps: "5 Advise" ("5" when the
 * method's word isn't shown), with the meaning as each one's description.
 */
export const LEVEL_STEPS: readonly ScaleStep[] = DELEGATION_LEVELS.map((l) => {
  const name = levelStepName(l);
  return { value: l.value, ...(name ? { name } : {}), meaning: l.meaning };
});

/** The levels' numbers over the meters' dots, from md (where the dots line up in columns). */
export function LevelHeader() {
  return (
    <div aria-hidden="true" className="hidden items-center gap-2 px-3 text-xs text-sub md:flex">
      <span className="flex-1">Level</span>
      <span className="grid w-[17.5rem] grid-cols-7 text-center">
        {DELEGATION_LEVELS.map((l) => (
          <span key={l.value} title={l.label}>
            {l.value}
          </span>
        ))}
      </span>
    </div>
  );
}

/** Seven dots, the agreed level's filled: an image named "Level 5 of 7". */
export function LevelMeter({ level }: { level: DelegationLevel | undefined }) {
  return (
    <span
      role="img"
      aria-label={level ? `Level ${level} of 7` : "No level agreed yet"}
      className="inline-flex shrink-0 items-center gap-1 md:grid md:w-[17.5rem] md:grid-cols-7 md:gap-0"
    >
      {DELEGATION_LEVELS.map((l) => (
        <span key={l.value} className="flex justify-center">
          <span
            className={cn(
              "block h-2.5 w-2.5 rounded-full border",
              l.value === level ? "border-accent bg-accent" : "border-border bg-transparent"
            )}
          />
        </span>
      ))}
    </span>
  );
}

export interface AreaRowHandlers {
  onToggleLevel: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onAgree: (level: DelegationLevel) => void;
  onClearLevel: () => void;
  onReviewBy: (day: string | null) => void;
  getLinks: () => readonly HandoffLink[] | undefined;
  onLinksChange: (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => void;
}

export function AreaRow({
  board,
  area,
  open,
  today,
  handlers,
}: {
  board: DelegationBoard;
  area: DelegationArea;
  /** The level panel is open (one area at a time). */
  open: boolean;
  /** Today (YYYY-MM-DD), "" while prerendering. */
  today: string;
  handlers: AreaRowHandlers;
}) {
  const panelId = useId();
  const a = area;
  const round = a.lastRound;
  const spread = round ? spreadOf(round.counts) : null;
  const earlier = round ? a.previousRound : undefined;
  const earlierSpread = earlier ? spreadOf(earlier.counts) : null;
  const overdue = isOverdue(a, today);
  const sent = liveSentTo(a.sentTo).length > 0;
  const meta = [
    a.level && a.agreedAt ? `Agreed on ${dayLabel(a.agreedAt)}` : "",
    a.level && a.reviewBy ? `Check again by ${dayLabel(a.reviewBy)}${overdue ? " (due)" : ""}` : "",
    sent ? "Sent to the Working Agreement" : "",
  ].filter(Boolean);
  return (
    <li className="min-w-0 space-y-2 rounded-md border border-border bg-surface p-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 basis-48 flex-wrap items-center gap-x-2 gap-y-1">
          <p className="min-w-0 break-words text-sm font-medium text-text">{a.text}</p>
          <span
            className={cn(
              "shrink-0 rounded-full border px-2 py-0.5 text-xs",
              a.level ? "border-accent/40 bg-accent/10 text-text" : "border-border text-sub"
            )}
          >
            {a.level ? levelDef(a.level).short : "No level yet"}
          </span>
          {a.situation && (
            <p className="w-full min-w-0 break-words text-xs text-sub">{a.situation}</p>
          )}
        </div>
        <LevelMeter level={a.level} />
      </div>
      {round && (
        <p className="text-xs text-sub">
          Last round: {round.responses} answered
          {spread ? `, picks from ${spread.low} to ${spread.high} (${roundPicksText(round)})` : ""}
          {stillToTalk(a) && (
            <span className="ml-1 font-semibold text-text">Talk about this first.</span>
          )}
        </p>
      )}
      {earlier && (
        <p className="text-xs text-sub">
          Round before, {dayLabel(earlier.at)}: {earlier.responses} answered
          {earlierSpread
            ? `, picks from ${earlierSpread.low} to ${earlierSpread.high} (${roundPicksText(earlier)})`
            : ""}
        </p>
      )}
      {meta.length > 0 && (
        <p className={cn("text-xs", overdue ? "text-warning" : "text-sub")}>
          {sent && <Check className="mr-1 inline h-3 w-3 text-success" aria-hidden="true" />}
          {meta.join(" · ")}
        </p>
      )}
      {a.note && <p className="break-words text-xs text-sub">{a.note}</p>}
      <div className="flex flex-wrap items-center gap-1">
        <Button
          type="button"
          size="sm"
          variant={open ? "toolkit" : "outline"}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-label={`${a.level ? "Change the level" : "Agree a level"}: ${a.text}`}
          data-area-level={a.id}
          onClick={handlers.onToggleLevel}
        >
          {a.level ? "Change the level" : "Agree a level"}
        </Button>
        <IconButton
          label={`Edit area: ${a.text}`}
          icon={<Pencil className="h-4 w-4" />}
          data-area-edit={a.id}
          onClick={handlers.onEdit}
        />
        <IconButton
          label={`Delete area: ${a.text}`}
          icon={<Trash2 className="h-4 w-4" />}
          variant="danger-ghost"
          onClick={handlers.onDelete}
        />
      </div>
      {open && <LevelPanel id={panelId} board={board} area={a} today={today} handlers={handlers} />}
    </li>
  );
}

/** What's wrong with a typed check-again day, or null (none is fine). A half-typed year reads as a day too. */
const reviewDayProblem = (day: string): string | null =>
  day && (!isCalendarDay(day) || day < "2000-01-01") ? "Check the year." : null;

function LevelPanel({
  id,
  board,
  area,
  today,
  handlers,
}: {
  id: string;
  board: DelegationBoard;
  area: DelegationArea;
  today: string;
  handlers: AreaRowHandlers;
}) {
  const a = area;
  const reason = areaSendProblem(board, a);
  return (
    <div
      id={id}
      role="group"
      aria-label={`Level for ${a.text}`}
      className="min-w-0 space-y-3 border-t border-border pt-3"
    >
      <ScalePicker
        label="Agreed level"
        groupLabel={`Agreed level: ${a.text}`}
        steps={LEVEL_STEPS}
        value={a.level ?? null}
        onValueChange={(v) => handlers.onAgree(v as DelegationLevel)}
        hint={
          a.level ? levelDef(a.level).meaning : "Pick the level the team agreed after the talk."
        }
        size="sm"
        optionsClassName="grid grid-cols-4 sm:inline-flex"
      />
      <div className="min-w-0 space-y-1.5">
        <p aria-hidden="true" className="text-sm text-text">
          Check again by
        </p>
        <div className="flex min-w-0 flex-wrap items-start gap-2">
          <DayInput
            label="Check again by"
            value={a.reviewBy ?? ""}
            disabled={!a.level}
            validate={reviewDayProblem}
            onCommit={(day) => handlers.onReviewBy(day || null)}
            className="basis-40"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!a.level || !today}
            onClick={() => handlers.onReviewBy(reviewIn(today, 1))}
          >
            In a month
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!a.level || !today}
            onClick={() => handlers.onReviewBy(reviewIn(today, 3))}
          >
            In three months
          </Button>
        </div>
        <p className="text-xs text-sub">
          {!a.level
            ? "Agree a level first, then pick a day to check it again."
            : a.reviewBy
              ? `${dayLabel(a.reviewBy)}${isOverdue(a, today) ? ": due for a check" : ""}`
              : "No day set."}
        </p>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {a.level && (
          <Button type="button" size="sm" variant="ghost" onClick={handlers.onClearLevel}>
            Clear the level
          </Button>
        )}
        <SendToMenu
          routes={["agreement-rule"]}
          item={{
            title: cutText(areaRuleTitle(a), RULE_TEXT_MAX),
            description: areaRuleDescription(a),
            sourceRef: { tool: KIT_TOOL, id: a.id, doc: board.id },
          }}
          sentTo={liveSentTo(a.sentTo)}
          getLinks={() => liveSentTo(handlers.getLinks())}
          onLinksChange={handlers.onLinksChange}
          itemLabels={{ "agreement-rule": AGREEMENT_RULE_LABEL }}
          disabledReason={reason}
        />
      </div>
    </div>
  );
}

/** An area's own form: its text, a situation to play the round on, and a note. */
export function AreaEditForm({
  board,
  area,
  onDone,
}: {
  board: DelegationBoard;
  area: DelegationArea;
  /** The edit to save, or null for Cancel; `opened` is what the form started from. */
  onDone: (edit: AreaEdit | null, opened: AreaEdit) => void;
}) {
  const [opened] = useState(() => areaEditOf(area));
  const form = useItemForm<AreaEdit, AreaEdit, keyof AreaEdit>({
    initial: opened,
    validate: (d) => {
      const problem = areaTextProblem(board, d.text, area.id);
      return problem ? { ok: false, errors: { text: problem } } : { ok: true, values: d };
    },
    onSave: (values) => onDone(values, opened),
    resetOnSave: false,
  });
  useEffect(() => {
    form.formRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [form.formRef]);
  return (
    <li className="min-w-0 rounded-md border border-accent bg-surface p-3">
      <ItemForm form={form} submitLabel="Save" onCancel={() => onDone(null, opened)}>
        <div className="grid min-w-0 gap-3">
          <Field label={`Decision area: ${area.text}`} error={form.errors.text} className="min-w-0">
            {(props) => (
              <Input
                {...props}
                value={form.draft.text}
                maxLength={TOOL_TEXT_MAX.short}
                onChange={(e) => form.update({ text: e.target.value })}
              />
            )}
          </Field>
          <Field
            label="Situation (optional)"
            hint="A concrete case to play the round on."
            className="min-w-0"
          >
            {(props) => (
              <Textarea
                {...props}
                rows={2}
                value={form.draft.situation}
                maxLength={MANAGEMENT_KIT_MAX.situation}
                placeholder="e.g. two people want the same conference"
                onChange={(e) => form.update({ situation: e.target.value })}
              />
            )}
          </Field>
          <Field label="Note (optional)" className="min-w-0">
            {(props) => (
              <Textarea
                {...props}
                rows={2}
                value={form.draft.note}
                maxLength={TOOL_TEXT_MAX.text}
                placeholder="e.g. why we agreed this level"
                onChange={(e) => form.update({ note: e.target.value })}
              />
            )}
          </Field>
        </div>
      </ItemForm>
    </li>
  );
}
