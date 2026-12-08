"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { LINEUPS, STATEMENTS } from "@/lib/icebreaker/decks";
import type { IcebreakerGamesState } from "@/lib/icebreaker/games-state";
import {
  SPECTRUM_HOW,
  STATEMENT_POINTS,
  distinctLineups,
  distinctStatements,
  lineupPoints,
  lineupPrompt,
  spreadLine,
  type SpectrumKind,
} from "@/lib/icebreaker/rounds";
import { createRng, shuffle } from "@/lib/utils/random";
import { CountBars, CountField, PlayButtons, TabOnlyLine, readCount } from "./parts";
import { SpectrumLists, useGameLists } from "./spectrum-lists";
import type { GameApi } from "./types";

/** What a spectrum round shows: the prompt and its five points. */
interface SpectrumRound {
  prompt: string;
  points: string[];
}

/** A bag key: "lineup:<id>" or "statement:<id>", built-in or the team's own. */
function resolveRound(key: string, lists: IcebreakerGamesState): SpectrumRound | null {
  const [kind, id] = key.split(":");
  if (kind === "lineup") {
    const row = LINEUPS.find((x) => x.id === id) ?? lists.lineups.find((x) => x.id === id);
    return row ? { prompt: lineupPrompt(row.a, row.b), points: lineupPoints(row.a, row.b) } : null;
  }
  if (kind === "statement") {
    const row = STATEMENTS.find((x) => x.id === id) ?? lists.statements.find((x) => x.id === id);
    return row ? { prompt: row.text, points: [...STATEMENT_POINTS] } : null;
  }
  return null;
}

const KIND_OPTIONS: { value: SpectrumKind; label: string }[] = [
  { value: "lineup", label: "Line-ups" },
  { value: "statement", label: "Statements" },
];

/**
 * Team Spectrum, on this screen only: a line-up ("Early bird or Night
 * owl?") or a statement to agree with, everyone places themselves on five
 * points, and the optional counts show the spread. Nothing is asked of AI
 * about statements; line-ups can be suggested on a theme.
 */
export function SpectrumGame(api: GameApi) {
  const lists = useGameLists();
  const playing = api.session.mode === "one-screen";
  return (
    <div className="space-y-6">
      {playing ? (
        <SpectrumPlay api={api} lists={lists} />
      ) : (
        <SpectrumSetup api={api} lists={lists} />
      )}
      {!playing && <SpectrumLists />}
    </div>
  );
}

function SpectrumSetup({ api, lists }: { api: GameApi; lists: IcebreakerGamesState }) {
  const [kind, setKind] = useState<SpectrumKind>("lineup");
  const [builtIn, setBuiltIn] = useState(true);
  const [own, setOwn] = useState(true);
  const builtInIds = (kind === "lineup" ? LINEUPS : STATEMENTS).map((x) => x.id);
  const ownIds = (kind === "lineup" ? lists.lineups : lists.statements).map((x) => x.id);
  // Each line once: the team's copy of a built-in one plays once.
  const ids =
    kind === "lineup"
      ? distinctLineups([...(builtIn ? LINEUPS : []), ...(own ? lists.lineups : [])]).map(
          (row) => row.id
        )
      : distinctStatements([...(builtIn ? STATEMENTS : []), ...(own ? lists.statements : [])]).map(
          (row) => row.id
        );
  const keys = ids.map((id) => `${kind}:${id}`);
  const what = kind === "lineup" ? "line-ups" : "statements";

  return (
    <section aria-labelledby="ib-spectrum-setup" className="space-y-4">
      <h3 id="ib-spectrum-setup" className="text-base font-semibold text-text">
        Set up the game
      </h3>
      <ToggleGroup label="Play with" value={kind} onValueChange={setKind} options={KIND_OPTIONS} />
      <fieldset className="min-w-0 space-y-1">
        <legend className="text-sm text-text">From</legend>
        <label className="flex min-w-0 items-center gap-2 text-sm text-text pointer-coarse:min-h-11">
          <input
            type="checkbox"
            className="h-4 w-4 accent-accent"
            checked={builtIn}
            onChange={(e) => setBuiltIn(e.target.checked)}
          />
          Built-in {what} ({builtInIds.length})
        </label>
        <label className="flex min-w-0 items-center gap-2 text-sm text-text pointer-coarse:min-h-11">
          <input
            type="checkbox"
            className="h-4 w-4 accent-accent"
            checked={own && ownIds.length > 0}
            disabled={ownIds.length === 0}
            onChange={(e) => setOwn(e.target.checked)}
          />
          Our {what} ({ownIds.length})
        </label>
      </fieldset>
      <PlayButtons
        disabledReason={keys.length === 0 ? `Pick ${what} to play from.` : null}
        onHere={() => api.playHere({ bag: shuffle(keys, createRng()), turn: 0 })}
      />
    </section>
  );
}

