"use client";

/**
 * What to look at: the map's own rules (`topologyGaps`), always shown and
 * needing no AI, each with a Show that goes to its team or link; below them
 * the review ("Ask Amr to review" or "Review without AI", loaded on first
 * use), and the notes each team keeps to look at, each with Remove (Undo is
 * the page's).
 */

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { part } from "@/components/shared/page-part";
import { Trash2 } from "lucide-react";
import { AmrStill } from "@/components/shared/amr-still";
import { Button } from "@/components/ui/button";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { AMR_CLEAR_ROAD } from "@/lib/mascot/pictures/clear-road";
import type { OrgTeam, OrgTeamWatch } from "@/lib/stores/workspace-types";
import type { TeamMap, TopologyGap } from "@/lib/team-topologies/model";
import type { ReviewPanelProps } from "./review-panel";

/** The review and the AI kit with it load when this section first shows. */
const ReviewPanel = dynamic(
  part(() => import("./review-panel").then((m) => m.ReviewPanel)),
  {
    loading: () => <p className="text-sm text-sub">Loading the review…</p>,
  }
);

export interface LookAtProps {
  map: TeamMap;
  gaps: readonly TopologyGap[];
  rounds: readonly unknown[] | null | undefined;
  inst: AssessmentInstrument | null;
  today: string;
  onShowTeam: (teamId: string) => void;
  onShowLink: (linkId: string) => void;
  onAccept: ReviewPanelProps["onAccept"];
  onRemoveNote: (team: OrgTeam, note: OrgTeamWatch) => void;
}

export function LookAt({
  map,
  gaps,
  rounds,
  inst,
  today,
  onShowTeam,
  onShowLink,
  onAccept,
  onRemoveNote,
}: LookAtProps) {
  const nameOf = (id: string) => map.teams.find((t) => t.id === id)?.name ?? "";
  const kept = map.teams.filter((t) => (t.watch?.length ?? 0) > 0);
  const rootRef = useRef<HTMLDivElement>(null);
  const notes = kept.flatMap((t) => (t.watch ?? []).map((w) => w.id));

  // After a removal, focus the note that took its place (or the review's
  // button once none is left), once the list has redrawn.
  const [focusAt, setFocusAt] = useState<number | null>(null);
  useEffect(() => {
    if (focusAt === null) return;
    const root = rootRef.current;
    const buttons = root?.querySelectorAll<HTMLButtonElement>("[data-note-remove]") ?? [];
    const next = buttons[Math.min(focusAt, buttons.length - 1)];
    (next ?? root?.querySelector<HTMLButtonElement>('[data-testid="ai-button"]'))?.focus();
    setFocusAt(null);
  }, [focusAt, notes.length]);
  const remove = (team: OrgTeam, note: OrgTeamWatch, index: number) => {
    onRemoveNote(team, note);
    setFocusAt(index);
  };

  return (
    <div ref={rootRef} className="min-w-0 space-y-4">
      {gaps.length === 0 ? (
        <div className="flex items-center gap-3">
          {today && <AmrStill picture={AMR_CLEAR_ROAD} size="sm" decorative />}
          <p className="min-w-0 text-sm text-sub">
            {today ? "Nothing to look at from the map's own checks." : "Reading the map…"}
          </p>
        </div>
      ) : (
        <ul className="min-w-0 space-y-2" data-testid="tt-gaps">
          {gaps.map((g) => (
            <li
              key={g.id}
              className="flex min-w-0 flex-wrap items-start justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm"
            >
              <p className="min-w-0 flex-1 basis-56 break-words text-text">{g.text}</p>
              {(g.linkId || g.teamId) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-touch-coarse"
                  aria-label={
                    g.linkId
                      ? `Show the link: ${g.text}`
                      : `Show ${nameOf(g.teamId ?? "")}: ${g.text}`
                  }
                  onClick={() => (g.linkId ? onShowLink(g.linkId) : onShowTeam(g.teamId as string))}
                >
                  Show
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <ReviewPanel map={map} rounds={rounds} inst={inst} today={today} onAccept={onAccept} />

      {kept.length > 0 && (
        <div className="min-w-0 space-y-2">
          <p className="text-sm font-semibold text-text">Kept to look at</p>
          {kept.map((t) => (
            <section key={t.id} aria-label={`${t.name}: to look at`} className="min-w-0 space-y-1">
              <p className="text-sm font-medium text-text">{t.name}</p>
              <ul className="min-w-0 space-y-1">
                {(t.watch ?? []).map((w) => (
                  <li
                    key={w.id}
                    className="flex min-w-0 flex-wrap items-start justify-between gap-2 text-sm"
                  >
                    <p className="min-w-0 flex-1 basis-56 break-words text-text">
                      {w.text}{" "}
                      <span className="text-xs text-sub">
                        ({w.from === "ai" ? "from Amr" : "from the map's checks"})
                      </span>
                    </p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-touch-coarse gap-1 text-sub"
                      aria-label={`Remove from ${t.name}: ${w.text}`}
                      data-note-remove
                      onClick={() => remove(t, w, notes.indexOf(w.id))}
                    >
                      <Trash2 aria-hidden="true" />
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
