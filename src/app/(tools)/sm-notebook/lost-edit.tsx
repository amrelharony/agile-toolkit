"use client";

/**
 * What was typed over a note that was deleted meanwhile in another tab or on
 * another device: its form, to save as a new note or to let go. Should the
 * note come back (Undo there), its card takes the words again.
 */

import { useEffect, useId, useRef, useState } from "react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import type { NoteDraft, NoteValues } from "./form";
import { NoteForm } from "./note-form";

export function LostEdit({
  draft,
  today,
  knownTags,
  hidden,
  onDraft,
  onSave,
  onCancel,
}: {
  /** What the note's form held when the note went. */
  draft: NoteDraft;
  today: string;
  knownTags: readonly string[];
  /** Out of sight while presenting, as the other forms are. */
  hidden: boolean;
  onDraft: (draft: NoteDraft) => void;
  onSave: (values: NoteValues) => void;
  onCancel: () => void;
}) {
  const [start] = useState(draft);
  const headingId = useId();
  const wrap = useRef<HTMLElement>(null);
  const announce = useAnnounce();
  // The box being typed in went with the note: focus would fall to the page.
  useEffect(() => {
    announce("The note you were editing was deleted. What you typed is still here.");
    if (document.activeElement !== document.body) return;
    wrap.current?.querySelector<HTMLElement>("textarea")?.focus({ preventScroll: true });
    // Why the form moved is said above it, on a phone out of view of the text.
    wrap.current?.scrollIntoView?.({ block: "start" });
  }, [announce]);
  return (
    <section
      ref={wrap}
      hidden={hidden}
      aria-labelledby={headingId}
      className="scroll-mt-20 space-y-3 rounded-lg border border-warning/40 bg-card p-3"
    >
      <div>
        <h2 id={headingId} className="text-sm font-semibold text-text">
          The note you were editing was deleted
        </h2>
        <p className="text-xs text-sub">
          It went in another tab or on another device. What you typed is still here: save it as a
          new note, or cancel to let it go.
        </p>
      </div>
      <NoteForm
        initial={() => start}
        today={today}
        knownTags={knownTags}
        submitLabel="Save as a new note"
        resetOnSave={false}
        onDraft={onDraft}
        onSave={onSave}
        onCancel={onCancel}
      />
    </section>
  );
}
