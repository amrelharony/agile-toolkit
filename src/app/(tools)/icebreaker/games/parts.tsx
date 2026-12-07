"use client";

import type { ReactNode } from "react";
import { MonitorPlay, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import { GAME_TAB_ONLY_LINE, ICEBREAKER_SAVED_LINE } from "@/lib/site/icebreaker-disclosure";
import { cn } from "@/lib/utils";

/** The most anyone can count for one option. */
export const COUNT_MAX = 999;

/** A count as typed: a whole number 0–999, or null when the box is empty or isn't one. */
export function readCount(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.min(COUNT_MAX, Math.floor(n)) : null;
}

/** "Play on this screen" and, where the game can, "Play on everyone's phones". */
export function PlayButtons({
  onHere,
  onLive,
  disabledReason,
  note,
}: {
  onHere: () => void;
  /** Absent: the game plays on this screen only. */
  onLive?: () => void;
  /** Why nothing can start yet; shown once, and both buttons are off. */
  disabledReason?: string | null;
  note?: ReactNode;
}) {
  const off = Boolean(disabledReason);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="gap-1" disabled={off} onClick={onHere}>
          <MonitorPlay aria-hidden="true" />
          Play on this screen
        </Button>
        {onLive && (
          <Button type="button" variant="outline" className="gap-1" disabled={off} onClick={onLive}>
            <Radio aria-hidden="true" />
            Play on everyone&apos;s phones
          </Button>
        )}
      </div>
      {disabledReason && <p className="text-xs text-sub">{disabledReason}</p>}
      {!disabledReason && note && <p className="text-xs text-sub">{note}</p>}
    </div>
  );
}

/** The game lists' saving line, for the visitor or the owner, once that is known. */
export function SavedLine({ className }: { className?: string }) {
  const { settled, isOwner } = useOwnerState();
  if (!settled) return null;
  return (
    <p className={cn("text-xs text-sub", className)}>
      {isOwner ? ICEBREAKER_SAVED_LINE.owner : ICEBREAKER_SAVED_LINE.visitor}
    </p>
  );
}

/** Names, statements and scores typed for a game stay in this tab. */
export function TabOnlyLine({ className }: { className?: string }) {
  return <p className={cn("text-xs text-sub", className)}>{GAME_TAB_ONLY_LINE}</p>;
}

/** A count box for one option ("Hands for tea"). */
export function CountField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm text-text">
      <span className="min-w-0 break-words">{label}</span>
      <Input
        type="number"
        inputMode="numeric"
        min={0}
        max={COUNT_MAX}
        step={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-24"
      />
    </label>
  );
}

/** Bars for counts per option, with each count beside its label. */
export function CountBars({
  labels,
  counts,
  caption,
}: {
  labels: readonly string[];
  counts: readonly number[];
  caption: string;
}) {
  const max = Math.max(1, ...counts);
  return (
    <figure className="space-y-1.5">
      <figcaption className="sr-only">{caption}</figcaption>
      <ul className="space-y-1.5" aria-label={caption}>
        {labels.map((label, i) => (
          <li
            key={label}
            className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] items-center gap-2"
          >
            <span className="min-w-0 break-words text-xs text-sub">{label}</span>
            <span className="flex min-w-0 items-center gap-2">
              <span
                className="h-3 rounded-sm bg-accent-cyan"
                style={{ width: `${Math.round(((counts[i] ?? 0) / max) * 100)}%` }}
                aria-hidden="true"
              />
              <span className="font-data text-xs text-text">{counts[i] ?? 0}</span>
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
