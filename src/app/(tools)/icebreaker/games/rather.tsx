"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { ArrowRight, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  RATHER_COUNT,
  builtInRatherItems,
  distinctPairs,
  pairOf,
  playablePairs,
  ratherGame,
  ratherLine,
  splitBankPairKey,
} from "@/lib/icebreaker/rounds";
import { isPlayable } from "@/lib/quiz/bank";
import type { QuizBank, QuizItem } from "@/lib/stores/workspace-types";
import { createRng, shuffle } from "@/lib/utils/random";
import { Crowd, crowdUnit } from "../components/crowd";
import { PaintBand } from "../components/marks";
import { Signpost, WAY_TONES } from "../components/signpost";
import { PairLists, useIcebreakerBanks } from "./pair-lists";
import { CountField, PlayButtons, readCount } from "./parts";
import type { GameApi } from "./types";

/** The most hands drawn for one side; past that a hand stands for several people. */
const HANDS_MAX = 20;

/** "How many pairs": a whole number from 3 to 10. */
export function validatePairCount(text: string): { value: number } | { error: string } {
  const n = Number(text.trim());
  if (!text.trim() || !Number.isInteger(n) || n < RATHER_COUNT.min || n > RATHER_COUNT.max) {
    return { error: `Pick ${RATHER_COUNT.min} to ${RATHER_COUNT.max} pairs.` };
  }
  return { value: n };
}

const BUILT_IN = builtInRatherItems();
const BUILT_IN_BY_ID = new Map(BUILT_IN.map((q) => [q.id, q]));

/** The pair a bag key names: a built-in pair, or a team's (still playable), or null when it's gone. */
function resolvePair(key: string, banks: readonly QuizBank[]): QuizItem | null {
  const built = BUILT_IN_BY_ID.get(key);
  if (built) return built;
  const ref = splitBankPairKey(key);
  const q = ref
    ? banks.find((b) => b.id === ref.bankId)?.questions.find((x) => x.id === ref.itemId)
    : undefined;
  return q && isPlayable(q) && pairOf(q) ? q : null;
}

/**
 * Would You Rather: pick the pairs (the built-in ones, the team's lists or
 * both) and how many, then play them on this screen (the pair large, two
 * optional counts, Next and Skip) or on everyone's phones (a quiz poll per
 * pair: the room shows the picks only from 3 answers, and keeps nothing).
 */
export function RatherGame(api: GameApi) {
  const { session } = api;
  const banks = useIcebreakerBanks();
  const playing = session.mode === "one-screen";
  return (
    <div className="space-y-6">
      {playing ? <RatherPlay api={api} banks={banks} /> : <RatherSetup api={api} banks={banks} />}
      {!playing && <PairLists />}
    </div>
  );
}

