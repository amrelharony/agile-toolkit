"use client";

/**
 * The change's teams and people. The teams are the board's columns; each
 * person is a card where they'll be after the change, starting in their
 * team before (or "Not in these teams" for someone joining). Moving a card
 * sets their team after; back where they started, they don't move.
 *
 * People come from the team map ("Add the people from the map") or one at
 * a time ("Add a person", never offering the Team page's example members or
 * "Add to the team"). "Suggest a split" spreads a big team's people over
 * two empty teams through Team Mixer's balanced groups, loaded on click.
 * Under the board: each team's size before and after, the map's note and
 * the warnings. Renaming or removing a team updates the people with it, in
 * one write with Undo.
 */

import { useMemo, useRef, useState } from "react";
import { Pencil, Plus, Shuffle, Trash2, UserPlus, Users } from "lucide-react";
import { lanePaint } from "@/components/boards/board-art";
import { CellBoard, type BoardArt } from "@/components/boards/cell-board";
import { PersonMark, TeamDot } from "@/components/boards/person-mark";
import { paintedIn } from "@/components/ink/heading-icon";
import { SectionCard } from "@/components/shared/section-card";
import { PersonPicker } from "@/components/team/person-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useReturnFocus } from "@/hooks/use-return-focus";
import type { BoardCard } from "@/lib/boards/model";
import { RETEAMING_ACTIONS } from "@/lib/history/event-actions";
import {
  NOT_IN_TEAMS,
  boardCards,
  boardLayout,
  mapNote,
  moves,
  oneLine,
  peopleCount,
  peopleFromMap,
  removedPerson,
  removedTeam,
  reteamingWarnings,
  splitTargets,
  teamKey,
  teamProblem,
  teamSizes,
  toMoves,
  withCardPlaced,
  withMovesUndone,
  withPeopleAdded,
  withPersonBack,
  withRenameUndone,
  withSplit,
  withTeamAdded,
  withTeamBack,
  withTeamRemoved,
  withTeamRenamed,
  withoutAddedPeople,
  type RemovedPerson,
  type RemovedTeam,
} from "@/lib/reteaming/model";
import { RETEAMING_MAX, type OrgTeam, type Reteaming } from "@/lib/stores/workspace-types";
import { focusSoon } from "@/lib/utils/focus-soon";
import { hashSeed } from "@/lib/utils/random";
import { ChangeFlow, teamPaint } from "./change-picture";
import { SELECT_CLASS } from "./fields";
import { writeWithUndo, type ReteamingHandle } from "./reteaming-handle";
import { cantLoad } from "@/lib/utils/cant-load";

/** From a tablet up the teams wrap onto a second row where the last would be cut off. */
const TEAMS_WRAP =
  "md:[&_.scroll-x-snap]:!grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))]";

const short = (s: string, max = 40) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

