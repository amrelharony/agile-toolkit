"use client";

/**
 * One quote in an interview: what was said and its tags, edited in place
 * (Edit), deleted with Undo, and raised as an opportunity on the
 * Opportunity Tree under an outcome or opportunity the user picks (the
 * top of the tree when there is none). The opportunity gets the quote's
 * redacted text with the participant's name, in full or by first name,
 * read as "the participant"; a surname alone or anyone else's name stays
 * as typed (lib/interviews' quoteOpportunitySource). Once it is on the
 * tree the quote links to it.
 */

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import Link from "@/components/motion/transition-link";
import { GitBranchPlus, Pencil, Plus, Trash2, Workflow } from "lucide-react";
import { Balloon } from "@/components/ink/balloon";
import { ItemForm, useItemForm, type ItemFormState } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getHandoffRoute, liveLink } from "@/lib/handoffs/registry";
import { QUOTE_TEXT_MAX } from "@/lib/interviews/model";
import type { Interview, InterviewQuote, TreeNode } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { isExampleId } from "@/lib/utils/example-id";
import {
  emptyQuoteDraft,
  followStoredQuote,
  quoteDraftFrom,
  quoteEditorBase,
  validateQuote,
  type QuoteDraft,
  type QuoteEditorBase,
  type QuoteField,
  type QuoteValues,
} from "./form";
import { LuggageTag, SpeakerBadge } from "./marks";
import { parentGroups } from "./view";

/** Matches <Input>: 44 px / 16 px on touch, 36 px / 14 px for a mouse at md+. */
const SELECT_CLASS =
  "flex h-11 pointer-fine:md:h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-base pointer-fine:md:text-sm text-text shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

const short = (text: string, max = 60) => {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

/** The text and tags of a quote, for the add form and the editor. Enter saves; Shift+Enter is a new line. */
function QuoteFields({
  form,
  textLabel,
}: {
  form: ItemFormState<QuoteDraft, QuoteField>;
  textLabel: string;
}) {
  const { draft, update, errors, submit } = form;
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_14rem]">
      <Field label={textLabel} error={errors.text} required hint="Shift+Enter for a new line.">
        {(props) => (
          <Textarea
            {...props}
            rows={2}
            maxLength={Math.max(QUOTE_TEXT_MAX, draft.text.length)}
            value={draft.text}
            onChange={(e) => update({ text: e.target.value })}
            onKeyDown={onKey}
            placeholder="“I export it to a spreadsheet every Friday…”"
            className="resize-none"
          />
        )}
      </Field>
      <Field label="Tags" hint="Optional, comma-separated: the themes it shows.">
        {(props) => (
          <Input
            {...props}
            value={draft.tags}
            onChange={(e) => update({ tags: e.target.value })}
            placeholder="reporting, pricing"
          />
        )}
      </Field>
    </div>
  );
}

export function AddQuoteForm({
  participant,
  onAdd,
}: {
  participant: string;
  onAdd: (values: QuoteValues) => void;
}) {
  const form = useItemForm<QuoteDraft, QuoteValues, QuoteField>({
    initial: emptyQuoteDraft,
    validate: (d) => validateQuote(d),
    onSave: (values) => onAdd(values),
  });
  return (
    <ItemForm
      form={form}
      submitLabel="Add quote"
      submitIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
      className="rounded-md border border-dashed border-border p-3"
    >
      <QuoteFields form={form} textLabel={`New quote from ${participant || "this interview"}`} />
    </ItemForm>
  );
}

export interface QuoteCardProps {
  quote: InterviewQuote;
  /** Its interview's id, and the whole log: an open editor follows a rename made meanwhile. */
  interviewId: string;
  interviews: readonly Interview[];
  /** 1-based, for names: "Quote 2". */
  index: number;
  /** The tree's nodes, read live: where it can go and whether its opportunity is still there. */
  nodes: readonly TreeNode[];
  /** An example interview's quotes stay out of the tree. */
  example: boolean;
  onSave: (q: InterviewQuote, values: QuoteValues) => void;
  onRemove: (q: InterviewQuote) => void;
  onSend: (q: InterviewQuote, parentId: string | undefined) => void;
}

