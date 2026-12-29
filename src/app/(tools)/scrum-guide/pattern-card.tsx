"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { ExternalLink, Trash2 } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { getToolById } from "@/lib/constants/tools";
import { LANGUAGE_ART, STATUS_ART } from "@/lib/ink/drawings/options/scrum-guide";
import { unpainted } from "@/lib/ink/unpainted";
import type { ScrumPatternCard } from "@/lib/scrum-patterns/catalog";
import type { ScrumPatternEntry, ScrumPatternLanguage } from "@/lib/scrum-patterns/ids";
import {
  PATTERN_NOTE_MAX,
  PATTERN_SEND_ROUTE,
  PATTERN_STATUS_LABEL,
  languageLabel,
  patternDay,
  validatePatternNote,
} from "@/lib/scrum-patterns/model";
import {
  SCRUM_PATTERN_LOG_ID,
  SCRUM_PATTERN_STATUSES,
  type HandoffLink,
  type ScrumPatternMark,
  type ScrumPatternStatus,
} from "@/lib/stores/workspace-types";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { isExampleId } from "@/lib/utils/example-id";

/** The tool the sends name in their sourceRef (the back-link "From Scrum patterns"). */
const SCRUM_GUIDE_TOOL = "scrum-guide";

/** Beside an example mark's Send to. */
export const EXAMPLE_PATTERN_NOT_SENT = "Example patterns can't be sent.";
/** The Send to menu's item for the retro route. */
export const TRY_AT_RETRO_LABEL = "Try it at the next retro";

const LINK =
  "rounded-sm text-accent underline underline-offset-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

/** What the pattern is about, by its language: its picture, and the paint of the card's rule. */
const LANGUAGE_LOOK: Record<ScrumPatternLanguage, { art: InkDrawing; rule: string }> = {
  "Product Organization Pattern Language": {
    art: LANGUAGE_ART.po,
    rule: "border-[var(--pigment-accent3)]",
  },
  "Value Stream Pattern Language": {
    art: LANGUAGE_ART.vs,
    rule: "border-[var(--pigment-info)]",
  },
};

/** The three marks as pen lines, for the buttons that aren't pressed. */
const STATUS_LINES: Record<ScrumPatternStatus, InkDrawing> = {
  using: unpainted(STATUS_ART.using),
  trying: unpainted(STATUS_ART.trying),
  "not-now": unpainted(STATUS_ART["not-now"]),
};

