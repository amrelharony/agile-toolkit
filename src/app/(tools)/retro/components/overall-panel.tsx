"use client";

/**
 * The teams panel of an overall retro (the tools plan's phase 3, P3.10),
 * above the columns. Loaded with an overall board only (next/dynamic), so
 * a team's retro never downloads it or the AI kit it brings.
 *
 *   - "Which team is yours?" (page state only, for the board's life) and a
 *     team filter for the columns ("Show cards from"). An add below that
 *     the filter would hide puts the filter back on "Every team" and says
 *     so; with one team's cards showing, a line says a card written into a
 *     column is that team's (the board tags it).
 *   - "Add <team>'s top items": one item per line, at most 5 at a time,
 *     into the column the host picks (Gets in the way between teams by
 *     default), each card tagged with the team.
 *   - "Add our last retro's top 3", when a team is marked as ours: a
 *     preview of the three most-voted cards that aren't action items from
 *     our newest retro that isn't an overall one, each ticked, added with
 *     "Add the ticked cards" and tagged with our team. In a live room a
 *     line says those cards will show to everyone in the room.
 *   - "Raised by more than one team": the words cards of two or more teams
 *     share (lib/retro/overall's `sharedThemes`), and Ask Amr to name the
 *     shared themes (retro.overall_themes, with the same words as its
 *     fallback). An accepted theme becomes a card in Change the system,
 *     "<name> (raised by …)", with Undo; nothing reaches the board (or a
 *     live room) before the host accepts it.
 *
 * Team tags stay on the host's board: a live room's cards carry none, so
 * phones never see them (OVERALL_RETRO_ROOM_NOTE says so while the room is
 * open). Every read goes through the cards this screen shows, so a live
 * room's hidden cards stay hidden here too.
 */

import { useId, useMemo, useRef, useState, type FormEvent, type Ref } from "react";
import { Users } from "lucide-react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { exampleId, isExampleId } from "@/components/tool-frame/example-data";
import { listAnd, plural } from "@/lib/charts/chart-text";
import { overallThemesTask } from "@/lib/ai/tasks/retro.lite";
import type { AiSource } from "@/lib/ai/task-types";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import { RETRO_ACTIONS } from "@/lib/history/event-actions";
import type { HistoryLogger } from "@/lib/history/use-history-logger";
import {
  ALL_TEAMS,
  NO_TEAM_FILTER,
  OVERALL_AI_CARDS_MAX,
  OVERALL_RETRO_CREDIT,
  TEAM_FILTER_LABEL,
  TEAM_ITEMS_COLUMN,
  TEAM_ITEMS_MAX,
  THEMES_COLUMN,
  boardTeams,
  cardsForTeam,
  lastRetroTopItems,
  matchTeam,
  onBoardFor,
  overallThemesInput,
  sharedThemeLine,
  sharedThemes,
  teamCards,
  teamFilterCleared,
  teamFilterLabel,
  teamItemLines,
  themeCardText,
  themesFromOverallAi,
  type FoundTheme,
} from "@/lib/retro/overall";
import {
  OVERALL_RETRO_ROOM_NOTE,
  OVERALL_RETRO_AI_SENDS,
  TOP_ITEMS_ROOM_NOTE,
} from "@/lib/site/org-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RetroBoard } from "@/lib/stores/workspace-types";
import { undoable } from "@/lib/utils/undoable";
import { cn } from "@/lib/utils";
import type { BoardState, RetroCard } from "../types";
import { makeId, shortText, withoutCards } from "../helpers";
import { SELECT_CLASS } from "./overall-fields";
import { TeamRosette } from "./team-rosette";

const EVERY_CARD = "";

/**
 * Our last retro is under Past retros, but none of its cards can come
 * (lastRetroTopItems leaves out action items, carried-over copies and
 * example cards): say so, rather than that there is no such retro.
 */