function RatherSetup({ api, banks }: { api: GameApi; banks: readonly QuizBank[] }) {
  const [builtIn, setBuiltIn] = useState(true);
  // Every list with a pair ready to play, until the host leaves one out.
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [countText, setCountText] = useState(String(RATHER_COUNT.default));
  const [countError, setCountError] = useState<string | null>(null);

  const ready = banks.map((b) => ({ bank: b, pairs: playablePairs([b]) }));
  // Each pair once: a team's copy of a built-in pair, or one in two lists, plays once.
  const pool = distinctPairs([
    ...(builtIn ? BUILT_IN.map((item) => ({ key: item.id, item })) : []),
    ...ready.filter((r) => !left.has(r.bank.id)).flatMap((r) => r.pairs),
  ]);
  const disabledReason = pool.length === 0 ? "Pick a list with a pair that's ready to play." : null;
  // The pairs the room holds: none after a reload, until Play on everyone's phones.
  const liveCount = api.liveGame?.questions.length ?? 0;
  // While a room is open it plays the pairs it was given: the picker is locked.
  const locked = api.roomOpen;
  const apiRef = useRef(api);
  apiRef.current = api;

  // A pair the room was given changed or went from its list (a remove, Amr,
  // a sync) before the room opened, or the room closed: the room's game
  // follows, as play on this screen skips a pair that's gone.
  useEffect(() => {
    const { liveGame, refreshLive, session } = apiRef.current;
    if (!liveGame) return;
    const items = session.bag
      .map((key) => resolvePair(key, banks))
      .filter((q): q is QuizItem => q !== null);
    refreshLive(ratherGame(items, { id: liveGame.id, title: liveGame.title }));
  }, [banks, locked]);

  const pick = (): { key: string; item: QuizItem }[] | null => {
    const count = validatePairCount(countText);
    if ("error" in count) {
      setCountError(count.error);
      return null;
    }
    setCountError(null);
    return shuffle(pool, createRng()).slice(0, count.value);
  };

  return (
    <section aria-labelledby="ib-rather-setup" className="space-y-4">
      <h3 id="ib-rather-setup" className="text-base font-semibold text-text">
        Set up the game
      </h3>
      <fieldset className="min-w-0 space-y-1" disabled={locked}>
        <legend className="text-sm text-text">Pairs from</legend>
        <label className="flex min-w-0 items-center gap-2 text-sm text-text pointer-coarse:min-h-11">
          <input
            type="checkbox"
            className="h-4 w-4 accent-accent"
            checked={builtIn}
            onChange={(e) => setBuiltIn(e.target.checked)}
          />
          Built-in pairs ({BUILT_IN.length})
        </label>
        {ready.map(({ bank, pairs }) => (
          <label
            key={bank.id}
            className="flex min-w-0 items-center gap-2 text-sm text-text pointer-coarse:min-h-11"
          >
            <input
              type="checkbox"
              className="h-4 w-4 accent-accent"
              checked={!left.has(bank.id) && pairs.length > 0}
              disabled={pairs.length === 0}
              onChange={(e) =>
                setLeft((s) => {
                  const next = new Set(s);
                  if (e.target.checked) next.delete(bank.id);
                  else next.add(bank.id);
                  return next;
                })
              }
            />
            <span className="min-w-0 break-words">
              {bank.title} ({pairs.length} ready to play)
            </span>
          </label>
        ))}
      </fieldset>
      <Field
        label="How many pairs"
        hint={`${RATHER_COUNT.min} to ${RATHER_COUNT.max}.`}
        error={countError}
        className="max-w-[12rem]"
      >
        {(props) => (
          <Input
            {...props}
            type="number"
            inputMode="numeric"
            min={RATHER_COUNT.min}
            max={RATHER_COUNT.max}
            value={countText}
            disabled={locked}
            onChange={(e) => setCountText(e.target.value)}
          />
        )}
      </Field>
      {locked && <p className="text-sm text-sub">End the live round to change this.</p>}
      <PlayButtons
        disabledReason={disabledReason}
        note={
          api.people !== null && api.people < 3
            ? "With fewer than 3 people, play on this screen: on phones the picks stay hidden below 3 answers."
            : undefined
        }
        onHere={() => {
          const picked = pick();
          if (picked) api.playHere({ bag: picked.map((p) => p.key), turn: 0 });
        }}
        onLive={() => {
          const picked = pick();
          if (!picked) return;
          const game = ratherGame(
            picked.map((p) => p.item),
            { id: `ib-rather-${nanoid(6)}`, title: api.activity.name }
          );
          if (game) api.playLive(game, { bag: picked.map((p) => p.key), turn: 0 });
        }}
      />
      {liveCount > 0 && (
        <p className="text-sm text-text" role="status">
          {liveCount === 1 ? "1 pair is" : `${liveCount} pairs are`} ready for everyone&apos;s
          phones, in the room below.
        </p>
      )}
    </section>
  );
}