export function QuoteCard({
  quote: q,
  interviewId,
  interviews,
  index,
  nodes,
  example,
  onSave,
  onRemove,
  onSend,
}: QuoteCardProps) {
  const [mode, setMode] = useState<"view" | "edit" | "send">("view");
  const name = `quote ${index}`;
  const editRef = useRef<HTMLButtonElement>(null);
  const sendRef = useRef<HTMLButtonElement>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);
  const returnTo = useRef<"edit" | "send" | "sent" | null>(null);
  const live = liveLink(q.sentTo, "opportunity");
  const blocked = example || isExampleId(q.id);

  useEffect(() => {
    if (mode !== "view" || !returnTo.current) return;
    const to = returnTo.current;
    returnTo.current = null;
    // Once sent, the form gives way to the link to its opportunity.
    if (to === "sent") (linkRef.current ?? sendRef.current)?.focus();
    else (to === "edit" ? editRef : sendRef).current?.focus();
  }, [mode]);

  const back = (to: "edit" | "send" | "sent") => {
    returnTo.current = to;
    setMode("view");
  };

  const tags = q.tags ?? [];
  // Beside the badge when there are no tags to stand there.
  const place = tags.length > 0 ? "col-span-2 col-start-2" : "col-start-2 row-start-2";

  if (mode === "edit") {
    return (
      <QuoteEditor
        quote={q}
        interviewId={interviewId}
        interviews={interviews}
        label={`Quote ${index}`}
        onSave={(values) => {
          onSave(q, values);
          back("edit");
        }}
        onCancel={() => back("edit")}
      />
    );
  }

  return (
    // The quote over its speaker: under it their badge, the tags, and what can be done.
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2">
      <Balloon className="col-span-3">
        <blockquote className="whitespace-pre-line break-words text-sm text-text">
          {q.text?.trim() ? `“${q.text.trim()}”` : <span className="text-sub">(no text)</span>}
        </blockquote>
      </Balloon>
      <SpeakerBadge name={interviews.find((i) => i.id === interviewId)?.participant} />
      <div className="col-start-3 row-start-2 flex shrink-0 items-center">
        <IconButton
          ref={editRef}
          label={`Edit ${name}`}
          icon={<Pencil className="h-4 w-4" />}
          className="text-sub hover:text-text"
          onClick={() => setMode("edit")}
        />
        <IconButton
          label={`Delete ${name}`}
          icon={<Trash2 className="h-4 w-4" />}
          className="text-sub hover:text-danger"
          data-quote-delete={q.id}
          onClick={() => onRemove(q)}
        />
      </div>
      {tags.length > 0 && (
        <ul
          className="col-start-2 row-start-2 flex flex-wrap gap-x-2 gap-y-3 pt-1.5"
          aria-label={`Tags of ${name}`}
        >
          {tags.map((t) => (
            <LuggageTag key={t}>{t}</LuggageTag>
          ))}
        </ul>
      )}

      {live ? (
        <div className={cn("flex flex-wrap items-center gap-x-2", place)}>
          <span className="ink-stamp text-success" aria-hidden="true">
            On the tree
          </span>
          <Link
            ref={linkRef}
            href={getHandoffRoute("opportunity").targetHref(live.targetId)}
            className="inline-flex items-center gap-1 text-xs text-success underline-offset-2 hover:underline"
          >
            <Workflow className="h-3.5 w-3.5" aria-hidden="true" />
            On the Opportunity Tree · Open
          </Link>
        </div>
      ) : mode === "send" ? (
        <div className="col-span-3">
          <SendForm
            nodes={nodes}
            name={name}
            onSend={(parentId) => {
              onSend(q, parentId);
              back("sent");
            }}
            onCancel={() => back("send")}
          />
        </div>
      ) : (
        <div className={cn("flex flex-wrap items-center gap-2", place)}>
          <Button
            ref={sendRef}
            type="button"
            size="sm"
            variant="outline"
            className="gap-1"
            disabled={blocked || !q.text?.trim()}
            // The visible words first, so speech input can say them.
            aria-label={`Raise as an opportunity: ${name}`}
            onClick={() => setMode("send")}
          >
            <GitBranchPlus className="h-4 w-4" aria-hidden="true" />
            Raise as an opportunity
          </Button>
          {blocked && (
            <span className="text-xs text-sub">Example quotes stay off the Opportunity Tree.</span>
          )}
        </div>
      )}
    </li>
  );
}

