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
import { noteDraftFrom, type NoteDraft, type NoteValues } from "./form";
import { EventPicture, NoteLeaf, Slip, SlipRule, TagButton, TagLabel } from "./marks";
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
      <TagButton
        key={tag}
        pressed={pressed}
        aria-label={`Tag ${tag}: ${pressed ? "stop filtering" : "show notes with it"}`}
        onClick={() => onToggleTag(tag)}
      >
        {tag}
      </TagButton>
    ) : (
      <TagLabel key={tag}>{tag}</TagLabel>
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
        <Slip aria-labelledby={headingId} data-note={note.id}>
          <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
            <NoteLeaf date={note.date} />
            <EventPicture event={note.event} className="mt-1 hidden @md:block" />
            <h4
              id={headingId}
              className="min-w-0 flex-1 basis-28 break-words pt-1 text-sm font-semibold text-text"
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
        </Slip>
      )}
      {form ||
        (!veiled && (
          <Slip aria-labelledby={headingId} data-note={note.id}>
            <div className="flex items-start gap-2 @md:gap-3">
              <NoteLeaf date={note.date} />
              <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-2">
                {/* Where the title would be a word wide, the buttons go on a line of their own. */}
                <div className="min-w-0 flex-1 basis-32">
                  <h4 id={headingId} className="break-words text-sm font-semibold text-text">
                    {title ? name : when}
                  </h4>
                  {title && <p className="text-xs text-sub">{when}</p>}
                </div>
                <div className="-mr-2 -mt-1 ml-auto flex shrink-0 flex-wrap items-center">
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
            </div>
            <SlipRule className="my-1.5" />

            <div className="flex items-start gap-3">
              {/* On a narrow slip the words alone say where. */}
              <EventPicture event={note.event} className="mx-px mt-0.5 hidden @md:block" />
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-line break-words text-sm text-text">{note.body}</p>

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
              </div>
            </div>
          </Slip>
        ))}
    </>
  );
}
