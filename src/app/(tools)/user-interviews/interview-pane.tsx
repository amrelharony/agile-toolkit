"use client";

/**
 * The selected interview: who it was with, when and the context, edited
 * in place (a name can't be cleared, a day can't be in the future; a new
 * name offers to replace the old one in the context and quotes, and in the
 * tags that hold it, saying which), its
 * quotes (edited in place, deleted with Undo, raised as opportunities),
 * a form for the next quote (not on an example interview: "Clear example"
 * removes it whole), and "Delete interview" with Undo.
 */

import { forwardRef, useEffect, useId, useState } from "react";
import { Quote, Trash2 } from "lucide-react";
import { BlurTextarea } from "@/components/shared/blur-fields";
import { DayInput } from "@/components/shared/day-input";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import { CONTEXT_MAX, PARTICIPANT_MAX, type RenameChoice } from "@/lib/interviews/model";
import type { Interview, InterviewQuote, TreeNode } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import {
  PARTICIPANT_REQUIRED,
  interviewDraftFrom,
  renamePreview,
  validateInterview,
  type InterviewDraft,
  type InterviewValues,
  type QuoteValues,
  type RenamePreview,
} from "./form";
import { AddQuoteForm, QuoteCard } from "./quote-card";

export interface InterviewPaneProps {
  interview: Interview;
  /** The whole log: a rename also replaces the old name in its tags. */
  interviews: readonly Interview[];
  today: string;
  nodes: readonly TreeNode[];
  /** A rename's `choice` keeps the old name in the context and quotes, or in the tags, as typed. */
  onSave: (i: Interview, values: InterviewValues, fields: string[], choice?: RenameChoice) => void;
  onRemove: (i: Interview) => void;
  onAddQuote: (i: Interview, values: QuoteValues) => void;
  onSaveQuote: (i: Interview, q: InterviewQuote, values: QuoteValues) => void;
  onRemoveQuote: (i: Interview, q: InterviewQuote) => void;
  onSendQuote: (i: Interview, q: InterviewQuote, parentId: string | undefined) => void;
}

