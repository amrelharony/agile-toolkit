"use client";

/**
 * One change: its pattern, status and day; who is in which team (the
 * board); the checklist; and what happens once it's done: Apply to the
 * team map (Team Types), Record as a decision (the Decision Log), the
 * check-in day and how the teams settle.
 *
 * Done is dated, never after today, logs the change as done and gets Amr's
 * cheer in the same tick. Apply to the team map moves the people between
 * the map's teams (and adds the new teams), with one Undo that puts back
 * every team it touched. Example changes are never applied or sent.
 */

import { useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { CalendarCheck, Map as MapIcon, Pencil, Trash2 } from "lucide-react";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { SectionCard } from "@/components/shared/section-card";
import { AlertDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { cheer } from "@/lib/celebrate/cheer";
import { getToolById } from "@/lib/constants/tools";
import { teamStability } from "@/lib/flow/stability";
import type { HandoffLink } from "@/lib/handoffs/types";
import { RETEAMING_ACTIONS } from "@/lib/history/event-actions";
import { movesBetween } from "@/lib/org/moves";
import { orgTeamProblems, readOrgTeams, teamByName, withPeopleMoved } from "@/lib/org/teams";
import {
  EXAMPLE_ON_MAP,
  NOT_IN_TEAMS,
  RETEAMING_TOOL,
  STATUS_LABELS,
  checkInDay,
  checkInDue,
  dayLabel,
  decisionText,
  doneByQuarter,
  mapHasExample,
  placements,
  realTeams,
  withDoneBack,
  withStatus,
} from "@/lib/reteaming/model";
import { RETEAMING_CREDIT, patternOf } from "@/lib/reteaming/patterns";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  RETEAMING_STATUSES,
  TEAM_TOPOLOGY_MAX,
  type OrgTeam,
  type Reteaming,
  type ReteamingStatus,
} from "@/lib/stores/workspace-types";
import { undoable } from "@/lib/utils/undoable";
import { savedDay } from "@/lib/utils/formatters";
import { undoNote } from "@/lib/utils/undo-note";
import { mapChangeUndone } from "./map-undo";
import { ChangeTrail, QuarterCards } from "./change-picture";
import { ChecklistCard } from "./checklist-card";
import { DetailsForm, withDetails, type DetailsValues } from "./details-form";
import { SELECT_CLASS } from "./fields";
import { PeopleCard } from "./people-card";
import type { ReteamingHandle } from "./reteaming-handle";

const ws = () => useWorkspaceStore.getState();
const NONE: readonly never[] = [];
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The tools a new or changed team can lean on, as the page links them (hidden when unknown). */
const LINKS: { id: string; hint?: string }[] = [
  { id: "kickoff", hint: "A Team Canvas helps a new or merged team start" },
  { id: "working-agreement" },
  { id: "onboarding-tracker" },
  { id: "team-topologies" },
];

export function ReteamingView({
  handle,
  all,
  orgTeams,
  today,
  onRemove,
}: {
  handle: ReteamingHandle;
  all: readonly Reteaming[];
  orgTeams: readonly OrgTeam[];
  today: string;
  onRemove: () => void;
}) {
  const { reteaming: r, example, write, log } = handle;
  const [editing, setEditing] = useState(false);
  const { refFor, returnTo } = useReturnFocus();
  const [note, setNote] = useState<string | null>(null);
  const sprints = useWorkspaceStore((s) => s.sprints) ?? NONE;
  const plans = useWorkspaceStore((s) => s.capacityPlans);
  const stories = useWorkspaceStore((s) => s.stories) ?? NONE;

  const pattern = patternOf(r.pattern);
  const map = realTeams(orgTeams);

  /* ── Status ────────────────────────────────────────────────────── */
  /**
   * The change as it was done, for the day its status left Done: an arrow key
   * pressed by mistake and pressed back finds the day it happened, and the
   * team map stamp (or the change would ask to be applied a second time).
   */
  const slipped = useRef<{ was: Reteaming; left: Reteaming; day: string } | null>(null);
  const setStatus = (status: ReteamingStatus) => {
    if (status === r.status) return;
    let problem: string | null = null;
    const was = handle.read();
    const w = write((cur) => {
      const next = withStatus(cur, status, today);
      if ("problem" in next) {
        problem = next.problem;
        return null;
      }
      const slip = status === "done" && slipped.current?.day === today ? slipped.current : null;
      return (slip && withDoneBack(cur, slip.was, slip.left)) ?? next.reteaming;
    });
    if (!w.ok) {
      setNote(problem ?? w.message);
      return;
    }
    if (was?.status === "done") slipped.current = { was, left: w.reteaming, day: today };
    setNote(null);
    log(RETEAMING_ACTIONS.STATUS_SET, { status });
    if (status === "done") {
      log(RETEAMING_ACTIONS.RETEAMING_DONE, {
        pattern: r.pattern,
        moved: movesBetween(placements(r).before, placements(r).after).length,
      });
      if (!example) cheer(RETEAMING_TOOL, "done");
    }
  };

  const closeDetails = () => {
    setEditing(false);
    returnTo("details");
  };
  const saveDetails = (values: DetailsValues, was: Reteaming) => {
    const w = write((cur) => withDetails(cur, was, values));
    if (!w.ok) {
      if (w.message) setNote(w.message);
      return;
    }
    setNote(null);
    closeDetails();
    log(RETEAMING_ACTIONS.RETEAMING_UPDATED, { pattern: r.pattern });
  };

  /* ── Apply to the team map ─────────────────────────────────────── */
  const moves = movesBetween(placements(r).before, placements(r).after);
  const applyReason = example
    ? "Example changes aren't put on the team map."
    : r.status !== "done"
      ? "Mark the change as done first."
      : mapHasExample(orgTeams)
        ? EXAMPLE_ON_MAP
        : map.length === 0
          ? "The team map has no teams yet. Add them in Team Types."
          : moves.length === 0
            ? "Nobody moves in this change."
            : null;

  /** Apply asks first, listing every move, so the map changes only once they're read. */
  const [confirming, setConfirming] = useState(false);
  /** Where the ask gives focus back: Apply, or its section once applied. */
  const applyRef = useRef<HTMLButtonElement>(null);
  const mapRef = useRef<HTMLElement>(null);
  const none = NOT_IN_TEAMS.toLowerCase();
  const moveLines = moves.map((m) => `${m.person}: ${m.from ?? none} → ${m.to ?? none}`);
  // A team with a size and no names keeps no names: say what happens to its size.
  const mapAfter = confirming ? withPeopleMoved(map, moves).teams : null;
  const sizeLines = map.flatMap((t, i) => {
    const touched = moves.some((m) => [m.from, m.to].some((n) => n && teamByName([t], n)));
    if (!mapAfter || t.members?.length || !t.size || !touched) return [];
    const size = mapAfter[i].size ?? 0;
    return [size === t.size ? `${t.name} stays at ${size}` : `${t.name} ${t.size} → ${size}`];
  });
  const sizeNote =
    sizeLines.length > 0
      ? ` The map has no names for some teams, so only their size changes: ${sizeLines.join(", ")}.`
      : "";

  const apply = () => {
    if (applyReason) return;
    // Team Types' example may have loaded in another tab since this showed:
    // its teams would take the names and the places this change needs.
    if (mapHasExample(ws().orgTeams)) {
      setNote(EXAMPLE_ON_MAP);
      return;
    }
    const before = realTeams(readOrgTeams(ws().orgTeams));
    const { teams: after, added } = withPeopleMoved(before, moves);
    const changed = after.filter((t, i) => i < before.length && t !== before[i]);
    if (after.length > TEAM_TOPOLOGY_MAX.teams) {
      setNote(
        `The team map keeps ${TEAM_TOPOLOGY_MAX.teams} teams at most, and this change would add ${plural(
          added.length,
          "team"
        )}. Nothing was changed.`
      );
      return;
    }
    const problems = [...changed, ...added].flatMap((t) => orgTeamProblems(t, after));
    if (problems.length > 0) {
      setNote(`${problems[0]} Nothing was changed.`);
      return;
    }
    // Undo puts back each stored row as it was, not its read copy.
    const stored = ws().orgTeams ?? [];
    const saved = handle.read();
    if (!saved) return;
    const appliedAt = new Date().toISOString();
    const w = write((cur) => ({ ...cur, appliedAt }));
    if (!w.ok) {
      if (w.message) setNote(w.message);
      return;
    }
    for (const t of [...changed, ...added]) ws().upsertOrgTeam(t);
    const applied = ws().orgTeams ?? [];
    setNote(null);
    log(RETEAMING_ACTIONS.MAP_APPLIED, {
      teams: changed.length + added.length,
    });
    undoable({
      label: "Applied the change to the team map",
      id: `reteaming-apply-${r.id}`,
      apply: () => {},
      revert: () => {
        // What was changed on the map since stays.
        const undone = mapChangeUndone(ws().orgTeams ?? [], stored, applied);
        for (const t of undone.write) ws().upsertOrgTeam(t);
        for (const id of undone.remove) ws().removeOrgTeam(id);
        if (undone.kept) undoNote("Undone, but for the teams and people changed again since.");
        // Nor does the mark come back with a status that slipped since.
        if (slipped.current?.was.appliedAt === appliedAt) slipped.current = null;
        // Only the applied mark goes back; edits to the change since stay.
        write((cur) => {
          if (cur.appliedAt !== appliedAt) return null;
          const { appliedAt: _drop, ...rest } = cur;
          void _drop;
          return saved.appliedAt ? { ...rest, appliedAt: saved.appliedAt } : rest;
        });
      },
    });
  };

  /* ── Record as a decision ──────────────────────────────────────── */
  const decision = decisionText(r);
  const onLinksChange = (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => {
    let grew = false;
    const w = write((cur) => {
      const links = update(cur.sentTo);
      grew = links.some(
        (l) => l.route === "decision" && !(cur.sentTo ?? []).some((x) => x.targetId === l.targetId)
      );
      const next: Reteaming = { ...cur };
      if (links.length > 0) next.sentTo = links;
      else delete next.sentTo;
      return next;
    });
    if (w.ok && grew) log(RETEAMING_ACTIONS.DECISION_SENT, { route: "decision" });
  };

  /* ── Settling ──────────────────────────────────────────────────── */
  const checkIn = checkInDay(r);
  const due = checkInDue(r, today);
  const mapLinks = r.teams.flatMap((name) => {
    const t = teamByName(orgTeams, name);
    return t ? [t] : [];
  });
  const quarters = doneByQuarter(all);
  const stability = (() => {
    const rows = teamStability(sprints, plans, stories).rows.filter((row) => row.pct !== null);
    const last = rows.slice(-6);
    if (last.length === 0) return null;
    const changed = last.filter((row) => row.joined.length > 0 || row.left.length > 0).length;
    if (last.length === 1) {
      return `Your team ${changed === 1 ? "changed" : "didn't change"} in the last finished sprint.`;
    }
    return `Your team changed in ${changed} of the last ${last.length} finished sprints.`;
  })();
  const links = LINKS.flatMap((l) => {
    const tool = getToolById(l.id);
    return tool ? [{ ...l, name: tool.name, href: tool.path }] : [];
  });

  return (
    <div className="space-y-4">
      <div className="min-w-0 space-y-2">
        <p className="text-sm text-sub">
          {[pattern.name, STATUS_LABELS[r.status], dayLabel(r.date)].filter(Boolean).join(" · ")}
        </p>
        <p className="text-xs text-sub">{pattern.useWhen}</p>
        {r.why && !editing && (
          <p className="whitespace-pre-wrap break-words text-sm text-text">{r.why}</p>
        )}
        {r.notes && !editing && (
          <p className="whitespace-pre-wrap break-words text-sm text-sub">{r.notes}</p>
        )}
        <ChangeTrail r={r} today={today} />
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <Field label="Status" className="w-44">
            {(props) => (
              <select
                {...props}
                className={SELECT_CLASS}
                value={r.status}
                onChange={(e) => setStatus(e.target.value as ReteamingStatus)}
              >
                {RETEAMING_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {!editing && (
            <Button
              ref={refFor("details")}
              type="button"
              variant="outline"
              size="sm"
              className="min-touch-coarse gap-1"
              onClick={() => setEditing(true)}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Edit details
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
            Delete change
          </Button>
        </div>
        {editing && (
          <DetailsForm reteaming={r} today={today} onSave={saveDetails} onCancel={closeDetails} />
        )}
        {note && (
          <p role="status" className="text-sm text-warning">
            {note}
          </p>
        )}
      </div>

      <PeopleCard handle={handle} all={all} orgTeams={orgTeams} today={today} />
      <ChecklistCard handle={handle} />

      <SectionCard title="After the change" icon={CalendarCheck}>
        <div className="space-y-4">
          <section
            ref={mapRef}
            tabIndex={-1}
            aria-labelledby={`${r.id}-map`}
            className="space-y-1.5 rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <h3 id={`${r.id}-map`} className="text-sm font-medium text-text">
              Apply to the team map
            </h3>
            {r.appliedAt ? (
              <p className="text-sm text-sub">
                Applied to the team map on {dayLabel(savedDay(r.appliedAt))}.
              </p>
            ) : (
              <>
                <Button
                  ref={applyRef}
                  type="button"
                  size="sm"
                  className="min-touch-coarse gap-1"
                  disabled={applyReason !== null}
                  aria-describedby={applyReason ? `${r.id}-apply-why` : undefined}
                  onClick={() => {
                    if (!applyReason) setConfirming(true);
                  }}
                >
                  <MapIcon className="h-4 w-4" aria-hidden="true" />
                  Apply to the team map
                </Button>
                <p id={`${r.id}-apply-why`} className="text-xs text-sub">
                  {applyReason ??
                    `Moves ${plural(moves.length, "person", "people")} between the teams in Team Types, adding any team the map doesn't have.`}
                </p>
              </>
            )}
            {/* Outside the branch, so it stays to give focus back once applied. */}
            <AlertDialog
              open={confirming}
              onOpenChange={setConfirming}
              title="Apply to the team map?"
              description={`${moveLines.join("; ")}.${sizeNote} Undo puts every team back.`}
              confirmLabel="Apply to the team map"
              onConfirm={apply}
              returnFocus={() => applyRef.current ?? mapRef.current}
            />
          </section>

          <section aria-labelledby={`${r.id}-decision`} className="space-y-1.5">
            <h3 id={`${r.id}-decision`} className="text-sm font-medium text-text">
              Record as a decision
            </h3>
            {/* A row, so the example's reason sits beside the menu, or under it whole. */}
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <SendToMenu
                routes={["decision"]}
                item={{
                  title: decision.title,
                  description: decision.description,
                  sourceRef: { tool: RETEAMING_TOOL, id: r.id, doc: r.id },
                }}
                sentTo={r.sentTo}
                getLinks={() => handle.read()?.sentTo}
                onLinksChange={onLinksChange}
                itemLabels={{ decision: "Decision Log" }}
                disabledReason={example ? "Example changes aren't sent anywhere." : null}
              />
            </div>
          </section>

          <section aria-labelledby={`${r.id}-settle`} className="space-y-1.5">
            <h3 id={`${r.id}-settle`} className="text-sm font-medium text-text">
              How the teams settle
            </h3>
            <div className="flex min-w-0 items-center gap-3">
              {checkIn && <CalendarLeaf date={checkIn} tone={due ? "warning" : undefined} />}
              {due ? (
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium text-warning">Check-in due</p>
                  {mapLinks.length > 0 ? (
                    <ul className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-sm">
                      {mapLinks.map((t) => (
                        <li key={t.id}>
                          <Link
                            href={`/team-topologies?team=${encodeURIComponent(t.id)}`}
                            className="inline-flex min-h-11 max-w-full items-center text-accent underline-offset-2 [overflow-wrap:anywhere] hover:underline pointer-fine:min-h-0"
                          >
                            Check {t.name}&apos;s load
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-sub">
                      Ask the new teams how they&apos;re doing, or put them on the team map to check
                      their load.
                    </p>
                  )}
                </div>
              ) : checkIn ? (
                <p className="min-w-0 text-sm text-sub">
                  Check how the new teams are doing on {dayLabel(checkIn)}.
                </p>
              ) : (
                <p className="min-w-0 text-sm text-sub">
                  Give the change a day, and its check-in follows four weeks on.
                </p>
              )}
            </div>
            {stability && <p className="text-sm text-sub">{stability}</p>}
            {quarters.length > 0 && (
              <p className="text-sm text-sub">
                Done so far:{" "}
                {quarters.map((q) => `${q.quarter}: ${plural(q.count, "change")}`).join(", ")}.
              </p>
            )}
            <QuarterCards quarters={quarters} />
          </section>

          {links.length > 0 && (
            <section aria-labelledby={`${r.id}-links`} className="space-y-1.5">
              <h3 id={`${r.id}-links`} className="text-sm font-medium text-text">
                Help the teams start
              </h3>
              <ul className="space-y-1 text-sm">
                {links.map((l) => (
                  <li key={l.id}>
                    <Link
                      href={l.href}
                      className="inline-flex min-h-11 items-center text-accent underline-offset-2 hover:underline pointer-fine:min-h-0"
                    >
                      {l.name}
                    </Link>
                    {l.hint && <span className="text-sub">: {l.hint}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p className="text-xs text-sub">
            {RETEAMING_CREDIT.text}{" "}
            <a
              href={RETEAMING_CREDIT.url}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
            >
              heidihelfand.com
            </a>
          </p>
        </div>
      </SectionCard>
    </div>
  );
}
