"use client";

/**
 * Editor card for one post-mortem: title, incident date and description (edited
 * in place), status select + delete, summary, contributing factors, incident
 * timeline, and action items. All mutations bubble up through the
 * parent-supplied callbacks (the parent owns the synced store).
 *
 * Each contributing factor can be analysed in Root Cause (`onAnalyze`): once
 * it has been, the factor links to its analysis instead, and focus moves to
 * that link (the button it replaces is gone). On a phone the button or link
 * sits under the factor's text, so a row never scrolls sideways. Analyses
 * linked to this post-mortem from Root Cause are listed under the factors.
 */

import { useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import Link from "@/components/motion/transition-link";
import { BlurTextarea } from "@/components/shared/blur-fields";
import { DayInput } from "@/components/shared/day-input";
import { EditableName } from "@/components/shared/editable-name";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Trash2, ScrollText, ListChecks, Search, X } from "lucide-react";
import type { ActionItem, PMStatus, PostMortem } from "../types";
import { STATUS_BADGE } from "../constants";
import { eventTimeError, incidentDayError, isOverdue, sortByEventTime } from "../helpers";
import { useRequiredBoxes } from "@/hooks/use-required-boxes";
import { useStoredBox } from "@/hooks/use-stored-box";
import { publishGaps, publishGapsNote } from "@/lib/post-mortem/readiness";
import { savedDay } from "@/lib/utils/formatters";
import { unreadableInputs, unreadableMessage } from "@/lib/utils/form";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { ActionItemRow } from "./action-item-row";
import { FactorFish, StatusTrail, TimelineStop } from "./report-art";

/** An analysis in Root Cause, as the post-mortem links to it. */
export interface LinkedAnalysis {
  id: string;
  title: string;
  /** Where it stands: "Root cause named", … */
  stage: string;
  href: string;
}

/** One line to add (a factor, an action), with Enter or the button; a blank one says what to write. */
function AddLine({
  inputRef,
  label,
  placeholder,
  button,
  blank,
  onAdd,
}: {
  inputRef: RefObject<HTMLInputElement>;
  label: string;
  placeholder: string;
  button: string;
  /** What to say when it's added empty. */
  blank: string;
  onAdd: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const errorId = useId();
  const needs = useRequiredBoxes(boxRef, { text }, { text: blank });
  const add = () => {
    if (!needs.filled()) return;
    onAdd(text);
    setText("");
  };
  return (
    <div ref={boxRef}>
      <div className="flex flex-col sm:flex-row gap-2">
        <Input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") add();
          }}
          placeholder={placeholder}
          className="bg-surface border-border flex-1"
          aria-label={label}
          aria-invalid={needs.missing.text ? true : undefined}
          aria-describedby={needs.missing.text ? errorId : undefined}
        />
        <Button
          onClick={add}
          variant="outline"
          className="border-border text-sub hover:text-accent hover:border-accent/40"
        >
          <Plus className="w-4 h-4 mr-1" aria-hidden="true" /> {button}
        </Button>
      </div>
      {needs.missing.text && (
        <p id={errorId} className="mt-1 text-xs text-danger">
          {needs.missing.text}
        </p>
      )}
    </div>
  );
}

