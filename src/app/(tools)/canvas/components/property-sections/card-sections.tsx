"use client";

/**
 * A card's quick fields on the bar: its accent, and a chip each for who
 * has it, when it's due, its points and its column. A chip shows the
 * value, or what it's for while there's none, and opens a small editor;
 * with several cards selected it sets them all, as one undo step. The
 * rest (the description, the tags) is in the card's Details. What a change
 * writes is the board's `cardEdit` (lib/card-edit): a Sprint board
 * card's story takes it, and another column's status moves the card there.
 */

import { useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { CalendarDays, Columns3, Hash, User } from "lucide-react";
import type { WhiteboardCard } from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { cn } from "@/lib/utils";
import { useBoardPeopleStore } from "../../lib/board-people";
import { dayFromNow, dueDay, dueFromDay, dueLabel, isOverdue } from "../../lib/card-due";
import { CARD_COLOR } from "../../lib/create-object";
import { ASSIGNEE_MAX, ASSIGNEE_TOO_LONG } from "../../lib/word-limits";
import {
  PAINT_COLORS,
  PaletteRow,
  TOUCH,
  colorName,
  patchAll,
  sharedValue,
  type SectionProps,
} from "./shared";
import { BarPopover, ChipButton, IDLE, PRESSED, ToggleButton, useBarLayout } from "./primitives";

/** What the chips reach the board through (lib/card-edit). */
export interface CardEdit {
  /** Sets `patch` on every one of `cards`. */
  patch: (cards: readonly WhiteboardCard[], patch: Partial<WhiteboardCard>) => void;
  /** The columns a card can go to, or null for one in no kanban. */
  columns: (card: WhiteboardCard) => readonly { value: string; label: string }[] | null;
}

type CardProps = Pick<SectionProps, "sel"> & { edit: CardEdit };

const FIELD =
  "min-w-0 flex-1 rounded border border-border bg-surface-deep px-2 py-1 text-sm text-text focus:border-accent focus:outline-none pointer-coarse:min-h-11";
const ROW = cn(
  "flex min-h-8 w-full items-center rounded px-2 text-left text-sm transition-colors pointer-coarse:min-h-11"
);
const PLAIN = cn("rounded px-2 py-1 text-xs transition-colors", TOUCH, IDLE);

/** The value every card has: undefined for none on all of them, null when they differ. */
function shared<T>(cards: readonly WhiteboardCard[], of: (c: WhiteboardCard) => T): T | null {
  const first = of(cards[0]);
  return cards.every((c) => of(c) === first) ? first : null;
}

/** A field's chip and its popover; in the phone's sheet, the editor itself. */
function FieldChip({
  label,
  empty,
  shown,
  mixed,
  icon,
  late = false,
  className,
  children,
}: {
  /** The field's name ("Assignee"). */
  label: string;
  /** What the chip says while there's none ("Assign"). */
  empty: string;
  shown: string | null;
  mixed: boolean;
  icon: ReactNode;
  /** Past its day: the value in the warning colour, and said so. */
  late?: boolean;
  className?: string;
  children: (close: () => void) => ReactNode;
}) {
  const sheet = useBarLayout() === "sheet";
  const [open, setOpen] = useState(false);
  if (sheet) return <div className="flex w-full flex-col gap-1.5">{children(() => {})}</div>;
  const value = mixed ? "Mixed" : (shown ?? "none");
  return (
    <BarPopover
      label={label}
      open={open}
      onOpenChange={setOpen}
      className={cn("flex flex-col gap-1.5", className)}
      data-testid={`card-${label.toLowerCase().replace(/\s+/g, "-")}-popover`}
      trigger={
        <ChipButton
          label={`${label}: ${value}${late ? ", overdue" : ""}`}
          title={mixed || shown ? `${label}: ${value}${late ? " (overdue)" : ""}` : empty}
          chevron={false}
          className="gap-1 px-1.5"
        >
          {icon}
          <span
            className={cn(
              "max-w-[7rem] truncate",
              !mixed && !shown && "text-sub",
              late && "text-danger"
            )}
          >
            {mixed ? "Mixed" : (shown ?? empty)}
          </span>
        </ChipButton>
      }
    >
      {/* Afresh each time it opens: what was typed and left goes. */}
      {children(() => setOpen(false))}
    </BarPopover>
  );
}

/** The card's accent: one dot, its colours behind it. */
export function CardAccentSection({ sel, onPatch }: SectionProps) {
  const { cards } = sel;
  const sheet = useBarLayout() === "sheet";
  const [open, setOpen] = useState(false);
  const current = sharedValue(cards, (o) => o.color ?? CARD_COLOR);
  const row = (
    <PaletteRow
      label="Accent"
      colors={PAINT_COLORS}
      current={current}
      onPick={(c) => {
        patchAll(onPatch, cards, { color: c } as Partial<WhiteboardCard>);
        setOpen(false);
      }}
    />
  );
  if (sheet) return row;
  const name = current === null ? "Mixed" : colorName(current);
  return (
    <BarPopover
      label="Accent"
      open={open}
      onOpenChange={setOpen}
      data-testid="card-accent-popover"
      trigger={
        <ChipButton label={`Accent: ${name}`}>
          <span
            aria-hidden="true"
            className="h-3.5 w-3.5 rounded-full border border-black/20"
            style={{ background: current ?? "linear-gradient(90deg, #00f0ff 50%, #f59e0b 50%)" }}
          />
        </ChipButton>
      }
    >
      {row}
    </BarPopover>
  );
}

const ICON = "h-3.5 w-3.5 shrink-0";
/** Most names offered at once: a longer list is typed into. */
const MAX_NAMES = 8;

/** Who has the card: the team, whoever is on the board, or any name typed. */
export function CardAssigneeSection({ sel, edit }: CardProps) {
  const { cards } = sel;
  const who = shared(cards, (c) => c.assignee || undefined);
  return (
    <FieldChip
      label="Assignee"
      empty="Assign"
      shown={who ?? null}
      mixed={who === null}
      icon={<User className={ICON} aria-hidden="true" />}
      className="w-56"
    >
      {(close) => (
        <AssigneePicker
          current={who ?? null}
          onPick={(name) => {
            edit.patch(cards, { assignee: name ?? undefined });
            close();
          }}
        />
      )}
    </FieldChip>
  );
}

function AssigneePicker({
  current,
  onPick,
}: {
  current: string | null;
  onPick: (name: string | null) => void;
}) {
  const team = useWorkspaceStore((s) => s.teamMembers);
  const people = useBoardPeopleStore((s) => s.people);
  const [typed, setTyped] = useState("");
  // An Assign stopped at a name that is too long: said until it is cut.
  const [refused, setRefused] = useState(false);
  const tooLong = refused && typed.trim().length > ASSIGNEE_MAX;
  const errorId = useId();
  const names = useMemo(() => {
    const seen = new Map<string, string>();
    const all = [
      ...(team ?? []).map((m) => m.name),
      ...Array.from(people.values(), (p) => p.name),
      ...(current ? [current] : []),
    ];
    for (const raw of all) {
      const name = raw?.trim();
      // A visitor nobody has named yet is no one to give a card to.
      if (!name || name === "Anonymous" || seen.has(name.toLowerCase())) continue;
      seen.set(name.toLowerCase(), name);
    }
    return Array.from(seen.values());
  }, [team, people, current]);
  const q = typed.trim().toLowerCase();
  const found = names.filter((n) => n.toLowerCase().includes(q)).slice(0, MAX_NAMES);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = typed.trim();
    // A teammate's name typed any way is that teammate's.
    const teammate = names.find((n) => n.toLowerCase() === q);
    if (!teammate && name.length > ASSIGNEE_MAX) setRefused(true);
    else if (name) onPick(teammate ?? name);
  };
  return (
    <>
      <form onSubmit={submit} className="flex items-center gap-1">
        <input
          type="text"
          aria-label="Assignee name"
          placeholder="Name"
          aria-invalid={tooLong || undefined}
          aria-describedby={tooLong ? errorId : undefined}
          enterKeyHint="done"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          className={FIELD}
        />
        <button type="submit" disabled={!typed.trim()} className={cn(PLAIN, "disabled:opacity-40")}>
          Assign
        </button>
      </form>
      {tooLong && (
        <p id={errorId} role="alert" className="text-xs text-danger">
          {ASSIGNEE_TOO_LONG}
        </p>
      )}
      {found.length > 0 && (
        <ul aria-label="People" className="flex flex-col">
          {found.map((n) => (
            <li key={n}>
              <button
                type="button"
                aria-pressed={n === current}
                onClick={() => onPick(n)}
                className={cn(ROW, n === current ? PRESSED : IDLE)}
              >
                <span className="truncate">{n}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {current && (
        <button type="button" onClick={() => onPick(null)} className={cn(ROW, IDLE)}>
          Unassign
        </button>
      )}
    </>
  );
}

const QUICK_DAYS: readonly { label: string; days: number }[] = [
  { label: "Today", days: 0 },
  { label: "Tomorrow", days: 1 },
  { label: "In a week", days: 7 },
  { label: "In 2 weeks", days: 14 },
];

/** When the card is due: a day picked or typed, or one of the usual ones. */
export function CardDueSection({ sel, edit }: CardProps) {
  const { cards } = sel;
  const day = shared(cards, (c) => dueDay(c.due) ?? undefined);
  const late = cards.length === 1 && isOverdue(cards[0]);
  return (
    <FieldChip
      label="Due date"
      empty="Due"
      shown={day ? dueLabel(day) : null}
      mixed={day === null}
      late={late}
      icon={<CalendarDays className={ICON} aria-hidden="true" />}
      className="w-56"
    >
      {(close) => {
        const pick = (next: string | null) => {
          edit.patch(cards, { due: next ? dueFromDay(next) : undefined });
          close();
        };
        return (
          <>
            <DueField day={day ?? ""} onDay={pick} />
            <div className="grid grid-cols-2 gap-1">
              {QUICK_DAYS.map((q) => {
                const at = dayFromNow(q.days);
                return (
                  <button
                    key={q.label}
                    type="button"
                    aria-pressed={at === day}
                    onClick={() => pick(at)}
                    className={cn(ROW, at === day ? PRESSED : IDLE)}
                  >
                    {q.label}
                  </button>
                );
              })}
            </div>
            {day !== undefined && (
              <button type="button" onClick={() => pick(null)} className={cn(ROW, IDLE)}>
                Remove date
              </button>
            )}
          </>
        );
      }}
    </FieldChip>
  );
}

/**
 * The day, typed or picked from the browser's own calendar. Typing a year
 * passes through whole other years ("0002"), so it's set on Enter or on
 * leaving the field, not with each key.
 */
function DueField({ day, onDay }: { day: string; onDay: (day: string) => void }) {
  const [draft, setDraft] = useState(day);
  const set = () => {
    if (draft && draft !== day && dueDay(draft)) onDay(draft);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        set();
      }}
      className="flex items-center gap-1"
    >
      <input
        type="date"
        aria-label="Due date"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        className={FIELD}
      />
      <button
        type="submit"
        disabled={!draft || draft === day}
        className={cn(PLAIN, "disabled:opacity-40")}
      >
        Set
      </button>
    </form>
  );
}

const QUICK_POINTS = [1, 2, 3, 5, 8, 13] as const;

/** The card's points: the usual ones to press, or any other typed. */
export function CardPointsSection({ sel, edit }: CardProps) {
  const { cards } = sel;
  const points = shared(cards, (c) => c.points);
  return (
    <FieldChip
      label="Points"
      empty="Points"
      shown={typeof points === "number" ? String(points) : null}
      mixed={points === null}
      icon={<Hash className={ICON} aria-hidden="true" />}
    >
      {(close) => {
        const pick = (next: number | undefined) => {
          edit.patch(cards, { points: next });
          close();
        };
        return (
          <>
            <div role="group" aria-label="Points" className="flex items-center gap-0.5 font-mono">
              {QUICK_POINTS.map((n) => (
                <ToggleButton
                  key={n}
                  label={`${n} point${n === 1 ? "" : "s"}`}
                  pressed={points === n}
                  onClick={() => pick(n)}
                >
                  {n}
                </ToggleButton>
              ))}
            </div>
            <PointsField points={points ?? undefined} onPoints={pick} />
          </>
        );
      }}
    </FieldChip>
  );
}

function PointsField({
  points,
  onPoints,
}: {
  points: number | undefined;
  onPoints: (n: number | undefined) => void;
}) {
  const [draft, setDraft] = useState(points === undefined ? "" : String(points));
  const n = Number(draft);
  const good = draft.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= 1000;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (good) onPoints(n);
      }}
      className="flex items-center gap-1"
    >
      <input
        type="number"
        inputMode="decimal"
        min={0}
        max={1000}
        step="any"
        aria-label="Other points"
        placeholder="Other"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        className={cn(FIELD, "w-20")}
      />
      <button
        type="submit"
        disabled={!good || n === points}
        className={cn(PLAIN, "disabled:opacity-40")}
      >
        Set
      </button>
      {points !== undefined && (
        <button type="button" onClick={() => onPoints(undefined)} className={PLAIN}>
          Clear
        </button>
      )}
    </form>
  );
}

