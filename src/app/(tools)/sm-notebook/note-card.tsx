"use client";

/**
 * One note: its day, event, title and text, its tags (a tag filters the
 * list) and the tool it is about, with Send to… (an impediment or a retro
 * action), Edit and Delete. Editing opens the note's form in place; Cancel
 * or Escape closes it and puts focus back on Edit.
 *
 * While presenting, a note shows only its day, event and tags, behind
 * "Show the note" (Team Assessments' pattern for a coach's own views); "Hide
 * the note" puts it back, and every note is hidden again the next time. An
 * edit open when presenting starts stays open, out of sight. An open edit is
 * kept by the page too, so it is still open, as typed, when the card comes
 * back after a look at the other tab, another week or a search.
 */

import { useEffect, useId, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { Eye, EyeOff, Pencil, Trash2 } from "lucide-react";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { usePresentation } from "@/components/presentation/presentation-mode";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import type { HandoffLink } from "@/lib/handoffs/types";
import {
  NOTE_ROUTES,
  eventLabel,
  formatShortDay,
  isDay,
  noteHandoffSource,
  noteName,
} from "@/lib/notebook/model";
import { linkedToolOf } from "@/lib/notebook/tools";
import type { NotebookEntry } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { noteDraftFrom, type NoteDraft, type NoteValues } from "./form";
import { NoteForm } from "./note-form";

/** In place of the new-note form while presenting. */
export const FORM_HIDDEN_WHILE_PRESENTING =
  "Hidden while you present. Notes show only their day, event and tags until you show one.";
/** In place of the week's Ask Amr, and Amr's read, while presenting. */
export const READ_HIDDEN_WHILE_PRESENTING = "Amr's read of the week is hidden while you present.";

export interface NoteCardProps {
  note: NotebookEntry;
  today: string;
  knownTags: readonly string[];
  /** Example notes are never sent on. */
  canSend: boolean;
  /** Tags the list is filtered by: theirs show pressed. */
  activeTags?: readonly string[];
  onToggleTag?: (tag: string) => void;
  onSave: (note: NotebookEntry, values: NoteValues) => void;
  onRemove: (note: NotebookEntry) => void;
  onLinksChange: (
    note: NotebookEntry,
    update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
  ) => void;
  getLinks: (note: NotebookEntry) => readonly HandoffLink[] | undefined;
  /** The note's open edit as last typed, or undefined when none is open. */
  getDraft: (note: NotebookEntry) => NoteDraft | undefined;
  /** The open edit as typed; null once it is saved or cancelled. */
  onDraft: (note: NotebookEntry, draft: NoteDraft | null) => void;
}

export function NoteCard({
  note,
  today,
  knownTags,
  canSend,
  activeTags = [],
  onToggleTag,
  onSave,
  onRemove,
  onLinksChange,
  getLinks,
  getDraft,
  onDraft,
}: NoteCardProps) {
  const headingId = useId();
  const [editing, setEditing] = useState(() => getDraft(note) !== undefined);
  const editRef = useRef<HTMLButtonElement>(null);
  const formWrap = useRef<HTMLDivElement>(null);
  const toForm = useRef(false);
  const backToEdit = useRef(false);
  const name = noteName(note);
  const title = note.title?.trim();
  // A day an agent stored that the calendar doesn't have shows as written, to fix in Edit.
  const day = isDay(note.date) ? formatShortDay(note.date) : `${note.date} (not a calendar day)`;
  const when = [day, eventLabel(note.event)].filter(Boolean).join(" · ");
  const tool = linkedToolOf(note);

  // While presenting, the note waits behind "Show the note"; it is hidden again after.
  const presenting = usePresentation((s) => s.presenting);
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (!presenting) setRevealed(false);
  }, [presenting]);
  const veiled = presenting && !revealed;
  // Show and Hide trade places: focus goes to the other one (or to an open edit's text).
  const toggleRef = useRef<HTMLButtonElement>(null);
  const toggled = useRef(false);
  useEffect(() => {
    if (!toggled.current) return;
    toggled.current = false;
    (toggleRef.current ?? formWrap.current?.querySelector<HTMLElement>("textarea"))?.focus();
  }, [revealed]);
  const reveal = (on: boolean) => {
    toggled.current = true;
    setRevealed(on);
  };

  useEffect(() => {
    if (toForm.current) {
      // Not for an edit that was already open: coming back to a tab leaves focus on the tab.
      toForm.current = false;
      formWrap.current?.querySelector<HTMLElement>("textarea")?.focus();
    } else if (backToEdit.current) {
      backToEdit.current = false;
      editRef.current?.focus();
    }
  }, [editing]);

  const close = () => {
    onDraft(note, null);
    backToEdit.current = true;
    setEditing(false);
  };

  const tags = note.tags.map((tag) => {
    const pressed = activeTags.includes(tag);
    return onToggleTag ? (
      <button
        key={tag}
        type="button"
        aria-pressed={pressed}
        aria-label={`Tag ${tag}: ${pressed ? "stop filtering" : "show notes with it"}`}
        onClick={() => onToggleTag(tag)}
        className={cn(
          // A long unbroken tag wraps rather than pushing the page sideways.
          "min-touch-coarse max-w-full rounded-full border px-2 py-0.5 text-left text-xs transition-colors [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          pressed
            ? "border-accent/60 bg-accent/10 text-text"
            : "border-border text-sub hover:text-text"
        )}
      >
        {tag}
      </button>
    ) : (
      <span
        key={tag}
        className="max-w-full rounded-full border border-border px-2 py-0.5 text-xs text-sub [overflow-wrap:anywhere]"
      >
        {tag}
      </span>
    );
  });

  // The edit form stays mounted while the note is hidden, so its draft is kept.
  const form = editing && (
    <div
      ref={formWrap}
      hidden={veiled}
      className="rounded-lg border border-accent/40 bg-card p-3"
      role="group"
      aria-label={`Edit note: ${name}`}
    >
      <NoteForm
        initial={() => noteDraftFrom(note)}
        start={getDraft(note)}
        today={today}
        stored={note}
        knownTags={knownTags}
        submitLabel="Save note"
        resetOnSave={false}
        onDraft={(draft) => onDraft(note, draft)}
        onSave={(values) => {
          onSave(note, values);
          close();
        }}
        onCancel={close}
      />
    </div>
  );

  return (
    <>
      {veiled && (
        <article
          aria-labelledby={headingId}
          className="rounded-lg border border-border bg-surface p-3"
          data-note={note.id}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h4
              id={headingId}
              className="min-w-0 flex-1 break-words text-sm font-semibold text-text"
            >
              {when}
            </h4>
            <Button
              ref={toggleRef}
              type="button"
              size="sm"
              variant="outline"
              className="min-touch-coarse shrink-0 gap-1"
              aria-expanded={false}
              aria-describedby={headingId}
              onClick={() => reveal(true)}
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              Show the note
            </Button>
          </div>
          {tags.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">{tags}</div>
          )}
        </article>
      )}
      {form ||
        (!veiled && (
          <article
            aria-labelledby={headingId}
            className="rounded-lg border border-border bg-surface p-3"
            data-note={note.id}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h4 id={headingId} className="break-words text-sm font-semibold text-text">
                  {title ? name : when}
                </h4>
                {title && <p className="text-xs text-sub">{when}</p>}
              </div>
              <div className="flex shrink-0 flex-wrap items-center">
                {presenting && (
                  <Button
                    ref={toggleRef}
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="min-touch-coarse gap-1"
                    aria-expanded
                    aria-describedby={headingId}
                    onClick={() => reveal(false)}
                  >
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                    Hide the note
                  </Button>
                )}
                {canSend && (
                  <SendToMenu
                    routes={NOTE_ROUTES}
                    item={noteHandoffSource(note)}
                    sentTo={note.sentTo}
                    getLinks={() => getLinks(note)}
                    onLinksChange={(update) => onLinksChange(note, update)}
                    itemLabels={{ impediment: "Impediment", "retro-action": "Retro action" }}
                  />
                )}
                <IconButton
                  ref={editRef}
                  label={`Edit note: ${name}`}
                  icon={<Pencil className="h-4 w-4" />}
                  className="text-sub hover:text-text"
                  onClick={() => {
                    toForm.current = true;
                    setEditing(true);
                  }}
                  data-note-edit={note.id}
                />
                <IconButton
                  label={`Delete note: ${name}`}
                  icon={<Trash2 className="h-4 w-4" />}
                  className="text-sub hover:text-danger"
                  onClick={() => onRemove(note)}
                  data-note-delete={note.id}
                />
              </div>
            </div>

            <p className="mt-2 whitespace-pre-line break-words text-sm text-text">{note.body}</p>

            {(tags.length > 0 || tool) && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {tags}
                {tool && (
                  <Link
                    href={tool.href}
                    className="min-touch-coarse inline-flex items-center rounded-sm text-xs text-accent underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    About: {tool.name}
                  </Link>
                )}
              </div>
            )}
          </article>
        ))}
    </>
  );
}
