"use client";

/**
 * Hold-up cards: Quick Vote with no room and no network. Each person opens
 * this on their own phone, sets up the same format as the facilitator,
 * picks their answer from its cards, and the card fills the screen face
 * down. When the facilitator says "show", everyone taps to flip it and
 * holds the phone up; the facilitator counts (and can type the counts in).
 * Nothing is sent or saved: the card lives in this tab only, so it works
 * offline once the page is open.
 *
 * The feelings wheel picks in two steps here, a core feeling and then a
 * finer word for it. Reduced motion: the card swaps faces without moving.
 * They are drawn as playing cards: a lattice back with the format on it, and
 * a face with the answer's hand, thumb or face over its words. The face-down
 * side says which format, never which card.
 * The big text is sized by its longest word, so a word never breaks in the
 * middle on a 375 px phone (only really long typed options wrap anywhere).
 */

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { choiceArt } from "@/components/collab/vote-room/answer-art";
import { InkArt } from "@/components/ink/ink-art";
import { CardBack } from "@/components/ink/play-card";
import { Ruler } from "@/components/ink/ruler";
import { Tally } from "@/components/ink/tally";
import { draftBox } from "@/lib/ink/draft";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { FEELINGS, feelingCore } from "@/lib/quick-vote/presets";

/** One card: the answer, and the line that says what it means (Roman vote, value poker). */
export interface CardAnswer {
  text: string;
  hint?: string;
  /** The answer's own picture, from the vote kit; none for the host's own words. */
  art?: InkDrawing;
  /** A step of a plain scale: which one, of how many. */
  step?: { at: number; of: number };
  /** Value poker: what the card is worth, in coins. */
  coins?: number;
}

export interface HoldUpCardsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The format's name, in the title, so a phone set up for another format shows it. */
  formatName: string;
  /** The round's question. */
  title: string;
  /** The answers to pick from, in order (a scale's labels, a poll's options). */
  answers: readonly CardAnswer[];
  /** The feelings wheel: pick a core feeling, then one of its finer words. */
  feelings?: boolean;
  /** The format's drawing, on the back of the cards. */
  formatArt?: InkDrawing;
}

const CORES = FEELINGS.map((f) => ({ text: f.core }));
const CORE_ART = choiceArt({ id: "qv:feelings", options: CORES });
const coreArt = (core: string | null) =>
  CORE_ART?.[CORES.findIndex((c) => c.text === core)] ?? undefined;

/**
 * The text a card shows big: a scale's "3: I can go with it" shows "3",
 * then the rest smaller; an option shows its hint smaller, if it has one.
 */
export function cardFace(answer: string, hint?: string): { big: string; small: string | null } {
  const m = /^([^:]{1,6}):\s*(.+)$/.exec(answer);
  return m ? { big: m[1], small: m[2] } : { big: answer, small: hint ?? null };
}

/** The length of the longest word in `text`. */
function longestWord(text: string): number {
  return Math.max(0, ...text.split(/\s+/).map((w) => w.length));
}

/**
 * The picking grid's big text. A card is about 137 px wide inside at
 * 375 px: 24 px type fits nine letters, so a longer word drops to 18 px.
 */
export function gridBigClass(text: string): string {
  // A whole sentence is set smaller too: at 24 px it makes a card of four lines.
  return longestWord(text) > 9 || text.length > 24 ? "text-lg" : "text-2xl";
}

/**
 * The turned-over card's big text. The card is about 283 px wide inside at
 * 375 px: 60 px type fits six letters, 48 px ten, 36 px fourteen; anything
 * longer is typed text, set smaller and allowed to wrap anywhere.
 */
export function faceBigClass(text: string): string {
  const n = longestWord(text);
  // A value of one or two digits has room to be read from the far end of the room.
  if (text.length <= 2) return "text-9xl";
  if (n <= 6) return "text-6xl sm:text-8xl";
  if (n <= 10) return "text-5xl sm:text-7xl";
  if (n <= 14) return "text-4xl sm:text-6xl";
  return "text-3xl [overflow-wrap:anywhere] sm:text-5xl";
}

/** What a card has in its corners: its number, when it has one. */
const cardIndex = (big: string) => (/^\d{1,3}$/.test(big) ? big : undefined);

/** The same corner numbers as the small cards', at the size of the big one. */
const BIG_INDEX =
  "play-index before:left-6 before:top-6 before:text-2xl before:content-[attr(data-index)] after:bottom-6 after:right-6 after:text-2xl after:content-[attr(data-index)]";