export function PeopleCard({
  handle,
  all,
  orgTeams,
  today,
}: {
  handle: ReteamingHandle;
  all: readonly Reteaming[];
  orgTeams: readonly OrgTeam[];
  today: string;
}) {
  const { reteaming: r, write, log } = handle;
  const [note, setNote] = useState<string | null>(null);
  /** The team being renamed, by its name: another tab can take a team off above it. */
  const [renaming, setRenaming] = useState<{ team: string; name: string } | null>(null);
  const { refFor, returnTo } = useReturnFocus();
  const [newTeam, setNewTeam] = useState("");
  const teamsRef = useRef<HTMLUListElement>(null);
  const personRef = useRef<HTMLFieldSetElement>(null);
  const [person, setPerson] = useState({ label: "", role: "", from: "" });
  const [personError, setPersonError] = useState<string | null>(null);

  const layout = boardLayout(r);
  const cards = boardCards(r);
  const sizes = teamSizes(r);
  const notes = mapNote(r, orgTeams);
  const warnings = reteamingWarnings(r, all, orgTeams, today);
  const split = splitTargets(r);
  const fromMap = peopleFromMap(r, orgTeams).filter(
    (d) => !r.people.some((p) => teamKey(p.label) === teamKey(d.label))
  );

  const logPeople = (next: Reteaming) =>
    log(RETEAMING_ACTIONS.PEOPLE_SET, {
      people: next.people.length,
      moves: next.people.filter(moves).length,
    });

  /** A change with Undo, which takes back only this change (`revert`, on the change as it is then). */
  const undoably = (
    label: string,
    toastId: string,
    fn: (cur: Reteaming) => Reteaming | null,
    revert: (cur: Reteaming) => Reteaming | string | null,
    after?: (next: Reteaming) => void
  ) => {
    const w = writeWithUndo(handle, { label, id: toastId, change: fn, revert, after });
    if (!w.ok) {
      if (w.message) setNote(w.message);
      return false;
    }
    setNote(null);
    return true;
  };

  /* ── Teams ─────────────────────────────────────────────────────── */
  const addTeam = () => {
    const problem = teamProblem(r, newTeam);
    if (problem) {
      setNote(problem);
      return;
    }
    const w = write((cur) => withTeamAdded(cur, newTeam));
    if (!w.ok) {
      if (w.message) setNote(w.message);
      return;
    }
    setNote(null);
    setNewTeam("");
    log(RETEAMING_ACTIONS.RETEAMING_UPDATED, { pattern: r.pattern });
  };
  const startRename = (team: string) => {
    setRenaming({ team, name: team });
    returnTo("new name");
  };
  const stopRename = (team: string) => {
    setRenaming(null);
    returnTo(`rename:${teamKey(team)}`);
  };
  const rename = () => {
    if (!renaming) return;
    const old = renaming.team;
    const problem = teamProblem(r, renaming.name, r.teams.indexOf(old));
    if (problem) {
      setNote(problem);
      return;
    }
    let names: { was: string; now: string } | null = null;
    const done = undoably(
      `Renamed “${short(old)}”`,
      `reteaming-rename-${r.id}`,
      (cur) => {
        const at = cur.teams.indexOf(old);
        if (at < 0) return null;
        const next = withTeamRenamed(cur, at, renaming.name);
        names = { was: old, now: next.teams[at] };
        return next;
      },
      (cur) => (names ? withRenameUndone(cur, names.now, names.was) : null),
      () => log(RETEAMING_ACTIONS.RETEAMING_UPDATED, { pattern: r.pattern })
    );
    if (done) stopRename(renaming.name);
  };
  const removeTeam = (index: number) => {
    const name = r.teams[index];
    if (r.teams.length <= 1) {
      setNote("A change needs at least one team. Add another before removing this one.");
      return;
    }
    let removed: RemovedTeam | null = null;
    const done = undoably(
      `Removed the team “${short(name ?? "")}”`,
      `reteaming-remove-team-${r.id}`,
      (cur) => {
        removed = removedTeam(cur, index);
        return removed ? withTeamRemoved(cur, index) : null;
      },
      (cur) => (removed ? withTeamBack(cur, removed) : null),
      () => log(RETEAMING_ACTIONS.RETEAMING_UPDATED, { pattern: r.pattern })
    );
    if (!done) return;
    // Focus goes to the next team's Rename, or the last one's when it was last.
    window.setTimeout(() => {
      const renames = teamsRef.current?.querySelectorAll<HTMLButtonElement>("[data-rename]");
      const list = renames ? Array.from(renames) : [];
      list[Math.min(index, list.length - 1)]?.focus();
    }, 0);
  };

  /* ── People ────────────────────────────────────────────────────── */
  const addFromMap = () => {
    const room = RETEAMING_MAX.people - r.people.length;
    if (room <= 0) {
      setNote(`A change lists ${RETEAMING_MAX.people} people at most.`);
      return;
    }
    const fits = fromMap.slice(0, room);
    let added: string[] = [];
    const done = undoably(
      `Added ${peopleCount(fits.length)} from the team map`,
      `reteaming-people-map-${r.id}`,
      (cur) => {
        const next = withPeopleAdded(cur, fits);
        added = next.added;
        return next.reteaming;
      },
      (cur) => withoutAddedPeople(cur, added),
      logPeople
    );
    if (!done) return;
    const left = fromMap.length - fits.length;
    const cut = fits.filter((d) => d.cut).length;
    const said = [
      left > 0
        ? `${peopleCount(left)} didn't fit: a change lists ${RETEAMING_MAX.people} people at most.`
        : "",
      cut > 0
        ? `${cut === 1 ? "1 name was" : `${cut} names were`} cut to ${RETEAMING_MAX.label} characters.`
        : "",
    ].filter(Boolean);
    if (said.length > 0) setNote(said.join(" "));
  };

  const addPerson = () => {
    const label = oneLine(person.label);
    if (!label) {
      setPersonError("Pick or type the person.");
      return;
    }
    if (r.people.some((p) => teamKey(p.label) === teamKey(label))) {
      setPersonError(`${label} is already on the board.`);
      return;
    }
    if (label.length > RETEAMING_MAX.label) {
      setPersonError(`Keep the name to ${RETEAMING_MAX.label} characters.`);
      return;
    }
    if (r.people.length >= RETEAMING_MAX.people) {
      setPersonError(`A change lists ${RETEAMING_MAX.people} people at most.`);
      return;
    }
    let added: string[] = [];
    const done = undoably(
      `Added ${short(label)}`,
      `reteaming-person-${r.id}`,
      (cur) => {
        const next = withPeopleAdded(cur, [
          { label, from: person.from || undefined, role: person.role },
        ]);
        added = next.added;
        return next.reteaming;
      },
      (cur) => withoutAddedPeople(cur, added),
      logPeople
    );
    if (done) {
      setPerson({ label: "", role: "", from: "" });
      setPersonError(null);
    }
  };

  const removePerson = (id: string) => {
    const p = r.people.find((x) => x.id === id);
    if (!p) return;
    let removed: RemovedPerson | null = null;
    undoably(
      `Took ${short(p.label)} off the board`,
      `reteaming-remove-person-${r.id}`,
      (cur) => {
        removed = removedPerson(cur, id);
        return removed ? { ...cur, people: cur.people.filter((x) => x.id !== id) } : null;
      },
      (cur) => (removed ? withPersonBack(cur, removed) : null),
      logPeople
    );
  };

  const suggestSplit = async () => {
    if (!split) return;
    const mixer = await import("@/lib/team-mixer/mix").catch(cantLoad("the suggested split"));
    if (!mixer) return;
    const outcome = mixer.mixGroups({
      people: split.people.map((p) => ({ name: p.label, ...(p.role ? { role: p.role } : {}) })),
      mode: "groups",
      split: { by: "count", n: 2 },
      balance: "role",
      seed: hashSeed(`${r.id}:${split.people.length}`),
    });
    if (!outcome.ok) {
      setNote(outcome.error);
      return;
    }
    let moved: ReturnType<typeof toMoves> = [];
    undoably(
      `Split ${short(split.from)} into ${short(split.into[0])} and ${short(split.into[1])}`,
      `reteaming-split-${r.id}`,
      (cur) => {
        const next = withSplit(cur, outcome.groups, split.into);
        moved = toMoves(cur, next);
        return next;
      },
      // Only the people still where the split put them go back; a later move stays.
      (cur) => withMovesUndone(cur, moved),
      () => log(RETEAMING_ACTIONS.SPLIT_SUGGESTED, { people: split.people.length })
    );
  };

  const personLabel = (id: string) => r.people.find((p) => p.id === id)?.label ?? "";

  /** Everybody in the paint of the team they come from, under the team's own. */
  const art = useMemo<BoardArt<BoardCard>>(() => {
    const from = new Map(r.people.map((p) => [p.id, teamPaint(r, p.from)]));
    const own = new Map(boardLayout(r).columns.map((lane, i) => [lane.id, lanePaint(i)]));
    return {
      lead: (c) => <PersonMark label={c.text} tone={from.get(c.id)} />,
      laneTone: (lane) => own.get(lane.id),
    };
  }, [r]);

  return (
    <SectionCard title="Who is in which team" icon={Users}>
      <div className="space-y-4">
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-text">Teams</h3>
          <ul ref={teamsRef} className="space-y-1.5">
            {r.teams.map((team, i) => (
              <li
                key={`${i}-${teamKey(team)}`}
                className="flex min-w-0 flex-wrap items-center gap-2"
              >
                {renaming?.team === team ? (
                  <>
                    <Field
                      label={`New name for ${team}`}
                      hideLabel
                      className="min-w-0 flex-1 basis-40"
                    >
                      {(props) => (
                        <Input
                          {...props}
                          ref={refFor("new name")}
                          value={renaming.name}
                          maxLength={RETEAMING_MAX.team}
                          onChange={(e) => setRenaming({ team, name: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              rename();
                            }
                            if (e.key === "Escape") stopRename(team);
                          }}
                        />
                      )}
                    </Field>
                    <Button type="button" size="sm" className="min-touch-coarse" onClick={rename}>
                      Save
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="min-touch-coarse"
                      onClick={() => stopRename(team)}
                    >
                      Cancel
                    </Button>
                  </>
                ) : (
                  <>
                    <span className="flex min-w-min max-w-full flex-1 items-center gap-2 text-sm text-text">
                      <TeamDot tone={lanePaint(i)} className="h-4 w-4 sm:h-5 sm:w-5" />
                      <span className="min-w-0 break-words">{team}</span>
                    </span>
                    <span className="-mr-2 ml-auto flex shrink-0 items-center gap-1 sm:mr-0 sm:gap-2">
                      <Button
                        ref={refFor(`rename:${teamKey(team)}`)}
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="min-touch-coarse gap-1"
                        aria-label={`Rename ${team}`}
                        data-rename=""
                        onClick={() => startRename(team)}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Rename
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="min-touch-coarse gap-1"
                        aria-label={`Remove ${team}`}
                        onClick={() => removeTeam(i)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Remove
                      </Button>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
          {r.teams.length < RETEAMING_MAX.teams && (
            <div className="flex min-w-0 flex-wrap items-end gap-2">
              <Field label="Add a team" className="min-w-0 flex-1 basis-48">
                {(props) => (
                  <Input
                    {...props}
                    value={newTeam}
                    maxLength={RETEAMING_MAX.team}
                    placeholder="e.g. Refunds"
                    onChange={(e) => setNewTeam(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      addTeam();
                    }}
                  />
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

        {r.teams.length > 0 && (
          <CellBoard
            label="Who is in which team after the change"
            className={TEAMS_WRAP}
            layout={layout}
            cards={cards}
            cardLabel={(c) => personLabel(c.id) || c.text}
            art={art}
            onChange={(next, { moved }) => {
              const w = write((cur) => withCardPlaced(cur, next, moved));
              if (w.ok) logPeople(w.reteaming);
              else if (w.message) setNote(w.message);
            }}
            renderCard={(c) => {
              const p = r.people.find((x) => x.id === c.id);
              if (!p) return null;
              const where = p.from ? `From ${p.from}` : "Joining";
              return (
                <span className="block text-xs text-sub">
                  {[where, p.role].filter(Boolean).join(" · ")}
                  {moves(p) ? " · moves" : ""}
                </span>
              );
            }}
            renderActions={(c) => (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="min-touch-coarse h-7 px-2 text-xs"
                aria-label={`Take off the board: ${personLabel(c.id)}`}
                onClick={() => removePerson(c.id)}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Take off
              </Button>
            )}
          />
        )}

        <div className="flex min-w-0 flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-touch-coarse gap-1"
            disabled={fromMap.length === 0}
            aria-describedby={fromMap.length === 0 ? `${r.id}-map-why` : undefined}
            onClick={(e) => {
              const button = e.currentTarget;
              addFromMap();
              // It greys out with everyone on the board: on to the split, else to who joins.
              focusSoon(() =>
                button.disabled
                  ? (button.parentElement?.querySelector<HTMLElement>("button:enabled") ??
                    personRef.current?.querySelector("input"))
                  : null
              );
            }}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            Add the people from the map
          </Button>
          {split && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-touch-coarse gap-1"
              onClick={() => void suggestSplit()}
            >
              <Shuffle className="h-4 w-4" aria-hidden="true" />
              Suggest a split
            </Button>
          )}
        </div>
        {fromMap.length === 0 && (
          <p id={`${r.id}-map-why`} className="text-xs text-sub">
            Nobody to add from the map: none of these teams is on the team map with its people, or
            they&apos;re all listed already.
          </p>
        )}
        {split && (
          <p className="text-xs text-sub">
            Suggest a split spreads {split.from}&apos;s {peopleCount(split.people.length)} over{" "}
            {split.into[0]} and {split.into[1]}, balancing their roles.
          </p>
        )}

        <fieldset ref={personRef} className="min-w-0 space-y-2 rounded-lg border border-border p-3">
          <legend className="px-1 text-sm font-medium text-text">Add a person</legend>
          <div className="@container">
            <div className="grid min-w-0 gap-2 @md:grid-cols-2 @[44rem]:grid-cols-3">
              <PersonPicker
                label="Person"
                value={person.label}
                onChange={(label) => {
                  setPerson((p) => ({ ...p, label }));
                  setPersonError(null);
                }}
                offerAddToRoster={false}
                hideExamples
                error={personError ?? undefined}
                placeholder="e.g. Sam"
              />
              <Field label="Role">
                {(props) => (
                  <Input
                    {...props}
                    value={person.role}
                    maxLength={RETEAMING_MAX.role}
                    placeholder="e.g. Tester"
                    onChange={(e) => setPerson((p) => ({ ...p, role: e.target.value }))}
                  />
                )}
              </Field>
              {/* Its longest choice needs more room than a third of a narrow card. */}
              <Field label="Team before" className="@md:col-span-2 @[44rem]:col-span-1">
                {(props) => (
                  <select
                    {...props}
                    className={SELECT_CLASS}
                    value={person.from}
                    onChange={(e) => setPerson((p) => ({ ...p, from: e.target.value }))}
                  >
                    <option value="">{NOT_IN_TEAMS} (joining)</option>
                    {r.teams.map((t) => (
                      <option key={teamKey(t)} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
          </div>
          <Button type="button" size="sm" className="min-touch-coarse gap-1" onClick={addPerson}>
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Add a person
          </Button>
        </fieldset>

        <ChangeFlow r={r} className="max-w-3xl" />
        {sizes.length > 0 && (
          <table className="w-full text-sm">
            <caption className="pb-1 text-left text-sm font-medium text-text">Team sizes</caption>
            <thead>
              <tr className="text-left text-xs text-sub">
                <th scope="col" className="py-1 pr-2 font-medium">
                  Team
                </th>
                <th scope="col" className="py-1 pr-2 text-right font-medium">
                  Before
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  After
                </th>
              </tr>
            </thead>
            <tbody>
              {sizes.map((s) => (
                <tr key={teamKey(s.team)} className="border-t border-border">
                  <th
                    scope="row"
                    className="py-1 pr-2 text-left font-normal text-text [overflow-wrap:anywhere]"
                  >
                    {s.team}
                  </th>
                  <td className="py-1 pr-2 text-right tabular-nums">{s.before}</td>
                  <td className="py-1 text-right tabular-nums">{s.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {notes.length > 0 && (
          <ul className="space-y-1 text-sm text-sub">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
        {warnings.length > 0 && (
          <div className="rounded-lg border border-warning/30 bg-warning/10 p-3">
            <h3 className="text-sm font-medium text-text">To look at</h3>
            <ul
              className="ink-points mt-1 space-y-1 text-sm text-text"
              style={paintedIn("warning")}
            >
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        )}
        {note && (
          <p role="status" className="text-sm text-warning">
            {note}
          </p>
        )}
      </div>
    </SectionCard>
  );
}
