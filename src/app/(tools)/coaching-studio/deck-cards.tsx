"use client";

/**
 * "More from Card Decks": a step's coaching cards, read from Card Decks'
 * own deck (lib/card-decks/decks) the first time someone opens them, so the
 * deck never loads with the page. Plus a plain link to Card Decks.
 */

import { useId, useState } from "react";
import Link from "@/components/motion/transition-link";
import { ChevronDown, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Card = { id: string; text: string };

type Load =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ready"; cards: Card[] }
  | { state: "failed" };

/** The deck's texts for `ids`, in that order (an id the deck doesn't have is left out). */
async function loadCards(ids: readonly string[]): Promise<Card[]> {
  const { builtInDeck } = await import("@/lib/card-decks/decks");
  const deck = builtInDeck("coaching");
  return ids.flatMap((id) => {
    const card = deck?.cards.find((c) => c.id === id);
    return card ? [{ id: card.id, text: card.text }] : [];
  });
}

export function DeckCards({ ids, stepLabel }: { ids: readonly string[]; stepLabel: string }) {
  const [open, setOpen] = useState(false);
  const [load, setLoad] = useState<Load>({ state: "idle" });
  const panelId = useId();

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && (load.state === "idle" || load.state === "failed")) {
      setLoad({ state: "loading" });
      loadCards(ids).then(
        (cards) => setLoad({ state: "ready", cards }),
        () => setLoad({ state: "failed" })
      );
    }
  };

  if (ids.length === 0) return null;
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-expanded={open}
        aria-controls={panelId}
        // Each step has one: its name says which step's cards.
        aria-label={`More from Card Decks for ${stepLabel}`}
        onClick={toggle}
        className="gap-1.5 px-2 text-xs text-sub hover:text-accent"
      >
        <Layers className="h-4 w-4" aria-hidden="true" />
        More from Card Decks
        <ChevronDown
          className={cn("h-4 w-4 transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </Button>
      <div id={panelId} hidden={!open} className="space-y-2">
        {load.state === "loading" && (
          <p role="status" className="text-sm text-sub">
            Loading the cards…
          </p>
        )}
        {load.state === "failed" && (
          <p role="alert" className="text-sm text-danger">
            Couldn&apos;t load the cards. Close them and try again.
          </p>
        )}
        {load.state === "ready" && (
          <ul
            aria-label={`Card Decks cards for ${stepLabel}`}
            className="grid gap-2.5 pb-1 pr-1 text-sm text-text"
          >
            {load.cards.map((c) => (
              <li key={c.id} className="ink-box px-3 py-2">
                {c.text}
              </li>
            ))}
          </ul>
        )}
        <Link
          href="/card-decks"
          className="min-touch-coarse inline-flex items-center text-xs text-accent underline-offset-2 hover:underline"
        >
          Open Card Decks
        </Link>
      </div>
    </div>
  );
}
