"use client";

/**
 * Widget controls: a card's details button (its fields are in
 * card-sections), a timer's
 * length and clock, voting scales, and a kanban's column presets and
 * columns, plus the note an embed gets in their place. Which of them a
 * selection gets is the registry's call (index.tsx); each draws only its
 * controls, never a divider. A preset that matches what the widget has
 * shows picked.
 */

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from "react";
import {
  ArrowRightCircle,
  Bell,
  BellOff,
  Columns3,
  Eye,
  Plus,
  RotateCcw,
  SquarePlus,
  X,
} from "lucide-react";
import type {
  WhiteboardObject,
  WhiteboardTimer,
  WhiteboardVoting,
  WhiteboardKanbanFrame,
} from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import { useAlarmPrefs } from "@/lib/celebrate/alarm-prefs";
import { shortcutLabel } from "@/lib/whiteboard/keyboard";
import { MAX_SHORT_LEN } from "@/lib/whiteboard/object-validator";
import { cn } from "@/lib/utils";
import {
  TOUCH,
  patchAll,
  sharedValue,
  useFieldKey,
  type PatchStyles,
  type SectionProps,
} from "./shared";
import {
  BarPopover,
  ChipButton,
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
import { VOTE_DEFAULT_OPTIONS, VOTE_T_SHIRT_OPTIONS } from "../../lib/create-object";
import {
  VOTE_KINDS,
  voteKind,
  voteKindOf,
  voteKindPatch,
  voteOptionsPatch,
  type VoteKind,
} from "../../lib/vote-kinds";
import { newRoundPatch, parseVoteOptions, sameOptions } from "../../lib/vote-stats";
import { useNewRoundTooSoon } from "../../hooks/use-new-round-guard";
import {
  KANBAN_MAX_COLUMNS,
  addColumnPatch,
  columnItems,
  lockedRightOf,
  columnLabel,
  removeColumnEntries,
  renameColumnPatch,
} from "../../lib/kanban-columns";
import {
  COLUMN_LIMIT_MAX,
  columnLimit,
  limitPatch,
  mergeEntries,
  relayoutEntries,
} from "../../lib/kanban-layout";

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
      title={`Open full card details (${shortcutLabel("Mod+e")})`}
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
 * and ±1m are each an undo step, whose undo puts the clock back
 * (lib/widget-use).
 */
export function TimerSection({ sel, onPatch }: SectionProps) {
  const { timers } = sel;
  const fieldKey = useFieldKey(timers);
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
        key={fieldKey}
        seconds={duration === null ? null : Number(duration)}
        onLength={setLength}
      />
      <StepButton label="−1m, take a minute off" onClick={() => add(-TIMER_STEP_SEC)}>
        −1m
      </StepButton>
      <StepButton label="+1m, add a minute" onClick={() => add(TIMER_STEP_SEC)}>
        +1m
      </StepButton>
      <ChimeButton />
    </div>
  );
}

