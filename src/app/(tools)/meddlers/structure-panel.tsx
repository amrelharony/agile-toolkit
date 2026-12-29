"use client";

/**
 * One structure: its name, whether it's how the teams are today, its teams
 * (a name and an optional type), and who is in which (the board, with Move
 * to… for the keyboard). "Spread people evenly" places the people not
 * placed yet through Team Mixer's groups (loaded on click), balanced by
 * role when there are roles; "Copy this structure" starts the next one from
 * it. Every remove and spread has Undo.
 */

import { useMemo, useRef, useState } from "react";
import { Copy, Plus, Shuffle, Trash2 } from "lucide-react";
import { lanePaint } from "@/components/boards/board-art";
import { CellBoard, type BoardArt } from "@/components/boards/cell-board";
import { PersonMark } from "@/components/boards/person-mark";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import { MEDDLERS_ACTIONS } from "@/lib/history/event-actions";
import {
  NAME_MAX,
  TYPE_LABELS,
  boardCards,
  boardLayout,
  labelKey,
  oneLine,
  peopleCount,
  removedTeam,
  roleOf,
  structureGaps,
  structureOf,
  teamNameProblem,
  unplacedIn,
  withCardPlaced,
  withCopy,
  withPlacement,
  withStructureChange,
  withTeam,
  withTeamBack,
  withTeamChange,
  withToday,
  withoutPlacements,
  withoutStructure,
  withoutTeam,
  type RemovedTeam,
} from "@/lib/meddlers/model";
import {
  MEDDLERS_MAX,
  ORG_TEAM_TYPES,
  type MeddlersStructure,
  type OrgTeamType,
  type TeamMember,
} from "@/lib/stores/workspace-types";
import { focusSoon } from "@/lib/utils/focus-soon";
import { hashSeed } from "@/lib/utils/random";
import { SELECT_CLASS } from "./fields";
import { writeWithUndo, type GameHandle } from "./game-handle";
import { TodaysTeams, TypeShape, todaysPaints } from "./structure-picture";
import { cantLoad } from "@/lib/utils/cant-load";

/** A team's shape, name, type and button in a line; without the shape, or one under another, where there is less room. */
const TEAM_ROW =
  "grid min-w-0 grid-cols-1 gap-2 @[21rem]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] @[21rem]:items-end @xl:grid-cols-[2.5rem_minmax(0,1fr)_12rem_8.5rem]";

/** From a tablet up the teams wrap onto a second row where they would be cut off or break "Person 1" in two. */
const TEAMS_WRAP =
  "md:[&_.scroll-x-snap]:!grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))]";

const short = (s: string, max = 40) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** The history's payload for a placing: how many teams and people the structure holds. */
const placedPayload = (s: MeddlersStructure) => ({
  teams: s.teams.length,
  people: s.teams.reduce((n, t) => n + t.people.length, 0),
});

