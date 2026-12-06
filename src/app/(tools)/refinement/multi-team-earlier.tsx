"use client";

/**
 * The sessions with several teams that ended, the one ended last first, read
 * only: each opens to its teams' stories and questions, with its own
 * Markdown, and a bin with Undo. Loaded with next/dynamic once there is one.
 */

import { useEffect, useMemo, useRef } from "react";
import { History, Trash2 } from "lucide-react";
import { ExportButton } from "@/components/shared/export-button";
import { SectionCard } from "@/components/shared/section-card";
import { IconButton } from "@/components/ui/icon-button";
import {
  dayLabel,
  multiTeamMarkdown,
  multiTeamSummary,
  sessionNames,
  teamLineText,
  type SummaryStory,
} from "@/lib/refinement/multi-team";
import type { MultiTeamRefinement } from "@/lib/stores/workspace-types";

export function EarlierSessions({
  sessions,
  stories,
  focusId,
  onFocused,
  onRemove,
}: {
  /** The ended sessions, the one ended last first. */
  sessions: readonly MultiTeamRefinement[];
  /** Every workspace story still there: an earlier session's stories may have moved on. */
  stories: readonly SummaryStory[];
  /** A `?session=` link points at this one: open it and focus it, once. */
  focusId: string | null;
  onFocused: () => void;
  /** Delete it, with Undo; for the last one, the page moves focus (the list goes). */
  onRemove: (session: MultiTeamRefinement) => void;
}) {
  const headingRef = useRef<HTMLSpanElement>(null);
  const summaries = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    if (!focusId) return;
    const el = summaries.current.get(focusId);
    if (!el) return;
    // Opened once, as a click would: the person can close it again.
    const details = el.parentElement;
    if (details instanceof HTMLDetailsElement) details.open = true;
    el.scrollIntoView?.({ block: "nearest" });
    el.focus();
    onFocused();
  }, [focusId, onFocused]);

  const byId = useMemo(() => new Map(stories.map((s) => [s.id, s])), [stories]);
  // Two sessions may keep the same title (today's default): numbered, each row,
  // Delete and Export has a name of its own.
  const names = useMemo(() => sessionNames(sessions), [sessions]);

  const remove = (s: MultiTeamRefinement) => {
    onRemove(s);
    // The row goes with it: focus the list's heading, never the page. The
    // last one takes the list with it, and the page says where focus goes.
    if (sessions.length > 1) headingRef.current?.focus();
  };

  return (
    <SectionCard
      title={
        <span
          ref={headingRef}
          tabIndex={-1}
          className="focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Earlier sessions with several teams
        </span>
      }
      icon={History}
      titleSuffix={`(${sessions.length})`}
    >
      <ul className="divide-y divide-border">
        {sessions.map((s) => {
          // Only the stories still there, in the order the session picked them.
          const picked = s.picks.flatMap((p) => byId.get(p.storyId) ?? []);
          const summary = multiTeamSummary(s, picked);
          const name = names.get(s.id) ?? s.title;
          return (
            <li key={s.id} className="py-2">
              <details>
                <summary
                  ref={(el) => {
                    if (el) summaries.current.set(s.id, el);
                    else summaries.current.delete(s.id);
                  }}
                  className="flex min-h-9 cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 rounded text-sm text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-coarse:min-h-11"
                >
                  <span className="min-w-0 break-words font-medium">{name}</span>
                  <span className="min-w-0 break-words text-xs text-sub">
                    {dayLabel(s.date)} · {s.teams.join(", ")}
                  </span>
                </summary>
                <div className="mt-2 space-y-2 pl-1">
                  <ul className="space-y-1 text-sm text-text">
                    {summary.byTeam.map((line) => (
                      <li key={line.team} className="break-words">
                        {teamLineText(line)}
                      </li>
                    ))}
                  </ul>
                  {summary.questions.length > 0 && (
                    <ul className="space-y-1 text-xs text-sub">
                      {summary.questions.map((q) => (
                        <li key={q.storyId} className="break-words">
                          {byId.get(q.storyId)?.title}
                          {q.for ? ` (for ${q.for})` : ""}: {q.question}
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <ExportButton
                      filename="refinement-teams"
                      context={name}
                      markdown={multiTeamMarkdown(s, picked)}
                    />
                    <IconButton
                      label={`Delete ${name}`}
                      icon={<Trash2 className="h-4 w-4" />}
                      variant="danger-ghost"
                      onClick={() => remove(s)}
                    />
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}