/**
 * −1m or +1m: a plain button, its name said out in full after what it
 * shows (WCAG 2.5.3), as the status slot's +1m is named.
 */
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
  const [draft, setDraft] = useTypedDraft(shown);
  const commit = () => {
    const sec = parseClock(draft);
    if (sec === null || sec === seconds) {
      setDraft(shown);
      return;
    }
    // Enter keeps the cursor here: "7" reads as the 7:00 it set.
    setDraft(formatClock(sec));
    onLength(sec);
  };
  return (
    <input
      type="text"
      // A phone's number pad has no ":" for m:ss (iOS's, Android's): its
      // own keyboard, which has.
      inputMode="text"
      enterKeyHint="done"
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

/**
 * Voting scale presets (Phase 27): each starts the next round, with no
 * votes. Its old Dot vote (+1, +2, +3) went with the board's own dot vote
 * on the stickies (hooks/use-dot-vote): a vote that has it keeps it, as
 * its own options (Custom), and works as before.
 */
const VOTING_PRESETS: { name: string; hint: string; label: string; options: string[] }[] = [
  {
    name: "Fibonacci scale",
    hint: "Fibonacci: 1, 2, 3, 5, 8, 13, ?, ☕",
    label: "Fib",
    options: [...VOTE_DEFAULT_OPTIONS],
  },
  {
    name: "T-shirt sizes",
    hint: "T-shirt: XS, S, M, L, XL",
    label: "T-shirt",
    options: [...VOTE_T_SHIRT_OPTIONS],
  },
];

/**
 * A vote's round (lib/vote-stats): Reveal while any selected vote is
 * hidden, then New round, which clears the votes for everyone. Use, not
 * an edit: a locked vote takes it too (`usableWhenLocked`).
 */
export function VoteRoundSection({ sel, onPatch }: SectionProps) {
  const { votings } = sel;
  const layout = useBarLayout();
  const hidden = votings.filter((v) => !v.revealed);
  const reveal = hidden.length > 0;
  // The same button turns into New round: a second Enter or click as it
  // does is Reveal's, and clears nobody's votes. Picking a revealed vote
  // turns it too, as it stays mounted: by the votes' ids, that isn't held.
  const newRoundTooSoon = useNewRoundTooSoon(
    !reveal,
    votings.map((v) => v.id)
  );
  return (
    <button
      type="button"
      title={reveal ? "Reveal everyone's votes" : "New round: clears the votes for everyone"}
      onClick={() => {
        if (reveal) {
          onPatch(
            hidden.map((v) => ({
              id: v.id,
              patch: { revealed: true } as Partial<WhiteboardVoting>,
            }))
          );
        } else if (!newRoundTooSoon()) {
          onPatch(votings.map((v) => ({ id: v.id, patch: newRoundPatch(v) })));
        }
      }}
      className={cn(
        controlBox(layout),
        "flex shrink-0 items-center justify-center gap-1 rounded px-2 font-medium transition-colors",
        IDLE
      )}
    >
      {reveal ? (
        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {reveal ? "Reveal votes" : "New round"}
    </button>
  );
}

/**
 * What a vote is (an estimate, a yes or no, a pick from a list:
 * lib/vote-kinds) and its options: a scale's preset (the one it has shows
 * picked) or its own as a comma list, a list's one a line. Any of them
 * starts the next round, with no votes; the board offers an Undo when that
 * clears any. On the bar, one chip naming it opens them; the phone's sheet
 * shows them as rows.
 */
export function VotingSection({ sel, onPatch }: SectionProps) {
  const { votings } = sel;
  const fieldKey = useFieldKey(votings);
  const sheet = useBarLayout() === "sheet";
  const [open, setOpen] = useState(false);
  // Escape closes the popover before the field in it blurs: that blur
  // puts back the options, never sets what was typed.
  const escaped = useRef(false);
  const shared = sharedValue(votings, (o) => JSON.stringify(o.options ?? []));
  const options: string[] | null = shared === null ? null : (JSON.parse(shared) as string[]);
  const preset = options && VOTING_PRESETS.find((p) => sameOptions(p.options, options));
  const setOptions = (next: readonly string[]) => {
    const entries = votings.flatMap((v) =>
      sameOptions(v.options ?? [], next) ? [] : [{ id: v.id, patch: voteOptionsPatch(v, next) }]
    );
    if (entries.length > 0) onPatch(entries);
    setOpen(false);
  };
  const kinds = new Set(votings.map((v) => voteKindOf(v.options ?? [])));
  const kind = kinds.size === 1 ? Array.from(kinds)[0] : null;
  const body = (
    <>
      <Segmented
        label="Kind of vote"
        options={VOTE_KIND_OPTIONS}
        value={kind}
        onChange={(to) => {
          const entries = votings.flatMap((v) => {
            const patch = voteKindPatch(v, to);
            return patch ? [{ id: v.id, patch }] : [];
          });
          if (entries.length > 0) onPatch(entries);
        }}
      />
      {(kind === "estimate" || kind === null) && (
        <PresetRow label="Voting scale">
          {VOTING_PRESETS.map((p) => (
            <ToggleButton
              key={p.name}
              label={p.name}
              title={p.hint}
              pressed={preset === p}
              onClick={() => setOptions(p.options)}
            >
              {p.label}
            </ToggleButton>
          ))}
        </PresetRow>
      )}
      {kind === "choice" && options !== null ? (
        <VoteLinesField key={fieldKey} options={options} onOptions={setOptions} escaped={escaped} />
      ) : kind === "yesNo" ? null : (
        <VoteOptionsField
          key={fieldKey}
          options={options}
          onOptions={setOptions}
          escaped={escaped}
        />
      )}
    </>
  );
  if (sheet) return body;
  const scale = kind === null || kind === "estimate";
  const name = !scale
    ? voteKind(kind).label
    : options === null
      ? "Mixed"
      : preset
        ? preset.label
        : "Custom";
  const what = scale ? "Voting scale" : "Vote";
  return (
    <BarPopover
      label="Voting scale"
      open={open}
      onOpenChange={(next) => {
        if (next) escaped.current = false;
        setOpen(next);
      }}
      onEscape={() => {
        escaped.current = true;
      }}
      className="flex w-64 flex-col gap-2"
      data-testid="voting-scale-popover"
      trigger={
        // Named by what it shows ("Fib"), so a voice command finds it; the
        // preset's full name in its title.
        <ChipButton label={`${what}: ${name}`} title={`${what}: ${preset ? preset.name : name}`}>
          <span className={scale ? "font-mono" : undefined}>{name}</span>
        </ChipButton>
      }
    >
      {body}
    </BarPopover>
  );
}

/**
 * A vote's options as a comma list ("0, ½, 1, 2, 3, 5, 8"). Enter or
 * leaving the field sets them (lib/vote-stats parses it); a list with
 * nothing in it, or Escape, puts back what the vote has. Mixed scales
 * show an empty field.
 */
function VoteOptionsField({
  options,
  onOptions,
  escaped,
}: {
  options: readonly string[] | null;
  onOptions: (options: readonly string[]) => void;
  /** Set as Escape closes the popover the field is in: its blur then sets nothing. */
  escaped?: MutableRefObject<boolean>;
}) {
  const layout = useBarLayout();
  const shown = options === null ? "" : options.join(", ");
  const [draft, setDraft] = useTypedDraft(shown);
  const commit = () => {
    if (escaped?.current) {
      escaped.current = false;
      setDraft(shown);
      return;
    }
    const next = parseVoteOptions(draft);
    if (next.length === 0 || (options !== null && sameOptions(next, options))) {
      setDraft(shown);
      return;
    }
    // Enter keeps the cursor here (in the sheet): the list reads as it was set.
    setDraft(next.join(", "));
    onOptions(next);
  };
  return (
    <input
      type="text"
      enterKeyHint="done"
      aria-label="Vote options, separated by commas"
      title="Your own options, separated by commas"
      placeholder={options === null ? "Mixed: type options, comma separated" : "1, 2, 3, 5, 8"}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        } else if (e.key === "Escape") {
          // Handled here: the board keeps its selection (in the bar's
          // popover, Escape then closes it too).
          setDraft(shown);
        }
      }}
      onBlur={commit}
      className={cn(
        layout === "sheet" ? "min-h-11 w-full text-sm" : `${TOUCH} h-7 w-full text-xs`,
        "rounded border border-border bg-surface-deep px-2 font-mono text-text focus:border-accent focus:outline-none"
      )}
    />
  );
}

