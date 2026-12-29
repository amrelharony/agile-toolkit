"use client";

import type { ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import { EVERY_PHONE, THIS_SCREEN } from "@/lib/ink/drawings/options/icebreaker";
import { outlined } from "@/lib/ink/unpainted";
import { GAME_TAB_ONLY_LINE, ICEBREAKER_SAVED_LINE } from "@/lib/site/icebreaker-disclosure";
import { cn } from "@/lib/utils";

const THIS_SCREEN_OFF = outlined(THIS_SCREEN);
const EVERY_PHONE_OFF = outlined(EVERY_PHONE);

/** The size of the picture beside each way to play. */
const PLACE = "h-11 w-11 shrink-0 sm:h-14 sm:w-14";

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
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <span className="inline-flex min-w-0 items-center gap-2">
          <InkArt drawing={off ? THIS_SCREEN_OFF : THIS_SCREEN} still rich className={PLACE} />
          <Button
            type="button"
            className="h-auto min-h-11 min-w-0 whitespace-normal py-2 md-fine:h-auto md-fine:min-h-9"
            disabled={off}
            onClick={onHere}
          >
            Play on this screen
          </Button>
        </span>
        {onLive && (
          <span className="inline-flex min-w-0 items-center gap-2">
            <InkArt drawing={off ? EVERY_PHONE_OFF : EVERY_PHONE} still rich className={PLACE} />
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-11 min-w-0 whitespace-normal py-2 md-fine:h-auto md-fine:min-h-9"
              disabled={off}
              onClick={onLive}
            >
              Play on everyone&apos;s phones
            </Button>
          </span>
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

/** A count box for one option ("Hands for tea"). Boxes side by side end on one line. */
export function CountField({
  label,
  value,
  onChange,
  className,
}: {
  label: ReactNode;
  value: string;
  onChange: (text: string) => void;
  className?: string;
}) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1 text-sm text-text", className)}>
      <span className="min-w-0 flex-1 break-words">{label}</span>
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

/** Counts per option in words, for a screen reader: on the page a picture shows them. */
export function CountList({
  labels,
  counts,
  caption,
}: {
  labels: readonly string[];
  counts: readonly number[];
  caption: string;
}) {
  return (
    <figure className="sr-only">
      <figcaption>{caption}</figcaption>
      <ul aria-label={caption}>
        {labels.map((label, i) => (
          <li key={label}>
            {label} {counts[i] ?? 0}
          </li>
        ))}
      </ul>
    </figure>
  );
}
