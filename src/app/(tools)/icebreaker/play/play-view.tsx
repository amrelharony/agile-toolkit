"use client";

/**
 * A player's page (/icebreaker/play#bingo=… or #clues=…): their own bingo
 * card, made on this device from the round in the link, or their own seat's
 * escape clues.
 *
 * It never mounts the Ice Breaker page (IceBreakerClient), so there's no
 * store rehydrate, no history logger and no gamification signal. It reads
 * neither the activity catalog nor the escape answers (lib/icebreaker/
 * escape-locks: a test walks this page's imports). It writes nothing to any
 * store or this browser's storage: a card's code and marks live in the
 * page's own address, written with `history.replaceState` (keeping Next's
 * router state), so a reload keeps them and nothing goes anywhere.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { paintedIn } from "@/components/ink/heading-icon";
import { CardBack } from "@/components/ink/play-card";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { Button } from "@/components/ui/button";
import {
  bingoStanding,
  freeSquare,
  bingoCard,
  marksFrom,
  marksText,
  newCardCode,
} from "@/lib/icebreaker/bingo";
import { cluesByLock, dealClues, escapeChain } from "@/lib/icebreaker/escape-clues";
import { cardHash, readPlayHash, type BingoPlay, type CluesPlay } from "@/lib/icebreaker/play-pack";
import { AMR_BROKEN_LINK } from "@/lib/mascot/pictures/broken-link";
import { ICEBREAKER_BINGO_NOTICE, ICEBREAKER_CLUES_NOTICE } from "@/lib/site/icebreaker-disclosure";
import { cn } from "@/lib/utils";
import { BingoArt } from "../components/bingo-art";
import { Padlock } from "../components/padlock";

/** Said once a card has a full line. */
export const BINGO_CALL_LINE = "Bingo! Call it out.";

const GRID_COLS: Readonly<Record<3 | 4 | 5, string>> = {
  3: "grid-cols-3",
  4: "grid-cols-4",
  5: "grid-cols-5",
};

export function PlayView() {
  // Null until this browser has read its own address (the server has no hash).
  const [hash, setHash] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setHash(window.location.hash);
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const read = useMemo(() => (hash === null ? null : readPlayHash(hash)), [hash]);

  return (
    <ToolPageWrapper
      title={read?.kind === "clues" ? "Your clues" : "Your card"}
      description={
        read?.kind === "clues"
          ? "Pick your player number to see your own clues for the team's escape game."
          : read?.kind === "bingo"
            ? "Your own bingo card for the team's warm-up: tap a square when its word comes up."
            : // Still reading the link, or it holds no game: it may be either kind.
              "Your own bingo card or escape clues for a team warm-up, made on this device from the link."
      }
    >
      {hash === null ? (
        <WorkspaceLoading>Reading the link…</WorkspaceLoading>
      ) : read?.kind === "bingo" ? (
        // A new round starts a new card.
        <BingoCardView
          key={read.packed}
          play={read.play}
          packed={read.packed}
          code={read.code}
          marks={read.marks}
        />
      ) : read?.kind === "clues" ? (
        <ClueCardView key={`${read.play.chain}:${read.play.players}`} play={read.play} />
      ) : (
        <EmptyState picture={AMR_BROKEN_LINK}>
          <p className="text-sm text-text">This link doesn&apos;t hold a complete card.</p>
          <p className="mt-1 text-sm text-sub">
            Ask the facilitator to send it again, and open the whole link.
          </p>
        </EmptyState>
      )}
    </ToolPageWrapper>
  );
}

/** The page's address with `hash`, written over the current entry (Next's state kept). */
function writeHash(hash: string): void {
  const url = `${window.location.pathname}${window.location.search}${hash}`;
  window.history.replaceState(window.history.state, "", url);
}