function nothingToBring(retro: RetroBoard): string {
  const name = retro.format?.name ? ` (${retro.format.name})` : "";
  const actions = (retro.cards ?? []).some((c) => c.isActionItem) ? ", only action items" : "";
  return `Our last retro${name} has no cards to bring${actions}.`;
}

export function OverallPanel({
  state,
  shownCards,
  onUpdate,
  log,
  ours,
  onOursChange,
  filter,
  onFilterChange,
  filterRef,
  roomLive,
  example,
}: {
  state: BoardState;
  /** The cards this screen shows (a live room's hidden cards left out). */
  shownCards: RetroCard[];
  onUpdate: (updater: (prev: BoardState) => BoardState) => void;
  log: HistoryLogger["log"];
  /** Which of the board's teams is ours, or null. */
  ours: string | null;
  onOursChange: (team: string | null) => void;
  /** The columns' team filter: "" for every card, a team, ALL_TEAMS or NO_TEAM_FILTER. */
  filter: string;
  onFilterChange: (filter: string) => void;
  /**
   * The filter's select, for the board to move focus to when a re-tag
   * hides the card whose select had it.
   */
  filterRef?: Ref<HTMLSelectElement>;
  /** A live room is open: the board reaches every phone in it. */
  roomLive: boolean;
  /** The board holds the example. */
  example: boolean;
}) {
  const announce = useAnnounce();
  const teams = useMemo(() => boardTeams(state) ?? [], [state]);
  const view = useMemo(
    () => ({ format: state.format, teams: state.teams, cards: shownCards }),
    [state.format, state.teams, shownCards]
  );
  const oursTeam = matchTeam(teams, ours) ?? null;
  const headingId = useId();
  const oursId = useId();
  const filterId = useId();
  const columns = state.format.columns;

  // ── Which team is yours, and the filter ──
  const shownCount = useMemo(
    () => (filter ? cardsForTeam(shownCards, teams, filter).length : shownCards.length),
    [filter, shownCards, teams]
  );
  // A card written into a column while a team's cards show is that team's (the board's handleAddCard).
  const filterTeam =
    filter && filter !== ALL_TEAMS && filter !== NO_TEAM_FILTER
      ? matchTeam(teams, filter)
      : undefined;

  /**
   * The words to add when the filter would hide cards just added: it goes
   * back to every card, so they show; "" when they show already.
   */
  const showAdded = (cards: readonly RetroCard[]): string => {
    if (!filter || cardsForTeam(cards, teams, filter).length === cards.length) return "";
    onFilterChange(EVERY_CARD);
    return ` ${teamFilterCleared(cards.length)}`;
  };

  // ── Add a team's top items ──
  const [itemsTeam, setItemsTeam] = useState<string>(teams[0] ?? "");
  const pickedTeam = matchTeam(teams, itemsTeam) ?? teams[0] ?? "";
  const [itemsColumn, setItemsColumn] = useState<string>(
    columns.some((c) => c.key === TEAM_ITEMS_COLUMN) ? TEAM_ITEMS_COLUMN : (columns[0]?.key ?? "")
  );
  const column = columns.find((c) => c.key === itemsColumn) ?? columns[0];
  const [itemsText, setItemsText] = useState("");
  const [itemsError, setItemsError] = useState<string | null>(null);
  const itemsRef = useRef<HTMLTextAreaElement>(null);
  const teamSelectId = useId();
  const columnSelectId = useId();

  const addCards = (cards: RetroCard[], opts: { ours: boolean; label: string }) => {
    if (cards.length === 0 || !column) return;
    const ids = new Set(cards.map((c) => c.id));
    undoable({
      // An id of its own for each add, so two adds' toasts never merge and
      // the second one's Undo never takes the first team's cards with it.
      id: `${opts.ours ? "retro-overall-top-items" : "retro-overall-team-items"}-${cards[0].id}`,
      label: opts.label,
      description: `In ${column.label}.`,
      apply: () => {
        onUpdate((prev) => ({ ...prev, cards: [...prev.cards, ...cards] }));
        log(RETRO_ACTIONS.TEAM_ITEMS_ADDED, { count: cards.length, ours: opts.ours });
      },
      revert: () => onUpdate((prev) => ({ ...prev, cards: withoutCards(prev.cards, ids) })),
    });
  };

  const submitItems = (e: FormEvent) => {
    e.preventDefault();
    if (!pickedTeam || !column) return;
    const read = teamItemLines(itemsText);
    if (!read.ok) {
      setItemsError(read.error);
      itemsRef.current?.focus();
      return;
    }
    const cards = teamCards(read.lines, pickedTeam, column.key, makeId);
    addCards(cards, {
      ours: false,
      label: `Added ${plural(cards.length, "card")} from ${pickedTeam}`,
    });
    setItemsText("");
    setItemsError(null);
    announce(
      `Added ${plural(cards.length, "card")} from ${pickedTeam} to ${column.label}.${showAdded(cards)}`
    );
    itemsRef.current?.focus();
  };

  // ── Our last retro's top 3 ──
  const retroBoards = useWorkspaceStore((s) => s.retroBoards);
  const top = useMemo(() => lastRetroTopItems(retroBoards ?? []), [retroBoards]);
  const [topOpen, setTopOpen] = useState(false);
  // Card ids left unticked; every card starts ticked.
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(() => new Set());
  const topToggleRef = useRef<HTMLButtonElement>(null);
  const topListId = useId();
  const topItems = useMemo(
    () =>
      (top?.items ?? []).map((item) => ({
        ...item,
        there: oursTeam ? onBoardFor(state, oursTeam, item.text) : false,
      })),
    [top, oursTeam, state]
  );
  const ticked = topItems.filter((i) => !i.there && !unticked.has(i.id));

  const addTop = () => {
    if (!oursTeam || !column || ticked.length === 0) return;
    const cards = teamCards(
      ticked.map((i) => i.text),
      oursTeam,
      column.key,
      makeId
    );
    addCards(cards, {
      ours: true,
      label: `Added ${plural(cards.length, "card")} from our last retro`,
    });
    announce(
      `Added ${plural(cards.length, "card")} from our last retro to ${column.label}, as ${oursTeam}'s.${showAdded(cards)}`
    );
    setUnticked(new Set());
    setTopOpen(false);
    topToggleRef.current?.focus();
  };

  // ── Raised by more than one team ──
  const shared = useMemo(() => sharedThemes(view), [view]);
  const cardText = useMemo(() => new Map(shownCards.map((c) => [c.id, c.text])), [shownCards]);
  const ai = useToolAi(overallThemesTask);
  const aiInput = useMemo(() => overallThemesInput(view), [view]);
  const teamsWithCards = new Set((aiInput?.input.cards ?? []).map((c) => c.team)).size;
  // The suggestions, read against the cards they were asked for: the refs
  // sent are kept at the press, as the cards (and so the refs) can change
  // before the answer comes back.
  const [found, setFound] = useState<{ items: FoundTheme[]; source: AiSource } | null>(null);
  const sentRefs = useRef<ReadonlyMap<string, string> | null>(null);
  const askRef = useRef<HTMLDivElement>(null);
  /** A theme's cards as quotes, the ones still on the board only. */
  const quotes = (ids: readonly string[], max: number) =>
    ids
      .filter((id) => cardText.has(id))
      .map((id) => `“${shortText(cardText.get(id) ?? "", max)}”`)
      .join("; ");

  /** Each theme as a card in Change the system, with one Undo; false when none could go on. */
  const addThemes = (themes: readonly FoundTheme[], source: AiSource): boolean => {
    const systemKey = columns.some((c) => c.key === THEMES_COLUMN)
      ? THEMES_COLUMN
      : columns[0]?.key;
    if (!systemKey || themes.length === 0) return false;
    const there = new Set(
      state.cards.filter((c) => c.columnKey === systemKey).map((c) => c.text.trim().toLowerCase())
    );
    const cards: RetroCard[] = [];
    for (const t of themes) {
      const text = themeCardText(t.name, t.teams);
      if (there.has(text.toLowerCase())) continue;
      there.add(text.toLowerCase());
      // A theme of the example's cards is the example's too: Clear example takes it.
      const own = t.cardIds.some((id) => !isExampleId(id));
      cards.push({
        id: own ? makeId() : exampleId(`overall-theme-${makeId()}`),
        columnKey: systemKey,
        text,
        votes: 0,
        groupedWith: null,
        isActionItem: false,
        assignee: "",
        discussing: false,
      });
    }
    if (cards.length === 0) {
      announce("That theme is on the board already.");
      return false;
    }
    const ids = new Set(cards.map((c) => c.id));
    const label = columns.find((c) => c.key === systemKey)?.label ?? "the column";
    undoable({
      id: `retro-overall-themes-${cards[0].id}`,
      label: `Added ${cards.length} ${cards.length === 1 ? "theme" : "themes"} to ${label}`,
      apply: () => {
        onUpdate((prev) => ({ ...prev, cards: [...prev.cards, ...cards] }));
        log(RETRO_ACTIONS.THEMES_ADDED, { count: cards.length, source });
      },
      revert: () => onUpdate((prev) => ({ ...prev, cards: withoutCards(prev.cards, ids) })),
    });
    // A theme card has no team: a team filter would hide it as it lands.
    const shown = showAdded(cards);
    if (shown) announce(shown.trim());
    return true;
  };

  const aiDisabled =
    !aiInput || teamsWithCards < 2 ? "Tag cards from at least two teams first." : null;

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-lg border border-border bg-card px-4 py-3"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Users className="h-4 w-4 text-accent" aria-hidden="true" />
        <h2 id={headingId} className="text-sm font-semibold text-text">
          Teams
        </h2>
        <p className="min-w-0 break-words text-sm text-sub">{listAnd([...teams])}</p>
      </div>
      {roomLive && <p className="text-xs text-sub">{OVERALL_RETRO_ROOM_NOTE}</p>}

      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <div className="min-w-0 space-y-1">
          <label htmlFor={oursId} className="text-sm font-medium text-text">
            Which team is yours?
          </label>
          <select
            id={oursId}
            value={oursTeam ?? ""}
            disabled={example}
            onChange={(e) => onOursChange(e.target.value || null)}
            className={SELECT_CLASS}
          >
            <option value="">None</option>
            {teams.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0 space-y-1">
          <label htmlFor={filterId} className="text-sm font-medium text-text">
            {TEAM_FILTER_LABEL}
          </label>
          <select
            ref={filterRef}
            id={filterId}
            value={filter}
            onChange={(e) => {
              onFilterChange(e.target.value);
              announce(
                e.target.value
                  ? `Showing ${cardsForTeam(shownCards, teams, e.target.value).length} of ${plural(shownCards.length, "card")}.`
                  : "Showing every card."
              );
            }}
            className={SELECT_CLASS}
          >
            <option value={EVERY_CARD}>{teamFilterLabel(EVERY_CARD)}</option>
            {teams.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
            <option value={ALL_TEAMS}>{teamFilterLabel(ALL_TEAMS)}</option>
            <option value={NO_TEAM_FILTER}>{teamFilterLabel(NO_TEAM_FILTER)}</option>
          </select>
          {filter && (
            <p className="text-xs text-sub">
              Showing {shownCount} of {plural(shownCards.length, "card")}.
            </p>
          )}
          {filterTeam && (
            <p className="text-xs text-sub">
              A card you write in a column now is {filterTeam}&apos;s.
            </p>
          )}
        </div>
      </div>
      {example && (
        <p className="text-xs text-sub">
          The example&apos;s teams aren&apos;t yours. Clear the example to add your last
          retro&apos;s top 3.
        </p>
      )}

      {/* ── Add a team's top items ── */}
      <form onSubmit={submitItems} noValidate className="min-w-0 space-y-2">
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <div className="min-w-0 space-y-1">
            <label htmlFor={teamSelectId} className="text-sm font-medium text-text">
              Team
            </label>
            <select
              id={teamSelectId}
              value={pickedTeam}
              onChange={(e) => setItemsTeam(e.target.value)}
              className={SELECT_CLASS}
            >
              {teams.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0 space-y-1">
            <label htmlFor={columnSelectId} className="text-sm font-medium text-text">
              Column
            </label>
            <select
              id={columnSelectId}
              value={column?.key ?? ""}
              onChange={(e) => setItemsColumn(e.target.value)}
              className={SELECT_CLASS}
            >
              {columns.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <Field
          label={`${pickedTeam}'s top items, one per line`}
          hint={`At most ${TEAM_ITEMS_MAX} at a time.`}
          error={itemsError ?? undefined}
          className="min-w-0 gap-1"
        >
          {(props) => (
            <Textarea
              {...props}
              ref={itemsRef}
              rows={3}
              value={itemsText}
              placeholder="e.g. Releases wait for another team's sign-off"
              onChange={(e) => {
                setItemsText(e.target.value);
                setItemsError(null);
              }}
            />
          )}
        </Field>
        <Button
          type="submit"
          variant="outline"
          size="sm"
          className="h-auto max-w-full whitespace-normal py-1 [overflow-wrap:anywhere] md-fine:h-auto"
        >
          Add {pickedTeam}&apos;s top items
        </Button>
      </form>

      {/* ── Our last retro's top 3 ── */}
      {oursTeam && !example && (
        <div className="min-w-0 space-y-2">
          <Button
            ref={topToggleRef}
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={topOpen}
            aria-controls={topOpen ? topListId : undefined}
            onClick={() => setTopOpen((o) => !o)}
            className="h-auto max-w-full whitespace-normal py-1 md-fine:h-auto"
          >
            Add our last retro&apos;s top 3
          </Button>
          {topOpen && (
            <div id={topListId} className="space-y-2 rounded-md border border-border bg-bg p-3">
              {!top ? (
                <p className="text-sm text-sub">
                  None of {oursTeam}&apos;s own retros is under Past retros yet.
                </p>
              ) : top.items.length === 0 ? (
                // The retro is there, but every card on it stays behind.
                <p className="text-sm text-sub">{nothingToBring(top.retro)}</p>
              ) : (
                <fieldset className="min-w-0 space-y-2">
                  <legend className="text-sm text-text">
                    The most-voted cards from our last retro ({top.retro.format?.name}), tagged{" "}
                    {oursTeam}:
                  </legend>
                  <ul className="space-y-1.5">
                    {topItems.map((item) => {
                      return (
                        <li key={item.id} className="min-w-0">
                          {/* The whole row is the tick's label: 44 px on a touch screen. */}
                          <label className="flex min-w-0 cursor-pointer items-start gap-2 rounded-md py-1 pointer-coarse:min-h-11">
                            <input
                              type="checkbox"
                              checked={!item.there && !unticked.has(item.id)}
                              disabled={item.there}
                              onChange={(e) =>
                                setUnticked((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.delete(item.id);
                                  else next.add(item.id);
                                  return next;
                                })
                              }
                              className="mt-1 h-4 w-4 shrink-0 accent-accent"
                            />
                            <span className="min-w-0 break-words text-sm text-text">
                              {item.text}
                              <span className="text-xs text-sub">
                                {item.votes > 0
                                  ? ` (${item.votes} ${item.votes === 1 ? "vote" : "votes"})`
                                  : ""}
                                {item.there ? " · On the board" : ""}
                              </span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                  {roomLive && <p className="text-xs text-sub">{TOP_ITEMS_ROOM_NOTE}</p>}
                  <Button
                    type="button"
                    size="sm"
                    onClick={addTop}
                    aria-disabled={ticked.length === 0 || undefined}
                    className={cn(ticked.length === 0 && "opacity-60")}
                  >
                    Add the ticked cards
                  </Button>
                  {ticked.length === 0 && (
                    <p className="text-xs text-sub">Tick at least one card to add it.</p>
                  )}
                </fieldset>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Raised by more than one team ── */}
      <div className="min-w-0 space-y-2">
        <h3 className="text-sm font-semibold text-text">Raised by more than one team</h3>
        {shared.length === 0 ? (
          <p className="text-xs text-sub">
            Nothing yet. When cards from two or more teams share a word, it shows here.
          </p>
        ) : (
          <ul className="space-y-2">
            {shared.map((theme) => (
              <li
                key={theme.name}
                className="flex min-w-0 items-center gap-3 rounded-md border border-border bg-bg p-2"
              >
                <TeamRosette raised={theme.teams} teams={teams} />
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium text-text">
                    {sharedThemeLine(theme)}
                  </p>
                  <p className="break-words text-xs text-sub">
                    {theme.teams.join(", ")}: {quotes(theme.cardIds, 60)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div ref={askRef} className="space-y-1">
          <AiButton
            task={overallThemesTask}
            input={() => {
              if (!aiInput) throw new Error("No teams");
              sentRefs.current = aiInput.refs;
              return aiInput.input;
            }}
            label="Ask Amr to name shared themes"
            fallbackLabel="Find shared themes without AI"
            variant="outline"
            disabledReason={aiDisabled}
            onResult={(data, meta) => {
              const refs = sentRefs.current ?? aiInput?.refs;
              const items = refs ? themesFromOverallAi(view, refs, data.themes) : [];
              setFound({ items, source: meta.source });
              const n = items.length;
              announce(
                n === 0
                  ? "No theme raised by more than one team."
                  : `${n} ${n === 1 ? "theme" : "themes"} raised by more than one team below.`
              );
            }}
          />
          {/* Said only while the button sends to the AI service (or may,
              while that is still being worked out): without AI nothing leaves. */}
          {(ai.available || ai.reason === "loading") && (
            <>
              <p className="text-xs text-sub">{OVERALL_RETRO_AI_SENDS}</p>
              {aiInput?.more && (
                <p className="text-xs text-sub">
                  Amr reads the {OVERALL_AI_CARDS_MAX} most-voted cards.
                </p>
              )}
            </>
          )}
        </div>
        {found &&
          (found.items.length > 0 ? (
            <AiSuggestions
              items={found.items}
              itemKey={(t) => `${t.name}:${t.cardIds.join(",")}`}
              source={found.source}
              title="Themes more than one team raised"
              acceptLabel="Add"
              render={(t) => ({
                title: themeCardText(t.name, t.teams),
                detail: [quotes(t.cardIds, 40), t.why ?? ""].filter(Boolean).join(" "),
              })}
              onAccept={(t) => addThemes([t], found.source)}
              onAcceptAll={(items) =>
                addThemes(items, found.source) === false ? items.map((_, i) => i) : undefined
              }
              onDismiss={() => setFound(null)}
              returnFocus={() => askRef.current?.querySelector<HTMLElement>("button")}
            />
          ) : (
            // Not a live region: onResult has announced it already.
            <p className="text-xs text-sub">No theme was raised by more than one team.</p>
          ))}
      </div>
      <OverallRetroCredit />
    </section>
  );
}

/** The overall retro's credit: plain text with a link, never stored. */
export function OverallRetroCredit({ className }: { className?: string }) {
  return (
    <p className={cn("text-xs text-sub", className)}>
      <a
        href={OVERALL_RETRO_CREDIT.url}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2 hover:text-text"
      >
        {OVERALL_RETRO_CREDIT.text}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </p>
  );
}
