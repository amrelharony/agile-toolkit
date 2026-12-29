"use client";

import { useId, useState } from "react";
import { nanoid } from "nanoid";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  CircleX,
  History,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DayInput } from "@/components/shared/day-input";
import { ExportButton } from "@/components/shared/export-button";
import { InlineItemEditor, useInlineEdit } from "@/components/shared/inline-item-editor";
import { SourceLink } from "@/components/handoff/source-link";
import { PeoplePicker } from "@/components/team/person-picker";
import { InkArt } from "@/components/ink/ink-art";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import type {
  Decision,
  DecisionOption,
  DecisionRole,
  TeamMember,
} from "@/lib/stores/workspace-types";
import {
  decide,
  decisionAdvice,
  decisionIssues,
  decisionLabel,
  optionsOf,
  refusedReplacement,
  reopen,
  roleHolders,
  supersede,
  turnDown,
  templateOf,
  type DecideInput,
} from "@/lib/decisions/model";
import { TEMPLATES } from "@/lib/decisions/templates";
import { isExampleId } from "@/lib/utils/example-id";
import { cn } from "@/lib/utils";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { RoleMap } from "../rapid-decision/role-map";
import { DecideForm } from "./decide-form";
import { decisionToMarkdown } from "./markdown";
import { PersonInPlace } from "./person-in-place";
import {
  DatesTrail,
  FiledSheet,
  FORM_ART,
  OptionTicket,
  RecordTabs,
  RoleSlot,
  StatusBadge,
} from "./record-art";
import {
  DECISION_TEXT_MAX,
  DECISION_TITLE_MAX,
  implementedDayError,
  raisedDayError,
  recordName,
  reopenedDayError,
  replacementsFor,
  supersededRecords,
  decidedDayError,
} from "./view";

/** How a change reads in the toast, the history and the announcement. */
export interface ChangeHow {
  /** Past tense: "Decided ADR-0004", "Changed the Approver". */
  label: string;
  /** Offer Undo (status changes, removed options): edits typed in place don't need one. */
  undo?: boolean;
  /** The change accepted the record (history logs the milestone). */
  decided?: boolean;
}

/**
 * One option's text, edited in place: saved when it is left or on Enter.
 * An emptied option, or one that repeats another, isn't saved: the field
 * shows the stored text again and says why (removing an option is the ×
 * button's job), so it never sits there looking emptied while the option
 * stays, as the shared BlurInput's kept draft did.
 */