function BingoCardView({
  play,
  packed,
  code: linkCode,
  marks: linkMarks,
}: {
  play: BingoPlay;
  packed: string;
  code: string | null;
  marks: string | null;
}) {
  const [code] = useState(() => linkCode ?? newCardCode());
  const squares = play.size * play.size;
  const free = freeSquare(play.size, play.free);
  const [marked, setMarked] = useState<boolean[]>(
    () =>
      (linkMarks !== null ? marksFrom(linkMarks, squares, free) : null) ??
      Array(squares).fill(false)
  );
  const card = useMemo(() => bingoCard(play, code), [play, code]);
  const standing = bingoStanding(play.size, marked, free);

  // The card's code and marks go into the address, so a reload keeps them.
  useEffect(() => {
    writeHash(cardHash(packed, code, marksText(marked, free)));
  }, [packed, code, marked, free]);

  const toggle = (i: number) => setMarked((m) => m.map((v, j) => (j === i ? !v : v)));

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <p
        role="note"
        className="rounded-lg border border-accent/30 bg-accent/10 px-3 py-2.5 text-sm text-text"
      >
        {ICEBREAKER_BINGO_NOTICE}
      </p>
      <section aria-labelledby="ib-play-card" className="flex flex-col gap-3">
        <div className="ink-box overflow-hidden" style={paintedIn("accent3")}>
          <div className="relative flex flex-wrap items-baseline justify-between gap-2 px-3 py-2.5">
            <TitleBand />
            <h2
              id="ib-play-card"
              className="relative min-w-0 break-words font-display text-lg text-text"
            >
              {play.title || "Bingo"}
            </h2>
            <p className="relative text-sm text-sub">
              Card <span className="font-data text-text">{code}</span>
            </p>
          </div>
          <p className="px-3 pt-2.5 text-sm text-sub">Tap a square when someone says its word.</p>
          <div className="p-1 sm:p-2">
            <div
              // Every row as tall as the tallest: the squares are ruled over the whole card.
              className={cn("relative grid min-w-0 auto-rows-fr", GRID_COLS[play.size])}
              role="group"
              aria-label="Your card"
            >
              <BingoArt size={play.size} marked={marked} free={free} />
              {card.map((word, i) =>
                word === null ? (
                  <div
                    key="free"
                    className="relative flex min-h-14 min-w-0 items-center justify-center p-1 text-center text-xs font-semibold text-text"
                  >
                    Free
                  </div>
                ) : (
                  <button
                    key={word}
                    type="button"
                    aria-pressed={marked[i]}
                    onClick={() => toggle(i)}
                    className={cn(
                      "relative flex min-h-14 min-w-0 items-center justify-center rounded-md px-0.5 py-1 text-center text-xs leading-tight sm:px-1 text-text break-words hyphens-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent",
                      play.size === 5 && "tracking-tight sm:tracking-normal",
                      marked[i] && "font-semibold"
                    )}
                  >
                    <span className="min-w-0 break-words">{word}</span>
                  </button>
                )
              )}
            </div>
          </div>
        </div>
        <p role="status" className="min-h-6 text-base font-semibold text-text">
          {standing.line ? BINGO_CALL_LINE : ""}
        </p>
        <p className="text-xs text-sub">
          Called out? The facilitator checks your card by its code against the words called.
        </p>
      </section>
    </div>
  );
}

/** The printed band behind a card's title. */
function TitleBand() {
  return (
    <svg
      viewBox="0 0 100 40"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
      focusable="false"
    >
      <path
        className="ink-tint"
        d="M0 0H100V40H0Z"
        style={{ fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 0.35 }}
      />
      <path
        className="ink-rule ink-tone-ink"
        d="M0 39.4C30 38.4 66 40 100 39.2"
        strokeWidth={1.75}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function ClueCardView({ play }: { play: CluesPlay }) {
  const chain = escapeChain(play.chain);
  const seats = useMemo(() => dealClues(chain, play.players), [chain, play.players]);
  const [seat, setSeat] = useState<number | null>(null);
  const pickRef = useRef<HTMLHeadingElement>(null);
  const seatRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  // After a pick, the seat's clues; after Change player, the question again.
  useEffect(() => {
    if (!moved.current) {
      moved.current = true;
      return;
    }
    (seat === null ? pickRef : seatRef).current?.focus();
  }, [seat]);

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <p
        role="note"
        className="rounded-lg border border-accent/30 bg-accent/10 px-3 py-2.5 text-sm text-text"
      >
        {ICEBREAKER_CLUES_NOTICE}
      </p>
      <h2 className="break-words font-display text-lg text-text">{chain.title}</h2>
      <p className="text-sm text-sub">{chain.story}</p>
      {seat === null ? (
        <section aria-labelledby="ib-play-seat" className="flex flex-col gap-3">
          <h3
            id="ib-play-seat"
            ref={pickRef}
            tabIndex={-1}
            className="text-base font-semibold text-text focus-visible:outline-none"
          >
            Which player are you?
          </h3>
          <div className="flex flex-wrap gap-2">
            {seats.map((_, i) => (
              // The clue cards, face down, each with its player's number on its back.
              // The back lies under the button, whose own pictures are icon-sized.
              <span key={i} className="ink-box relative inline-flex">
                <CardBack />
                <Button
                  type="button"
                  variant="outline"
                  className="relative h-24 w-[4.25rem] border-0 bg-transparent p-0 shadow-none hover:shadow-none md-fine:h-24"
                  aria-label={`Player ${i + 1}`}
                  onClick={() => setSeat(i)}
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-text bg-card font-data text-lg font-bold text-text">
                    {i + 1}
                  </span>
                </Button>
              </span>
            ))}
          </div>
          <p className="text-sm text-sub">No peeking at other numbers.</p>
        </section>
      ) : (
        <section aria-labelledby="ib-play-clues" className="flex flex-col gap-3">
          <h3
            id="ib-play-clues"
            ref={seatRef}
            tabIndex={-1}
            className="text-base font-semibold text-text focus-visible:outline-none"
          >
            Player {seat + 1}&apos;s clues
          </h3>
          {cluesByLock(seats[seat] ?? []).map((group) => (
            <div key={group.lock.id} className="ink-box flex min-w-0 items-start gap-3 p-3">
              <Padlock number={chain.locks.findIndex((l) => l.id === group.lock.id) + 1} />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-semibold text-text">
                  {group.lock.label}, {group.lock.title.toLowerCase()}
                </p>
                <p className="text-sm text-sub">{group.lock.question}</p>
                <ul className="list-disc space-y-0.5 pl-5 text-sm text-text">
                  {group.clues.map((c) => (
                    <li key={c.n} className="break-words">
                      {c.text}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" onClick={() => setSeat(null)}>
              Change player
            </Button>
            <p className="text-sm text-sub">No peeking at other numbers.</p>
          </div>
        </section>
      )}
    </div>
  );
}
