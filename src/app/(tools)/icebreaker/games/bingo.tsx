"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Share2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { ICEBREAKER_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import {
  BINGO_PRINT_MAX,
  BINGO_SIZES,
  checkCard,
  hasFreeCentre,
  newRoundId,
  printCardCodes,
  printedCardsMarkdown,
  readCardCode,
  standingText,
  wordsNeeded,
  type BingoSize,
} from "@/lib/icebreaker/bingo";
import { BINGO_LISTS, bingoListById } from "@/lib/icebreaker/bingo-lists";
import { cleanGameLine, type IcebreakerGamesState } from "@/lib/icebreaker/games-state";
import { BINGO_TITLE_MAX, bingoLink, readCardLink } from "@/lib/icebreaker/play-pack";
import type { BingoRound } from "@/lib/icebreaker/session";
import { PLAY_LINK_LINE } from "@/lib/site/icebreaker-disclosure";
import { cn } from "@/lib/utils";
import { BallTray, BingoBall } from "../components/bingo-ball";
import { useGameLists } from "./game-lists";
import { PlayButtons, TabOnlyLine } from "./parts";
import { ShareLink } from "./share-link";
import type { GameApi } from "./types";
import { BingoLists } from "./word-lists";

/** A size's name: "4×4". */
const sizeName = (size: BingoSize) => `${size}×${size}`;

/** The list a setup picks: a built-in one ("b:<id>") or the team's own ("o:<id>"). */
function listOf(
  value: string,
  lists: IcebreakerGamesState
): { name: string; words: readonly string[]; builtIn?: string } | null {
  const [kind, id] = [value.slice(0, 2), value.slice(2)];
  if (kind === "b:") {
    const built = bingoListById(id);
    return built ? { name: built.name, words: built.words, builtIn: built.id } : null;
  }
  const own = lists.bingoLists.find((x) => x.id === id);
  return own ? { name: own.name, words: own.words } : null;
}

const sameWords = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((w, i) => w === b[i]);

/**
 * Agile Jargon Bingo: pick a list, a card size and a title, then play: share
 * cards to phones (each makes its own from a link), print cards, call the
 * words on this screen as they come up, and check a card by its code or its
 * link. Nothing a phone does comes back here: a claim is checked by the
 * card against the words called.
 */
export function BingoGame(api: GameApi) {
  const lists = useGameLists();
  const round = api.session.bingo;
  const playing = api.session.mode === "one-screen" && round !== undefined;
  return (
    <div className="space-y-6">
      {playing ? <BingoPlay api={api} round={round} /> : <BingoSetup api={api} lists={lists} />}
      {!playing && <BingoLists />}
    </div>
  );
}

function BingoSetup({ api, lists }: { api: GameApi; lists: IcebreakerGamesState }) {
  const existing = api.session.bingo;
  const [source, setSource] = useState(() => {
    if (existing?.list && bingoListById(existing.list)) return `b:${existing.list}`;
    const own = existing && lists.bingoLists.find((x) => sameWords(x.words, existing.words));
    return own ? `o:${own.id}` : "b:agile";
  });
  const [size, setSize] = useState<BingoSize>(existing?.size ?? 4);
  const [free, setFree] = useState(existing?.free ?? false);
  const [title, setTitle] = useState(existing?.title ?? "");
  const picked = listOf(source, lists);
  const need = wordsNeeded(size, free);

  const disabledReason = !picked
    ? "Pick a list of words."
    : picked.words.length < need
      ? `${picked.name} has ${picked.words.length} words: a ${sizeName(size)} card needs ${need}.`
      : null;

  const start = () => {
    if (!picked) return;
    const cleanTitle = cleanGameLine(title, BINGO_TITLE_MAX);
    const withFree = hasFreeCentre(size, free);
    // Unchanged since the last round: play it on, so the cards out there still check.
    const same =
      existing &&
      existing.size === size &&
      existing.free === withFree &&
      existing.title === cleanTitle &&
      sameWords(existing.words, picked.words);
    const round: BingoRound = same
      ? existing
      : {
          roundId: newRoundId(),
          title: cleanTitle,
          words: [...picked.words],
          size,
          free: withFree,
          called: [],
          ...(picked.builtIn ? { list: picked.builtIn } : {}),
        };
    api.playHere({ bingo: round, turn: 0, bag: [] });
  };

  const radio = (value: string, label: string, count: number) => (
    <label
      key={value}
      className="flex min-w-0 items-center gap-2 text-sm text-text pointer-coarse:min-h-11"
    >
      <input
        type="radio"
        name="ib-bingo-list"
        className="h-4 w-4 accent-accent"
        checked={source === value}
        onChange={() => setSource(value)}
      />
      <span className="min-w-0 break-words">
        {label} ({count})
      </span>
    </label>
  );

  return (
    <section aria-labelledby="ib-bingo-setup" className="space-y-4">
      <h3 id="ib-bingo-setup" className="text-base font-semibold text-text">
        Set up the game
      </h3>
      <fieldset className="min-w-0 space-y-1">
        <legend className="text-sm text-text">Words from</legend>
        {BINGO_LISTS.map((l) => radio(`b:${l.id}`, l.name, l.words.length))}
        {lists.bingoLists.map((l) => radio(`o:${l.id}`, l.name, l.words.length))}
      </fieldset>
      <div className="space-y-1">
        <p className="text-sm text-text" aria-hidden="true">
          Card size
        </p>
        <ToggleGroup
          label="Card size"
          size="sm"
          value={size}
          onValueChange={setSize}
          options={BINGO_SIZES.map((s) => ({ value: s, label: sizeName(s) }))}
        />
      </div>
      <label className="flex min-w-0 items-center gap-2 text-sm text-text pointer-coarse:min-h-11">
        <input
          type="checkbox"
          className="h-4 w-4 accent-accent"
          checked={free && size === 5}
          disabled={size !== 5}
          onChange={(e) => setFree(e.target.checked)}
        />
        Free centre square{size === 5 ? "" : " (5×5 cards only)"}
      </label>
      <Field label="Title" hint="Optional. Every card shows it." className="max-w-md">
        {(props) => (
          <Input
            {...props}
            value={title}
            maxLength={BINGO_TITLE_MAX}
            placeholder="e.g. Sprint review bingo"
            autoComplete="off"
            onChange={(e) => setTitle(e.target.value)}
          />
        )}
      </Field>
      <PlayButtons
        disabledReason={disabledReason}
        note="Then share the cards to phones, print them, or both."
        onHere={start}
      />
    </section>
  );
}

