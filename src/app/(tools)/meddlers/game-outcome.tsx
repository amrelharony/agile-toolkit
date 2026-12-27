"use client";

/**
 * Comparing the structures (each one's mean and lowest score, and what's
 * still open in it), choosing one (Amr cheers in the same tick), and going
 * on: Plan the move turns the choice into a reteaming from today's
 * structure, and Put on the team map adds the chosen structure's teams to
 * Team Types. Both write with one Undo, and neither runs for an example.
 */

import Link from "@/components/motion/transition-link";
import { useRef, useState } from "react";
import { ArrowRight, Check, Map as MapIcon, Scale, Split } from "lucide-react";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { cheer } from "@/lib/celebrate/cheer";
import { MEDDLERS_ACTIONS } from "@/lib/history/event-actions";
import { movesBetween } from "@/lib/org/moves";
import { orgTeamProblems, readOrgTeams } from "@/lib/org/teams";
import {
  EXAMPLE_ON_MAP,
  MEDDLERS_TOOL,
  compareStructures,
  incompleteComparison,
  labelOnlyCount,
  mapHasExample,
  mapTeamsFromChoice,
  peopleCount,
  placementOf,
  ratingOf,
  structureGaps,
  structureOf,
  todayStructure,
  planFromChoice,
  withChosen,
} from "@/lib/meddlers/model";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { TEAM_TOPOLOGY_MAX, type TeamMember } from "@/lib/stores/workspace-types";
import { nanoid } from "nanoid";
import { focusSoon } from "@/lib/utils/focus-soon";
import { undoable } from "@/lib/utils/undoable";
import { cn } from "@/lib/utils";
import type { GameHandle } from "./game-handle";

const ws = () => useWorkspaceStore.getState();
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** A line focus lands on, ringed for the keyboard only. */
const SAID = "rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const score = (n: number | null | undefined) => (n === null || n === undefined ? "–" : String(n));