/** "Put it under": an outcome or opportunity on the tree, or its top. */
function SendForm({
  nodes,
  name,
  onSend,
  onCancel,
}: {
  nodes: readonly TreeNode[];
  name: string;
  onSend: (parentId: string | undefined) => void;
  onCancel: () => void;
}) {
  const [parentId, setParentId] = useState("");
  const groups = parentGroups(nodes);
  const outcomes = groups.some((g) => g.outcomeId !== null);
  const selectId = useId();
  const ref = useRef<HTMLSelectElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    // Escape is a convenience on top of the visible Cancel button, as in ItemForm.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <form
      className="flex flex-wrap items-end gap-2 rounded-md border border-border p-2"
      aria-label={`Raise ${name} as an opportunity`}
      onSubmit={(e) => {
        e.preventDefault();
        onSend(parentId || undefined);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onCancel();
        }
      }}
    >
      <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1.5">
        <label htmlFor={selectId} className="text-sm text-text">
          Put it under
        </label>
        <select
          id={selectId}
          ref={ref}
          className={SELECT_CLASS}
          value={parentId}
          onChange={(e) => setParentId(e.target.value)}
        >
          {/* Named for what it does: on a tree with outcomes, it sits under none of them. */}
          <option value="">
            {outcomes ? "The top of the tree, under no outcome" : "The top of the tree"}
          </option>
          {groups.map((g) => (
            // By id: two outcomes can read the same ("Untitled outcome").
            <optgroup key={g.outcomeId ?? "no-outcome"} label={g.label}>
              {g.options.map((o) => (
                <option key={o.id} value={o.id}>
                  {short(o.label)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      <Button type="submit" size="sm" className="gap-1">
        <GitBranchPlus className="h-4 w-4" aria-hidden="true" />
        Add to the tree
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
      {/* As quoteOpportunitySource does it (withoutName): no more, so no one trusts it with more. */}
      <p className="w-full text-xs text-sub">
        The opportunity gets the quote&rsquo;s words with emails and phone numbers taken out, and
        the name in the Participant field, in full or by first name, read as &ldquo;the
        participant&rdquo;. A surname alone or anyone else&rsquo;s name stays as typed.
      </p>
    </form>
  );
}

/**
 * A quote edited in place. The stored quote can change while it is open:
 * the participant renamed (on the page, by Undo or by an agent), or
 * another participant's name renamed in its tags. A field not typed in
 * follows it; a typed field keeps what was typed, with the rename carried
 * into it where the rename reached the stored quote, and says so
 * (followStoredQuote), so Save never writes the old name back.
 */
function QuoteEditor({
  quote,
  interviewId,
  interviews,
  label,
  onSave,
  onCancel,
}: {
  quote: InterviewQuote;
  interviewId: string;
  interviews: readonly Interview[];
  label: string;
  onSave: (values: QuoteValues) => void;
  onCancel: () => void;
}) {
  const form = useItemForm<QuoteDraft, QuoteValues, QuoteField>({
    initial: () => quoteDraftFrom(quote),
    validate: (d) => validateQuote(d, quote),
    onSave,
    resetOnSave: false,
  });
  const { formRef, draft, update } = form;
  const [opened] = useState(() => quoteEditorBase(quote, interviews));
  const base = useRef<QuoteEditorBase>(opened);
  const [renamed, setRenamed] = useState(false);
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>("textarea")?.focus();
  }, [formRef]);
  // Before the browser handles another event: a tap on Save quote moves
  // focus off the Participant field (which saves the rename) and clicks in
  // one go, and in a plain effect the draft followed only after the click.
  // A layout effect's update is rendered at once, so the click submits the
  // followed draft. (Only an open editor renders this: never on the server.)
  useLayoutEffect(() => {
    const was = base.current;
    const now = quoteEditorBase(quote, interviews);
    const next = followStoredQuote(draft, was, now, interviews, interviewId, quote.id);
    if (!next) return;
    base.current = now;
    if (next.draft.text !== draft.text || next.draft.tags !== draft.tags) update(next.draft);
    if (next.renamed) setRenamed(true);
  }, [quote, interviews, interviewId, draft, update]);
  return (
    <li className="rounded-md border border-accent/40 bg-card p-3">
      <ItemForm form={form} submitLabel="Save quote" onCancel={onCancel}>
        <QuoteFields form={form} textLabel={label} />
        {renamed && (
          <p className="text-xs text-sub" role="status">
            A participant was renamed while you edited: what you typed now has the new name in place
            of the old one.
          </p>
        )}
      </ItemForm>
    </li>
  );
}