/** A thin nib line inside a card's edge. */
const FRAME = draftBox(0.6, 0.4, 98.8, 99.2, { seed: 6, r: 3 });

/**
 * What a card pictures over its words: the answer's own drawing, a value in
 * coins, or its place on a plain scale. Nothing for the host's own options.
 */
function CardPicture({ answer, large = false }: { answer: CardAnswer; large?: boolean }) {
  if (answer.art) {
    return (
      <InkArt
        drawing={answer.art}
        still
        rich
        className={cn("shrink-0", large ? "h-32 w-32 sm:h-40 sm:w-40" : "h-14 w-14")}
      />
    );
  }
  if (answer.coins) {
    return (
      <Tally
        count={answer.coins}
        shape="coin"
        tone="warning"
        // Seven to a row keeps clear of the number in the card's corner.
        className={cn("justify-center", large ? "max-w-[14rem] gap-1" : "max-w-[7.25rem]")}
        itemClassName={large ? "h-7 w-7" : "h-3.5 w-3.5"}
      />
    );
  }
  if (answer.step) {
    const { at, of } = answer.step;
    return (
      <Ruler
        min={1}
        max={of}
        ticks={of - 1}
        marks={[{ kind: "now", at }]}
        className={large ? "w-64 max-w-full" : "w-full max-w-[8.5rem]"}
      />
    );
  }
  return null;
}

