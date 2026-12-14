"use client";

/**
 * Widget controls: a card's accent and its details button, a timer's
 * length and clock, voting scales and kanban column presets, plus the
 * note an embed gets in their place. Which of them a selection gets is
 * the registry's call (index.tsx); each draws only its controls, never a
 * divider. A preset that matches what the widget has shows picked.
 */

import { useEffect, useState, type ReactNode } from "react";
import { ArrowRightCircle, Bell, BellOff } from "lucide-react";
import type {
  WhiteboardCard,
  WhiteboardTimer,
  WhiteboardVoting,
  WhiteboardKanbanFrame,
} from "@/lib/stores/workspace-types";
import { useAlarmPrefs } from "@/lib/celebrate/alarm-prefs";
import { cn } from "@/lib/utils";
import {
  PAINT_COLORS,
  TOUCH,
  PaletteRow,
  patchAll,
  sharedValue,
  type SectionProps,
} from "./shared";
import {
  IDLE,
  Segmented,
  ToggleButton,
  controlBox,
  useBarLayout,
  type SegmentedOption,
} from "./primitives";
import {
  TIMER_PRESETS,
  TIMER_STEP_SEC,
  formatClock,
  parseClock,
  timerAdd,
  timerLength,
} from "../../lib/timer-clock";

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

/** A timer's preset lengths, as the length picker's segments. */
const TIMER_PRESET_OPTIONS: readonly SegmentedOption<string>[] = TIMER_PRESETS.map((sec) => ({
  value: String(sec),
  label: `${sec / 60}m`,
  name: sec === 60 ? "1 minute" : `${sec / 60} minutes`,
  title: `${sec / 60} min`,
}));

/**
 * A timer's length and clock (Phase 25): its preset lengths (the one it
 * has shows picked), a field for any other (7, 7:30 or 1:30:00), −1m and
 * +1m (lib/timer-clock: the time left while it runs or is paused, its
 * length before it starts, and a minute more once time's up), and the
 * chime. Its own Start, Pause and Reset are on the widget. A new length
 * and ±1m are the clock, so none adds an undo step (lib/widget-use).
 */
export function TimerSection({ sel, onPatch }: SectionProps) {
  const { timers } = sel;
  const sheet = useBarLayout() === "sheet";
  const duration = sharedValue(timers, (o) => String(o.durationSec));
  const setLength = (sec: number) =>
    patchAll(onPatch, timers, timerLength(sec) as Partial<WhiteboardTimer>);
  const add = (deltaSec: number) => {
    const now = Date.now();
    const entries = timers.flatMap((t) => {
      const patch = timerAdd(t, deltaSec, now);
      return patch ? [{ id: t.id, patch: patch as Partial<WhiteboardTimer> }] : [];
    });
    if (entries.length > 0) onPatch(entries);
  };
  return (
    <div
      role="group"
      aria-label="Timer"
      className={cn("flex items-center", sheet ? "flex-wrap gap-1" : "shrink-0 gap-0.5")}
    >
      <Segmented
        label="Timer length"
        options={TIMER_PRESET_OPTIONS}
        value={TIMER_PRESET_OPTIONS.some((o) => o.value === duration) ? duration : null}
        onChange={(v) => setLength(Number(v))}
        className="font-mono"
      />
      <TimerLengthField
        seconds={duration === null ? null : Number(duration)}
        onLength={setLength}
      />
      <StepButton label="Take a minute off" onClick={() => add(-TIMER_STEP_SEC)}>
        −1m
      </StepButton>
      <StepButton label="Add a minute" onClick={() => add(TIMER_STEP_SEC)}>
        +1m
      </StepButton>
      <ChimeButton />
    </div>
  );
}

/** −1m or +1m: a plain button, its name said out in full. */
function StepButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  const layout = useBarLayout();
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        controlBox(layout),
        "flex shrink-0 items-center justify-center rounded font-mono transition-colors",
        IDLE
      )}
    >
      {children}
    </button>
  );
}

/**
 * A timer's length, typed: minutes ("7"), minutes and seconds ("7:30") or
 * hours too ("1:30:00"). Enter or leaving the field sets it; something it
 * can't read, or Escape, puts back what the timer has. Mixed lengths show
 * an empty field.
 */
function TimerLengthField({
  seconds,
  onLength,
}: {
  seconds: number | null;
  onLength: (sec: number) => void;
}) {
  const layout = useBarLayout();
  const shown = seconds === null ? "" : formatClock(seconds);
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  const commit = () => {
    const sec = parseClock(draft);
    if (sec === null || sec === seconds) setDraft(shown);
    else onLength(sec);
  };
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label="Timer length, minutes and seconds"
      title="Length (m:ss)"
      placeholder={seconds === null ? "Mixed" : "m:ss"}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        } else if (e.key === "Escape") {
          // Handled here: the board keeps its selection.
          e.preventDefault();
          setDraft(shown);
        }
      }}
      onBlur={commit}
      className={cn(
        layout === "sheet" ? "min-h-11 w-20 text-sm" : `${TOUCH} h-6 w-14 text-xs`,
        "shrink-0 rounded border border-border bg-surface-deep px-1.5 text-center font-mono text-text focus:border-accent focus:outline-none"
      )}
    />
  );
}

/**
 * The chime when a timer's time is up: this browser's own setting, shared
 * with the toolkit's other timers (alarm-prefs), and off unless turned on.
 * The tab's title flashes either way.
 */
function ChimeButton() {
  const sound = useAlarmPrefs((s) => s.sound);
  const setSound = useAlarmPrefs((s) => s.setSound);
  return (
    <ToggleButton label="Chime when time is up" pressed={sound} onClick={() => setSound(!sound)}>
      {sound ? (
        <Bell className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
      )}
    </ToggleButton>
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