function BingoPlay({ api, round }: { api: GameApi; round: BingoRound }) {
  const { log } = useHistoryLogger("icebreaker");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [origin, setOrigin] = useState("");
  const [shared, setShared] = useState(false);
  const tooBigRef = useRef<HTMLParagraphElement>(null);
  const [printText, setPrintText] = useState("8");
  const [checkText, setCheckText] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const takeFocus = useRef(api.takeFocus);
  takeFocus.current = api.takeFocus;

  useEffect(() => {
    setOrigin(window.location.origin);
    if (takeFocus.current()) headingRef.current?.focus();
  }, []);

  // Share cards goes once pressed: the link takes focus (ShareLink), or the
  // line saying the round is too big for one.
  useEffect(() => {
    if (shared) tooBigRef.current?.focus();
  }, [shared]);

  const src = { r: round.roundId, words: round.words, size: round.size, free: round.free };
  const title = round.title || api.activity.name;
  const link = origin
    ? bingoLink(origin, {
        roundId: round.roundId,
        title: round.title,
        words: round.words,
        size: round.size,
        free: round.free,
        list: bingoListById(round.list)?.id,
      })
    : null;
  const called = round.called.map((i) => round.words[i]).filter((w): w is string => Boolean(w));
  const printCount = Math.max(1, Math.min(BINGO_PRINT_MAX, Math.floor(Number(printText)) || 1));
  const printed = useMemo(
    () =>
      printedCardsMarkdown(
        { r: round.roundId, words: round.words, size: round.size, free: round.free, title },
        printCardCodes(round.roundId, printCount)
      ),
    [round.roundId, round.words, round.size, round.free, title, printCount]
  );

  const setCalled = (fn: (called: number[]) => number[]) =>
    api.update((s) => (s.bingo ? { ...s, bingo: { ...s.bingo, called: fn(s.bingo.called) } } : s));
  const toggle = (i: number) =>
    setCalled((c) => (c.includes(i) ? c.filter((x) => x !== i) : [...c, i]));

  const check = () => {
    const text = checkText.trim();
    const code = readCardCode(text);
    if (code) {
      setResult(`Card ${code}: ${standingText(checkCard(src, code, called))}`);
      return;
    }
    const card = readCardLink(text);
    if (card) {
      const own = {
        r: card.play.r,
        words: card.play.words,
        size: card.play.size,
        free: card.play.free,
      };
      setResult(`Card ${card.code}: ${standingText(checkCard(own, card.code, called))}`);
      return;
    }
    setResult("That isn't a card code, or a card link with a card in it.");
  };

  return (
    <section aria-labelledby="ib-bingo-round" className="space-y-6">
      <div className="space-y-1">
        <h3
          id="ib-bingo-round"
          ref={headingRef}
          tabIndex={-1}
          className="break-words font-display text-2xl font-bold text-text focus-visible:outline-none"
        >
          {title}
        </h3>
        <p className="text-sm text-sub">
          {sizeName(round.size)} cards{round.free ? " with a free centre" : ""}, from{" "}
          {round.words.length} words.
        </p>
      </div>

      <section aria-labelledby="ib-bingo-share" className="space-y-2">
        <h4 id="ib-bingo-share" className="text-sm font-semibold text-text">
          Cards on phones
        </h4>
        <p className="text-sm text-sub">
          Each phone makes its own card from the link, with a code you can check below.
        </p>
        {!shared ? (
          <Button
            type="button"
            variant="outline"
            className="gap-1"
            onClick={() => {
              setShared(true);
              log(ICEBREAKER_ACTIONS.PLAY_LINK_SHARED, { game: "bingo" });
            }}
          >
            <Share2 aria-hidden="true" />
            Share cards
          </Button>
        ) : link ? (
          <ShareLink
            link={link}
            qrLabel="QR code for the bingo card link"
            shareTitle={title}
            focusOnMount
          >
            {PLAY_LINK_LINE}
          </ShareLink>
        ) : (
          <p ref={tooBigRef} tabIndex={-1} className="text-sm text-sub focus-visible:outline-none">
            This round is too big for a link. Print the cards instead.
          </p>
        )}
      </section>

      <section aria-labelledby="ib-bingo-print" className="space-y-2">
        <h4 id="ib-bingo-print" className="text-sm font-semibold text-text">
          Print cards
        </h4>
        <div className="flex flex-wrap items-end gap-2">
          <Field
            label="How many cards"
            hint={`1 to ${BINGO_PRINT_MAX}. Each card shows its code.`}
            className="max-w-[12rem]"
          >
            {(props) => (
              <Input
                {...props}
                type="number"
                inputMode="numeric"
                min={1}
                max={BINGO_PRINT_MAX}
                value={printText}
                onChange={(e) => setPrintText(e.target.value)}
              />
            )}
          </Field>
          <CopyButton
            text={printed}
            label={printCount === 1 ? "Copy the card" : `Copy the ${printCount} cards`}
            announcement="Cards copied"
          />
        </div>
        <p className="text-xs text-sub">Paste them into a document to print.</p>
      </section>

      <section aria-labelledby="ib-bingo-call" className="space-y-2">
        <h4 id="ib-bingo-call" className="text-sm font-semibold text-text">
          Call the words
        </h4>
        <p className="text-sm text-sub">
          Tap a word when someone says it. {called.length} of {round.words.length} called.
        </p>
        <BallTray words={called} />
        <div className="@container">
          <ul
            className="grid grid-cols-2 gap-2 @lg:grid-cols-3 @3xl:grid-cols-4"
            aria-label="Words to call"
          >
            {round.words.map((w, i) => {
              const on = round.called.includes(i);
              return (
                <li key={w} className="min-w-0">
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(i)}
                    className={cn(
                      "flex min-h-11 w-full min-w-0 items-center gap-1.5 rounded-md border bg-card px-2 py-1.5 text-left text-sm text-text break-words sm:gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                      on ? "border-text font-semibold" : "border-border hover:bg-surface"
                    )}
                  >
                    <BingoBall called={on} seed={i} className="h-5 w-5 sm:h-7 sm:w-7" />
                    <span className="min-w-0 break-words">{w}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-1"
          disabled={round.called.length === 0}
          onClick={() => setCalled((c) => c.slice(0, -1))}
        >
          <Undo2 aria-hidden="true" />
          Undo the last call
        </Button>
      </section>

      <section aria-labelledby="ib-bingo-check" className="space-y-2">
        <h4 id="ib-bingo-check" className="text-sm font-semibold text-text">
          Check a card
        </h4>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            check();
          }}
        >
          <Field
            label="Card code or card link"
            hint="The code on a printed card or a phone, or the link from a player's phone."
            className="min-w-0 flex-1 basis-60"
          >
            {(props) => (
              <Input
                {...props}
                value={checkText}
                autoComplete="off"
                placeholder="e.g. 7KQ2MX"
                onChange={(e) => {
                  setCheckText(e.target.value);
                  setResult(null);
                }}
              />
            )}
          </Field>
          <Button type="submit" variant="outline">
            Check
          </Button>
        </form>
        <p role="status" className="min-h-5 text-sm font-medium text-text">
          {result}
        </p>
      </section>

      <TabOnlyLine />
      <Button type="button" variant="ghost" onClick={api.backToSetup}>
        Back to the setup
      </Button>
    </section>
  );
}