/**
 * A pick-one's options, one a line, as they may have commas in them. Set
 * as the field is left, or with Ctrl/Cmd+Enter; Escape, or nothing in it,
 * puts back what the vote has.
 */
function VoteLinesField({
  options,
  onOptions,
  escaped,
}: {
  options: readonly string[];
  onOptions: (options: readonly string[]) => void;
  escaped?: MutableRefObject<boolean>;
}) {
  const shown = options.join("\n");
  const [draft, setDraft] = useTypedDraft(shown);
  const commit = () => {
    if (escaped?.current) {
      escaped.current = false;
      setDraft(shown);
      return;
    }
    const next = parseVoteOptions(draft, "line");
    if (next.length === 0 || sameOptions(next, options)) {
      setDraft(shown);
      return;
    }
    setDraft(next.join("\n"));
    onOptions(next);
  };
  return (
    <label className="flex w-full flex-col gap-1 text-xs text-sub">
      Options, one a line
      <textarea
        aria-label="Vote options, one a line"
        rows={Math.min(8, Math.max(3, options.length + 1))}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            commit();
          } else if (e.key === "Escape") setDraft(shown);
        }}
        onBlur={commit}
        className="w-full resize-y rounded border border-border bg-surface-deep px-2 py-1.5 text-sm text-text focus:border-accent focus:outline-none"
      />
    </label>
  );
}