export function HoldUpCards({
  open,
  onOpenChange,
  formatName,
  title,
  answers,
  feelings = false,
  formatArt,
}: HoldUpCardsProps) {
  const [core, setCore] = useState<string | null>(null);
  const [picked, setPicked] = useState<CardAnswer | null>(null);
  const [shown, setShown] = useState(false);
  const cardRef = useRef<HTMLButtonElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  // A fresh pick every time the cards open.
  useEffect(() => {
    if (!open) return;
    setCore(null);
    setPicked(null);
    setShown(false);
  }, [open]);

  // The control that had focus went away: the card, or the grid, takes it.
  useEffect(() => {
    if (picked) cardRef.current?.focus();
  }, [picked]);

  const focusGrid = () =>
    requestAnimationFrame(() => gridRef.current?.querySelector("button")?.focus());

  const coreWords = feelingCore(core)?.finer;
  const choices: readonly CardAnswer[] = feelings
    ? (coreWords?.map((text) => ({ text })) ??
      CORES.map((c) => ({ text: c.text, art: coreArt(c.text) })))
    : answers;
  const face = picked ? cardFace(picked.text, picked.hint) : null;

  const pick = (answer: CardAnswer) => {
    if (feelings && !coreWords) {
      setCore(answer.text);
      focusGrid();
      return;
    }
    // A finer word wears its core feeling's face once it is held up.
    setPicked(feelings ? { ...answer, art: coreArt(core) } : answer);
    setShown(false);
  };

  const back = () => {
    setPicked(null);
    setShown(false);
    focusGrid();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        // Edge to edge, inside the notch and the home indicator (the site
        // draws under them: viewport-fit=cover).
        className="bottom-0 left-0 right-0 top-0 h-full max-h-none w-full max-w-none translate-x-0 translate-y-0 rounded-none pb-safe pt-safe px-safe"
        closeClassName="right-[calc(0.75rem+env(safe-area-inset-right))] top-[calc(0.75rem+env(safe-area-inset-top))] sm:right-[calc(1rem+env(safe-area-inset-right))] sm:top-[calc(1rem+env(safe-area-inset-top))]"
        bodyClassName="content-start"
      >
        <div className="space-y-1 pr-10">
          <DialogTitle>Hold-up cards: {formatName}</DialogTitle>
          <DialogDescription className="text-sub">
            {picked
              ? "Keep it face down. When the facilitator says show, tap the card and hold your phone up."
              : feelings && !coreWords
                ? `${title} Pick a core feeling first.`
                : feelings
                  ? `Now pick the word that fits your ${core?.toLowerCase()} feeling best.`
                  : `${title} Pick your card.`}
          </DialogDescription>
        </div>

        {/* Inside the dialog: the page behind it is hidden from screen readers. */}
        <p role="status" className="sr-only">
          {picked ? (shown ? `Shown: ${picked.text}.` : "Face down.") : ""}
        </p>

        {face && picked ? (
          <div className="flex min-h-0 flex-col items-stretch gap-3">
            <button
              ref={cardRef}
              type="button"
              aria-label={
                shown
                  ? `Your card: ${picked.text}. Tap to turn it face down.`
                  : "Your card, face down. Tap to show it."
              }
              onClick={() => setShown((s) => !s)}
              data-index={shown ? cardIndex(face.big) : undefined}
              className={cn(
                "relative mx-auto flex min-h-[60dvh] w-full min-w-0 max-w-[34rem] flex-col items-center justify-center gap-4 border-4 border-text bg-card p-6 text-center text-text shadow-sm focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring",
                "rounded-[22px_17px_24px_16px/17px_23px_16px_21px]",
                shown && BIG_INDEX
              )}
            >
              {shown && (
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute left-3 top-3 h-[calc(100%-1.5rem)] w-[calc(100%-1.5rem)]"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path
                    className="ink-rule ink-tone-sub"
                    d={FRAME}
                    strokeWidth={1.75}
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
              )}
              {shown ? (
                <span
                  key="up"
                  className="relative flex max-w-full flex-col items-center gap-3 motion-safe:animate-in motion-safe:zoom-in-95"
                >
                  <CardPicture answer={picked} large />
                  <span
                    className={cn(
                      "max-w-full break-normal font-display font-bold leading-none",
                      faceBigClass(face.big)
                    )}
                  >
                    {face.big}
                  </span>
                  {face.small && (
                    <span className="max-w-full break-words text-2xl font-semibold sm:text-4xl">
                      {face.small}
                    </span>
                  )}
                </span>
              ) : (
                <span
                  key="down"
                  className="absolute inset-0 flex items-center justify-center rounded-[inherit] motion-safe:animate-in motion-safe:fade-in-0"
                >
                  <CardBack />
                  {/* As big as the round mark in the middle of the back, which it covers. */}
                  <span className="ink-box relative flex min-h-[32%] w-1/2 flex-col items-center justify-center gap-2 px-3 py-4">
                    {formatArt && (
                      <InkArt drawing={formatArt} still rich className="h-20 w-20 shrink-0" />
                    )}
                    <span className="text-xl font-semibold">Tap to show</span>
                  </span>
                </span>
              )}
            </button>
            <div className="flex flex-wrap justify-center gap-2">
              {shown && (
                <Button
                  type="button"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => setShown(false)}
                >
                  <EyeOff aria-hidden="true" />
                  Face down
                </Button>
              )}
              <Button type="button" variant="ghost" className="gap-1.5" onClick={back}>
                <ArrowLeft aria-hidden="true" />
                Pick another card
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {feelings && coreWords && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5"
                onClick={() => {
                  // This button goes with the step: the first core feeling takes focus.
                  setCore(null);
                  focusGrid();
                }}
              >
                <ArrowLeft aria-hidden="true" />
                All core feelings
              </Button>
            )}
            <div
              ref={gridRef}
              role="group"
              aria-label="Cards"
              className="grid grid-cols-2 gap-3 sm:grid-cols-3"
            >
              {choices.map((answer) => {
                const f = cardFace(answer.text, answer.hint);
                return (
                  // A plain button with the outline button's behaviour: that one sizes every drawing in it.
                  <button
                    key={answer.text}
                    type="button"
                    data-variant="outline"
                    data-haptic="tick"
                    data-index={cardIndex(f.big)}
                    onClick={() => pick(answer)}
                    className="play-index active-press relative flex min-h-28 min-w-0 flex-col items-center justify-center gap-1 rounded-[13px_10px_14px_9px/10px_14px_9px_13px] border-2 border-text/70 bg-card p-3 text-center text-text shadow-sm transition-[border-color,box-shadow,transform] hover:border-accent hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:translate-x-px active:translate-y-px active:shadow-none"
                  >
                    <CardPicture answer={answer} />
                    <span
                      className={cn(
                        "max-w-full font-display font-bold [overflow-wrap:anywhere]",
                        gridBigClass(f.big)
                      )}
                    >
                      {f.big}
                    </span>
                    {f.small && (
                      // Clear of the number in the card's corner.
                      <span className="max-w-full px-2 text-xs text-sub [overflow-wrap:anywhere]">
                        {f.small}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-sub">
              Nothing leaves this phone: the card is only on your screen, and it works without a
              network once this page is open.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
