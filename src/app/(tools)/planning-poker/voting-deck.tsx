"use client";

/**
 * Playing cards and the voting deck.
 *
 * The deck is one radiogroup of card buttons with a roving tab stop. The
 * facilitator's own "Your vote" deck and the deck they open for each
 * player in facilitator mode are the same component; a player's deck never
 * marks a card as checked, so their face-down vote can't be read off it.
 */

import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { ChosenTick } from "@/components/ink/choice-picture";
import { CardArt, CardBack, cardLevel, drawnOnly } from "@/components/ink/play-card";
import { cn } from "@/lib/utils";

function CardFace({
  value,
  faceDown,
  selected,
  small,
}: {
  value: string;
  faceDown: boolean;
  selected: boolean;
  small: boolean;
}) {
  if (faceDown) return <CardBack />;
  // A mug says it all: its emoji stays for a screen reader, and for search.
  const drawn = drawnOnly(value);
  return (
    <>
      <CardArt value={value} selected={selected} />
      <span
        className={[
          "font-data font-bold tabular-nums leading-none z-10",
          drawn ? "sr-only" : faceSize(value, small),
          selected ? "text-accent" : "text-text",
        ].join(" ")}
      >
        {value}
      </span>
    </>
  );
}

/**
 * How big a card's face is written. A deck of your own can hold words, up to
 * 32 characters ("Medium", "Too big to say"): they get smaller, then break,
 * so they stay on their card and off the next one.
 */
function faceSize(value: string, small: boolean): string {
  const longest = Math.max(...value.split(/\s+/).map((w) => w.length));
  if (longest <= 3 && value.length <= 7) return small ? "text-sm" : "text-2xl";
  const wraps = "min-w-0 text-center [overflow-wrap:anywhere]";
  // "Medium" is the longest word that still fits a small card on one line.
  if (small) return `${wraps} line-clamp-5 text-xs tracking-tight`;
  return `${wraps} px-0.5 ${longest <= 5 ? "text-base" : longest <= 7 ? "text-sm" : "text-xs"}`;
}

/**
 * A card in the voting deck when `onSelect` is given — a real button with
 * radio semantics inside the deck's radiogroup, so it's reachable and
 * operable from the keyboard. Without `onSelect` it's a read-only card
 * (other participants' face-down or revealed votes).
 */
export function PlayingCard({
  value,
  faceDown = false,
  selected = false,
  onSelect,
  small = false,
  rotation = 0,
  tabIndex,
  buttonRef,
}: {
  value: string;
  faceDown?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  small?: boolean;
  rotation?: number;
  tabIndex?: number;
  buttonRef?: (el: HTMLButtonElement | null) => void;
}) {
  const w = small ? 48 : 64;
  const h = small ? 68 : 90;
  const className = [
    "relative rounded-[9px] border-2 flex items-center justify-center shrink-0 select-none",
    // A number stands in the corners too, as on a real card, where it has room.
    !faceDown && !small && cardLevel(value) !== null && "play-index",
    onSelect
      ? "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
      : "cursor-default",
    faceDown
      ? "bg-card border-text/70"
      : selected
        ? "bg-card border-accent shadow-lg"
        : "bg-card border-text/70 hover:border-accent",
  ]
    .filter(Boolean)
    .join(" ");
  const face = <CardFace value={value} faceDown={faceDown} selected={selected} small={small} />;

  if (!onSelect) {
    return (
      <motion.div
        animate={{ rotate: rotation, scale: selected ? 1.12 : 1 }}
        transition={{ type: "spring", stiffness: 300, damping: 20 }}
        style={{ width: w, height: h, rotate: rotation }}
        className={className}
        data-index={value}
      >
        {face}
      </motion.div>
    );
  }

  return (
    <motion.button
      ref={buttonRef}
      type="button"
      role="radio"
      aria-checked={selected}
      tabIndex={tabIndex}
      onClick={onSelect}
      whileHover={{ y: -8, scale: 1.05 }}
      whileTap={{ scale: 0.97 }}
      animate={{ rotate: rotation, scale: selected ? 1.12 : 1 }}
      transition={{ type: "spring", stiffness: 300, damping: 20 }}
      style={{ width: w, height: h, rotate: rotation }}
      className={className}
      data-index={value}
    >
      {face}
      {selected && <ChosenTick className="absolute -right-2.5 -top-2.5 z-10 h-6 w-6" />}
    </motion.button>
  );
}