export function StructurePanel({
  handle,
  structure: s,
  roster,
  onCopied,
  onRemove,
}: {
  handle: GameHandle;
  structure: MeddlersStructure;
  roster: readonly TeamMember[];
  onCopied: (structureId: string) => void;
  onRemove: () => void;
}) {
  const { game, write, log } = handle;
  const [note, setNote] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [name, setName] = useTypedDraft(s.name);
  const [newTeam, setNewTeam] = useState<{ name: string; type: OrgTeamType | "" }>({
    name: "",
    type: "",
  });
  const unplaced = unplacedIn(game, s);
  // People wear their team of today in every structure; only today's teams wear a paint themselves.
  const teamPaint = (i: number) => (s.today ? lanePaint(i) : undefined);
  const art = useMemo((): BoardArt => {
    const paints = todaysPaints(game);
    const place = new Map(s.teams.map((t, i) => [t.id, i]));
    const teamOf = (id: string) => s.teams[place.get(id) ?? -1];
    return {
      lead: (c) => <PersonMark label={c.text} tone={paints.get(c.id)} />,
      lane: (l) => {
        const type = teamOf(l.id)?.type;
        return type && <TypeShape type={type} />;
      },
      laneTone: (l) => (s.today ? lanePaint(place.get(l.id) ?? 0) : undefined),
    };
  }, [game, s]);
  const gaps = structureGaps(game).find((g) => g.structureId === s.id)?.lines ?? [];

  const report = (w: { ok: boolean; message?: string | null }) => {
    if (!w.ok && "message" in w && w.message) setNote(w.message);
    else if (w.ok) setNote(null);
  };

  const commitName = () => {
    const n = oneLine(name);
    if (!n || n === s.name) {
      setName(s.name);
      return;
    }
    report(
      write((g) => withStructureChange(g, s.id, (x) => ({ ...x, name: n.slice(0, NAME_MAX) })))
    );
  };

  const addTeam = () => {
    const made = withTeam(game, s.id, newTeam.name, newTeam.type || undefined);
    if ("problem" in made) {
      setNote(made.problem);
      return;
    }
    const w = write((g) => {
      const again = withTeam(g, s.id, newTeam.name, newTeam.type || undefined);
      return "game" in again ? again.game : null;
    });
    report(w);
    if (w.ok) setNewTeam({ name: "", type: "" });
  };

  const removeTeam = (teamId: string) => {
    const team = s.teams.find((t) => t.id === teamId);
    if (!team) return;
    const at = s.teams.indexOf(team);
    let removed: RemovedTeam | null = null;
    const w = writeWithUndo(handle, {
      label: `Removed the team “${short(team.name)}”`,
      id: `meddlers-remove-team-${game.id}`,
      change: (g) => {
        removed = removedTeam(g, s.id, teamId);
        return removed ? withoutTeam(g, s.id, teamId) : null;
      },
      revert: (g) => (removed ? withTeamBack(g, removed) : null),
    });
    report(w);
    if (!w.ok) return;
    // Focus goes to the next team's Remove (the last one's when it was last), or New team.
    window.setTimeout(() => {
      const removes = Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>("[data-remove-team]") ?? []
      );
      const target =
        removes[Math.min(at, removes.length - 1)] ??
        panelRef.current?.querySelector<HTMLElement>("[data-new-team] input");
      target?.focus();
    }, 0);
  };

  const spread = async () => {
    const teams = [...s.teams].sort((a, b) => a.people.length - b.people.length);
    if (teams.length === 0 || unplaced.length === 0) return;
    let groups: string[][];
    if (teams.length === 1 || unplaced.length === 1) {
      groups = [unplaced.map((p) => p.label)];
    } else {
      const mixer = await import("@/lib/team-mixer/mix").catch(cantLoad("what spreads people"));
      if (!mixer) return;
      const people = unplaced.map((p) => {
        const role = roleOf(game, p, roster);
        return { name: p.label, ...(role ? { role } : {}) };
      });
      const outcome = mixer.mixGroups({
        people,
        mode: "groups",
        split: { by: "count", n: Math.min(teams.length, unplaced.length) },
        balance: people.some((p) => p.role) ? "role" : "none",
        seed: hashSeed(`${game.id}:${s.id}:${unplaced.length}`),
      });
      if (!outcome.ok) {
        setNote(outcome.error);
        return;
      }
      groups = outcome.groups;
    }
    const placed: { personId: string; teamId: string }[] = [];
    const w = writeWithUndo(handle, {
      label: `Spread ${peopleCount(unplaced.length)} over the teams`,
      id: `meddlers-spread-${game.id}`,
      change: (g) => {
        let next = g;
        groups.forEach((group, i) => {
          const team = teams[i % teams.length];
          for (const label of group) {
            const p = g.people.find((x) => labelKey(x.label) === labelKey(label));
            if (p) {
              next = withPlacement(next, s.id, p.id, team.id);
              placed.push({ personId: p.id, teamId: team.id });
            }
          }
        });
        return next;
      },
      // Only the people this placed leave their teams, and only those still there.
      revert: (g) => withoutPlacements(g, s.id, placed),
      after: (next) => {
        const after = next.structures.find((x) => x.id === s.id);
        if (after) log(MEDDLERS_ACTIONS.PEOPLE_PLACED, placedPayload(after));
      },
    });
    report(w);
    // The button goes with nobody left to place: on to the board, where they are now.
    if (w.ok) {
      focusSoon(() => panelRef.current?.querySelector<HTMLElement>("[data-board-focus]"));
    }
  };

  const copy = () => {
    let copiedId: string | null = null;
    const w = writeWithUndo(handle, {
      label: `Copied “${short(s.name)}”`,
      id: `meddlers-copy-${game.id}`,
      change: (g) => {
        const made = withCopy(g, s.id);
        if ("problem" in made) {
          setNote(made.problem);
          return null;
        }
        copiedId = made.structureId;
        return made.game;
      },
      revert: (g) => (copiedId && structureOf(g, copiedId) ? withoutStructure(g, copiedId) : null),
      after: (next) =>
        log(MEDDLERS_ACTIONS.STRUCTURE_ADDED, { structures: next.structures.length }),
    });
    report(w);
    if (w.ok && copiedId) onCopied(copiedId);
  };

  return (
    <div ref={panelRef} className="min-w-0 space-y-4">
      <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <Field label="Structure name">
          {(props) => (
            <Input
              {...props}
              value={name}
              maxLength={NAME_MAX}
              onChange={(e) => setName(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitName();
                }
              }}
            />
          )}
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-sm text-text">
          <input
            type="checkbox"
            className="h-5 w-5 accent-accent"
            checked={s.today === true}
            onChange={(e) => report(write((g) => withToday(g, s.id, e.target.checked)))}
          />
          This is how it is today
        </label>
      </div>

      <div className="space-y-2 @container">
        <h3 className="text-sm font-medium text-text">Teams</h3>
        {s.teams.length === 0 && (
          <p className="text-sm text-sub">No teams yet. Add the first below.</p>
        )}
        <ul className="space-y-2">
          {s.teams.map((t, i) => (
            <li key={t.id} className={TEAM_ROW}>
              <TypeShape type={t.type} paint={teamPaint(i)} className="mb-1.5 hidden @xl:block" />
              <TeamName
                label={`Team ${i + 1}'s name`}
                name={t.name}
                onCommit={(n) => {
                  // A name another team here has is refused, as adding one is.
                  const problem = teamNameProblem(game, s.id, t.id, n);
                  if (problem) {
                    setNote(problem);
                    return false;
                  }
                  const w = write((g) => withTeamChange(g, s.id, t.id, { name: n }));
                  report(w);
                  return w.ok;
                }}
              />
              <Field label={`Type of ${t.name}`}>
                {(props) => (
                  <select
                    {...props}
                    className={SELECT_CLASS}
                    value={t.type ?? ""}
                    onChange={(e) =>
                      report(
                        write((g) =>
                          withTeamChange(g, s.id, t.id, {
                            type: (e.target.value || null) as OrgTeamType | null,
                          })
                        )
                      )
                    }
                  >
                    <option value="">No type</option>
                    {ORG_TEAM_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {TYPE_LABELS[type]}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="min-touch-coarse gap-1"
                aria-label={`Remove the team ${t.name}`}
                data-remove-team=""
                onClick={() => removeTeam(t.id)}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Remove
              </Button>
            </li>
          ))}
        </ul>
        {s.teams.length < MEDDLERS_MAX.teams && (
          <div data-new-team="" className={TEAM_ROW}>
            <Field label="New team" className="@xl:col-start-2">
              {(props) => (
                <Input
                  {...props}
                  value={newTeam.name}
                  maxLength={NAME_MAX}
                  placeholder="e.g. Checkout"
                  onChange={(e) => setNewTeam((x) => ({ ...x, name: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    addTeam();
                  }}
                />
              )}
            </Field>
            <Field label="Its type">
              {(props) => (
                <select
                  {...props}
                  className={SELECT_CLASS}
                  value={newTeam.type}
                  onChange={(e) =>
                    setNewTeam((x) => ({ ...x, type: e.target.value as OrgTeamType | "" }))
                  }
                >
                  <option value="">No type</option>
                  {ORG_TEAM_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-touch-coarse gap-1"
              onClick={addTeam}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add the team
            </Button>
          </div>
        )}
      </div>

      {s.teams.length > 0 && !s.today && <TodaysTeams game={game} />}
      {s.teams.length > 0 && (
        <CellBoard
          label={`Who is in which team in ${s.name}`}
          layout={boardLayout(s)}
          cards={boardCards(game, s)}
          art={art}
          className={TEAMS_WRAP}
          onChange={(next, { moved }) => {
            const w = write((g) => withCardPlaced(g, s.id, next, moved));
            report(w);
            if (w.ok) {
              const after = w.game.structures.find((x) => x.id === s.id);
              if (after) log(MEDDLERS_ACTIONS.PEOPLE_PLACED, placedPayload(after));
            }
          }}
        />
      )}

      <div className="flex min-w-0 flex-wrap gap-2">
        {s.teams.length > 0 && unplaced.length > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-touch-coarse gap-1"
            onClick={() => void spread()}
          >
            <Shuffle className="h-4 w-4" aria-hidden="true" />
            Spread people evenly
          </Button>
        )}
        {game.structures.length < MEDDLERS_MAX.structures && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-touch-coarse gap-1"
            onClick={copy}
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
            Copy this structure
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-touch-coarse gap-1 text-danger"
          onClick={onRemove}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Remove structure
        </Button>
      </div>

      <StructureNote
        note={s.note ?? ""}
        onCommit={(text) =>
          report(
            write((g) =>
              withStructureChange(g, s.id, (x) => {
                const next = { ...x };
                if (text) next.note = text;
                else delete next.note;
                return next;
              })
            )
          )
        }
      />

      {gaps.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-sub">
          {gaps.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {note && (
        <p role="status" className="text-sm text-warning">
          {note}
        </p>
      )}
    </div>
  );
}

/**
 * A team's name, saved when the field loses focus or on Enter; a name that
 * isn't saved (empty, or refused) puts the saved one back.
 */
function TeamName({
  label,
  name,
  onCommit,
}: {
  label: string;
  name: string;
  /** Save the new name; false when it wasn't saved. */
  onCommit: (name: string) => boolean;
}) {
  const [value, setValue] = useTypedDraft(name);
  const commit = () => {
    const n = oneLine(value);
    if (!n || n === name || !onCommit(n)) setValue(name);
  };
  return (
    <Field label={label}>
      {(props) => (
        <Input
          {...props}
          value={value}
          maxLength={NAME_MAX}
          onChange={(e) => setValue(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            }
          }}
        />
      )}
    </Field>
  );
}

/** The structure's note, saved when the field loses focus. */
function StructureNote({ note, onCommit }: { note: string; onCommit: (text: string) => void }) {
  const [value, setValue] = useTypedDraft(note);
  return (
    <Field label="Note" hint="What this structure is for, or what worries you about it.">
      {(props) => (
        <Textarea
          {...props}
          rows={2}
          value={value}
          maxLength={MEDDLERS_MAX.note}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => {
            if (value.trim() !== note.trim()) onCommit(value.trim());
          }}
        />
      )}
    </Field>
  );
}