const VOTE_KIND_OPTIONS: readonly SegmentedOption<VoteKind>[] = VOTE_KINDS.map((k) => ({
  value: k.id,
  label: k.label,
  name: k.label,
  title: k.hint,
}));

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

const KANBAN_PRESET_OPTIONS: readonly SegmentedOption<string>[] = KANBAN_PRESETS.map((p) => ({
  value: String(p.count),
  label: String(p.count),
  name: `${p.count} columns`,
  title: p.hint,
}));

/**
 * Kanban column presets, for plain kanbans (not Sprint boards), and with
 * one selected, its columns to rename, add to and take away, and to make
 * a card in (`onAddCard`, the board's "+ Add card").
 */
export function KanbanSection({
  sel,
  onPatch,
  onAddCard,
}: SectionProps & { onAddCard?: (kanbanId: string, col: number) => void }) {
  const { kanbans } = sel;
  const sheet = useBarLayout() === "sheet";
  const columns = sharedValue(kanbans, (o) => JSON.stringify(o.columns ?? []));
  const preset = KANBAN_PRESETS.find((p) => JSON.stringify(p.columns) === columns);
  return (
    <div
      role="group"
      aria-label="Kanban"
      className={cn("flex items-center", sheet ? "flex-wrap gap-1" : "shrink-0 gap-0.5")}
    >
      <Segmented
        label="Kanban columns"
        options={KANBAN_PRESET_OPTIONS}
        value={preset ? String(preset.count) : null}
        onChange={(v) => {
          const p = KANBAN_PRESETS.find((x) => String(x.count) === v);
          if (!p) return;
          const objects = useWorkspaceStore.getState().whiteboardObjects ?? [];
          // Its cards go with their columns (lib/kanban-layout).
          onPatch(
            kanbans.flatMap((k) => {
              const patch = { columns: [...p.columns], columnLabels: [...p.labels] };
              const board = objects.filter((o) => o.boardId === k.boardId);
              return mergeEntries(
                [{ id: k.id, patch: patch as Partial<WhiteboardObject> }],
                relayoutEntries(k, { ...k, ...patch }, board)
              );
            })
          );
        }}
        className="font-mono"
      />
      {kanbans.length === 1 && (
        // By the kanban: a name or a limit typed for one's column is not another's.
        <KanbanColumnsEditor
          key={kanbans[0].id}
          kanban={kanbans[0]}
          onPatch={onPatch}
          onAddCard={onAddCard}
        />
      )}
    </div>
  );
}

/**
 * One kanban's columns, in a popover: each name to change (Enter or
 * leaving the field saves it, and Escape puts the old one back; a blank
 * one keeps the old), its limit on cards, a column to take away while nothing is in it (nor
 * locked right of it, which can't move left with it), and a new one at
 * the right end. Each is one undo step. A double-click on a column's
 * name on the board renames it too. Each column's "Add card" is its
 * "+ Add card" on the board, for the keyboard (Tab on the board moves
 * between objects, never into one).
 */
function KanbanColumnsEditor({
  kanban,
  onPatch,
  onAddCard,
}: {
  kanban: WhiteboardKanbanFrame;
  onPatch: PatchStyles;
  onAddCard?: (kanbanId: string, col: number) => void;
}) {
  const [open, setOpen] = useState(false);
  // Escape closes the popover before a name field's own keydown runs, by
  // putting focus back on Edit columns: the field's blur then must put
  // its old name back, not save what was typed (as SizeStepper's does).
  const cancelledRef = useRef(false);
  // An Escape with focus off the fields leaves no blur to clear it.
  useEffect(() => {
    if (open) cancelledRef.current = false;
  }, [open]);
  return (
    <BarPopover
      label="Columns"
      open={open}
      onOpenChange={setOpen}
      initialFocus={(root) => root?.querySelector("input") ?? null}
      onEscape={() => {
        cancelledRef.current = true;
      }}
      data-testid="kanban-columns-popover"
      className="w-[min(20rem,calc(100vw-1.5rem))] max-w-none"
      trigger={
        <ChipButton label="Edit columns" title="Rename, add or remove columns">
          <Columns3 className="h-3.5 w-3.5" aria-hidden="true" />
        </ChipButton>
      }
    >
      <KanbanColumnsPanel
        kanban={kanban}
        onPatch={onPatch}
        onAddCard={onAddCard}
        cancelledRef={cancelledRef}
      />
    </BarPopover>
  );
}