export const InterviewPane = forwardRef<HTMLHeadingElement, InterviewPaneProps>(
  function InterviewPane(
    {
      interview: i,
      interviews,
      today,
      nodes,
      onSave,
      onRemove,
      onAddQuote,
      onSaveQuote,
      onRemoveQuote,
      onSendQuote,
    },
    headingRef
  ) {
    const headingId = useId();
    const [contextError, setContextError] = useState<string | null>(null);
    const example = isExampleId(i.id);
    const name = i.participant?.trim() || "an unnamed participant";

    /** The interview with `patch` typed over its details, checked as the add form checks it. */
    const check = (patch: Partial<InterviewDraft>) =>
      validateInterview({ ...interviewDraftFrom(i), ...patch }, today, i);
    const save = (patch: Partial<InterviewDraft>, field: string, choice?: RenameChoice) => {
      const r = check(patch);
      if (r.ok) onSave(i, r.values, [field], choice);
      return r;
    };

    return (
      <section
        aria-labelledby={headingId}
        className="space-y-4 rounded-lg border border-border bg-surface p-3 sm:p-4"
      >
        <h2
          id={headingId}
          ref={headingRef}
          // Focused when an interview is opened, so a phone scrolls to it.
          tabIndex={-1}
          className="text-base font-semibold text-text focus-visible:outline-none"
        >
          Interview with {name}
        </h2>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_12rem]">
          <ParticipantInPlace
            value={i.participant ?? ""}
            validate={(v) => {
              // Asked for whenever this field is edited, even on an older
              // interview saved without one (whose other fields still save).
              if (!v.trim()) return PARTICIPANT_REQUIRED;
              const r = check({ participant: v });
              return r.ok ? null : (r.errors.participant ?? null);
            }}
            preview={(v) => renamePreview(interviews, i, v)}
            onCommit={(v, choice) => save({ participant: v }, "participant", choice)}
          />
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-sm text-text" aria-hidden="true">
              Interviewed on
            </span>
            <DayInput
              label={`Interviewed on, ${name}`}
              value={(i.date ?? "").slice(0, 10)}
              max={today}
              validate={(day) => {
                const r = check({ date: day });
                return r.ok ? null : (r.errors.date ?? Object.values(r.errors)[0] ?? null);
              }}
              onCommit={(day) => save({ date: day }, "date")}
            />
          </div>
        </div>
        <Field label="Context" hint="Optional. Blank removes it." error={contextError ?? undefined}>
          {(props) => (
            <BlurTextarea
              id={props.id}
              rows={2}
              maxLength={Math.max(CONTEXT_MAX, (i.context ?? "").length)}
              value={i.context ?? ""}
              onCommit={(v) => {
                // Never dropped in silence: a refused context says why, and
                // the typed words stay in the field.
                const r = save({ context: v }, "context");
                setContextError(
                  r.ok
                    ? null
                    : (r.errors.context ??
                        `Not saved yet. ${Object.values(r.errors).find(Boolean)}`)
                );
              }}
              placeholder="Their role, how they use the product, what you were exploring"
              className="resize-none"
            />
          )}
        </Field>

        <div className="space-y-2">
          <h3 className="flex items-center gap-1 text-sm font-medium text-text">
            <Quote className="h-4 w-4 text-accent" aria-hidden="true" />
            Quotes ({(i.quotes ?? []).length})
          </h3>
          {(i.quotes ?? []).length > 0 && (
            <ul className="space-y-2" aria-label={`Quotes from ${name}`}>
              {(i.quotes ?? []).map((q, idx) => (
                <QuoteCard
                  key={q.id}
                  quote={q}
                  interviewId={i.id}
                  interviews={interviews}
                  index={idx + 1}
                  nodes={nodes}
                  example={example}
                  onSave={(quote, values) => onSaveQuote(i, quote, values)}
                  onRemove={(quote) => onRemoveQuote(i, quote)}
                  onSend={(quote, parentId) => onSendQuote(i, quote, parentId)}
                />
              ))}
            </ul>
          )}
          {example ? (
            // "Clear example" takes the whole example interview: a quote of
            // the user's added here would go with it.
            <p className="text-xs text-sub">
              Example interviews take no new quotes: add your own interview to keep yours.
            </p>
          ) : (
            // Where focus goes once the last quote is deleted.
            <div data-add-quote="">
              <AddQuoteForm participant={i.participant ?? ""} onAdd={(v) => onAddQuote(i, v)} />
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-border pt-3">
          <Button
            type="button"
            variant="danger-ghost"
            size="sm"
            className="gap-1"
            onClick={() => onRemove(i)}
          >
            <Trash2 aria-hidden="true" />
            Delete interview
          </Button>
        </div>
      </section>
    );
  }
);

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Where a rename's tags are: "this interview", "this interview and 1 other", "2 other interviews". */
function tagsWhere(p: RenamePreview): string {
  if (!p.ownTags) return plural(p.otherInterviews, "other interview");
  if (p.otherInterviews === 0) return "this interview";
  return `this interview and ${plural(p.otherInterviews, "other")}`;
}

/**
 * Who it was with, saved on Enter or when focus leaves the field (and its
 * boxes). A blank or too-long name is refused with its reason, and the
 * saved one stays. While a new name is typed, a box (ticked) offers to
 * replace the old one in this interview's context and quotes, when it
 * appears there, with how many times; and another (ticked) to rename the
 * tags that hold it, in any interview, naming each tag and what it will
 * read, so an ordinary word that is also the name ("summer sale") is seen
 * before it changes. Unticked, the text or the tags stay as typed. The
 * page offers Undo after a rename that changed either. Pressing a box
 * keeps focus in the field, so it can be unticked before the name is
 * saved; Escape puts back the name and the boxes.
 */
function ParticipantInPlace({
  value,
  validate,
  preview,
  onCommit,
}: {
  value: string;
  validate: (v: string) => string | null;
  /** What a rename to `v` would change. */
  preview: (v: string) => RenamePreview;
  onCommit: (v: string, choice: RenameChoice) => void;
}) {
  const [draft, setDraft] = useTypedDraft(value);
  const [error, setError] = useState<string | null>(null);
  const [replaceText, setReplaceText] = useState(true);
  const [renameTags, setRenameTags] = useState(true);
  const reset = () => {
    setError(null);
    setReplaceText(true);
    setRenameTags(true);
  };
  // Once the box reads as the saved name there is no rename to choose for. A
  // name still being typed keeps its choices when another device renames.
  useEffect(() => {
    if (draft !== value) return;
    setError(null);
    setReplaceText(true);
    setRenameTags(true);
  }, [draft, value]);
  const found = draft.trim() && draft !== value ? preview(draft) : null;
  const commit = () => {
    if (draft === value) {
      setError(null);
      return;
    }
    const why = validate(draft);
    setError(why);
    if (!why) onCommit(draft, { text: replaceText, tags: renameTags });
  };
  /** A box under the name. A press on it or its words leaves focus in the name. */
  const box = (checked: boolean, set: (on: boolean) => void, words: string) => (
    // The name isn't saved before the box changes; the checkbox inside is the control.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <label
      className="flex min-h-11 items-center gap-2 text-sm text-text"
      onMouseDown={(e) => e.preventDefault()}
    >
      <input
        type="checkbox"
        className="h-4 w-4 shrink-0 accent-[var(--accent)]"
        checked={checked}
        onChange={(e) => set(e.target.checked)}
      />
      <span className="min-w-0 break-words">{words}</span>
    </label>
  );
  return (
    // Blur only saves what was typed; the input and the boxes inside are the controls.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <fieldset
      className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0"
      onBlur={(e) => {
        // Moving to a box beside it doesn't save yet.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commit();
      }}
    >
      <Field label="Participant" error={error ?? undefined} required>
        {(props) => (
          <Input
            {...props}
            maxLength={Math.max(PARTICIPANT_MAX, value.length)}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (error) setError(validate(e.target.value));
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setDraft(value);
                reset();
              }
            }}
          />
        )}
      </Field>
      {found &&
        found.text > 0 &&
        box(
          replaceText,
          setReplaceText,
          `Also replace “${value.trim()}” in this interview’s notes and quotes (${found.text})`
        )}
      {found &&
        found.tags.length > 0 &&
        box(
          renameTags,
          setRenameTags,
          `Also rename tags in ${tagsWhere(found)}: ${found.tags
            .map((t) => `“${t.from}” to “${t.to}”`)
            .join(", ")}`
        )}
    </fieldset>
  );
}