/** A revealed card on the big screen, read from across a room. */
export function BigCard({ value }: { value: string }) {
  const long = value.trim().length;
  return (
    <span className="relative flex h-[8.4rem] w-24 shrink-0 items-center justify-center overflow-hidden rounded-[13px] border-[3px] border-text/80 bg-card shadow-lg">
      <CardArt value={value} />
      <span
        className={cn(
          "relative min-w-0 px-1 text-center font-data font-bold leading-none text-text [overflow-wrap:anywhere]",
          drawnOnly(value)
            ? "sr-only"
            : long <= 2
              ? "text-5xl"
              : long <= 3
                ? "text-4xl"
                : long <= 6
                  ? "text-xl"
                  : "text-base"
        )}
      >
        {value}
      </span>
    </span>
  );
}

/** The place on the table of someone who hasn't played a card: its outline, no card. */
export function EmptyCardPlace({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-empty-place=""
      className={cn(
        "block h-[68px] w-12 shrink-0 rounded-[9px] border-2 border-dashed border-sub",
        className
      )}
    />
  );
}

/** A card's back beside a line of text: a vote is in, and stays face down. */
export function MiniCardBack({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative block h-6 w-[1.05rem] shrink-0 overflow-hidden rounded-[3px] border-[1.5px] border-text/70 bg-card",
        className
      )}
    >
      <CardBack />
    </span>
  );
}

/**
 * The fanned deck of cards to vote with. Arrow keys move between cards
 * (wrapping), Home/End jump to the ends, and Space/Enter plays the card —
 * moving focus alone never votes. The checked card holds the deck's single
 * tab stop; with none checked it's the first card.
 */
export function VotingDeck({
  label,
  scale,
  selected,
  onPick,
  focusOnMount = false,
}: {
  /** Names the radiogroup: "Your vote", "Priya's vote". */
  label: string;
  scale: readonly string[];
  /** The checked card; null for none (always, on a player's deck). */
  selected: string | null;
  onPick: (value: string) => void;
  /** Move focus into the deck when it opens. */
  focusOnMount?: boolean;
}) {
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const cardCount = scale.length;
  const maxRotation = Math.min(20, cardCount * 1.5);
  const tabStopIdx = Math.max(0, selected === null ? 0 : scale.indexOf(selected));

  useEffect(() => {
    if (focusOnMount) cardRefs.current[tabStopIdx]?.focus();
    // Once, when the deck opens: later picks keep focus where it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const current = cardRefs.current.indexOf(e.target as HTMLButtonElement);
    if (current === -1 || cardCount === 0) return;
    let next: number;
    switch (e.key) {
      case "ArrowRight":
      case "ArrowDown":
        next = (current + 1) % cardCount;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        next = (current - 1 + cardCount) % cardCount;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = cardCount - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    cardRefs.current[next]?.focus();
  };

  return (
    // Arrow keys are handled here for the whole deck; focus itself lives on
    // the cards (roving tabindex), not on the group.
    // eslint-disable-next-line jsx-a11y/interactive-supports-focus
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className="flex flex-wrap justify-center gap-3 pt-2 pb-2"
    >
      {scale.map((value, i) => {
        const mid = (cardCount - 1) / 2;
        const rotation = cardCount > 1 ? ((i - mid) / mid) * maxRotation : 0;
        return (
          <PlayingCard
            key={value}
            value={value}
            selected={selected === value}
            onSelect={() => onPick(value)}
            rotation={rotation}
            tabIndex={i === tabStopIdx ? 0 : -1}
            buttonRef={(el) => {
              cardRefs.current[i] = el;
            }}
          />
        );
      })}
    </div>
  );
}
