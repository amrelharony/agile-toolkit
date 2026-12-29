"use client";

import { useId, useRef, useState } from "react";
import { Coins, LayoutGrid, ListChecks, Play } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ChartDataTable } from "@/components/shared/chart-data-table";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { InkArt } from "@/components/ink/ink-art";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { cell, fmt, plural, type ChartTable } from "@/lib/charts/chart-text";
import {
  CHECKING,
  DOING,
  DONE,
  FB_DAYS_RANGE,
  FB_RULES,
  FB_STAGES,
  boardCards,
  byAge,
  dayFlips,
  defaultLimits,
  fbRoundLabel,
  firstPlayer,
  fullColumn,
  limitsText,
  paceLine,
  playerLetter,
  roundComplete,
  roundMetrics,
  type FbChange,
  type Flip,
} from "@/lib/flow-games/featureban";
import {
  fbFlowChart,
  fbSettingsProblem,
  latestFbRound,
  roundsFull,
  runTakeaway,
  type FbRoundSettings,
} from "@/lib/flow-games/model";
import {
  FB_DEFAULT_DAYS,
  FLOW_GAMES_LIMITS,
  type FbCard,
  type FbRound,
  type RunOf,
} from "@/lib/flow-games/state";
import {
  FINISHED,
  IN_PROGRESS,
  LEAD_TIME,
  MIDDLE_ONE,
  UNFINISHED,
} from "@/lib/ink/drawings/options/flow-games";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import type { Validation } from "@/lib/utils/form";
import { BlockedClip, EmptyPlace, NewCards, TapedName } from "./board-art";
import { ChoiceLabel } from "./choice-label";
import { CoinSide } from "./coin";
import { FlowAreaChart } from "./game-charts";
import { cardCoat } from "./line-up";

export type FbDayResult = { ok: true; lines: string[] } | { ok: false; reason: string };

export interface FbActions {
  /** Start the next round; the reason when it can't. */
  startRound: (settings: FbRoundSettings) => string | null;
  /** Play the latest round's next day with a flip for every player, in seat order (Undo day). */
  playDay: (flips: Flip[]) => FbDayResult;
  /** Move, block or unblock a card by hand; the reason when it can't. */
  change: (cardId: string, change: FbChange) => string | null;
}

const days = (n: number) => plural(Math.round(n * 10) / 10, "day");

const focusSoon = (selector: string) =>
  requestAnimationFrame(() => {
    for (const s of selector.split("|")) {
      const el = document.querySelector<HTMLElement>(s);
      if (el) {
        el.focus();
        return;
      }
    }
  });

/**
 * The coin-flip kanban game: the rules, the next round's settings (days,
 * limits, and on a later round Carry on or Start fresh), the day's flips
 * (Heads or Tails for each player, or Flip for everyone), the board with a
 * Change menu on each card, and each round's results: its cumulative flow,
 * the cards finished, average WIP, the lead time (Little's Law), the
 * unfinished cards and the finished-only median, then the rounds compared.
 */