export interface PatternCardProps {
  entry: ScrumPatternEntry;
  card: ScrumPatternCard;
  mark: ScrumPatternMark | undefined;
  onStatus: (status: ScrumPatternStatus) => void;
  /** Save the note; returns why it couldn't, or null. */
  onSaveNote: (note: string) => string | null;
  onLookBack: () => void;
  onRemove: () => void;
  onLinksChange: (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => void;
  getLinks: () => readonly HandoffLink[] | undefined;
}

/** The card's id in the page, for links and focus. */
export const patternCardId = (patternId: string) => `sp-card-${patternId}`;

/**
 * One Scrum pattern: its name and language, our summary, "When it helps",
 * "Try it with", the link to read it in full, and the team's mark: Using,
 * Trying or Not now, a note, Look back (while trying), Remove mark and
 * "Try it at the next retro" (Send to).
 */
export function PatternCard({
  entry,
  card,
  mark,
  onStatus,
  onSaveNote,
  onLookBack,
  onRemove,
  onLinksChange,
  getLinks,
}: PatternCardProps) {
  const noteId = useId();
  const name = entry.name;
  const example = mark ? isExampleId(mark.id) : false;
  const [note, setNote] = useState(mark?.note ?? "");
  const [noteError, setNoteError] = useState<string | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  // A note changed elsewhere (Amr, another tab) shows here when it isn't being
  // typed: words not saved yet stay in the box, also when a status button
  // takes an example's note away.
  const stored = mark?.note ?? "";
  const [lastStored, setLastStored] = useState(stored);
  if (stored !== lastStored) {
    setLastStored(stored);
    // Trimmed, as a note is saved: words with a space at the end count as saved.
    if ([lastStored, stored].some((text) => text.trim() === note.trim())) setNote(stored);
  }
  useEffect(() => setNoteError(null), [mark?.id]);
  const tools = card.tools.flatMap((id) => {
    const tool = getToolById(id);
    return tool ? [tool] : [];
  });

  return (
    <article
      id={patternCardId(entry.id)}
      aria-labelledby={`${patternCardId(entry.id)}-name`}
      className="ink-box min-w-0 scroll-mt-10 space-y-2.5 p-3"
    >
      <div
        className={cn(
          "flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b-2 pb-1.5 [.hc_&]:border-text",
          LANGUAGE_LOOK[entry.language].rule
        )}
      >
        <h4
          id={`${patternCardId(entry.id)}-name`}
          tabIndex={-1}
          className="min-w-0 rounded-sm text-sm font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {name}
        </h4>
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-sub">
          <InkArt drawing={LANGUAGE_LOOK[entry.language].art} still className="h-7 w-7" />
          {languageLabel(entry.language)}
        </span>
      </div>
      <p className="text-sm leading-relaxed text-text">{card.summary}</p>
      <div className="min-w-0">
        <p className="text-xs font-medium text-text">When it helps</p>
        <ul className="mt-0.5 list-disc space-y-0.5 pl-5 text-xs text-sub">
          {card.symptoms.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </div>
      {tools.length > 0 && (
        <p className="text-xs text-sub">
          <span className="font-medium text-text">Try it with:</span>{" "}
          {tools.map((tool, i) => (
            <span key={tool.id}>
              {i > 0 && ", "}
              <Link href={tool.path} className={LINK}>
                {tool.name}
              </Link>
            </span>
          ))}
        </p>
      )}
      <a
        href={entry.url}
        target="_blank"
        rel="noopener noreferrer"
        className={cn("inline-flex min-h-11 items-center gap-1 text-xs pointer-fine:min-h-0", LINK)}
      >
        Read the pattern
        <span className="sr-only">: {name}, on the Scrum Patterns site (opens in a new tab)</span>
        <ExternalLink className="h-3 w-3" aria-hidden="true" />
      </a>

      <div role="group" aria-label={`Status of ${name}`} className="flex min-w-0 flex-wrap gap-1.5">
        {SCRUM_PATTERN_STATUSES.map((status) => {
          const on = mark?.status === status;
          return (
            <Button
              key={status}
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={on}
              aria-label={`Mark ${name} as ${PATTERN_STATUS_LABEL[status].toLowerCase()}`}
              data-status-button=""
              onClick={() => onStatus(status)}
              className={cn(
                "gap-1.5 [&_svg]:size-6",
                on && "border-accent bg-accent/10 font-semibold text-text"
              )}
            >
              <InkArt drawing={on ? STATUS_ART[status] : STATUS_LINES[status]} still />
              {PATTERN_STATUS_LABEL[status]}
            </Button>
          );
        })}
      </div>

      {mark && (
        <div className="min-w-0 space-y-2 border-t border-border pt-2">
          <p className="text-xs text-sub">
            {PATTERN_STATUS_LABEL[mark.status]} since {patternDay(mark.since)}
            {mark.reviewedAt ? `, looked back on ${patternDay(mark.reviewedAt)}` : ""}
            {example ? " (an example)" : ""}.
          </p>
          {mark.status === "trying" && (
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={`Look back at ${name}`}
                onClick={onLookBack}
              >
                Look back
              </Button>
              <span className="min-w-0 text-xs text-sub">
                Keep it with Using, or set it aside with Not now.
              </span>
            </div>
          )}
          <form
            className="min-w-0 space-y-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              setNoteError(onSaveNote(note));
              // "Save note" greys out once saved and drops the keyboard's place. Not
              // after a tap: focus in the box would open the phone's keyboard.
              const { submitter } = e.nativeEvent as SubmitEvent;
              if (submitter?.matches(":focus-visible")) noteRef.current?.focus();
            }}
          >
            <Label htmlFor={noteId} className="text-xs">
              Note on {name}
            </Label>
            <Textarea
              id={noteId}
              ref={noteRef}
              value={note}
              rows={2}
              placeholder="e.g. what we changed and when"
              aria-invalid={noteError ? true : undefined}
              aria-describedby={noteError ? `${noteId}-error` : undefined}
              onChange={(e) => {
                setNote(e.target.value);
                if (noteError) setNoteError(validatePatternNote(e.target.value));
              }}
            />
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Button
                type="submit"
                size="sm"
                variant="outline"
                aria-label={`Save note: ${name}`}
                disabled={note.trim() === stored.trim()}
              >
                Save note
              </Button>
              <span className="text-xs text-sub">
                {note.trim().length} of {PATTERN_NOTE_MAX}
              </span>
            </div>
            {noteError && (
              <p id={`${noteId}-error`} role="alert" className="text-xs text-danger">
                {noteError}
              </p>
            )}
          </form>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <SendToMenu
              routes={[PATTERN_SEND_ROUTE]}
              itemLabels={{ [PATTERN_SEND_ROUTE]: TRY_AT_RETRO_LABEL }}
              item={{
                title: `Try ${name} for two sprints`,
                description: card.summary,
                sourceRef: { tool: SCRUM_GUIDE_TOOL, id: entry.id, doc: SCRUM_PATTERN_LOG_ID },
              }}
              sentTo={mark.sentTo}
              getLinks={getLinks}
              onLinksChange={onLinksChange}
              disabledReason={example ? EXAMPLE_PATTERN_NOT_SENT : null}
            />
            <Button
              type="button"
              size="sm"
              variant="danger-ghost"
              className="gap-1"
              aria-label={`Remove mark: ${name}`}
              onClick={onRemove}
            >
              <Trash2 aria-hidden="true" />
              Remove mark
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}
