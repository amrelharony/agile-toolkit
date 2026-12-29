"use client";

import { Archive } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { IconButton } from "@/components/ui/icon-button";
import { BlurInput } from "@/components/shared/blur-fields";
import { cn } from "@/lib/utils";
import type {
  HealthDimensionScore,
  HealthTrafficLight,
  HealthVotes,
} from "@/lib/stores/workspace-types";
import {
  HEALTH_LIGHTS,
  HEALTH_NOTE_MAX,
  DIMENSION_NAME_MAX,
  hiddenReds,
  isSplit,
  lightFromVotes,
  votesTotal,
  type HealthDimensionInfo,
  type HealthMove,
  type HiddenReds,
} from "@/lib/health-check/score";
import { FORK } from "@/lib/ink/drawings/options/health-check";
import {
  CARDS_MAX,
  DimensionPicture,
  LIGHT_LABEL,
  Lamp,
  MoveMark,
  VoteCards,
  moveEnds,
  type MoveEnds,
} from "./light-art";
import { NameField } from "./name-field";

/** The lit lamp's own light on its part of the case. */
const LIGHT_GLOW: Record<HealthTrafficLight, string> = {
  green: "bg-success/15",
  yellow: "bg-warning/15",
  red: "bg-danger/15",
};
const LIGHT_BG: Record<HealthTrafficLight, string> = {
  green: "bg-success",
  yellow: "bg-warning",
  red: "bg-danger",
};

/** One lamp of a dimension's light, and the button that turns it on. */
function TrafficButton({
  active,
  light,
  onClick,
}: {
  active: boolean;
  light: HealthTrafficLight;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        // The words fade in the example, where nothing can be pressed; the lamps are what it shows.
        "group min-touch-coarse flex items-center gap-1 rounded-full py-0.5 pl-1 pr-2 text-sm font-medium transition-colors @[22rem]:pr-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:text-sub",
        active ? cn("text-text", LIGHT_GLOW[light]) : "bg-transparent text-sub hover:bg-card-hover"
      )}
    >
      <Lamp light={light} lit={active} />
      <span>{LIGHT_LABEL[light]}</span>
    </button>
  );
}

/** The derived trend against the previous saved check, or why there is none. */
function TrendNote({
  light,
  move,
  ends,
  prevLabel,
}: {
  light: HealthTrafficLight | null;
  move: HealthMove | null;
  ends: MoveEnds | null;
  prevLabel: string | null;
}) {
  if (!light) return <span className="text-xs text-sub">Not rated</span>;
  if (!prevLabel) return <span className="text-xs text-sub">First check</span>;
  if (!move) return <span className="text-xs text-sub">New since {prevLabel}</span>;
  const { trend } = move;
  const tone = trend === "up" ? "text-success" : trend === "down" ? "text-danger" : "text-sub";
  const word = trend === "up" ? "Up" : trend === "down" ? "Down" : "Same";
  return (
    <span className={cn("inline-flex items-center gap-2 text-xs", tone)}>
      {ends && <MoveMark {...ends} />}
      <span className="min-w-0">
        {move.votesOnly ? `Votes ${word.toLowerCase()}` : word}
        <span className="text-sub">
          {" "}
          since {prevLabel}
          {move.slight && ", on a vote or two"}
        </span>
      </span>
    </span>
  );
}

/**
 * The team's votes on a dimension: a card each (a stacked bar once there are too
 * many to count), the counts in words, and what is worth a talk: red votes the
 * light doesn't show, or a split.
 */
export function VotesBar({ votes, hidden }: { votes: HealthVotes; hidden?: HiddenReds | null }) {
  const n = votesTotal(votes);
  if (n === 0) return null;
  const parts = (["green", "yellow", "red"] as const).map((l) => ({ l, k: votes[l] }));
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-sub">
      {n <= CARDS_MAX ? (
        <VoteCards votes={votes} />
      ) : (
        <span className="meter w-32" aria-hidden="true">
          {parts.map(({ l, k }) =>
            k > 0 ? (
              <span
                key={l}
                className={cn("meter-fill", LIGHT_BG[l])}
                style={{ width: `${(k / n) * 100}%` }}
              />
            ) : null
          )}
        </span>
      )}
      <span>
        {votes.green} green · {votes.yellow} yellow · {votes.red} red ({n}{" "}
        {n === 1 ? "vote" : "votes"})
      </span>
      {(hidden || isSplit(votes)) && (
        <span className="inline-flex items-center gap-1 rounded border border-warning/40 bg-warning/10 px-1.5 py-0.5 text-xs font-medium text-warning">
          {!hidden && <InkArt drawing={FORK} still className="h-3.5 w-3.5 shrink-0" />}
          {hidden ? `${hidden.red} of ${hidden.total} voted red: talk about it` : "Split view"}
        </span>
      )}
    </div>
  );
}