function SpectrumPlay({ api, lists }: { api: GameApi; lists: IcebreakerGamesState }) {
  const { session } = api;
  const at = useMemo(() => {
    for (let i = session.turn; i < session.bag.length; i++) {
      const round = resolveRound(session.bag[i], lists);
      if (round) return { index: i, round };
    }
    return null;
  }, [session.turn, session.bag, lists]);
  const [counts, setCounts] = useState<string[]>(["", "", "", "", ""]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const takeFocus = useRef(api.takeFocus);
  takeFocus.current = api.takeFocus;

  useEffect(() => {
    setCounts(["", "", "", "", ""]);
    if (moved.current || takeFocus.current()) headingRef.current?.focus();
    moved.current = true;
  }, [at?.index]);

  if (!at) {
    return (
      <section aria-labelledby="ib-spectrum-done" className="space-y-3">
        <h3
          id="ib-spectrum-done"
          ref={headingRef}
          tabIndex={-1}
          className="text-base font-semibold text-text focus-visible:outline-none"
        >
          That was the last one
        </h3>
        <Button type="button" variant="outline" onClick={api.backToSetup}>
          Back to the setup
        </Button>
      </section>
    );
  }

  const { round } = at;
  const values = counts.map(readCount);
  const counted = values.some((v) => v !== null);
  const totals = values.map((v) => v ?? 0);
  const line = counted ? spreadLine(totals, round.points) : null;
  const next = (save: boolean) => {
    if (save) api.saveRound({ prompt: round.prompt, totals: counted ? totals : [] });
    api.update((s) => ({ ...s, turn: at.index + 1 }));
  };

  return (
    <section aria-labelledby="ib-spectrum-round" className="space-y-4">
      <p className="text-xs text-sub">
        Round {at.index + 1} of {session.bag.length}
      </p>
      <h3
        id="ib-spectrum-round"
        ref={headingRef}
        tabIndex={-1}
        className="break-words font-display text-2xl font-bold text-text focus-visible:outline-none"
      >
        {round.prompt}
      </h3>
      <ol className="flex flex-wrap gap-2" aria-label="From one end to the other">
        {round.points.map((p, i) => (
          <li
            key={p}
            className="min-w-0 rounded-full border border-border bg-card px-3 py-1 text-sm text-text"
          >
            <span className="font-data text-sub">{i + 1}.</span> {p}
          </li>
        ))}
      </ol>
      <p className="text-sm text-sub">{SPECTRUM_HOW}</p>
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm text-text">How many at each point (optional)</legend>
        <div className="flex flex-wrap gap-3">
          {round.points.map((p, i) => (
            <CountField
              key={p}
              label={p}
              value={counts[i]}
              onChange={(v) => setCounts((c) => c.map((x, j) => (j === i ? v : x)))}
            />
          ))}
        </div>
      </fieldset>
      {counted && (
        <>
          <CountBars
            labels={round.points}
            counts={totals}
            caption={`The spread for ${round.prompt}`}
          />
          {line && <p className="text-sm font-medium text-text">{line}</p>}
        </>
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
      <TabOnlyLine />
    </section>
  );
}
