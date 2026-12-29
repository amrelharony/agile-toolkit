"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, RotateCcw, Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { EVENT_SCENES } from "@/components/agent/mascot/engine/scenes";
import { playEventScene, useVisitOnce } from "@/lib/agent/mascot/event-scenes";
import { isBookEp } from "@/lib/comics/entry";
import { printTheme, type PrintThemeName } from "@/lib/comics/print-themes";
import type { StudyCard } from "@/lib/comics/types";
import { ComicCover } from "../components/comic-card";
import { useSwipe } from "../components/use-swipe";

/** A fresh order, without touching the one it came from. */
function shuffled<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The cards still to come that show under the one on top. */
const UNDER = ["translate-x-1.5 translate-y-1.5 rotate-[0.4deg]", "translate-x-3 translate-y-3"];

/**
 * The printed bands that mark a card's turned side, top and bottom between its two
 * corner numbers, in the colour its habit's poster is printed in. A weekly story
 * has no habit: its bands are the page's own.
 */
function TurnedBands({ theme }: { theme?: PrintThemeName }) {
  return ["top-0 rounded-b border-b-[1.5px]", "bottom-0 rounded-t border-t-[1.5px]"].map((edge) => (
    <span
      key={edge}
      aria-hidden="true"
      data-turned-band=""
      className={`pointer-events-none absolute inset-x-10 h-3 border-x-[1.5px] border-text bg-[var(--tool-pigment,var(--pigment-accent))] ${edge}`}
      style={theme && { background: printTheme(theme).colour }}
    />
  ));
}

/**
 * The stories as flashcards: the title first, then the lesson (a weekly
 * story's is headed "Field note", as on its page) and what to take to the
 * team: a weekly story's "Try this week" line, else the question to ask (never
 * an empty one). One at a time, turned with a button, so it reads the same to
 * a screen reader as to everyone else. On a touch screen a sideways swipe on
 * the card moves too. Nothing is kept.
 *
 * The story's first panel stays on both sides of the card, and only the card on
 * screen loads its picture. The title names the story, so the picture has no
 * text of its own.
 */
export function FlashcardDeck({
  cards,
  themes = {},
}: {
  cards: readonly StudyCard[];
  /** Each book episode's habit, for the colour its card is turned to. */
  themes?: Readonly<Record<number, PrintThemeName>>;
}) {
  const [deck, setDeck] = useState<readonly StudyCard[]>(cards);
  const [at, setAt] = useState(0);
  const [turned, setTurned] = useState(false);
  const previous = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const pressed = useRef<"previous" | "next" | null>(null);
  const once = useVisitOnce("flashcard-lesson");

  // Turned to the lesson: the first time on a visit, Amr thinks before he flips
  // his own card (X004). Turning back to the title is nothing to mark.
  const turn = () => {
    if (turned) {
      setTurned(false);
      return;
    }
    setTurned(true);
    once(() => playEventScene(EVENT_SCENES.flashcard));
  };

  // At either end the button just pressed is disabled, which drops its focus:
  // hand it to the other one.
  useEffect(() => {
    const was = pressed.current;
    pressed.current = null;
    if (was === "next" && at === deck.length - 1) previous.current?.focus();
    if (was === "previous" && at === 0) next.current?.focus();
  }, [at, deck.length]);

  const go = (to: number, by?: "previous" | "next") => {
    pressed.current = by ?? null;
    setAt(to);
    setTurned(false);
  };

  // A swipe on the card is a shortcut for a touch screen; the buttons below stay
  // the way for everyone, so focus isn't moved, unless it's on a button the
  // swipe is about to disable (a tapped button keeps focus on Android): then it
  // goes to the other one, as a press would hand it.
  const swipe = useSwipe((step) => {
    const to = at + step;
    if (to < 0 || to >= deck.length) return;
    const focused = document.activeElement;
    go(
      to,
      focused === next.current ? "next" : focused === previous.current ? "previous" : undefined
    );
  });

  const card = deck[at];
  if (!card) return null;

  return (
    <section aria-label="Flashcards" className="max-w-2xl space-y-4">
      <div className="relative mb-7 mr-3">
        {/* The rest of the deck, down to its last card. */}
        {UNDER.slice(0, deck.length - 1 - at)
          .reverse()
          .map((offset) => (
            <span
              key={offset}
              aria-hidden="true"
              data-card-under=""
              className={`absolute inset-0 rounded-xl border border-border bg-card ${offset}`}
            />
          ))}
        {/* Both corner numbers stand upright: upside down, episode 60 would read 09. */}
        <Card
          {...swipe}
          className="play-index relative border-border [&::after]:[rotate:none]"
          data-index={card.ep}
        >
          {turned ? <TurnedBands theme={themes[card.ep]} /> : null}
          <CardContent className="min-h-56 space-y-3 p-6 sm:p-8">
            <Eyebrow>
              Card {at + 1} of {deck.length} · Episode {card.ep}
            </Eyebrow>
            <div
              className={card.cover ? "flex flex-col gap-4 sm:flex-row sm:items-start" : undefined}
            >
              {card.cover ? (
                <div className="w-36 shrink-0 overflow-hidden rounded-md border-2 border-border sm:w-44">
                  <ComicCover key={card.ep} cover={card.cover} priority />
                </div>
              ) : null}
              {/* Polite, so turning or moving reads out the card's new side. */}
              <div aria-live="polite" className="min-w-0 space-y-3">
                <h2 className="font-display text-xl font-semibold text-text">{card.title}</h2>
                {turned ? (
                  <>
                    <div>
                      <h3 className="font-display font-semibold text-text">
                        {isBookEp(card.ep) ? "The lesson" : "Field note"}
                      </h3>
                      <p className="mt-1 text-sub">{card.lesson}</p>
                    </div>
                    {card.tryAction ? (
                      <div>
                        <h3 className="font-display font-semibold text-text">Try this week</h3>
                        <p className="mt-1 text-sub">{card.tryAction}</p>
                      </div>
                    ) : card.question.trim() ? (
                      <div>
                        <h3 className="font-display font-semibold text-text">Ask your team:</h3>
                        <p className="mt-1 text-sub">{card.question}</p>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <p className="text-sub">What does this story teach?</p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
      {/* On a phone a wrapping row split Previous from Next: there the turn
          button and Shuffle take a row each, with the pair side by side between. */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Button type="button" variant="toolkit" className="col-span-2" onClick={turn}>
          <RotateCcw aria-hidden="true" />
          {turned ? "Back to the title" : "Show the lesson"}
        </Button>
        <Button
          ref={previous}
          type="button"
          variant="outline"
          disabled={at === 0}
          onClick={() => go(at - 1, "previous")}
        >
          <ArrowLeft aria-hidden="true" />
          Previous
        </Button>
        <Button
          ref={next}
          type="button"
          variant="outline"
          disabled={at === deck.length - 1}
          onClick={() => go(at + 1, "next")}
        >
          Next
          <ArrowRight aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="col-span-2"
          onClick={() => {
            setDeck(shuffled(cards));
            go(0);
          }}
        >
          <Shuffle aria-hidden="true" />
          Shuffle
        </Button>
      </div>
    </section>
  );
}