export function GameOutcome({
  handle,
  roster,
}: {
  handle: GameHandle;
  roster: readonly TeamMember[];
}) {
  const { game, example, write, log } = handle;
  const [note, setNote] = useState<string | null>(null);
  const reteamings = useWorkspaceStore((s) => s.reteamings);
  // Followed, so Put on the team map turns off once its teams are there (or back on after Undo).
  const storedTeams = useWorkspaceStore((s) => s.orgTeams);
  const compare = compareStructures(game);
  const gaps = structureGaps(game);
  const chosen = structureOf(game, game.chosenId);
  const today = todayStructure(game);
  const plan =
    game.reteamingId && (reteamings ?? []).some((r) => r.id === game.reteamingId)
      ? game.reteamingId
      : null;

  // Choosing, planning and putting on the map each take their own button away:
  // focus goes to what says it's done.
  const boxRef = useRef<HTMLDivElement>(null);
  const focusIn = (selector: string) =>
    focusSoon(() => boxRef.current?.querySelector<HTMLElement>(selector));

  const choose = (structureId: string) => {
    const w = write((g) => withChosen(g, structureId));
    if (!w.ok) {
      if (w.message) setNote(w.message);
      return;
    }
    setNote(null);
    const s = structureOf(w.game, structureId);
    log(MEDDLERS_ACTIONS.STRUCTURE_CHOSEN, { teams: s?.teams.length ?? 0 });
    if (!example) cheer(MEDDLERS_TOOL, "agreed");
    focusIn("[data-chosen]");
  };

  /* ── Plan the move ─────────────────────────────────────────────── */
  const planReason = example
    ? "Example games don't make plans."
    : !today
      ? "Mark the structure that's how it is today first."
      : chosen?.id === today.id
        ? "The structure chosen is how it is today, so nobody moves."
        : null;
  const planMove = () => {
    if (planReason) return;
    const made = planFromChoice(game, {
      id: `reteam_${nanoid(8)}`,
      now: new Date().toISOString(),
      personId: () => `rp_${nanoid(8)}`,
    });
    if ("problem" in made) {
      setNote(made.problem);
      return;
    }
    const saved = handle.read();
    if (!saved) return;
    const was = saved.reteamingId;
    const w = write((g) => ({ ...g, reteamingId: made.reteaming.id }));
    if (!w.ok) {
      if (w.message) setNote(w.message);
      return;
    }
    ws().upsertReteaming(made.reteaming);
    setNote(null);
    const moves = made.reteaming.people.filter((p) => (p.from ?? "") !== (p.to ?? "")).length;
    focusIn("[data-plan-link]");
    log(MEDDLERS_ACTIONS.PLAN_CREATED, { moves });
    undoable({
      label: "Planned the move in Reteaming",
      id: `meddlers-plan-${game.id}`,
      apply: () => {},
      revert: () => {
        ws().removeReteaming(made.reteaming.id);
        // Only the link to the plan goes back; edits to the game since stay.
        write((g) => {
          if (g.reteamingId !== made.reteaming.id) return null;
          const { reteamingId: _drop, ...rest } = g;
          void _drop;
          return was ? { ...rest, reteamingId: was } : rest;
        });
      },
    });
  };

  /* ── Put on the team map ───────────────────────────────────────── */
  const mapTeams = chosen
    ? mapTeamsFromChoice(game, readOrgTeams(storedTeams), roster, {
        newId: () => "preview",
        now: "",
      })
    : [];
  const mapReason = example
    ? "Example games don't go on the team map."
    : mapHasExample(storedTeams)
      ? EXAMPLE_ON_MAP
      : mapTeams.length === 0
        ? "Every team in this structure is on the team map already."
        : null;
  const putOnMap = () => {
    if (mapReason) return;
    // Team Types' example may have loaded in another tab since this showed.
    if (mapHasExample(ws().orgTeams)) {
      setNote(EXAMPLE_ON_MAP);
      return;
    }
    const current = readOrgTeams(ws().orgTeams);
    const added = mapTeamsFromChoice(game, current, roster, {
      newId: () => `orgteam_${nanoid(8)}`,
      now: new Date().toISOString(),
    });
    if (added.length === 0) {
      // Another tab or Amr put them there since this showed: nothing to add, log or undo.
      setNote("Every team in this structure is on the team map already.");
      return;
    }
    if (current.length + added.length > TEAM_TOPOLOGY_MAX.teams) {
      setNote(
        `The team map keeps ${TEAM_TOPOLOGY_MAX.teams} teams at most, so nothing was added. Remove some there first.`
      );
      return;
    }
    // The map's own checks, as Reteaming's apply runs them: a team past its
    // member cap, or with a name twice, would lose people when it's read back.
    const problems = added.flatMap((t) => orgTeamProblems(t, [...current, ...added]));
    if (problems.length > 0) {
      setNote(`${problems[0]} Nothing was added.`);
      return;
    }
    for (const t of added) ws().upsertOrgTeam(t);
    setNote(null);
    focusIn("[data-map-why]");
    log(MEDDLERS_ACTIONS.MAP_CREATED, { teams: added.length });
    undoable({
      label: `Put ${plural(added.length, "team")} on the team map`,
      id: `meddlers-map-${game.id}`,
      apply: () => {},
      revert: () => {
        for (const t of added) ws().removeOrgTeam(t.id);
      },
    });
  };

  // A mean over some of the challenges only: said under the cards.
  const incomplete = incompleteComparison(game);
  const labelsOnly = labelOnlyCount(game);
  const planMoves =
    chosen && today
      ? movesBetween(placementOf(today, game.people), placementOf(chosen, game.people)).length
      : 0;

  if (game.structures.length === 0) return null;
  return (
    <div ref={boxRef} className="space-y-4">
      <SectionCard title="Compare" icon={Scale}>
        <div className="space-y-3">
          {game.challenges.length === 0 && (
            <p className="text-sm text-sub">
              Add challenges and rate them to compare the structures.
            </p>
          )}
          <ul className="grid min-w-0 gap-3 sm:grid-cols-2">
            {compare.map((c) => {
              const s = structureOf(game, c.structureId)!;
              const isChosen = game.chosenId === c.structureId;
              const open = gaps.find((g) => g.structureId === c.structureId)?.lines ?? [];
              return (
                <li
                  key={c.structureId}
                  aria-current={isChosen ? "true" : undefined}
                  className={cn(
                    "min-w-0 space-y-2 rounded-lg border p-3",
                    isChosen ? "border-2 border-accent bg-accent/10" : "border-border bg-card"
                  )}
                >
                  <h3 className="break-words text-sm font-semibold text-text">
                    {s.name}
                    {s.today && <span className="font-normal text-sub"> · how it is today</span>}
                    {isChosen && <span className="font-normal text-accent"> · chosen</span>}
                  </h3>
                  <p className="text-sm text-text">
                    Mean {score(c.mean)} · lowest {score(c.lowest)}
                    <span className="text-sub">
                      {" "}
                      (
                      {c.rated < game.challenges.length
                        ? `${c.rated} of ${plural(game.challenges.length, "challenge")}`
                        : plural(c.rated, "challenge")}{" "}
                      rated)
                    </span>
                  </p>
                  {game.challenges.length > 0 && (
                    <ul className="space-y-0.5 text-xs text-sub">
                      {game.challenges.map((ch, i) => (
                        // The score stands apart from the sentence, never as "company.: 2".
                        <li key={ch.id} className="flex min-w-0 items-start justify-between gap-2">
                          <span className="min-w-0 break-words">
                            {i + 1}. {ch.text}
                          </span>
                          <ChallengeScore value={ratingOf(game, s.id, ch.id)?.score} />
                        </li>
                      ))}
                    </ul>
                  )}
                  {open.length > 0 && (
                    <ul className="list-disc space-y-0.5 pl-5 text-xs text-warning">
                      {open.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  )}
                  {isChosen ? (
                    <p
                      data-chosen=""
                      tabIndex={-1}
                      className={cn("flex items-center gap-1 text-sm text-accent", SAID)}
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Chosen
                    </p>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-touch-coarse"
                      aria-label={`Choose this one: ${s.name}`}
                      onClick={() => choose(s.id)}
                    >
                      Choose this one
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          {incomplete && <p className="text-sm text-warning">{incomplete}</p>}
        </div>
      </SectionCard>

      {chosen && (
        <SectionCard title="Go on" icon={ArrowRight}>
          <div className="space-y-4">
            <section aria-labelledby={`${game.id}-plan`} className="space-y-1.5">
              <h3 id={`${game.id}-plan`} className="text-sm font-medium text-text">
                Plan the move to {chosen.name}
              </h3>
              {plan ? (
                <p className="text-sm">
                  <Link
                    href={`/reteaming?reteaming=${encodeURIComponent(plan)}`}
                    data-plan-link=""
                    className="inline-flex min-h-11 items-center gap-1 text-accent underline-offset-2 hover:underline pointer-fine:min-h-0"
                  >
                    <Split className="h-4 w-4" aria-hidden="true" />
                    Open the plan in Reteaming
                  </Link>
                </p>
              ) : (
                <>
                  <Button
                    type="button"
                    size="sm"
                    className="min-touch-coarse gap-1"
                    disabled={planReason !== null}
                    aria-describedby={`${game.id}-plan-why`}
                    onClick={planMove}
                  >
                    <Split className="h-4 w-4" aria-hidden="true" />
                    Plan the move
                  </Button>
                  <p id={`${game.id}-plan-why`} className="text-xs text-sub">
                    {planReason ??
                      `A reteaming from ${today?.name ?? "today"} to ${chosen.name}: ${peopleCount(planMoves)} ${
                        planMoves === 1 ? "moves" : "move"
                      }.`}
                  </p>
                </>
              )}
              {labelsOnly > 0 && (
                <p className="text-xs text-sub">
                  {peopleCount(labelsOnly)} {labelsOnly === 1 ? "has a label" : "have labels"}, not
                  names. Put their names in before you apply the plan.
                </p>
              )}
            </section>
            <section aria-labelledby={`${game.id}-map`} className="space-y-1.5">
              <h3 id={`${game.id}-map`} className="text-sm font-medium text-text">
                Put on the team map
              </h3>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-touch-coarse gap-1"
                disabled={mapReason !== null}
                aria-describedby={`${game.id}-map-why`}
                onClick={putOnMap}
              >
                <MapIcon className="h-4 w-4" aria-hidden="true" />
                Put on the team map
              </Button>
              <p
                id={`${game.id}-map-why`}
                data-map-why=""
                tabIndex={-1}
                className={cn("text-xs text-sub", SAID)}
              >
                {mapReason ??
                  `Adds ${plural(mapTeams.length, "team")} to Team Types, with their types and the people added by name.`}
              </p>
            </section>
          </div>
        </SectionCard>
      )}
      {note && (
        <p role="status" className="text-sm text-warning">
          {note}
        </p>
      )}
    </div>
  );
}

/** A challenge's score beside its sentence, said as a rating to a screen reader. */
function ChallengeScore({ value }: { value: number | null | undefined }) {
  const rated = value !== null && value !== undefined;
  return (
    <span className="shrink-0 font-data text-text">
      <span className="sr-only">{rated ? "Rated " : "Not rated"}</span>
      <span aria-hidden={rated ? undefined : true}>{score(value)}</span>
    </span>
  );
}
