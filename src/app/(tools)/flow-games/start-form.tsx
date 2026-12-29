"use client";

import dynamic from "next/dynamic";
import { Play } from "lucide-react";
import { ChoicePicture } from "@/components/ink/choice-picture";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { part } from "@/components/shared/page-part";
import { PeoplePicker } from "@/components/team/person-picker";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { Validation } from "@/lib/utils/form";
import { latinCommas } from "@/lib/utils/typed-list";
import {
  FLOW_GAMES_BUILT,
  FLOW_GAME_CARDS,
  FLOW_GAME_NAMES,
  GAME_CREDIT,
  type FlowGameId,
} from "@/lib/flow-games/games";
import { DEBT_DEFAULT_TEAMS, TEAMS_FULL } from "@/lib/flow-games/model";
import { DEFAULT_PLAYERS, FLOW_GAMES_LIMITS, playerRange } from "@/lib/flow-games/state";
import { GAME_ART } from "./pictures";

// A game's credit line loads only once the owner cleared one (none ships yet).
const SectionCreditLine = dynamic(
  part(() => import("@/components/sectioned/section-credit").then((m) => m.SectionCreditLine), {
    quiet: true,
  })
);

/**
 * The games this build plays, as cards: what each shows, what you need and
 * how long it takes. Pressing one chooses it for the start form; the
 * chosen card says so in words, not colour alone.
 */
export function GameCards({
  chosen,
  onChoose,
}: {
  chosen: FlowGameId | null;
  onChoose: (game: FlowGameId) => void;
}) {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Games">
      {FLOW_GAMES_BUILT.map((game) => {
        const card = FLOW_GAME_CARDS[game];
        const on = chosen === game;
        return (
          <li key={game} className="min-w-0">
            <button
              type="button"
              aria-pressed={on}
              data-game-card={game}
              onClick={() => onChoose(game)}
              className={cn(
                "ink-box flex h-full min-h-11 w-full min-w-0 items-start gap-3 p-3 text-left",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                on ? "border-accent" : "hover:border-accent/60"
              )}
            >
              <ChoicePicture
                drawing={GAME_ART[game]}
                chosen={on}
                className="h-14 w-14 sm:h-[4.5rem] sm:w-[4.5rem]"
              />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-display text-base text-text">
                  {FLOW_GAME_NAMES[game]}
                  {on && <span className="ml-2 text-xs font-normal text-accent">Chosen</span>}
                </span>
                <span className="text-sm text-text">{card.lesson}</span>
                <span className="text-xs text-sub">
                  {card.needs} {card.time}.
                </span>
              </span>
            </button>
            {GAME_CREDIT[game] && (
              <SectionCreditLine credit={GAME_CREDIT[game] ?? undefined} className="mt-1" />
            )}
          </li>
        );
      })}
    </ul>
  );
}

export interface StartDraft {
  title: string;
  players: string[];
  /** Debt dice: the teams' names, separated by commas. */
  teamNames: string;
  count: string;
}

export interface StartValues {
  title: string;
  players: string[];
  count?: number;
}

type StartField = "title" | "players" | "count";

/** Whether the game has stations, players or teams to name. */
const seated = (game: FlowGameId) => FLOW_GAME_CARDS[game].playerWord !== null;

/** The team names typed, one per comma, blanks left out. */
export const splitTeamNames = (s: string) =>
  latinCommas(s)
    .split(",")
    .map((t) => t.replace(/\s+/g, " ").trim())
    .filter(Boolean);

/**
 * A new game's title, players and how many, checked as Amr's start_run
 * checks them: a title of up to 80 characters, names of up to 40, and 2 to
 * 8 stations or players, or 1 to 4 teams for debt dice.
 */
