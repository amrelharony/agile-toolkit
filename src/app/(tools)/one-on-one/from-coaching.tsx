"use client";

/**
 * "From coaching" under the open 1:1's add form: the open actions from
 * Coaching Studio sessions with this 1:1's report (`openCommitmentsFor`),
 * each with its due day and Add to agenda. Add to agenda runs the 1:1's own
 * add, so the item is the 1:1's from then on (its history line, its Undo
 * through Delete, its AI prompts and exports), and nothing is copied until
 * someone presses it. Hidden when nothing matches, and while the 1:1 shows
 * its in-memory example. Once the last one is added, a line says so and
 * takes focus, until another 1:1 opens.
 */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { Button } from "@/components/ui/button";
import { openCommitmentsFor } from "@/lib/coaching/commitments";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { AGENDA_MAX } from "./agenda-item";
import type { Meeting } from "./model";

const NONE: readonly unknown[] = [];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A due day as the coaching page shows it ("12 Dec 2026"). */
function dueText(day: string): string {
  const [y, m, d] = day.split("-");
  const month = MONTHS[Number(m) - 1];
  return month ? `${Number(d)} ${month} ${y}` : day;
}

export function FromCoaching({
  meeting,
  preview,
  onAdd,
}: {
  /** The open 1:1. */
  meeting: Meeting;
  /** The 1:1 shows its example: nothing from coaching is offered. */
  preview: boolean;
  /** The 1:1's own add (its write and its history line). */
  onAdd: (meeting: Meeting, text: string) => void;
}) {
  const sessions = useWorkspaceStore((s) => s.coachingSessions) ?? NONE;
  const items = useMemo(
    () => (preview ? [] : openCommitmentsFor(sessions, meeting, AGENDA_MAX)),
    [preview, sessions, meeting]
  );
  const announce = useAnnounce();
  const headingId = useId();
  // Added from here in this 1:1, so the panel can say all are on the agenda.
  const [added, setAdded] = useState<{ meetingId: string; count: number } | null>(null);
  const addedHere = added?.meetingId === meeting.id ? added.count : 0;
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const doneRef = useRef<HTMLParagraphElement>(null);
  const focusNext = useRef<string | "done" | null>(null);

  useEffect(() => {
    const want = focusNext.current;
    if (!want) return;
    focusNext.current = null;
    (want === "done" ? doneRef.current : (buttons.current.get(want) ?? null))?.focus();
  });

  if (items.length === 0 && addedHere === 0) return null;

  const add = (index: number) => {
    const item = items[index];
    const next = items[index + 1] ?? items[index - 1];
    onAdd(meeting, item.agendaText);
    setAdded({ meetingId: meeting.id, count: addedHere + 1 });
    focusNext.current = next ? `${next.sessionId}:${next.itemId}` : "done";
    announce("Added to the agenda.");
  };

  return (
    <section aria-labelledby={headingId} className="mt-3 space-y-2">
      <h4 id={headingId} className="text-xs uppercase tracking-wider text-sub">
        From coaching
      </h4>
      {items.length === 0 ? (
        <p
          ref={doneRef}
          tabIndex={-1}
          className="rounded-sm text-xs text-sub focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Every open action from your coaching sessions with {meeting.report} is on this agenda.
        </p>
      ) : (
        <>
          <p className="text-xs text-sub">
            Actions from your coaching sessions with {meeting.report}. Add to agenda copies one
            here, where it&apos;s an agenda item like any other; a long one is cut to {AGENDA_MAX}{" "}
            characters.
          </p>
          <ul className="space-y-1.5">
            {items.map((c, i) => {
              const key = `${c.sessionId}:${c.itemId}`;
              return (
                <li
                  key={key}
                  className="flex min-w-0 flex-col gap-2 rounded-md border border-border bg-surface p-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm text-text">{c.text}</p>
                    <p className="text-xs text-sub">
                      {[c.title, c.due ? `by ${dueText(c.due)}` : ""].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <Button
                    ref={(el) => {
                      if (el) buttons.current.set(key, el);
                      else buttons.current.delete(key);
                    }}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0 gap-1 self-start sm:self-center"
                    aria-label={`Add to agenda: ${c.agendaText}`}
                    onClick={() => add(i)}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add to agenda
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
