"use client";

/**
 * "Kudos from Sprint 12", in the Write phase: the kudos the team gave
 * during the sprint, and one button that adds the ones not on the board yet
 * as cards in the appreciations column (with Undo). A kudos already added
 * says so, and is never added twice.
 */

import { useEffect, useId, useRef } from "react";
import { HeartHandshake } from "lucide-react";
import { InkTick } from "@/components/ink/ink-tick";
import { OwnerBadge } from "@/components/retro/owner-badge";
import { Button } from "@/components/ui/button";
import { nib } from "@/lib/ink/draft";
import { kudosOnBoard, type SprintKudos } from "../kudos";
import type { RetroCard } from "../types";

/** From the one who gave it to the one who got it. */
const GIVEN = nib("M2.4 8.6Q11 6.6 20.6 8M15.8 3.2L21 8L16.2 12.8", 2, 3);

/** Kudos listed before the rest fold into "and N more". */
const SHOWN = 5;

export function KudosSeed({
  sprintName,
  kudos,
  cards,
  columnLabel,
  onAdd,
}: {
  sprintName: string;
  kudos: readonly SprintKudos[];
  cards: readonly RetroCard[];
  /** The column they go in (retroColumnFor's appreciation column). */
  columnLabel: string;
  /** Add these kudos as cards. */
  onAdd: (kudos: SprintKudos[]) => void;
}) {
  const headingId = useId();
  const onBoard = kudosOnBoard(cards);
  const pending = kudos.filter((k) => !onBoard.has(k.id));
  // The add button goes once every kudos is on the board: focus moves to
  // the line that says so, not to the top of the page.
  const allAddedRef = useRef<HTMLParagraphElement>(null);
  const focusAfterAdd = useRef(false);
  useEffect(() => {
    if (!focusAfterAdd.current) return;
    focusAfterAdd.current = false;
    if (pending.length === 0) allAddedRef.current?.focus();
  });
  if (kudos.length === 0) return null;
  const shown = kudos.slice(0, SHOWN);
  const rest = kudos.length - shown.length;

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-2 rounded-lg border border-border bg-card p-3"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <HeartHandshake className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
        <h2 id={headingId} className="min-w-0 text-sm font-semibold text-text">
          Kudos from {sprintName}
        </h2>
        <span className="text-xs text-sub">
          {kudos.length} given during the sprint: appreciations the team already wrote.
        </span>
      </div>
      <ul className="space-y-1.5">
        {shown.map((k) => (
          <li
            key={k.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border bg-cardH px-2.5 py-1.5 text-sm"
          >
            <span className="flex shrink-0 items-center gap-0.5" aria-hidden="true">
              <OwnerBadge name={k.fromName} className="h-8 w-8" />
              <svg viewBox="0 0 24 16" className="h-4 w-6" focusable="false">
                <path className="ink-fill-ink" d={GIVEN} />
              </svg>
              <OwnerBadge name={k.toName} className="h-8 w-8" />
            </span>
            <span className="min-w-0 flex-1 basis-40 break-words text-text">
              <span className="font-medium">To {k.toName}</span>
              <span className="text-sub"> from {k.fromName}: </span>
              {k.message}
            </span>
            {onBoard.has(k.id) && (
              <span className="inline-flex items-center gap-1 text-xs text-success">
                <InkTick still />
                On the board
              </span>
            )}
          </li>
        ))}
      </ul>
      {rest > 0 && <p className="text-xs text-sub">And {rest} more.</p>}
      {pending.length > 0 ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-auto max-w-full whitespace-normal py-1.5 text-left [overflow-wrap:anywhere] md-fine:h-auto"
          onClick={() => {
            focusAfterAdd.current = true;
            onAdd(pending);
          }}
        >
          Add {pending.length} kudos as {pending.length === 1 ? "a card" : "cards"} in {columnLabel}
        </Button>
      ) : (
        <p
          ref={allAddedRef}
          tabIndex={-1}
          className="rounded-sm text-xs text-sub focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Every kudos is on the board, in {columnLabel}.
        </p>
      )}
    </section>
  );
}