export interface DimensionRowProps {
  dim: HealthDimensionInfo;
  /** Its rated light, or null while it isn't rated. */
  light: HealthTrafficLight | null;
  score: HealthDimensionScore | undefined;
  /** How it moved since the previous saved check (null: nothing to compare), and that check's name (null: none). */
  move: HealthMove | null;
  prevLabel: string | null;
  /** What that check held for it. */
  before?: HealthDimensionScore;
  /** Unrated after a save was tried. */
  invalid: boolean;
  onRate: (light: HealthTrafficLight) => void;
  onNote: (note: string) => void;
  /** Custom dimensions: rename (returns why not, or null) and archive. */
  onRename?: (name: string) => string | null;
  onArchive?: () => void;
}

/**
 * One dimension of the check in progress: its light (no light is pressed
 * until the team rates it), the votes it came from, the trend against the
 * previous saved check (derived, never typed) and the team's note.
 */
export function DimensionRow({
  dim,
  light,
  score,
  move,
  prevLabel,
  before,
  invalid,
  onRate,
  onNote,
  onRename,
  onArchive,
}: DimensionRowProps) {
  // A light set by hand after the votes gave another one (too few votes give none).
  const voted = lightFromVotes(score?.votes);
  const changedByHand = light !== null && voted !== null && voted !== light;
  return (
    <li className="border-b border-border py-3 @container last:border-0" data-dimension={dim.key}>
      {/* The name has a line of its own until it can stand beside the light without breaking. */}
      <div className="flex flex-col gap-2 @[30rem]:grid @[30rem]:grid-cols-[auto_minmax(0,1fr)] @[30rem]:items-center @[30rem]:gap-x-3 @[46rem]:grid-cols-[minmax(0,1fr)_auto_minmax(0,11rem)]">
        <div className="flex min-w-0 items-center gap-3 @[30rem]:col-span-2 @[46rem]:col-span-1">
          <DimensionPicture name={dim.name} custom={dim.custom} />
          <div className="min-w-0 flex-1">
            {dim.custom && onRename ? (
              <NameField
                name={dim.name}
                label={`Name of the dimension ${dim.name}`}
                maxLength={DIMENSION_NAME_MAX}
                onRename={onRename}
              />
            ) : (
              <span className="text-sm font-medium text-text">{dim.name}</span>
            )}
            {dim.description && <p className="text-xs text-sub">{dim.description}</p>}
          </div>
        </div>
        <div
          role="group"
          aria-label={`${dim.name} status${invalid ? ", not rated yet" : ""}`}
          data-unrated={light === null ? "true" : undefined}
          className={cn(
            // The three lamps stand in one case: the row's own traffic light, on its side.
            "flex w-fit flex-wrap gap-0.5 rounded-[1.75rem] border-2 border-text bg-card p-0.5",
            invalid && "outline outline-1 outline-offset-2 outline-danger"
          )}
        >
          {HEALTH_LIGHTS.map((l) => (
            <TrafficButton key={l} light={l} active={light === l} onClick={() => onRate(l)} />
          ))}
        </div>
        <TrendNote
          light={light}
          move={move}
          ends={light && move && moveEnds(before, light, score?.votes, move.votesOnly)}
          prevLabel={prevLabel}
        />
      </div>
      {score?.votes && votesTotal(score.votes) > 0 && (
        <div className="mt-2">
          <VotesBar votes={score.votes} hidden={light ? hiddenReds(score) : null} />
          {changedByHand && (
            <p className="mt-1 text-xs text-warning">Changed by hand: the votes gave {voted}.</p>
          )}
        </div>
      )}
      <div className="mt-2 flex items-center gap-2">
        <BlurInput
          value={score?.note ?? ""}
          onCommit={onNote}
          maxLength={HEALTH_NOTE_MAX}
          placeholder="What the team said (optional)"
          aria-label={`Note on ${dim.name}`}
          className="h-8 flex-1 text-xs"
        />
        {dim.custom && onArchive && (
          <span data-focus-key={`archive:${dim.key}`}>
            <IconButton
              label={`Archive ${dim.name}`}
              icon={<Archive className="h-4 w-4" aria-hidden="true" />}
              onClick={onArchive}
            />
          </span>
        )}
      </div>
    </li>
  );
}