function RatherPlay({ api, banks }: { api: GameApi; banks: readonly QuizBank[] }) {
  const { session } = api;
  // The first pair still there at or after the turn (a team's pair removed
  // mid-game is skipped).
  const at = useMemo(() => {
    for (let i = session.turn; i < session.bag.length; i++) {
      const q = resolvePair(session.bag[i], banks);
      if (q) return { index: i, item: q };
    }
    return null;
  }, [session.turn, session.bag, banks]);
  const [counts, setCounts] = useState<[string, string]>(["", ""]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const takeFocus = useRef(api.takeFocus);
  takeFocus.current = api.takeFocus;

  useEffect(() => {
    setCounts(["", ""]);
    if (moved.current || takeFocus.current()) headingRef.current?.focus();
    moved.current = true;
  }, [at?.index]);

  if (!at) {
    return (
      <section aria-labelledby="ib-rather-done" className="space-y-3">
        <h3
          id="ib-rather-done"
          ref={headingRef}
          tabIndex={-1}
          className="text-base font-semibold text-text focus-visible:outline-none"
        >
          That was the last pair
        </h3>
        <p className="text-sm text-sub">
          {session.log.length === 0
            ? "No rounds were counted."
            : `${session.log.length === 1 ? "1 round is" : `${session.log.length} rounds are`} in the export.`}
        </p>
        <Button type="button" variant="outline" onClick={api.backToSetup}>
          Back to the setup
        </Button>
      </section>
    );
  }

  const pair = pairOf(at.item)!;
  const x = readCount(counts[0]);
  const y = readCount(counts[1]);
  const counted = x !== null || y !== null;
  const unit = crowdUnit(Math.max(x ?? 0, y ?? 0), HANDS_MAX);
  const side = (i: 0 | 1, option: string) => (
    <div className="ink-box relative flex min-w-0 flex-col gap-3 p-3 pt-4 sm:p-4 sm:pt-5">
      <PaintBand tone={WAY_TONES[i]} />
      <CountField
        className="flex-1"
        label={
          <>
            Hands for <span className="block text-base font-semibold">{option}</span>
          </>
        }
        value={counts[i]}
        onChange={(v) => setCounts((c) => (i === 0 ? [v, c[1]] : [c[0], v]))}
      />
      <div className="flex min-h-[3.625rem] flex-wrap content-start gap-0.5">
        <Crowd shape="hand" count={(i === 0 ? x : y) ?? 0} unit={unit} tone={WAY_TONES[i]} />
      </div>
    </div>
  );
  const next = (save: boolean) => {
    if (save) {
      api.saveRound({ prompt: at.item.prompt, totals: counted ? [x ?? 0, y ?? 0] : [] });
    }
    api.update((s) => ({ ...s, turn: at.index + 1 }));
  };

  return (
    <section aria-labelledby="ib-rather-pair" className="space-y-4">
      <p className="text-xs text-sub">
        Pair {at.index + 1} of {session.bag.length}
      </p>
      <h3
        id="ib-rather-pair"
        ref={headingRef}
        tabIndex={-1}
        className="break-words font-display text-2xl font-bold text-text focus-visible:outline-none"
      >
        {at.item.prompt}
      </h3>
      <div className="@container">
        <div className="grid grid-cols-2 gap-3 @md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          {side(0, pair.a)}
          {/* The scale's line has its place from the start, so the post never moves for it. */}
          <div
            className="order-first col-span-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 @md:order-none @md:col-span-1 @md:flex @md:flex-col @md:justify-center"
            aria-hidden="true"
          >
            <Signpost
              first={x ?? 0}
              second={y ?? 0}
              className="col-start-2 h-24 w-20 @md:h-32 @md:w-[6.5rem]"
            />
            <p className="min-h-4 text-xs text-sub">{unit > 1 && `1 hand = ${unit}`}</p>
          </div>
          {side(1, pair.b)}
        </div>
      </div>
      {counted && (
        <p className="text-sm font-medium text-text">
          {ratherLine(pair.a, pair.b, x ?? 0, y ?? 0)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="gap-1" onClick={() => next(true)}>
          <ArrowRight aria-hidden="true" />
          Next
        </Button>
        <Button type="button" variant="outline" className="gap-1" onClick={() => next(false)}>
          <SkipForward aria-hidden="true" />
          Skip
        </Button>
        <Button type="button" variant="ghost" onClick={api.backToSetup}>
          Back to the setup
        </Button>
      </div>
    </section>
  );
}