export function PostMortemEditor({
  pm,
  today,
  onUpdate,
  onSetStatus,
  onRemove,
  onAddFactor,
  onRemoveFactor,
  onAddTimelineEntry,
  onRemoveTimelineEntry,
  onAddAction,
  onUpdateAction,
  onRemoveAction,
  analysisOf,
  onAnalyze,
  analyses = [],
}: {
  pm: PostMortem;
  /** Today, "YYYY-MM-DD": the latest day an incident can have. */
  today: string;
  onUpdate: (patch: Partial<PostMortem>) => void;
  onSetStatus: (s: PMStatus) => void;
  onRemove: () => void;
  onAddFactor: (text: string) => void;
  onRemoveFactor: (idx: number) => void;
  /** `eventTime` is a `datetime-local` value; undefined means now. */
  onAddTimelineEntry: (author: string, text: string, eventTime?: string) => void;
  onRemoveTimelineEntry: (id: string) => void;
  onAddAction: (text: string) => void;
  onUpdateAction: (id: string, patch: Partial<ActionItem>) => void;
  onRemoveAction: (id: string) => void;
  /** The Root Cause analysis already made from this factor, if any. */
  analysisOf?: (factor: string) => LinkedAnalysis | undefined;
  /** Open this factor in Root Cause. */
  onAnalyze?: (factor: string) => void;
  /** Analyses linked to this post-mortem. */
  analyses?: readonly LinkedAnalysis[];
}) {
  // A summary written elsewhere shows here, but not over one being typed.
  const [summaryDraft, setSummaryDraft] = useStoredBox(pm.summary ?? "");
  const summaryId = useId();
  const descriptionId = useId();
  /** Each factor's "Analysis · Open" link, by index, and the one to focus next. */
  const analysisLinks = useRef(new Map<number, HTMLAnchorElement>());
  const focusLinkOf = useRef<number | null>(null);
  // No deps on purpose: the render after "Analyze in Root Cause" shows the link.
  useEffect(() => {
    const at = focusLinkOf.current;
    if (at === null) return;
    focusLinkOf.current = null;
    analysisLinks.current.get(at)?.focus();
  });

  const factorRef = useRef<HTMLInputElement>(null);
  const actionRef = useRef<HTMLInputElement>(null);
  const tlTextRef = useRef<HTMLInputElement>(null);
  const tlTimeRef = useRef<HTMLInputElement>(null);
  const [tlAuthor, setTlAuthor] = useState("");
  const [tlText, setTlText] = useState("");
  // When the event happened (datetime-local). Blank = now.
  const [tlTime, setTlTime] = useState("");
  const tlTimeHintId = useId();
  const [tlTimeError, setTlTimeError] = useState<string | null>(null);
  const tlFormRef = useRef<HTMLDivElement>(null);
  const tlNeeds = useRequiredBoxes(tlFormRef, { text: tlText }, { text: "Say what happened." });
  const tlError = tlNeeds.missing.text ?? tlTimeError;
  const tlErrorId = useId();

  const openCount = pm.actions.filter((a) => a.status !== "done").length;
  // Publishing isn't refused; a published post-mortem says what it still
  // lacks (the same rule the agent's set_status answers with).
  const gaps = pm.status === "published" ? publishGaps(pm) : [];
  const timeline = useMemo(() => sortByEventTime(pm.timeline), [pm.timeline]);

  const submitTimelineEntry = () => {
    if (!tlNeeds.filled()) {
      // One thing at a time: a time refused before would take the focus from the empty box.
      setTlTimeError(null);
      return;
    }
    // A half-typed time reads as blank, and the entry would be stamped with now.
    const [unread] = unreadableInputs(tlFormRef.current);
    setTlTimeError(unread ? unreadableMessage(unread) : null);
    if (unread) {
      unread.focus();
      return;
    }
    const badTime = eventTimeError(tlTime, Date.now());
    if (badTime) {
      setTlTimeError(badTime);
      tlTimeRef.current?.focus();
      return;
    }
    onAddTimelineEntry(tlAuthor, tlText, tlTime || undefined);
    setTlText("");
    setTlTime("");
  };

  return (
    <SectionCard
      // Wrapped, not cut: this heading is the only place the whole title is.
      title={
        // The heading clips what sticks out: room for the focus outline.
        <span className="block p-1">
          <EditableName
            value={pm.title}
            onChange={(title) => onUpdate({ title })}
            ariaLabel="Post-mortem title"
            className="max-w-full whitespace-normal text-lg font-semibold text-text [overflow-wrap:anywhere]"
            inputClassName="w-96"
          />
        </span>
      }
      icon={ScrollText}
      titleSize="lg"
      titleSuffix={
        pm.status === "published" ? (
          <span className="ink-stamp text-success">{pm.status}</span>
        ) : (
          <Badge variant="outline" className={STATUS_BADGE[pm.status]}>
            {pm.status}
          </Badge>
        )
      }
      actions={
        <div className="flex items-center gap-2">
          <Select value={pm.status} onValueChange={(v) => onSetStatus(v as PMStatus)}>
            <SelectTrigger
              className="h-8 w-32 text-xs bg-surface border-border"
              aria-label={`Status for ${pm.title}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="review">In review</SelectItem>
              <SelectItem value="published">Published</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="sm"
            onClick={onRemove}
            data-remove-pm=""
            aria-label={`Delete ${pm.title}`}
            className="h-8 w-8 p-0 text-sub hover:text-danger min-touch-coarse"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <StatusTrail status={pm.status} className="max-w-sm" />
        <div className="text-xs text-sub flex flex-wrap items-start gap-x-3 gap-y-1">
          <div className="flex items-start gap-2">
            {/* The box carries a name of its own; this is the visible label. */}
            <span className="flex h-9 items-center pointer-coarse:h-11" aria-hidden="true">
              Incident date
            </span>
            <DayInput
              label={`Incident date of ${pm.title}`}
              value={savedDay(pm.incidentDate)}
              max={today}
              validate={(day) => incidentDayError(day, today)}
              onCommit={(incidentDate) => onUpdate({ incidentDate })}
              inputClassName="h-8 w-40 bg-surface border-border font-data text-xs"
            />
          </div>
          <span className="flex h-9 items-center">
            {pm.actions.length} {pm.actions.length === 1 ? "action" : "actions"} · {openCount} open
          </span>
        </div>
        {gaps.length > 0 && <p className="text-xs text-warning">{publishGapsNote(gaps)}</p>}
        <div>
          <Label htmlFor={descriptionId} className="text-xs text-sub">
            Description
          </Label>
          <BlurTextarea
            id={descriptionId}
            value={pm.description ?? ""}
            onCommit={(next) => {
              const description = next.trim() || undefined;
              if (description !== pm.description) onUpdate({ description });
            }}
            placeholder="One-line context: severity, blast radius, customer impact"
            rows={2}
            className="bg-surface border-border resize-y text-xs"
          />
        </div>

        <div>
          <Label htmlFor={summaryId} className="text-xs text-sub">
            Summary
          </Label>
          <Textarea
            id={summaryId}
            value={summaryDraft}
            onChange={(e) => setSummaryDraft(e.target.value)}
            onBlur={() => {
              const next = summaryDraft.trim();
              setSummaryDraft(next);
              if (next !== (pm.summary ?? "")) onUpdate({ summary: next || undefined });
            }}
            placeholder="What happened, in plain language. Skip blame."
            rows={4}
            className="bg-surface border-border resize-y text-xs min-h-[100px]"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-2 print:break-after-avoid">
            <span className="text-xs uppercase tracking-wider text-sub flex items-center gap-1">
              <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
              Contributing factors
            </span>
          </div>
          <FactorFish count={pm.contributingFactors.length} className="mb-2" />
          {pm.contributingFactors.length === 0 ? (
            <p className="text-xs text-sub italic mb-2">
              Add at least 2-3 factors. A single &apos;root cause&apos; usually means the real story
              isn&apos;t told yet.
            </p>
          ) : (
            <ul className="space-y-1.5 mb-2">
              {pm.contributingFactors.map((f, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2 p-2 rounded-md border border-border bg-bg text-xs"
                >
                  <span className="font-data text-sub shrink-0">{i + 1}.</span>
                  {/* On a phone the link or button goes under the text: beside it,
                      it squeezed the text to a word a line and pushed the row sideways. */}
                  <div className="min-w-0 flex-1 sm:flex sm:items-start sm:gap-2">
                    <span className="block min-w-0 text-text whitespace-pre-wrap break-words sm:flex-1">
                      {f}
                    </span>
                    {(() => {
                      const linked = analysisOf?.(f);
                      if (linked) {
                        return (
                          <Link
                            ref={(el) => {
                              if (el) analysisLinks.current.set(i, el);
                              else analysisLinks.current.delete(i);
                            }}
                            href={linked.href}
                            className="min-touch-coarse mt-1 inline-flex items-center font-medium text-accent hover:underline sm:mt-0 sm:shrink-0"
                            aria-label={`Open the analysis of factor ${i + 1} in Root Cause`}
                          >
                            Analysis · Open
                          </Link>
                        );
                      }
                      return onAnalyze ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            focusLinkOf.current = i;
                            onAnalyze(f);
                          }}
                          className="mt-1 h-6 gap-1 px-1.5 text-xs text-sub hover:text-accent min-touch-coarse sm:mt-0 sm:shrink-0"
                          aria-label={`Analyze factor ${i + 1} in Root Cause`}
                        >
                          <Search className="w-3 h-3" aria-hidden="true" />
                          Analyze in Root Cause
                        </Button>
                      ) : null;
                    })()}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    data-remove-row=""
                    onClick={(e) =>
                      removeFocusedRow(
                        e.currentTarget,
                        () => onRemoveFactor(i),
                        () => factorRef.current
                      )
                    }
                    className="h-6 w-6 p-0 text-sub hover:text-danger min-touch-coarse"
                    aria-label={`Remove factor ${i + 1}`}
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <AddLine
            inputRef={factorRef}
            label="New contributing factor"
            placeholder="A contributing factor…"
            button="Factor"
            blank="Write the factor first."
            onAdd={onAddFactor}
          />
          {analyses.length > 0 && (
            <div className="mt-3 space-y-1">
              <p className="text-xs uppercase tracking-wider text-sub">Root-cause analyses</p>
              <ul className="space-y-1">
                {analyses.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-x-2 text-xs">
                    <Link
                      href={a.href}
                      className="min-touch-coarse inline-flex max-w-full items-center font-medium text-accent [overflow-wrap:anywhere] hover:underline"
                    >
                      {a.title}
                    </Link>
                    <span className="text-sub">{a.stage}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* By its own width: with the menu open, a tablet has no room for the row. */}
        <div className="@container">
          <div className="flex items-center justify-between mb-2 print:break-after-avoid">
            <span className="text-xs uppercase tracking-wider text-sub">
              Timeline ({pm.timeline.length})
            </span>
          </div>
          {pm.timeline.length === 0 && (
            <p className="text-xs text-sub italic mb-2">
              Reconstruct the incident timeline. One line per significant event.
            </p>
          )}
          {timeline.length > 0 && (
            <ul className="mb-2 max-h-72 overflow-y-auto pr-2 pt-1">
              {timeline.map((e, i) => (
                <li key={e.id} className="flex items-start gap-1 text-xs sm:gap-2">
                  <TimelineStop
                    timeline={timeline}
                    index={i}
                    time={new Date(e.ts).toLocaleString()}
                  >
                    <span className="text-accent mr-2">{e.author}:</span>
                    <span className="text-text whitespace-pre-wrap break-words">{e.text}</span>
                  </TimelineStop>
                  <Button
                    variant="ghost"
                    size="sm"
                    data-remove-row=""
                    onClick={(event) =>
                      removeFocusedRow(
                        event.currentTarget,
                        () => onRemoveTimelineEntry(e.id),
                        () => tlTextRef.current
                      )
                    }
                    className="h-6 w-6 p-0 text-sub hover:text-danger min-touch-coarse"
                    aria-label={`Remove timeline entry: ${e.text}`}
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div ref={tlFormRef} className="flex flex-col @xl:flex-row gap-2">
            <Input
              value={tlAuthor}
              onChange={(e) => setTlAuthor(e.target.value)}
              placeholder="Author"
              className="bg-surface border-border @xl:w-32"
              aria-label="Timeline entry author"
            />
            <Input
              ref={tlTimeRef}
              type="datetime-local"
              value={tlTime}
              onChange={(e) => {
                setTlTime(e.target.value);
                setTlTimeError(null);
              }}
              // Emptying a half-typed time changes nothing the page can read, so it's checked on leaving.
              onBlur={(e) => {
                const { validity, value } = e.currentTarget;
                if (!validity?.badInput && !value) setTlTimeError(null);
              }}
              className="bg-surface border-border font-data @xl:w-52"
              aria-label="Event time"
              aria-invalid={tlTimeError ? true : undefined}
              aria-describedby={tlTimeError ? `${tlErrorId} ${tlTimeHintId}` : tlTimeHintId}
            />
            <Input
              ref={tlTextRef}
              value={tlText}
              onChange={(e) => setTlText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") submitTimelineEntry();
              }}
              placeholder="What happened…"
              className="bg-surface border-border flex-1"
              aria-label="Timeline entry text"
              aria-invalid={tlNeeds.missing.text ? true : undefined}
              aria-describedby={tlNeeds.missing.text ? tlErrorId : undefined}
            />
            <Button
              onClick={submitTimelineEntry}
              variant="outline"
              className="border-border text-sub hover:text-accent hover:border-accent/40"
            >
              <Plus className="w-4 h-4 mr-1" aria-hidden="true" /> Entry
            </Button>
          </div>
          {tlError && (
            <p id={tlErrorId} role="alert" className="mt-1 text-xs text-danger">
              {tlError}
            </p>
          )}
          <p id={tlTimeHintId} className="text-xs text-sub mt-1">
            Event time is when it happened. Leave it blank to use the current time. The timeline
            sorts by event time.
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2 print:break-after-avoid">
            <span className="text-xs uppercase tracking-wider text-sub">
              Action items ({pm.actions.length})
            </span>
          </div>
          {pm.actions.length > 0 && (
            <ul className="space-y-2 mb-2">
              {pm.actions.map((a) => (
                <ActionItemRow
                  key={a.id}
                  action={a}
                  overdue={isOverdue(a)}
                  onUpdate={(patch) => onUpdateAction(a.id, patch)}
                  onRemove={(button) =>
                    removeFocusedRow(
                      button,
                      () => onRemoveAction(a.id),
                      () => actionRef.current
                    )
                  }
                />
              ))}
            </ul>
          )}
          <AddLine
            inputRef={actionRef}
            label="New action item"
            placeholder="A follow-up action…"
            button="Action"
            blank="Write the action first."
            onAdd={onAddAction}
          />
        </div>
      </div>
    </SectionCard>
  );
}