export function FeaturebanView({
  run,
  readOnly,
  actions,
}: {
  run: RunOf<"featureban">;
  readOnly: boolean;
  actions: FbActions;
}) {
  const announce = useAnnounce();
  const rounds = run.play.rounds;
  const latest = latestFbRound(run);
  const inPlay = latest !== null && !roundComplete(latest);
  const full = rounds.length >= FLOW_GAMES_LIMITS.fbRounds;
  const [lastDay, setLastDay] = useState<{
    round: number;
    day: number;
    lines: string[];
    /** What each player flipped, in the lines' order. */
    flips: Flip[];
  } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // A refusal shows under the day's controls and is said once, wherever focus is.
  const refuse = (why: string) => {
    setProblem(why);
    announce(why);
  };

  const playDay = (flips: Flip[]): boolean => {
    if (!latest) return false;
    const r = actions.playDay(flips);
    if (!r.ok) {
      refuse(r.reason);
      return false;
    }
    const day = latest.day + 1;
    setProblem(null);
    const first = firstPlayer(day, flips.length);
    setLastDay({
      round: latest.n,
      day,
      lines: r.lines,
      flips: flips.map((_, k) => flips[(first + k) % flips.length]),
    });
    // Said once, here; the list below shows the same lines without a live region.
    announce(`Day ${day}: ${r.lines.join(" ")}`);
    // The day's controls start afresh: the next day's Flip for everyone, else the next round.
    focusSoon("[data-fb-flip-all]|[data-fb-next-round] input|[data-fb-results]");
    return true;
  };

  const startRound = (settings: FbRoundSettings): string | null => {
    const why = actions.startRound(settings);
    if (!why) {
      setLastDay(null);
      setProblem(null);
      focusSoon("[data-fb-flip-all]|[data-run-heading]");
    }
    return why;
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <ul className="list-disc space-y-1 pl-5 text-sm text-text">
          {FB_RULES.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {!readOnly && (
          <p className="text-sm text-sub">
            The page makes the usual move for each flip. When a player chooses another move, use
            that card&apos;s Change menu.
          </p>
        )}
      </div>

      {!readOnly && !inPlay && !full && (
        <NextRound
          key={rounds.length}
          n={rounds.length + 1}
          players={run.players.length}
          onStart={startRound}
        />
      )}
      {!readOnly && !inPlay && full && (
        <p className="text-sm text-sub">{roundsFull(FLOW_GAMES_LIMITS.fbRounds)}</p>
      )}

      {!readOnly && inPlay && latest && (
        <DayControls key={`${latest.n}-${latest.day}`} run={run} round={latest} onPlay={playDay} />
      )}
      {problem && <p className="text-sm text-danger">{problem}</p>}

      {/* The last day's moves, while that day is still the round's last (Undo day takes them away). */}
      {lastDay && latest?.n === lastDay.round && latest.day === lastDay.day && (
        <div className="min-w-0 rounded-md border border-border p-3">
          <p className="text-sm font-medium text-text">
            Round {lastDay.round}, day {lastDay.day}
          </p>
          <ul className="mt-2 space-y-1.5 text-sm text-sub" aria-label={`Day ${lastDay.day} moves`}>
            {lastDay.lines.map((line, i) => (
              <li key={`${i}-${line}`} className="relative min-h-6 break-words pl-8">
                {lastDay.lines.length === lastDay.flips.length && (
                  <CoinSide
                    side={lastDay.flips[i]}
                    up
                    className="absolute -top-0.5 left-0 h-6 w-6"
                  />
                )}
                {line}
              </li>
            ))}
          </ul>
        </div>
      )}

      {latest && latest.cards && (
        <Board
          run={run}
          round={latest}
          readOnly={readOnly}
          onChange={(cardId, change) => {
            const why = actions.change(cardId, change);
            if (why) {
              // The card stays put, and its menu hands focus back to it.
              refuse(why);
              return why;
            }
            setProblem(null);
            focusSoon(`[data-fb-card="${cardId}"]|[data-run-heading]`);
            return null;
          }}
        />
      )}

      <Results run={run} />
      {readOnly && rounds.every((r) => r.day === 0) && (
        <p className="text-sm text-sub">No days were played in this game.</p>
      )}
    </div>
  );
}

/* ── The next round ──────────────────────────────────────────────────── */

interface RoundDraft {
  days: string;
  limits: "none" | "set";
  doing: string;
  checking: string;
  board: "carry" | "fresh";
}

type RoundField = "days" | "doing" | "checking";

/** A round's settings, checked as the planner checks them. */
export function validateRoundDraft(
  d: RoundDraft,
  later: boolean
): Validation<FbRoundSettings, RoundField> {
  const errors: Partial<Record<RoundField, string>> = {};
  const [lo, hi] = FB_DAYS_RANGE;
  const daysN = Number(d.days.trim());
  if (d.days.trim() === "" || !Number.isInteger(daysN) || daysN < lo || daysN > hi)
    errors.days = `Choose ${lo} to ${hi} days.`;
  const max = FLOW_GAMES_LIMITS.wipLimit;
  const limit = (s: string, key: "doing" | "checking") => {
    const n = Number(s.trim());
    if (s.trim() === "" || !Number.isInteger(n) || n < 0 || n > max) {
      errors[key] = `A whole number from 0 (no limit) to ${max}.`;
      return 0;
    }
    return n;
  };
  const limits =
    d.limits === "set"
      ? { doing: limit(d.doing, "doing"), checking: limit(d.checking, "checking") }
      : { doing: 0, checking: 0 };
  if (d.limits === "set" && !errors.doing && !errors.checking && !limits.doing && !limits.checking)
    errors.doing = "Set at least one limit, or choose No limits.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const settings = { days: daysN, limits, carry: later && d.board === "carry" };
  const problem = fbSettingsProblem(settings);
  return problem ? { ok: false, errors: { days: problem } } : { ok: true, values: settings };
}

function NextRound({
  n,
  players,
  onStart,
}: {
  n: number;
  players: number;
  onStart: (settings: FbRoundSettings) => string | null;
}) {
  const later = n > 1;
  const def = defaultLimits(players);
  const [problem, setProblem] = useState<string | null>(null);
  const form = useItemForm<RoundDraft, FbRoundSettings, RoundField>({
    initial: {
      days: String(FB_DEFAULT_DAYS),
      // The first round shows the board without limits; a later one tries them.
      limits: later ? "set" : "none",
      doing: String(def.doing),
      checking: String(def.checking),
      board: "fresh",
    },
    validate: (d) => validateRoundDraft(d, later),
    resetOnSave: false,
    onSave: (values) => setProblem(onStart(values)),
  });
  const d = form.draft;
  const num = (key: RoundField, label: string, hint: string, min: number, max: number) => (
    <Field label={label} hint={hint} error={form.errors[key]} className="min-w-0">
      {(props) => (
        <Input
          {...props}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={d[key]}
          onChange={(e) => form.update({ [key]: e.target.value } as Partial<RoundDraft>)}
        />
      )}
    </Field>
  );
  return (
    <div data-fb-next-round="">
      <SectionCard title={`Round ${n}`} icon={Play} contentClassName="space-y-3">
        <ItemForm
          form={form}
          submitLabel={`Start round ${n}`}
          submitIcon={<Play aria-hidden="true" />}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {num(
              "days",
              "Days",
              `${FB_DAYS_RANGE[0]} to ${FB_DAYS_RANGE[1]}.`,
              FB_DAYS_RANGE[0],
              FB_DAYS_RANGE[1]
            )}
          </div>
          <ChoiceLabel label="Work in progress">
            <ToggleGroup<RoundDraft["limits"]>
              label="Work in progress"
              value={d.limits}
              onValueChange={(limits) => form.update({ limits })}
              options={[
                { value: "none", label: "No limits" },
                { value: "set", label: "With limits" },
              ]}
            />
          </ChoiceLabel>
          {d.limits === "set" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {num("doing", "Doing limit", "0 for no limit.", 0, FLOW_GAMES_LIMITS.wipLimit)}
              {num("checking", "Checking limit", "0 for no limit.", 0, FLOW_GAMES_LIMITS.wipLimit)}
            </div>
          )}
          {later && (
            <ChoiceLabel label="Board">
              <ToggleGroup<RoundDraft["board"]>
                label="Board"
                value={d.board}
                onValueChange={(board) => form.update({ board })}
                options={[
                  { value: "carry", label: "Carry on" },
                  { value: "fresh", label: "Start fresh" },
                ]}
              />
              <p className="text-xs text-sub">
                {d.board === "carry"
                  ? "The cards still in Doing and Checking stay on the board."
                  : "The board starts empty."}
              </p>
            </ChoiceLabel>
          )}
          {problem && <p className="text-sm text-danger">{problem}</p>}
        </ItemForm>
      </SectionCard>
    </div>
  );
}