/** "2 cards", or "3 items" when not all of them are cards. */
function countOf(items: readonly WhiteboardObject[]): string {
  const n = items.length;
  const what = items.every((o) => o.type === "card") ? "card" : "item";
  return `${n} ${what}${n === 1 ? "" : "s"}`;
}

const COLUMN_FIELD =
  "min-w-0 flex-1 rounded border border-border bg-surface-deep px-2 py-1 text-sm text-text focus:border-accent focus:outline-none pointer-coarse:min-h-11";
const COLUMN_BUTTON = cn(
  "flex h-7 w-7 shrink-0 items-center justify-center rounded transition-colors disabled:opacity-40 aria-disabled:opacity-40",
  TOUCH,
  IDLE
);

function KanbanColumnsPanel({
  kanban: k,
  onPatch,
  onAddCard,
  cancelledRef,
}: {
  kanban: WhiteboardKanbanFrame;
  onPatch: PatchStyles;
  onAddCard?: (kanbanId: string, col: number) => void;
  cancelledRef: MutableRefObject<boolean>;
}) {
  const objects = useWorkspaceStore((s) => s.whiteboardObjects);
  const onBoard = useMemo(
    () => (objects ?? []).filter((o) => o.boardId === k.boardId),
    [objects, k.boardId]
  );
  const [name, setName] = useState("");
  // Why the column last pressed stays: shown, as a finger never sees a
  // tooltip (nor does every browser over a dimmed button).
  const [note, setNote] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const newNameRef = useRef<HTMLInputElement>(null);
  // The row whose Remove takes focus once a column has gone (the one that
  // was next, or the new last): its own row went with the button.
  const focusRowRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    const row = focusRowRef.current;
    if (row === null) return;
    focusRowRef.current = null;
    const removes = listRef.current?.querySelectorAll<HTMLElement>("[data-remove-column]");
    if (removes && removes.length > 0) removes[Math.min(row, removes.length - 1)].focus();
  }, [k.columns.length]);
  const full = k.columns.length >= KANBAN_MAX_COLUMNS;
  const add = () => {
    const patch = addColumnPatch(k, name);
    if (!patch) return;
    onPatch([{ id: k.id, patch: patch as Partial<WhiteboardObject> }]);
    setName("");
    setNote(null);
    // From the Add button, which turns off with the name cleared.
    newNameRef.current?.focus();
  };
  return (
    <div className="flex flex-col gap-1.5">
      <ul ref={listRef} aria-label="Columns" className="flex flex-col gap-1">
        {k.columns.map((key, i) => {
          const label = columnLabel(k, i);
          const items = columnItems(k, i, onBoard);
          const locked = items.length > 0 ? [] : lockedRightOf(k, i, onBoard);
          const why =
            k.columns.length <= 1
              ? "A kanban keeps one column at least"
              : items.length > 0
                ? `Move its ${countOf(items)} out first`
                : locked.length > 0
                  ? `Unlock ${countOf(locked)} right of it first`
                  : null;
          return (
            <li key={key} className="flex items-center gap-1">
              <ColumnNameField
                kanban={k}
                index={i}
                label={label}
                onPatch={onPatch}
                cancelledRef={cancelledRef}
              />
              <ColumnLimitField
                kanban={k}
                index={i}
                label={label}
                onPatch={onPatch}
                cancelledRef={cancelledRef}
              />
              {onAddCard && (
                <button
                  type="button"
                  aria-label={`Add card to ${label}`}
                  title="Add card"
                  // Its title opens on the board: the bar goes for the edit.
                  onClick={() => onAddCard(k.id, i)}
                  className={COLUMN_BUTTON}
                >
                  <SquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                data-remove-column
                aria-label={`Remove column ${label}`}
                title={why ?? `Remove ${label}`}
                // Pressed, it says why it stays (aria-disabled keeps it
                // pressable, and in the Tab order).
                aria-disabled={why !== null || undefined}
                onClick={() => {
                  if (why !== null) {
                    setNote(`${label}: ${why}`);
                    return;
                  }
                  const entries = removeColumnEntries(k, i, onBoard);
                  if (!entries) return;
                  setNote(null);
                  focusRowRef.current = i;
                  onPatch(entries);
                }}
                className={COLUMN_BUTTON}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      <p role="status" className={cn("text-xs text-sub", !note && "sr-only")}>
        {note}
      </p>
      <form
        className="flex items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          ref={newNameRef}
          type="text"
          aria-label="New column name"
          placeholder={full ? `${KANBAN_MAX_COLUMNS} columns at most` : "New column"}
          disabled={full}
          maxLength={MAX_SHORT_LEN}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={COLUMN_FIELD}
        />
        <button
          type="submit"
          aria-label="Add column"
          title="Add column"
          disabled={full || name.trim() === ""}
          className={COLUMN_BUTTON}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}

/**
 * A column's work-in-progress limit: the most cards the team wants in it.
 * Blank for none. Enter or leaving the field sets it, and Escape puts the
 * old one back. It never stops a card: the column's count is marked once
 * it's over (kanban-object).
 */
function ColumnLimitField({
  kanban: k,
  index: i,
  label,
  onPatch,
  cancelledRef,
}: {
  kanban: WhiteboardKanbanFrame;
  index: number;
  label: string;
  onPatch: PatchStyles;
  cancelledRef: MutableRefObject<boolean>;
}) {
  const limit = columnLimit(k, i);
  const shown = limit === null ? "" : String(limit);
  const [draft, setDraft] = useTypedDraft(shown);
  const commit = (field: HTMLInputElement) => {
    // "3-" reads as "" here, as a blank does: it's no number, not no limit.
    if (field.validity.badInput) {
      field.value = shown;
      setDraft(shown);
      return;
    }
    const typed = draft.trim();
    const n = typed === "" ? null : Number(typed);
    const patch =
      cancelledRef.current || (n !== null && !(Number.isFinite(n) && n >= 1))
        ? null
        : limitPatch(k, i, n);
    if (!patch) {
      setDraft(shown);
      return;
    }
    // Enter keeps the cursor here: the field reads as the whole number set.
    setDraft(String(columnLimit({ ...k, ...patch }, i) ?? ""));
    onPatch([{ id: k.id, patch: patch as Partial<WhiteboardObject> }]);
  };
  return (
    <input
      type="number"
      inputMode="numeric"
      min={1}
      max={COLUMN_LIMIT_MAX}
      step={1}
      aria-label={`Card limit for ${label}`}
      title="Most cards this column should hold (blank for no limit)"
      placeholder="Limit"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        commit(e.currentTarget);
      }}
      onBlur={(e) => commit(e.currentTarget)}
      className={cn(COLUMN_FIELD, "w-[3.75rem] flex-none px-1.5 text-center")}
    />
  );
}

/**
 * A column's name. Enter saves it and keeps focus here (the next Tab goes
 * on to its Remove); leaving the field saves it too; Escape puts the old
 * name back as the popover closes. Only a name typed here is saved: a new
 * name from elsewhere (a peer, the board) shows at once, unless one typed
 * here is waiting, and a field only focused (the popover opens in the
 * first) saves nothing over it.
 */
function ColumnNameField({
  kanban: k,
  index: i,
  label,
  onPatch,
  cancelledRef,
}: {
  kanban: WhiteboardKanbanFrame;
  index: number;
  label: string;
  onPatch: PatchStyles;
  cancelledRef: MutableRefObject<boolean>;
}) {
  const [draft, setDraft] = useState(label);
  // Typed in since it was last saved or put back.
  const typedRef = useRef(false);
  useEffect(() => {
    if (!typedRef.current) setDraft(label);
  }, [label]);
  const commit = () => {
    if (!typedRef.current) return;
    typedRef.current = false;
    const patch = renameColumnPatch(k, i, draft);
    if (patch) onPatch([{ id: k.id, patch: patch as Partial<WhiteboardObject> }]);
    else setDraft(label);
  };
  const putBack = () => {
    typedRef.current = false;
    setDraft(label);
  };
  return (
    <input
      type="text"
      aria-label={`Column ${i + 1} name`}
      value={draft}
      maxLength={MAX_SHORT_LEN}
      onChange={(e) => {
        typedRef.current = true;
        setDraft(e.target.value);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        } else if (e.key === "Escape") {
          putBack();
        }
      }}
      onBlur={() => {
        if (cancelledRef.current) {
          cancelledRef.current = false;
          putBack();
        } else {
          commit();
        }
      }}
      className={COLUMN_FIELD}
    />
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
