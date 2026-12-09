"use client";

/**
 * Widget controls: a card's accent and its details button, timer
 * presets, voting scales and kanban column presets, plus the note an
 * embed gets in their place. Each renders nothing when the selection
 * has nothing it edits.
 */

import { ArrowRightCircle } from "lucide-react";
import type {
  WhiteboardCard,
  WhiteboardTimer,
  WhiteboardVoting,
  WhiteboardKanbanFrame,
} from "@/lib/stores/workspace-types";
import {
  PAINT_COLORS,
  TOUCH,
  PaletteRow,
  SectionDivider,
  patchAll,
  sharedValue,
  type SectionProps,
} from "./shared";

/** Card accent colour + edit-details pill (Phase 26). */
export function CardSection({
  sel,
  onPatch,
  onOpenCardDetail,
}: SectionProps & {
  /** Opens the card detail modal; the pill shows for one card only. */
  onOpenCardDetail?: (cardId: string) => void;
}) {
  const { cards } = sel;
  if (cards.length === 0) return null;
  return (
    <>
      <PaletteRow
        label="Accent"
        colors={PAINT_COLORS}
        current={sharedValue(cards, (o) => o.color)}
        onPick={(c) => patchAll(onPatch, cards, { color: c } as Partial<WhiteboardCard>)}
      />
      {cards.length === 1 && onOpenCardDetail && (
        <button
          type="button"
          onClick={() => onOpenCardDetail(cards[0].id)}
          title="Open full card details (Cmd+E)"
          className={`${TOUCH} text-xs uppercase font-mono px-2 py-1 rounded border border-accent/40 text-accent hover:bg-accent/10 transition-colors`}
        >
          Details
        </button>
      )}
    </>
  );
}

/** Timer presets (Phase 25). */
export function TimerSection({ sel, onPatch }: SectionProps) {
  const { timers } = sel;
  if (timers.length === 0) return null;
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label="Timer duration">
      {[60, 180, 300, 600, 1200].map((sec) => (
        <button
          key={sec}
          type="button"
          aria-label={`Set ${sec} seconds`}
          title={`${Math.round(sec / 60)} min`}
          onClick={() =>
            patchAll(onPatch, timers, {
              durationSec: sec,
              remainingSec: sec,
              running: false,
              startedAt: undefined,
            } as Partial<WhiteboardTimer>)
          }
          className={`${TOUCH} px-1.5 py-1 rounded text-xs font-mono text-sub hover:text-text hover:bg-surface-deep transition-colors`}
        >
          {Math.round(sec / 60)}m
        </button>
      ))}
      <SectionDivider />
    </div>
  );
}

/** Voting option presets (Phase 27): each resets the votes. */
const VOTING_PRESETS: { name: string; hint: string; label: string; options: string[] }[] = [
  {
    name: "Fibonacci scale",
    hint: "Fibonacci: 1, 2, 3, 5, 8, 13, ?, ☕",
    label: "Fib",
    options: ["1", "2", "3", "5", "8", "13", "?", "☕"],
  },
  {
    name: "T-shirt sizes",
    hint: "T-shirt: XS, S, M, L, XL",
    label: "T-shirt",
    options: ["XS", "S", "M", "L", "XL"],
  },
  { name: "Dot vote", hint: "Dot vote: +1, +2, +3", label: "Dots", options: ["+1", "+2", "+3"] },
];

/** Voting scale presets (Phase 27). */
export function VotingSection({ sel, onPatch }: SectionProps) {
  const { votings } = sel;
  if (votings.length === 0) return null;
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label="Voting options">
      {VOTING_PRESETS.map((p) => (
        <button
          key={p.name}
          type="button"
          aria-label={p.name}
          title={p.hint}
          onClick={() =>
            patchAll(onPatch, votings, {
              options: [...p.options],
              votes: {},
              revealed: false,
            } as Partial<WhiteboardVoting>)
          }
          className={`${TOUCH} px-1.5 py-1 rounded text-xs font-mono text-sub hover:text-text hover:bg-surface-deep transition-colors`}
        >
          {p.label}
        </button>
      ))}
      <SectionDivider />
    </div>
  );
}

/** Kanban column-count presets (Phase 26). */
const KANBAN_PRESETS: { count: number; hint: string; columns: string[]; labels: string[] }[] = [
  {
    count: 3,
    hint: "To do / In progress / Done",
    columns: ["todo", "in_progress", "done"],
    labels: ["To do", "In progress", "Done"],
  },
  {
    count: 4,
    hint: "Backlog / To do / In progress / Done",
    columns: ["backlog", "todo", "in_progress", "done"],
    labels: ["Backlog", "To do", "In progress", "Done"],
  },
  {
    count: 5,
    hint: "Backlog / To do / In progress / Review / Done",
    columns: ["backlog", "todo", "in_progress", "review", "done"],
    labels: ["Backlog", "To do", "In progress", "Review", "Done"],
  },
];

/** Kanban column presets, for plain kanbans (not Sprint boards). */
export function KanbanSection({ sel, onPatch }: SectionProps) {
  const { kanbans } = sel;
  if (kanbans.length === 0) return null;
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label="Kanban columns">
      {KANBAN_PRESETS.map((p) => (
        <button
          key={p.count}
          type="button"
          aria-label={`${p.count} columns`}
          title={p.hint}
          onClick={() =>
            patchAll(onPatch, kanbans, {
              columns: [...p.columns],
              columnLabels: [...p.labels],
            } as Partial<WhiteboardKanbanFrame>)
          }
          className={`${TOUCH} px-1.5 py-1 rounded text-xs font-mono text-sub hover:text-text hover:bg-surface-deep transition-colors`}
        >
          {p.count}
        </button>
      ))}
      <SectionDivider />
    </div>
  );
}

/** Embed has no styling — an embed-only selection says so. */
export function EmbedNote({ sel }: Pick<SectionProps, "sel">) {
  const { types } = sel;
  if (!(types.size === 1 && types.has("embed"))) return null;
  return (
    <span className="text-xs text-sub italic px-2">
      <ArrowRightCircle className="w-3 h-3 inline-block mr-1" />
      embed (no style)
    </span>
  );
}