function OptionTextInPlace({
  label,
  value,
  others,
  onSave,
}: {
  label: string;
  value: string;
  /** The record's other options' texts. */
  others: readonly string[];
  onSave: (text: string) => void;
}) {
  const [draft, setDraft] = useTypedDraft(value);
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();

  const commit = () => {
    const text = draft.trim();
    if (text === value.trim()) {
      setDraft(value);
      setError(null);
      return;
    }
    const why = !text
      ? "An option needs text: use × to remove it."
      : others.some((t) => t.trim().toLowerCase() === text.toLowerCase())
        ? "That option is already listed."
        : null;
    setError(why);
    if (why) {
      setDraft(value);
      return;
    }
    onSave(text);
  };

  return (
    <div className="min-w-0 flex-1">
      <Input
        aria-label={label}
        value={draft}
        maxLength={DECISION_TEXT_MAX}
        className="h-9 min-w-0"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            e.preventDefault();
            setDraft(value);
            setError(null);
          }
        }}
      />
      {error && (
        <p id={errorId} role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** A record's options, edited in place: text, remove (with Undo), add. */
function OptionsInPlace({
  decision: d,
  onSave,
}: {
  decision: Decision;
  onSave: (options: DecisionOption[], chosen: string | undefined, how: ChangeHow) => void;
}) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const options = optionsOf(d);
  const inputId = useId();

  const add = () => {
    const text = typed.trim();
    if (!text) {
      setError("Type the option first.");
      return;
    }
    if (text.length > DECISION_TEXT_MAX) {
      setError(`Keep the option to ${DECISION_TEXT_MAX} characters.`);
      return;
    }
    if (options.some((o) => o.text.toLowerCase() === text.toLowerCase())) {
      setError("That option is already listed.");
      return;
    }
    setError(null);
    setTyped("");
    onSave([...options, { id: `${d.id}-${nanoid(6)}`, text }], d.chosenOptionId, {
      label: `Added the option “${text}”`,
    });
  };

  return (
    <section aria-label="Options considered" className="space-y-2">
      <h4 className="text-sm font-semibold text-text">Options considered</h4>
      {options.length === 0 ? (
        <p className="text-sm text-sub">None listed yet.</p>
      ) : (
        <ul className="space-y-1.5">
          {options.map((o, i) => (
            <li key={o.id} className="flex min-w-0 items-start gap-3">
              <OptionTicket index={i} chosen={o.id === d.chosenOptionId} />
              <OptionTextInPlace
                label={`Option ${i + 1}`}
                value={o.text}
                others={options.filter((x) => x.id !== o.id).map((x) => x.text)}
                onSave={(text) =>
                  onSave(
                    options.map((x) => (x.id === o.id ? { ...x, text } : x)),
                    d.chosenOptionId,
                    { label: "Changed an option" }
                  )
                }
              />
              {o.id === d.chosenOptionId && (
                <span className="flex h-9 shrink-0 items-center text-xs font-medium text-success">
                  Chosen
                </span>
              )}
              <IconButton
                label={`Remove the option “${o.text}”`}
                icon={<X className="h-4 w-4" />}
                data-remove-row
                onClick={(e) =>
                  removeFocusedRow(
                    e.currentTarget,
                    () =>
                      onSave(
                        options.filter((x) => x.id !== o.id),
                        d.chosenOptionId === o.id ? undefined : d.chosenOptionId,
                        { label: `Removed the option “${o.text}”`, undo: true }
                      ),
                    () => document.getElementById(inputId)
                  )
                }
              />
            </li>
          ))}
        </ul>
      )}
      <div className="flex min-w-0 gap-2">
        <label htmlFor={inputId} className="sr-only">
          New option
        </label>
        <Input
          id={inputId}
          value={typed}
          maxLength={DECISION_TEXT_MAX}
          placeholder="Another option"
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            setTyped(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            add();
          }}
        />
        <Button type="button" variant="outline" className="shrink-0 gap-1" onClick={add}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add
        </Button>
      </div>
      {error && (
        <p className="text-xs text-danger" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/**
 * A long text field of the record, saved when it is left (never per
 * keystroke). The textarea takes every prop Field hands out, so its hint
 * is tied to it for screen readers (the shared BlurTextarea takes only
 * the id).
 */
function TextInPlace({
  label,
  hint,
  value,
  rows = 3,
  onSave,
}: {
  label: string;
  hint?: string;
  value: string;
  rows?: number;
  onSave: (next: string) => void;
}) {
  const [draft, setDraft] = useTypedDraft(value);
  return (
    <Field label={label} hint={hint}>
      {(props) => (
        <Textarea
          {...props}
          rows={rows}
          maxLength={DECISION_TEXT_MAX}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (draft.trim() !== value.trim()) onSave(draft.trim());
          }}
        />
      )}
    </Field>
  );
}

export interface DecisionCardProps {
  decision: Decision;
  /** Every record, for the links between them. */
  all: readonly Decision[];
  today: string;
  roster: readonly TeamMember[];
  expanded: boolean;
  onToggle: () => void;
  /** Open and scroll to another record. */
  onJump: (id: string) => void;
  onChange: (prev: Decision, next: Decision, how: ChangeHow) => void;
  onDelete: (d: Decision) => void;
}

/**
 * One decision record. Collapsed, it reads as its number, form, status,
 * title and anything it still needs; expanded, every field is edited in
 * place, and its lifecycle moves (decide, reopen, carried out, deprecate,
 * supersede) each come with Undo.
 */
export function DecisionCard({
  decision: d,
  all,
  today,
  roster,
  expanded,
  onToggle,
  onJump,
  onChange,
  onDelete,
}: DecisionCardProps) {
  const bodyId = useId();
  const titleEdit = useInlineEdit();
  /** The outcome being written: the decision, or why it is turned down. */
  const [deciding, setDeciding] = useState<"accept" | "reject" | null>(null);
  const [replacement, setReplacement] = useState("");
  const template = templateOf(d);
  const spec = TEMPLATES[template];
  const label = decisionLabel(d);
  const issues = decisionIssues(d, today, all);
  const advice = decisionAdvice(d);
  const example = isExampleId(d.id);
  const replaced = supersededRecords(all, d.id);
  const candidates = replacementsFor(all, d);
  // The record picked may have been deleted since.
  const picked = candidates.some((x) => x.id === replacement) ? replacement : "";
  const options = optionsOf(d);
  const replacedBy = d.supersededBy ? all.find((x) => x.id === d.supersededBy) : undefined;
  // One whose replacement was turned down takes another without reopening.
  const canBeReplaced =
    d.status === "superseded" ? refusedReplacement(d, all) !== undefined : d.status !== "rejected";
  const save = (next: Decision, how: ChangeHow) => onChange(d, next, how);
  // A lifecycle move unmounts the control that made it (Reopen, Deprecate,
  // the supersede picker, the decide form), so focus goes to the record's
  // header, which stays; closing the decide form returns it to its button.
  const { refFor, returnTo } = useReturnFocus();
  const move = (next: Decision, how: ChangeHow) => {
    save(next, how);
    returnTo("head");
  };

  const setRole = (role: DecisionRole, names: string[], what: string) => {
    const roles = { ...(d.roles ?? {}) };
    if (names.length > 0) roles[role] = names;
    else delete roles[role];
    const next: Decision = { ...d, roles };
    if (Object.keys(roles).length === 0) delete next.roles;
    save(next, { label: what });
  };
  const setDecider = (name: string) => {
    const next: Decision = { ...d, decider: name };
    if (!name) delete next.decider;
    save(next, { label: `Changed the ${spec.deciderLabel}` });
  };
  const recordDecision = (input: DecideInput) => {
    const no = deciding === "reject";
    setDeciding(null);
    // Decided or closed elsewhere meanwhile: as after Reopen, it isn't carried out yet.
    const open = reopen(d, today);
    move(no ? turnDown(open, input) : decide(open, input), {
      label: `${no ? "Turned down" : "Decided"} ${label}`,
      undo: true,
      decided: true,
    });
  };

  return (
    <li id={`decision-${d.id}`} className="relative isolate scroll-mt-10 pt-6">
      <FiledSheet
        inForce={d.status !== "superseded" && d.status !== "deprecated"}
        replaces={replaced.length > 0}
      />
      <h3 className="m-0">
        <button
          ref={refFor("head")}
          type="button"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={onToggle}
          className="group/head relative grid w-full min-w-0 grid-cols-[auto_auto_minmax(0,1fr)] items-start gap-x-3 rounded-lg p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:grid-cols-[auto_auto_minmax(0,1fr)_auto]"
        >
          <span
            className="absolute inset-0.5 right-5 rounded-md transition-colors group-hover/head:bg-accent/5"
            aria-hidden="true"
          />
          <ChevronRight
            className={cn(
              "row-span-2 -mr-1 mt-3 h-4 w-4 text-sub transition-transform",
              expanded && "rotate-90"
            )}
            aria-hidden="true"
          />
          <RecordTabs label={label} replaced={replaced.map((x) => decisionLabel(x))} />
          <span className="row-span-2 flex flex-col items-center text-xs text-sub">
            <InkArt drawing={FORM_ART[template]} still className="h-10 w-10" />
            {spec.label}
          </span>
          {/* On a phone the stamp is over the title, and the days run the sheet's whole width. */}
          <span className="-ml-1 flex flex-wrap items-center gap-x-2 text-xs sm:col-start-4 sm:row-span-2 sm:mr-3 sm:flex-col sm:items-end sm:self-center">
            <StatusBadge status={d.status} />
            {issues.length > 0 && (
              <span className="inline-flex items-center gap-1 text-warning">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {issues.length === 1 ? "1 thing to fix" : `${issues.length} things to fix`}
              </span>
            )}
          </span>
          <span className="col-start-3 block break-words text-sm font-medium text-text sm:row-start-1 sm:mt-1.5">
            {d.title || "Untitled"}
          </span>
          <span className="col-span-3 block sm:col-span-1 sm:col-start-3 sm:row-start-2">
            <DatesTrail decision={d} />
          </span>
        </button>
      </h3>

      {expanded && (
        <div id={bodyId} className="mx-0.5 space-y-4 border-t border-border p-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
            <div className="min-w-0">
              <span className="text-xs text-sub">Title</span>
              {titleEdit.editing ? (
                <InlineItemEditor
                  label="Edit title"
                  title={d.title}
                  titleLabel="Decision title"
                  titleMaxLength={DECISION_TITLE_MAX}
                  onDone={(next, { refocus }) => {
                    titleEdit.stop({ refocus });
                    if (next) save({ ...d, title: next.title }, { label: "Renamed the decision" });
                  }}
                />
              ) : (
                <button
                  ref={titleEdit.triggerRef}
                  type="button"
                  onClick={titleEdit.start}
                  title="Click to edit"
                  className="block w-full cursor-text break-words rounded-sm text-left text-sm text-text transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
                >
                  {d.title || "Untitled"} <span className="sr-only">(edit the title)</span>
                </button>
              )}
            </div>
            <div className="min-w-0">
              <span className="text-xs text-sub" aria-hidden="true">
                Raised on
              </span>
              <DayInput
                label={`Day ${label} was raised`}
                value={d.date}
                max={today}
                validate={(day) =>
                  raisedDayError(day, today) ??
                  (d.decidedAt && day > d.decidedAt
                    ? `It was decided on ${d.decidedAt}: pick that day or earlier.`
                    : null)
                }
                onCommit={(date) =>
                  save({ ...d, date }, { label: "Changed the day it was raised" })
                }
              />
            </div>
          </div>

          {issues.length > 0 && (
            <ul className="space-y-1 rounded-md border border-warning/30 bg-warning/5 px-3 py-2">
              {issues.map((i) => (
                <li key={i.kind} className="flex items-start gap-2 text-sm text-text">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                    aria-hidden="true"
                  />
                  {i.message}
                </li>
              ))}
            </ul>
          )}

          {(d.sourceRef || d.supersededBy || replaced.length > 0) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <SourceLink sourceRef={d.sourceRef} />
              {replacedBy ? (
                <button
                  type="button"
                  onClick={() => onJump(replacedBy.id)}
                  className="inline-flex items-center gap-1 text-left text-accent underline-offset-2 [overflow-wrap:anywhere] hover:underline"
                >
                  Superseded by {recordName(all, replacedBy.id)}
                  <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                </button>
              ) : (
                // Its replacement was deleted since: nothing to open.
                d.supersededBy && <span className="text-sub">Superseded by a deleted record</span>
              )}
              {replaced.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => onJump(x.id)}
                  className="inline-flex items-center gap-1 text-left text-accent underline-offset-2 [overflow-wrap:anywhere] hover:underline"
                >
                  <History className="h-3 w-3 shrink-0" aria-hidden="true" />
                  Supersedes {recordName(all, x.id)}
                </button>
              ))}
            </div>
          )}

          <TextInPlace
            label="Context"
            hint="The problem, and the constraints on it."
            value={d.context ?? ""}
            onSave={(context) => {
              const next: Decision = { ...d, context };
              if (!context) delete next.context;
              save(next, { label: "Changed the context" });
            }}
          />

          <OptionsInPlace
            decision={d}
            onSave={(opts, chosen, how) => {
              const next: Decision = { ...d, options: opts };
              if (chosen) next.chosenOptionId = chosen;
              else delete next.chosenOptionId;
              save(next, how);
            }}
          />

          {/* DACI and RAPID always ask for one; an ADR shows the one it came with
              (a weighted matrix sends its leader), so it can be read and edited. */}
          {(template !== "adr" || Boolean(d.recommendation?.trim())) && (
            <TextInPlace
              label="Recommendation"
              hint={
                template === "daci"
                  ? "What the Driver proposes."
                  : template === "rapid"
                    ? "What Recommend (R) proposes."
                    : d.sourceRef?.tool === "weighted-decision"
                      ? "From the Weighted Decision Matrix: its leader."
                      : "What was proposed."
              }
              rows={2}
              value={d.recommendation ?? ""}
              onSave={(recommendation) => {
                const next: Decision = { ...d, recommendation };
                if (!recommendation) delete next.recommendation;
                save(next, { label: "Changed the recommendation" });
              }}
            />
          )}

          {/* On paper no role is cut in two. */}
          <section aria-label="People" className="space-y-3 print:[&>*]:break-inside-avoid">
            <h4 className="text-sm font-semibold text-text">People</h4>
            <RoleMap decision={d} />
            <div className="grid items-start gap-3 sm:grid-cols-2">
              <RoleSlot template={template}>
                <PersonInPlace
                  label={spec.deciderLabel}
                  name={d.decider ?? ""}
                  offerAddToRoster={!example}
                  onSave={setDecider}
                />
              </RoleSlot>
              {spec.roles
                .filter((r) => r.single)
                .map((r) => (
                  <RoleSlot key={r.role} role={r.role} template={template}>
                    <PersonInPlace
                      label={r.label}
                      name={roleHolders(d, r.role)[0] ?? ""}
                      offerAddToRoster={!example}
                      onSave={(name) =>
                        setRole(r.role, name ? [name] : [], `Changed the ${r.label}`)
                      }
                    />
                  </RoleSlot>
                ))}
            </div>
            {spec.roles
              .filter((r) => !r.single)
              .map((r) => (
                <RoleSlot key={r.role} role={r.role} template={template}>
                  <PeoplePicker
                    label={r.label}
                    values={roleHolders(d, r.role)}
                    hint={r.hint}
                    offerAddToRoster={!example}
                    onChange={(names) => setRole(r.role, names, `Changed ${r.label}`)}
                  />
                </RoleSlot>
              ))}
            {/* Advice, not a thing to fix: it blocks nothing. */}
            {advice.map((a) => (
              <p key={a.kind} className="text-xs text-sub">
                {a.message}
              </p>
            ))}
          </section>

          <section aria-label="Outcome" className="space-y-3">
            <h4 className="text-sm font-semibold text-text">Outcome</h4>
            {deciding ? (
              // Open whatever the status: what is typed here stays when another
              // tab decides or closes the record meanwhile, and a line says so.
              <div>
                <p
                  aria-live="polite"
                  className={cn(
                    "mb-2 break-words text-sm text-warning",
                    d.status === "proposed" && "sr-only"
                  )}
                >
                  {d.status === "proposed"
                    ? null
                    : d.decision.trim()
                      ? `${d.status === "rejected" ? "Turned down" : "Decided"} elsewhere meanwhile: “${d.decision.trim()}” Saving here replaces it.`
                      : "This record is no longer proposed: it was changed elsewhere. Saving here records your decision."}
                </p>
                <DecideForm
                  key={deciding}
                  decision={d}
                  rejecting={deciding === "reject"}
                  today={today}
                  roster={roster}
                  offerAddToRoster={!example}
                  onSave={recordDecision}
                  onCancel={() => {
                    returnTo(
                      d.status !== "proposed" ? "head" : deciding === "reject" ? "reject" : "decide"
                    );
                    setDeciding(null);
                  }}
                />
              </div>
            ) : d.status === "proposed" ? (
              <div className="space-y-2">
                {d.reopenedAt && (
                  <div className="min-w-0 sm:max-w-44">
                    <span className="text-xs text-sub" aria-hidden="true">
                      Reopened on
                    </span>
                    <DayInput
                      label={`Day ${label} was reopened`}
                      value={d.reopenedAt}
                      max={today}
                      validate={(day) => reopenedDayError(day, d, today)}
                      onCommit={(reopenedAt) =>
                        save({ ...d, reopenedAt }, { label: "Changed the day it was reopened" })
                      }
                    />
                  </div>
                )}
                {d.decision.trim() ? (
                  <p className="whitespace-pre-wrap text-sm text-sub">Last decided: {d.decision}</p>
                ) : (
                  <p className="text-sm text-sub">Not decided yet.</p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    ref={refFor("decide")}
                    type="button"
                    size="sm"
                    className="gap-1"
                    onClick={() => setDeciding("accept")}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Record the decision
                  </Button>
                  <Button
                    ref={refFor("reject")}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1"
                    onClick={() => setDeciding("reject")}
                  >
                    <CircleX className="h-4 w-4" aria-hidden="true" />
                    Turn it down
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <TextInPlace
                  label={d.status === "rejected" ? "Why not" : "What was decided"}
                  value={d.decision}
                  onSave={(decision) => save({ ...d, decision }, { label: "Changed the outcome" })}
                />
                <div className="grid gap-3 sm:grid-cols-3">
                  {options.length > 0 && d.status !== "rejected" && (
                    <Field label="Option chosen">
                      {(props) => (
                        <select
                          {...props}
                          className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          value={d.chosenOptionId ?? ""}
                          onChange={(e) => {
                            const next: Decision = { ...d, options };
                            if (e.target.value) next.chosenOptionId = e.target.value;
                            else delete next.chosenOptionId;
                            save(next, { label: "Changed the option chosen" });
                          }}
                        >
                          <option value="">None of them</option>
                          {options.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.text}
                            </option>
                          ))}
                        </select>
                      )}
                    </Field>
                  )}
                  <div className="min-w-0">
                    <span className="text-xs text-sub" aria-hidden="true">
                      Decided on
                    </span>
                    <DayInput
                      label={`Day ${label} was decided`}
                      value={d.decidedAt ?? ""}
                      max={today}
                      validate={(day) => decidedDayError(day, d.date, today)}
                      onCommit={(decidedAt) =>
                        save({ ...d, decidedAt }, { label: "Changed the day it was decided" })
                      }
                    />
                  </div>
                  {template !== "adr" && d.status === "accepted" && d.implementedAt && (
                    <div className="min-w-0">
                      <span className="text-xs text-sub" aria-hidden="true">
                        Carried out on
                      </span>
                      <DayInput
                        label={`Day ${label} was carried out`}
                        value={d.implementedAt}
                        max={today}
                        validate={(day) => implementedDayError(day, d, today)}
                        onCommit={(implementedAt) =>
                          save(
                            { ...d, implementedAt },
                            { label: "Changed the day it was carried out" }
                          )
                        }
                      />
                    </div>
                  )}
                </div>
              </>
            )}
            <TextInPlace
              label="Consequences"
              hint="Trade-offs, follow-ups, what becomes easier or harder."
              value={d.consequences ?? ""}
              onSave={(consequences) => {
                const next: Decision = { ...d, consequences };
                if (!consequences) delete next.consequences;
                save(next, { label: "Changed the consequences" });
              }}
            />
          </section>

          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            {d.status !== "proposed" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1"
                onClick={() => move(reopen(d, today), { label: `Reopened ${label}`, undo: true })}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Reopen
              </Button>
            )}
            {template !== "adr" && d.status === "accepted" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  if (d.implementedAt) {
                    const next = { ...d };
                    delete next.implementedAt;
                    save(next, { label: `${label} not carried out yet`, undo: true });
                  } else {
                    save(
                      { ...d, implementedAt: today },
                      { label: `Marked ${label} carried out`, undo: true }
                    );
                  }
                }}
              >
                {d.implementedAt ? "Not carried out yet" : "Mark carried out"}
              </Button>
            )}
            {d.status === "accepted" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  move({ ...d, status: "deprecated" }, { label: `Deprecated ${label}`, undo: true })
                }
              >
                Deprecate
              </Button>
            )}
            {canBeReplaced && candidates.length > 0 && (
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <label htmlFor={`${bodyId}-sup`} className="sr-only">
                  The record that replaces {label}
                </label>
                <select
                  id={`${bodyId}-sup`}
                  className="flex h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-2 text-sm text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-64"
                  value={picked}
                  onChange={(e) => setReplacement(e.target.value)}
                >
                  <option value="">Superseded by…</option>
                  {candidates.map((x) => (
                    <option key={x.id} value={x.id}>
                      {recordName(all, x.id)}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!picked}
                  onClick={() => {
                    const next = supersede(d, picked);
                    setReplacement("");
                    setDeciding(null);
                    if (next) {
                      move(next, {
                        label: `${label} superseded by ${recordName(all, picked).split(" · ")[0]}`,
                        undo: true,
                      });
                    }
                  }}
                >
                  Supersede
                </Button>
              </div>
            )}
            <div className="ml-auto flex items-center gap-1">
              <ExportButton
                filename={label.toLowerCase()}
                markdown={decisionToMarkdown(d, all)}
                clipboardText={decisionToMarkdown(d, all)}
              />
              <IconButton
                label={`Delete ${label}: ${d.title || "Untitled"}`}
                icon={<Trash2 className="h-4 w-4" />}
                className="text-sub hover:text-danger"
                onClick={() => onDelete(d)}
              />
            </div>
          </div>
        </div>
      )}
    </li>
  );
}