/* ── A day's flips ───────────────────────────────────────────────────── */

function DayControls({
  run,
  round,
  onPlay,
}: {
  run: RunOf<"featureban">;
  round: FbRound;
  /** Play the day; false when it couldn't be (the flips stay). */
  onPlay: (flips: Flip[]) => boolean;
}) {
  const players = run.players;
  const day = round.day + 1;
  const first = firstPlayer(day, players.length);
  const order = players.map((_, k) => (first + k) % players.length);
  const [picked, setPicked] = useState<(Flip | null)[]>(() => players.map(() => null));

  const choose = (p: number, flip: Flip) => {
    const next = picked.map((f, i) => (i === p ? flip : f));
    // The day is played once every player has a result.
    if (next.every((f): f is Flip => f !== null)) {
      if (!onPlay(next)) setPicked(next);
      return;
    }
    setPicked(next);
  };
  const flipAll = () => {
    const seeded = dayFlips(run.play.seed, round.n, day, players.length);
    const flips = picked.map((f, i) => f ?? seeded[i]);
    if (!onPlay(flips)) setPicked(flips);
  };
  const waiting = picked.filter((f) => f === null).length;

  return (
    <SectionCard
      title={`Round ${round.n}, day ${day} of ${round.days}`}
      icon={Coins}
      contentClassName="space-y-3"
    >
      <p className="text-sm text-sub">
        {players[first]} goes first today. Press Heads or Tails for each player; the day is played
        once everyone has one.
      </p>
      <ul className="space-y-2" aria-label={`Flips for day ${day}`}>
        {order.map((p) => {
          const name = players[p];
          return (
            <li key={`${p}-${name}`} className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 basis-32 break-words text-sm text-text">
                <span className="font-data text-xs text-sub">{`${playerLetter(p)} · `}</span>
                {name}
              </span>
              <div className="flex shrink-0 gap-2">
                {(["heads", "tails"] as const).map((flip) => (
                  <Button
                    key={flip}
                    type="button"
                    size="sm"
                    variant={picked[p] === flip ? "default" : "outline"}
                    aria-pressed={picked[p] === flip}
                    aria-label={`${flip === "heads" ? "Heads" : "Tails"} for ${name}`}
                    // The coin over the word on a phone, so a name and its two buttons share a line.
                    className="flex-col gap-0.5 py-1 md-fine:h-10 sm:flex-row sm:gap-2 [&_svg]:size-7"
                    onClick={() => choose(p, flip)}
                  >
                    <CoinSide side={flip} up={picked[p] === flip} />
                    {flip === "heads" ? "Heads" : "Tails"}
                  </Button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" data-fb-flip-all="" onClick={flipAll}>
          <Coins aria-hidden="true" />
          Flip for everyone
        </Button>
        {waiting < players.length && (
          <p className="text-sm text-sub">
            {plural(waiting, "player")} still to flip. Flip for everyone flips for them.
          </p>
        )}
      </div>
    </SectionCard>
  );
}

/* ── The board ───────────────────────────────────────────────────────── */

function Board({
  run,
  round,
  readOnly,
  onChange,
}: {
  run: RunOf<"featureban">;
  round: FbRound;
  readOnly: boolean;
  /** Change a card; the reason when it can't be changed. */
  onChange: (cardId: string, change: FbChange) => string | null;
}) {
  const cards = boardCards(round.cards ?? []);
  const left = Math.max(0, FLOW_GAMES_LIMITS.cards - cards.length);
  const limitOf = (stage: number) =>
    stage === DOING ? round.limits.doing : stage === CHECKING ? round.limits.checking : 0;
  return (
    <section aria-labelledby="fg-fb-board" className="space-y-2">
      <h3 id="fg-fb-board" className="flex items-center gap-2 font-display text-base text-text">
        <LayoutGrid className="h-4 w-4 text-accent" aria-hidden="true" />
        {/* Only "round" is lower-cased: a column's name keeps its capital ("Doing limit 3"). */}
        Board, round {round.n}: {limitsText(round.limits)}, day {round.day} of {round.days}
      </h3>
      <div className="ink-box grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <div data-fb-column="todo" className="min-w-0 p-3">
          <h4 className="text-sm font-medium text-text">
            <TapedName>{FB_STAGES[0]}</TapedName>
          </h4>
          <div className="mt-2 flex items-center gap-2">
            <NewCards left={left} />
            <p className="min-w-0 text-sm text-sub">{plural(left, "card")} left to start.</p>
          </div>
        </div>
        {[DOING, CHECKING, DONE].map((stage) => {
          const here = cards.filter((c) => c.stage === stage).sort(byAge);
          const limit = limitOf(stage);
          return (
            <div
              key={stage}
              data-fb-column={FB_STAGES[stage]}
              className={cn("min-w-0 border-sub p-3", COLUMN_RULES[stage])}
            >
              <h4 className="text-sm font-medium text-text">
                <TapedName>{FB_STAGES[stage]}</TapedName>{" "}
                <span className="font-normal text-sub">
                  {stage === DONE
                    ? here.length
                    : limit > 0
                      ? `${here.length} of ${limit}`
                      : `${here.length}, no limit`}
                </span>
              </h4>
              {here.length > 0 ? (
                <ul
                  className="mt-3 flex min-w-0 flex-wrap gap-2"
                  aria-label={`${FB_STAGES[stage]} cards`}
                >
                  {here.map((card) => (
                    <li key={card.id} className="min-w-0">
                      <CardChip
                        card={card}
                        name={run.players[card.owner] ?? `Player ${card.owner + 1}`}
                        readOnly={readOnly}
                        fullWhy={(to) => fullColumn(round, to)}
                        onChange={(change) => onChange(card.id, change)}
                      />
                    </li>
                  ))}
                  <EmptyPlaces count={limit - here.length} />
                </ul>
              ) : (
                <>
                  <p className="mt-1 text-xs text-sub">None.</p>
                  {limit > 0 && (
                    <ul className="mt-3 flex flex-wrap gap-2" aria-hidden="true">
                      <EmptyPlaces count={limit} />
                    </ul>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
      <p className="break-words text-xs text-sub">
        Cards by player: {run.players.map((p, i) => `${playerLetter(i)} ${p}`).join(" · ")}.
      </p>
    </section>
  );
}

/** The lines between the columns: across on a phone, a cross on a tablet, down on a desk. */
const COLUMN_RULES: Readonly<Record<number, string>> = {
  [DOING]: "border-t sm:border-l sm:border-t-0",
  [CHECKING]: "border-t lg:border-l lg:border-t-0",
  [DONE]: "border-t sm:border-l lg:border-t-0",
};

/** The places a column still has under its limit, so a full one looks full. */
function EmptyPlaces({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: Math.max(0, count) }, (_, i) => (
        <EmptyPlace key={i} />
      ))}
    </>
  );
}

function CardChip({
  card,
  name,
  readOnly,
  fullWhy,
  onChange,
}: {
  card: FbCard;
  name: string;
  readOnly: boolean;
  /** Why the card can't move into a column now (it is at its limit), or null. */
  fullWhy: (stage: number) => string | null;
  /** Change the card; the reason when it can't be changed. */
  onChange: (change: FbChange) => string | null;
}) {
  const uid = useId();
  // After a change the page moves focus to the card where it now is; a menu
  // closed without one, or on a change refused, hands focus back to its card.
  const changed = useRef(false);
  const choose = (change: FbChange) => {
    changed.current = onChange(change) === null;
  };
  const body = (
    <>
      <span className="font-data">{card.id}</span>
      {card.blocked && (
        <>
          <span className="rounded-sm border border-danger bg-card px-1 text-xs text-danger">
            Blocked
          </span>
          <BlockedClip />
        </>
      )}
    </>
  );
  const chip = "ink-note relative inline-flex min-h-9 items-center gap-1.5 px-2 text-sm text-text";
  const coat = cardCoat(card.owner);
  if (readOnly)
    return (
      <span className={chip} style={coat}>
        {body}
      </span>
    );
  const moves = [DOING, CHECKING, DONE].filter((s) => s !== card.stage);
  const open = card.stage === DOING || card.stage === CHECKING;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-fb-card={card.id}
          aria-label={`Change ${card.id}, ${name}'s card${card.blocked ? ", blocked" : ""}`}
          style={coat}
          className={cn(
            chip,
            // 44 px each way on touch: a short id such as "A1" alone is narrower.
            "justify-center pointer-coarse:min-h-11 pointer-coarse:min-w-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          )}
        >
          {body}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        onCloseAutoFocus={(e) => {
          if (!changed.current) return;
          changed.current = false;
          e.preventDefault();
        }}
      >
        {moves.map((to) => {
          const label = `Move to ${FB_STAGES[to]}`;
          const why = fullWhy(to);
          if (!why)
            return (
              <DropdownMenuItem key={to} onSelect={() => choose({ kind: "move", to })}>
                {label}
              </DropdownMenuItem>
            );
          // A column at its limit: greyed with the reason under it, still
          // reachable with the arrow keys so everyone hears why; choosing it
          // moves nothing and the menu stays open on the reason.
          const labelId = `${uid}-${to}`;
          const reasonId = `${labelId}-why`;
          return (
            <DropdownMenuItem
              key={to}
              aria-disabled="true"
              aria-labelledby={labelId}
              aria-describedby={reasonId}
              textValue={label}
              onSelect={(event) => event.preventDefault()}
              className="flex-col items-start gap-0.5"
            >
              <span id={labelId} className="min-w-0 opacity-50">
                {label}
              </span>
              <span id={reasonId} className="min-w-0 text-xs text-sub">
                {why}
              </span>
            </DropdownMenuItem>
          );
        })}
        {open && (
          <DropdownMenuItem
            onSelect={() => choose(card.blocked ? { kind: "unblock" } : { kind: "block" })}
          >
            {card.blocked ? "Unblock" : "Block"}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ── Results ─────────────────────────────────────────────────────────── */

function Results({ run }: { run: RunOf<"featureban"> }) {
  const played = run.play.rounds.filter((r) => r.day > 0);
  const [chosen, setChosen] = useState<number | null>(null);
  if (played.length === 0) return null;
  const shown = played.find((r) => r.n === chosen) ?? played[played.length - 1];
  const m = roundMetrics(shown);
  const chart = fbFlowChart(shown);
  const median = m.finishedCycle.median;
  return (
    <div data-fb-results="" tabIndex={-1} className="focus:outline-none">
      <SectionCard title="Results" icon={ListChecks} contentClassName="@container space-y-4">
        {played.length > 1 && (
          <ChoiceLabel label="Show round">
            <ToggleGroup<number>
              label="Show round"
              value={shown.n}
              onValueChange={setChosen}
              size="sm"
              options={played.map((r) => ({ value: r.n, label: `Round ${r.n}` }))}
            />
          </ChoiceLabel>
        )}
        <dl className="grid grid-cols-1 gap-3 @md:grid-cols-2 @3xl:grid-cols-3">
          <Figure
            label="Lead time (Little's Law)"
            art={LEAD_TIME}
            value={m.lead === null ? "None yet" : days(m.lead)}
          />
          <Figure label="Cards finished" art={FINISHED} value={fmt(m.throughput)} />
          <Figure
            label="Average work in progress"
            art={IN_PROGRESS}
            value={plural(Math.round(m.avgWip * 10) / 10, "card")}
          />
          <Figure
            label="Unfinished cards"
            art={UNFINISHED}
            value={
              m.unfinished > 0
                ? `${fmt(m.unfinished)}, ${days(m.unfinishedAge)} old on average`
                : "None"
            }
          />
          <Figure
            label="Median cycle time"
            art={MIDDLE_ONE}
            note="Finished cards only"
            value={median === null ? "None yet" : days(median)}
          />
        </dl>
        {chart ? (
          <FlowAreaChart chart={chart} summary={`${fbRoundLabel(shown)}. ${paceLine(m)}`} />
        ) : (
          <p className="text-sm text-sub">{paceLine(m)}</p>
        )}
        {played.length > 1 && <Compare run={run} played={played} />}
      </SectionCard>
    </div>
  );
}

function Figure({
  label,
  value,
  note,
  art,
}: {
  label: string;
  value: string;
  note?: string;
  art: InkDrawing;
}) {
  return (
    <div className="taped min-w-0 rounded-md border border-border p-3 pr-16">
      <dt className="text-xs text-sub">
        {label}
        {note && <span className="block">{note}</span>}
        <InkArt drawing={art} still rich className="absolute right-3 top-3 h-11 w-11" />
      </dt>
      <dd className="mt-1 font-data text-lg text-text">{value}</dd>
    </div>
  );
}

function Compare({ run, played }: { run: RunOf<"featureban">; played: FbRound[] }) {
  // The shared data table: each round's name stays pinned while the figures
  // scroll, and a fade at the edge says more columns are to the right.
  const table: ChartTable = {
    caption: "The rounds compared",
    columns: [
      "Round",
      "Lead time (Little's Law), days",
      "Cards finished",
      "Average WIP",
      "Unfinished",
    ],
    rows: played.map((r) => {
      const m = roundMetrics(r);
      return [
        `${r.n}: ${limitsText(r.limits)}`,
        cell(m.lead),
        cell(m.throughput),
        cell(m.avgWip),
        cell(m.unfinished),
      ];
    }),
  };
  return (
    <div className="min-w-0 space-y-2">
      <p className="text-sm text-text">{runTakeaway(run)}</p>
      <ChartDataTable table={table} />
    </div>
  );
}
