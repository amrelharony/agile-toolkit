"use client";

import { Pencil, Trash2 } from "lucide-react";
import { LaneHeadArt, lanePaint } from "@/components/boards/board-art";
import { InkArt } from "@/components/ink/ink-art";
import { InkCircle } from "@/components/ink/ink-circle";
import { IconButton } from "@/components/ui/icon-button";
import { FLAG_HOPED } from "@/lib/ink/drawings/options/pi-planning";
import { FLAG_PLANTED } from "@/lib/ink/drawings/options/signs";
import { cn } from "@/lib/utils";
import type { RefFor } from "@/hooks/use-return-focus";
import { ObjectiveAddForm, ObjectiveEditor, type ObjectiveValues } from "./forms";
import type { PiObjective, PiTeam } from "./store";

/** "2 committed (BV 16), 1 uncommitted": a team's objectives at a glance. */
export function objectiveSummary(objectives: readonly PiObjective[]): string {
  const committed = objectives.filter((o) => o.committed);
  const stretch = objectives.length - committed.length;
  const bv = committed.reduce((a, o) => a + (o.businessValue ?? 0), 0);
  const unscored = objectives.filter((o) => o.businessValue === undefined).length;
  const parts = [
    `${committed.length} committed${committed.length > 0 ? ` (BV ${bv})` : ""}`,
    ...(stretch > 0 ? [`${stretch} uncommitted`] : []),
    ...(unscored > 0 ? [`${unscored} not scored`] : []),
  ];
  return parts.join(", ");
}

/**
 * PI objectives per team: what each team commits to, with the business
 * value its business owners give it (1–10) and whether it's a committed
 * objective or a stretch goal.
 */
export function ObjectivesPanel({
  teams,
  objectives,
  editingId,
  setEditingId,
  onClose,
  refFor,
  onAdd,
  onSave,
  onRemove,
}: {
  teams: readonly PiTeam[];
  objectives: readonly PiObjective[];
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  /** Close the editor on this objective, focus back on its Edit button. */
  onClose: (id: string) => void;
  refFor: RefFor;
  onAdd: (v: ObjectiveValues) => void;
  onSave: (o: PiObjective, v: ObjectiveValues) => void;
  onRemove: (o: PiObjective) => void;
}) {
  return (
    <div className="space-y-4">
      <ObjectiveAddForm teams={teams} onAdd={onAdd} teamRef={refFor("objective-add")} />
      {teams
        .map((team, place) => ({
          team,
          place,
          list: objectives.filter((o) => o.teamId === team.id),
        }))
        .filter(({ list }) => list.length > 0)
        .map(({ team, place, list }) => (
          <div key={team.id}>
            {/* The team wears the paint it has on the board. */}
            <h3 className="relative isolate px-3 py-2 text-sm font-semibold text-text">
              <LaneHeadArt tone={lanePaint(place)} seed={place} />
              {/* On its own, so a number after an Arabic name isn't drawn before it. */}
              <bdi>{team.name}</bdi>{" "}
              <span className="font-normal text-sub">· {objectiveSummary(list)}</span>
            </h3>
            <ul className="mt-1 divide-y divide-border" aria-label={`${team.name} objectives`}>
              {list.map((o) => (
                <li key={o.id} className="py-2">
                  {editingId === o.id ? (
                    <ObjectiveEditor
                      objective={o}
                      teams={teams}
                      onSave={(v) => onSave(o, v)}
                      onCancel={() => onClose(o.id)}
                    />
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="flex min-w-0 flex-1 basis-56 items-center gap-2">
                        <InkArt
                          drawing={o.committed ? FLAG_PLANTED : FLAG_HOPED}
                          still
                          className="h-8 w-8 shrink-0"
                        />
                        <span className="min-w-0 break-words text-sm text-text">{o.title}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-text">
                        {o.businessValue === undefined ? (
                          <span className="font-sans text-sub">Not scored</span>
                        ) : (
                          <>
                            BV{" "}
                            <InkCircle paint="warning" seed={o.businessValue}>
                              {o.businessValue}
                            </InkCircle>
                          </>
                        )}
                      </span>
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-xs",
                          o.committed ? "border-accent/40 text-accent" : "border-border text-sub"
                        )}
                      >
                        {o.committed ? "Committed" : "Uncommitted"}
                      </span>
                      <span className="flex shrink-0 items-center">
                        <IconButton
                          ref={refFor(`objective:${o.id}`)}
                          label={`Edit objective ${o.title}`}
                          icon={<Pencil className="h-4 w-4" />}
                          className="text-sub hover:text-text"
                          onClick={() => setEditingId(o.id)}
                        />
                        <IconButton
                          label={`Delete objective ${o.title}`}
                          icon={<Trash2 className="h-4 w-4" />}
                          className="text-sub hover:text-danger"
                          onClick={() => onRemove(o)}
                        />
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
    </div>
  );
}
