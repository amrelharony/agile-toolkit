"use client";

/**
 * Widget controls: a card's accent and its details button, timer
 * presets, voting scales and kanban column presets, plus the note an
 * embed gets in their place. Which of them a selection gets is the
 * registry's call (index.tsx); each draws only its controls, never a
 * divider. A preset that matches what the widget has shows pressed.
 */

import type { ReactNode } from "react";
import { ArrowRightCircle } from "lucide-react";
import type {
  WhiteboardCard,
  WhiteboardTimer,
  WhiteboardVoting,
  WhiteboardKanbanFrame,
} from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import {
  PAINT_COLORS,
  TOUCH,
  PaletteRow,
  patchAll,
  sharedValue,
  type SectionProps,
} from "./shared";
import { ToggleButton, useBarLayout } from "./primitives";

/** A row of preset buttons: one line in the bar, wrapping in the sheet. */
function PresetRow({ label, children }: { label: string; children: ReactNode }) {
  const sheet = useBarLayout() === "sheet";
  return (
    <div
      className={cn("flex items-center font-mono", sheet ? "flex-wrap gap-1" : "shrink-0 gap-0.5")}
      role="group"
      aria-label={label}
    >
      {children}
    </div>
  );
}

/** Card accent colour (Phase 26). */
export function CardAccentSection({ sel, onPatch }: SectionProps) {
  const { cards } = sel;
  return (
    <PaletteRow
      label="Accent"
      colors={PAINT_COLORS}
      current={sharedValue(cards, (o) => o.color)}
      onPick={(c) => patchAll(onPatch, cards, { color: c } as Partial<WhiteboardCard>)}
    />
  );
}

/**
 * The one selected card's Details: opens the card detail modal. A viewer
 * and a commenter get it too (it shows them the card).
 */
export function CardDetailsSection({
  sel,
  onOpenCardDetail,
}: Pick<SectionProps, "sel"> & { onOpenCardDetail: (cardId: string) => void }) {
  const sheet = useBarLayout() === "sheet";
  return (
    <button
      type="button"
      onClick={() => onOpenCardDetail(sel.cards[0].id)}
      title="Open full card details (Cmd+E)"
      className={cn(
        sheet ? "min-h-11 px-3" : `${TOUCH} px-2 py-1`,
        "shrink-0 text-xs uppercase font-mono rounded border border-accent/40 text-accent hover:bg-accent/10 transition-colors"
      )}
    >
      Details
    </button>
  );
}

/** Timer presets (Phase 25). */
export function TimerSection({ sel, onPatch }: SectionProps) {
  const { timers } = sel;
  const duration = sharedValue(timers, (o) => String(o.durationSec));
  return (
    <PresetRow label="Timer duration">
      {[60, 180, 300, 600, 1200].map((sec) => (
        <ToggleButton
          key={sec}
          label={`Set ${sec} seconds`}
          title={`${Math.round(sec / 60)} min`}
          pressed={duration === String(sec)}
          onClick={() =>
            patchAll(onPatch, timers, {
              durationSec: sec,
              remainingSec: sec,
              running: false,
              startedAt: undefined,
            } as Partial<WhiteboardTimer>)
          }
        >
          {Math.round(sec / 60)}m
        </ToggleButton>
      ))}
    </PresetRow>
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
  const options = sharedValue(votings, (o) => JSON.stringify(o.options ?? []));
  return (
    <PresetRow label="Voting options">
      {VOTING_PRESETS.map((p) => (
        <ToggleButton
          key={p.name}
          label={p.name}
          title={p.hint}
          pressed={options === JSON.stringify(p.options)}
          onClick={() =>
            patchAll(onPatch, votings, {
              options: [...p.options],
              votes: {},
              revealed: false,
            } as Partial<WhiteboardVoting>)
          }
        >
          {p.label}
        </ToggleButton>
      ))}
    </PresetRow>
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
  const columns = sharedValue(kanbans, (o) => JSON.stringify(o.columns ?? []));
  return (
    <PresetRow label="Kanban columns">
      {KANBAN_PRESETS.map((p) => (
        <ToggleButton
          key={p.count}
          label={`${p.count} columns`}
          title={p.hint}
          pressed={columns === JSON.stringify(p.columns)}
          onClick={() =>
            patchAll(onPatch, kanbans, {
              columns: [...p.columns],
              columnLabels: [...p.labels],
            } as Partial<WhiteboardKanbanFrame>)
          }
        >
          {p.count}
        </ToggleButton>
      ))}
    </PresetRow>
  );
}

/** Embed has no styling — an embed-only selection says so. */
export function EmbedNote() {
  return (
    <span className="text-xs text-sub italic px-2">
      <ArrowRightCircle className="w-3 h-3 inline-block mr-1" />
      embed (no style)
    </span>
  );
}
