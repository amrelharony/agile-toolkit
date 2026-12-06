"use client";

/**
 * "Add teams from other tools": the team names other tools already know
 * and the map doesn't have yet, as checkboxes. PI Planning's teams come
 * first (its board's own store, which only this dialog loads; its example
 * teams left out), then Scrum of Scrums', the Dependency Map's and the
 * workspace's own team name (`knownTeamNames`, examples left out). The page
 * adds the ticked ones without a type, with Undo. Loaded on first use
 * (next/dynamic).
 */

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { knownTeamNames } from "@/lib/org/team-names";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { TEAM_TOPOLOGY_MAX, type OrgTeam } from "@/lib/stores/workspace-types";
import { nameKey } from "@/lib/team/names";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { usePiState } from "../pi-planning/store";

export interface ImportTeamsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The map's teams now. */
  teams: readonly OrgTeam[];
  /** Add these names to the map (the page adds them without a type, with Undo). */
  onAdd: (names: string[]) => void;
}

export function ImportTeamsDialog({ open, onOpenChange, teams, onAdd }: ImportTeamsDialogProps) {
  const [pi] = usePiState();
  const sosEntries = useWorkspaceStore((s) => s.sosEntries);
  const dependencyMaps = useWorkspaceStore((s) => s.dependencyMaps);
  const teamName = useWorkspaceStore((s) => s.teamName);
  const room = Math.max(0, TEAM_TOPOLOGY_MAX.teams - teams.length);

  const names = useMemo(() => {
    const onMap = new Set(teams.map((t) => nameKey(t.name)));
    const out: string[] = [];
    const seen = new Set<string>();
    const add = (name: string) => {
      // Cut by character, never through an emoji: half of one can't be synced.
      const n = cutText(name.trim(), TEAM_TOPOLOGY_MAX.name).trim();
      const k = nameKey(n);
      if (!k || onMap.has(k) || seen.has(k)) return;
      seen.add(k);
      out.push(n);
    };
    // PI Planning's example teams are never offered as real teams.
    for (const t of pi.teams) if (!isExampleId(t.id)) add(t.name);
    for (const n of knownTeamNames({ sosEntries, dependencyMaps, teamName })) add(n);
    return out;
  }, [pi, sosEntries, dependencyMaps, teamName, teams]);

  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const ticked = names.filter((n) => picked.has(n));
  const tooMany = ticked.length > room;

  const toggle = (name: string, on: boolean) =>
    setPicked((p) => {
      const next = new Set(p);
      if (on) next.add(name);
      else next.delete(name);
      return next;
    });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setPicked(new Set());
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add teams from other tools</DialogTitle>
          <DialogDescription>
            Teams named in PI Planning, Scrum of Scrums, the Dependency Map or your workspace that
            aren&apos;t on the map yet. They&apos;re added without a type.
          </DialogDescription>
        </DialogHeader>
        {names.length === 0 ? (
          <p className="text-sm text-sub">No other tool names a team that isn&apos;t on the map.</p>
        ) : (
          <fieldset className="min-w-0 space-y-1">
            <legend className="sr-only">Teams to add</legend>
            {names.map((n) => (
              <label
                key={n}
                className="flex min-w-0 items-center gap-2 text-sm text-text pointer-coarse:min-h-11"
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                  checked={picked.has(n)}
                  onChange={(e) => toggle(n, e.target.checked)}
                />
                <span className="min-w-0 break-words">{n}</span>
              </label>
            ))}
          </fieldset>
        )}
        {tooMany && (
          <p className="text-sm text-danger" role="alert">
            The map has room for {room} more {room === 1 ? "team" : "teams"}. Untick some.
          </p>
        )}
        <DialogFooter className="gap-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={ticked.length === 0 || tooMany}
            onClick={() => {
              onAdd(ticked);
              setPicked(new Set());
              onOpenChange(false);
            }}
          >
            {ticked.length === 0
              ? "Add teams"
              : `Add ${ticked.length} ${ticked.length === 1 ? "team" : "teams"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
