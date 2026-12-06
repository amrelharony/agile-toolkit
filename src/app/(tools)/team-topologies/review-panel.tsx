"use client";

/**
 * "Ask Amr to review" (or "Review without AI", the map's own rules as
 * notes): notes to look at, each on one team, that the person adds one at a
 * time or all at once to that team's "To look at" list. Nothing is added
 * until then. The input holds the map only (lib/ai/tasks/team-topologies
 * .lite: never who is on a team, notes, contact lines, "What we offer" or
 * room answers), and TEAM_TYPES_AI_SENDS says so beside the button while it
 * will send. With more than 20 teams, Amr reads the 20 with the most to look
 * at. Loaded on first use (next/dynamic), with the AI kit.
 */

import { useRef, useState } from "react";
import { AiButton, AiSuggestions } from "@/components/ai";
import type { AiSource } from "@/lib/ai/task-types";
import {
  REVIEW_NEEDS_A_TEAM,
  reviewInputFor,
  reviewSuggestions,
  teamTopologiesReviewTask,
  type ReviewSuggestion,
  type TeamReviewRequest,
} from "@/lib/ai/tasks/team-topologies.lite";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { TEAM_TYPES_AI_SENDS } from "@/lib/site/org-disclosure";
import { TEAM_TOPOLOGY_MAX } from "@/lib/stores/workspace-types";
import type { TeamMap } from "@/lib/team-topologies/model";

export const REVIEW_ASK_LABEL = "Ask Amr to review";
export const REVIEW_FALLBACK_LABEL = "Review without AI";
export const REVIEW_READS_20 = "Amr reads 20 teams at a time: the ones with the most to look at.";

/** Said when some accepted notes didn't fit their team's list. */
export function overCapLine(n: number): string {
  return `${n} ${n === 1 ? "note didn't" : "notes didn't"} fit: a team keeps ${TEAM_TOPOLOGY_MAX.watch} notes to look at. Remove some from that team first.`;
}

export interface ReviewPanelProps {
  map: TeamMap;
  rounds: readonly unknown[] | null | undefined;
  inst: AssessmentInstrument | null;
  today: string;
  /**
   * Add notes to their teams' lists (with Undo); returns the indexes of the
   * notes that didn't fit. `source` says whether they came from AI.
   */
  onAccept: (items: readonly ReviewSuggestion[], source: AiSource) => number[];
}

export function ReviewPanel({ map, rounds, inst, today, onAccept }: ReviewPanelProps) {
  const ai = useToolAi(teamTopologiesReviewTask);
  const askRef = useRef<HTMLDivElement>(null);
  const request = useRef<TeamReviewRequest | null>(null);
  const [pending, setPending] = useState<{ items: ReviewSuggestion[]; source: AiSource } | null>(
    null
  );
  const [left, setLeft] = useState(0);
  const nameOf = (id: string) => map.teams.find((t) => t.id === id)?.name ?? "";
  const more = map.teams.length > 20;

  const accept = (items: readonly ReviewSuggestion[]): number[] => {
    if (!pending) return items.map((_, i) => i);
    const refused = onAccept(items, pending.source);
    setLeft(refused.length);
    return refused;
  };

  return (
    <div className="min-w-0 space-y-3">
      <div ref={askRef} className="space-y-2">
        <AiButton
          task={teamTopologiesReviewTask}
          input={() => {
            const req = reviewInputFor(map, rounds, inst, today);
            request.current = req;
            return req.input;
          }}
          label={REVIEW_ASK_LABEL}
          fallbackLabel={REVIEW_FALLBACK_LABEL}
          disabledReason={map.teams.length === 0 ? REVIEW_NEEDS_A_TEAM : null}
          onResult={(data, meta) => {
            const req = request.current;
            if (!req) return;
            setLeft(0);
            setPending({
              // A note a team already keeps isn't offered again.
              items: reviewSuggestions(
                data,
                req.refs,
                new Set(map.teams.map((t) => t.id)),
                new Map(map.teams.map((t) => [t.id, t.watch ?? []]))
              ),
              source: meta.source,
            });
          }}
        />
        {/* Said only while the button sends to the AI service (or may, while that is worked out). */}
        {(ai.available || ai.reason === "loading") && (
          <p className="text-xs text-sub">{TEAM_TYPES_AI_SENDS}</p>
        )}
        {more && <p className="text-xs text-sub">{REVIEW_READS_20}</p>}
      </div>

      {pending && pending.items.length === 0 && (
        <p role="status" className="text-sm text-sub">
          Nothing new to look at.
        </p>
      )}
      {pending && pending.items.length > 0 && (
        <AiSuggestions
          items={pending.items}
          itemKey={(i) => i.key}
          source={pending.source}
          title="Notes to look at"
          acceptLabel="Add"
          render={(i) => ({ title: i.text, detail: nameOf(i.teamId) })}
          onAccept={(item) => accept([item]).length === 0}
          onAcceptAll={(items) => accept(items)}
          onDismiss={() => {
            setPending(null);
            setLeft(0);
          }}
          returnFocus={() => askRef.current?.querySelector("button") ?? null}
        />
      )}
      {left > 0 && (
        <p className="text-sm text-danger" role="alert">
          {overCapLine(left)}
        </p>
      )}
    </div>
  );
}