/** The columns every one of `cards` can go to, or null when they aren't all in one kanban's. */
export function sharedColumns(cards: readonly WhiteboardCard[], edit: CardEdit) {
  const each = cards.map((c) => edit.columns(c));
  const first = JSON.stringify(each[0] ?? null);
  return each.every((c) => JSON.stringify(c) === first) ? (each[0] ?? null) : null;
}

/**
 * The column a card in a kanban is in, and the ones it can go to: the
 * keyboard's way of dragging it there. Shown for cards in one (sharedColumns).
 */
export function CardColumnSection({ sel, edit }: CardProps) {
  const { cards } = sel;
  const choices = sharedColumns(cards, edit) ?? [];
  const status = shared(cards, (c) => c.status);
  const at = choices.find((c) => c.value === status);
  return (
    <FieldChip
      label="Column"
      empty="Column"
      shown={at?.label ?? null}
      mixed={status === null}
      icon={<Columns3 className={ICON} aria-hidden="true" />}
      className="w-48"
    >
      {(close) => (
        <ul aria-label="Columns" className="flex flex-col">
          {choices.map((c) => (
            <li key={c.value}>
              <button
                type="button"
                aria-pressed={c.value === status}
                onClick={() => {
                  if (c.value !== status) edit.patch(cards, { status: c.value });
                  close();
                }}
                className={cn(ROW, c.value === status ? PRESSED : IDLE)}
              >
                <span className="truncate">{c.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </FieldChip>
  );
}