export function validateStart(
  game: FlowGameId,
  d: StartDraft
): Validation<StartValues, StartField> {
  const errors: Partial<Record<StartField, string>> = {};
  const title = d.title.replace(/\s+/g, " ").trim();
  if (title.length > FLOW_GAMES_LIMITS.title)
    errors.title = `Keep the title to ${FLOW_GAMES_LIMITS.title} characters.`;
  const [fewest, most] = playerRange(game);
  const teams = game === "dice-of-debt";
  const players = teams ? splitTeamNames(d.teamNames) : d.players;
  if (players.length > (teams ? most : FLOW_GAMES_LIMITS.players))
    errors.players = teams
      ? TEAMS_FULL
      : `A game has at most ${FLOW_GAMES_LIMITS.players} players.`;
  if (players.some((p) => p.trim().length > FLOW_GAMES_LIMITS.name))
    errors.players = `Keep each name to ${FLOW_GAMES_LIMITS.name} characters.`;
  let count: number | undefined;
  if (seated(game)) {
    const n = Number(d.count.trim());
    if (d.count.trim() === "" || !Number.isInteger(n) || n < fewest || n > most)
      errors.count = `Choose ${fewest} to ${most}.`;
    else count = Math.max(n, players.length);
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: { title, players, ...(count ? { count } : {}) } };
}

/** The chosen game's start form: a title, the players (from the team or typed) and how many. */
export function StartForm({
  game,
  onStart,
  onCancel,
}: {
  game: FlowGameId;
  /** Start it; the reason when it can't (the form keeps what was typed). */
  onStart: (values: StartValues) => string | null;
  onCancel?: () => void;
}) {
  const word = FLOW_GAME_CARDS[game].playerWord ?? "player";
  const [fewest, most] = playerRange(game);
  const form = useItemForm<StartDraft, StartValues, StartField>({
    initial: {
      title: "",
      players: [],
      teamNames: "",
      count: String(game === "dice-of-debt" ? DEBT_DEFAULT_TEAMS : DEFAULT_PLAYERS),
    },
    validate: (d) => validateStart(game, d),
    resetOnSave: false,
    onSave: (values) => {
      onStart(values);
    },
  });
  const d = form.draft;
  return (
    <ItemForm
      form={form}
      submitLabel="Start game"
      submitIcon={<Play aria-hidden="true" />}
      onCancel={onCancel}
    >
      <Field
        label="Title (optional)"
        hint={`Left blank, it's “${FLOW_GAME_NAMES[game]}” and today's date.`}
        error={form.errors.title}
      >
        {(props) => (
          <Input
            {...props}
            autoComplete="off"
            maxLength={FLOW_GAMES_LIMITS.title}
            placeholder="e.g. Team kick-off"
            value={d.title}
            onChange={(e) => form.update({ title: e.target.value })}
          />
        )}
      </Field>
      {seated(game) ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
          {game === "dice-of-debt" ? (
            <Field
              label="Team names (optional)"
              hint="Separate them with commas. Unnamed teams read as Team 1, Team 2…"
              error={form.errors.players}
              className="min-w-0"
            >
              {(props) => (
                <Input
                  {...props}
                  autoComplete="off"
                  placeholder="e.g. Red, Blue"
                  value={d.teamNames}
                  onChange={(e) => form.update({ teamNames: e.target.value })}
                />
              )}
            </Field>
          ) : (
            <PeoplePicker
              label={`${word.charAt(0).toUpperCase()}${word.slice(1)}s`}
              values={d.players}
              onChange={(players) => form.update({ players })}
              hint={`Optional. Unnamed ${word}s read as Player 1, Player 2…`}
              error={form.errors.players}
              offerEveryone
              hideExamples
            />
          )}
          <Field
            label={`How many ${word}s`}
            hint={`${fewest} to ${most}.`}
            error={form.errors.count}
            className="min-w-0"
          >
            {(props) => (
              <Input
                {...props}
                type="number"
                inputMode="numeric"
                min={fewest}
                max={most}
                value={d.count}
                onChange={(e) => form.update({ count: e.target.value })}
              />
            )}
          </Field>
        </div>
      ) : (
        <p className="text-sm text-sub">The whole team plays together.</p>
      )}
    </ItemForm>
  );
}
