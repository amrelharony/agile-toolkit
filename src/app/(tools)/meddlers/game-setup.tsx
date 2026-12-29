"use client";

/**
 * Setting a game up: its people, its structures (tabs, one at a time on a
 * phone), the challenges, and rating each structure against each challenge
 * by hand. The live round on phones is the page's own panel, never in a
 * tab here, so it never unmounts with one.
 */

import { useMemo, useRef, useState } from "react";
import { Hand, Layers, Plus, Swords, Trash2, Users } from "lucide-react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { PersonMark } from "@/components/boards/person-mark";
import { moodLevel } from "@/components/ink/mood-face";
import { AmrBeside } from "@/components/shared/amr-still";
import { ScalePicker } from "@/components/shared/scale-picker";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import type { AiSource } from "@/lib/ai/task-types";
import {
  meddlersChallengesInputFor,
  meddlersChallengesTask,
  type MeddlersChallengesOutput,
} from "@/lib/ai/tasks/meddlers.lite";
import { MEDDLERS_ACTIONS } from "@/lib/history/event-actions";
import { COPE_FACES, NOT_RATED } from "@/lib/ink/drawings/options/meddlers";
import { AMR_STRUCTURE_GAME } from "@/lib/mascot/pictures/structure-game";
import { CHALLENGE_DECK, cardKey, drawChallenge } from "@/lib/meddlers/deck";
import {
  NAME_MAX,
  challengeOf,
  oneLine,
  peopleCount,
  ratingOf,
  removedChallenge,
  removedPerson,
  removedStructure,
  structureRoomProblem,
  withChallenge,
  withChallengeBack,
  withChallengeText,
  withPerson,
  withPersonBack,
  withRating,
  withStructure,
  withStructureBack,
  withoutAddedChallenges,
  withoutChallenge,
  withoutPerson,
  withoutStructure,
  type RemovedChallenge,
  type RemovedPerson,
  type RemovedStructure,
} from "@/lib/meddlers/model";
import { COPE_STEPS, copeQuestion } from "@/lib/meddlers/rating";
import { MEDDLERS_AI_SENDS } from "@/lib/site/org-disclosure";
import {
  MEDDLERS_MAX,
  type MeddlersChallenge,
  type MeddlersPeopleSource,
  type TeamMember,
} from "@/lib/stores/workspace-types";
import { focusSoon } from "@/lib/utils/focus-soon";
import { keptNote } from "@/lib/utils/undo-note";
import { ChallengeRow } from "./challenge-row";
import { writeWithUndo, type GameHandle } from "./game-handle";
import { ChallengeDeck, cardsLeft } from "./challenge-deck";
import { StructurePanel } from "./structure-panel";
import { StructurePicture, todaysPaints } from "./structure-picture";

const short = (s: string, max = 40) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/**
 * After a row's remove: focus the next row's remove button (the last one
 * when it was last), or the list's own field when the list emptied.
 */
function focusAfter(list: HTMLElement | null, index: number) {
  focusSoon(() => {
    const removes = Array.from(list?.querySelectorAll<HTMLElement>("[data-remove]") ?? []);
    return (
      removes[Math.min(Math.max(index, 0), removes.length - 1)] ??
      list?.closest("[data-focus-home]")?.querySelector<HTMLElement>("input")
    );
  });
}
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** How the game's people came in, after their count. */
const PEOPLE_FROM: Record<MeddlersPeopleSource, string> = {
  names: "from the team, by name",
  roles: "from the team, by role",
  typed: "typed in",
  placeholders: "placeholders",
};

type Suggestion = MeddlersChallengesOutput["challenges"][number];

export function GameSetup({
  handle,
  roster,
  liveChallengeId,
  liveStructureIds,
  guardLive,
}: {
  handle: GameHandle;
  roster: readonly TeamMember[];
  /** The challenge the live round on phones asks about (null: no live round on this game). */
  liveChallengeId: string | null;
  /** The structures the live round asks about. */
  liveStructureIds: readonly string[];
  /** Run `go`, or ask first when it would end the live round. */
  guardLive: (endsRoom: boolean, ends: "structure" | "challenge", go: () => void) => void;
}) {
  const { game, write, log } = handle;
  const ai = useToolAi(meddlersChallengesTask);
  const [tab, setTab] = useState<string>(game.structures[0]?.id ?? "");
  const [note, setNote] = useState<string | null>(null);
  const [personLabel, setPersonLabel] = useState("");
  const [newStructure, setNewStructure] = useState<{ name: string; today: boolean } | null>(null);
  const [typed, setTyped] = useState("");
  const [offer, setOffer] = useState<{ items: Suggestion[]; source: AiSource } | null>(null);
  const askRef = useRef<HTMLDivElement>(null);
  const peopleRef = useRef<HTMLUListElement>(null);
  const challengesRef = useRef<HTMLDivElement>(null);
  const structuresRef = useRef<HTMLDivElement>(null);
  const shownTab = game.structures.some((s) => s.id === tab) ? tab : (game.structures[0]?.id ?? "");
  const challengesFull = game.challenges.length >= MEDDLERS_MAX.challenges;
  const paints = useMemo(() => todaysPaints(game), [game]);

  const report = (w: { ok: boolean; message?: string | null }) => {
    if (!w.ok && "message" in w && w.message) setNote(w.message);
    else if (w.ok) setNote(null);
  };

  /* ── People ────────────────────────────────────────────────────── */
  const addPerson = () => {
    const made = withPerson(game, personLabel);
    if ("problem" in made) {
      setNote(made.problem);
      return;
    }
    const w = write((g) => {
      const again = withPerson(g, personLabel);
      return "game" in again ? again.game : null;
    });
    report(w);
    if (w.ok) setPersonLabel("");
  };
  const removePerson = (id: string) => {
    const p = game.people.find((x) => x.id === id);
    if (!p) return;
    const at = game.people.findIndex((x) => x.id === id);
    let removed: RemovedPerson | null = null;
    const w = writeWithUndo(handle, {
      label: `Took ${short(p.label)} out of the game`,
      id: `meddlers-remove-person-${game.id}`,
      change: (g) => {
        removed = removedPerson(g, id);
        return removed ? withoutPerson(g, id) : null;
      },
      revert: (g) => (removed ? withPersonBack(g, removed) : null),
    });
    report(w);
    if (w.ok) focusAfter(peopleRef.current, at);
  };

  /* ── Structures ────────────────────────────────────────────────── */
  /** Focus the tab shown now, or Add a structure when there is none. */
  const focusTab = () =>
    focusSoon(
      () =>
        structuresRef.current?.querySelector<HTMLElement>('[role="tab"][data-state="active"]') ??
        structuresRef.current?.querySelector<HTMLElement>("[data-add-structure]")
    );
  const addStructure = () => {
    if (!newStructure) return;
    let id: string | null = null;
    const w = write((g) => {
      const made = withStructure(g, { name: newStructure.name, today: newStructure.today });
      if ("problem" in made) {
        setNote(made.problem);
        return null;
      }
      id = made.structureId;
      return made.game;
    });
    if (!w.ok) {
      if (w.message) setNote(w.message);
      return;
    }
    setNote(null);
    log(MEDDLERS_ACTIONS.STRUCTURE_ADDED, {
      structures: w.game.structures.length,
    });
    setNewStructure(null);
    if (id) setTab(id);
    focusTab();
  };
  const removeStructure = (id: string) => {
    const s = game.structures.find((x) => x.id === id);
    if (!s) return;
    const at = game.structures.findIndex((x) => x.id === id);
    guardLive(liveStructureIds.includes(id), "structure", () => {
      let removed: RemovedStructure | null = null;
      const w = writeWithUndo(handle, {
        label: `Removed “${short(s.name)}”`,
        id: `meddlers-remove-structure-${game.id}`,
        change: (g) => {
          removed = removedStructure(g, id);
          return removed ? withoutStructure(g, id) : null;
        },
        revert: (g) => (removed ? withStructureBack(g, removed) : null),
        after: (next) =>
          log(MEDDLERS_ACTIONS.STRUCTURE_REMOVED, {
            structures: next.structures.length,
          }),
      });
      report(w);
      if (w.ok) {
        const neighbour = w.game.structures[at] ?? w.game.structures[at - 1];
        setTab(neighbour?.id ?? "");
        focusTab();
      }
    });
  };

  /* ── Challenges ────────────────────────────────────────────────── */
  /** After one is added by hand: back to the box, or to the last challenge once the game is full. */
  const focusOwnChallenge = () =>
    focusSoon(() => {
      const list = challengesRef.current;
      return (
        list?.querySelector<HTMLElement>("[data-own-challenge] input") ??
        Array.from(list?.querySelectorAll<HTMLElement>("[data-remove]") ?? []).at(-1)
      );
    });
  const addChallenge = (line: string, source: "deck" | "typed", deckId?: string) => {
    const made = withChallenge(game, line, deckId);
    if ("problem" in made) {
      setNote(made.problem);
      return false;
    }
    const w = write((g) => {
      const again = withChallenge(g, line, deckId);
      return "game" in again ? again.game : null;
    });
    report(w);
    if (w.ok) log(MEDDLERS_ACTIONS.CHALLENGE_ADDED, { source });
    return w.ok;
  };
  const draw = () => {
    const card = drawChallenge(CHALLENGE_DECK, game);
    if (!card) {
      setNote("Every card in the deck is in the game already.");
      return;
    }
    const added = addChallenge(card.text, "deck", card.id);
    // The last one the game holds takes the buttons away.
    if (added && game.challenges.length + 1 >= MEDDLERS_MAX.challenges) focusOwnChallenge();
  };
  const addTyped = () => {
    if (!addChallenge(typed, "typed")) return;
    setTyped("");
    focusOwnChallenge();
  };
  const removeChallenge = (c: MeddlersChallenge) => {
    let removed: RemovedChallenge | null = null;
    guardLive(c.id === liveChallengeId, "challenge", () =>
      report(
        writeWithUndo(handle, {
          label: `Removed “${short(c.text)}”`,
          id: `meddlers-remove-challenge-${game.id}`,
          change: (g) => {
            removed = removedChallenge(g, c.id);
            return removed ? withoutChallenge(g, c.id) : null;
          },
          revert: (g) => (removed ? withChallengeBack(g, removed) : null),
          after: (next) => {
            log(MEDDLERS_ACTIONS.CHALLENGE_REMOVED, { challenges: next.challenges.length });
            focusAfter(challengesRef.current, game.challenges.indexOf(c));
          },
        })
      )
    );
  };
  /** Save a challenge's new words; returns why they weren't saved, or null. */
  const rewordChallenge = (id: string, line: string): string | null => {
    if (challengeOf(game, id)?.text === oneLine(line)) return null;
    let problem = null as string | null;
    const w = write((g) => {
      const made = withChallengeText(g, id, line);
      if ("game" in made) return made.game;
      problem = made.problem;
      return null;
    });
    return w.ok ? null : (problem ?? w.message);
  };
  /** Add these; returns the indexes of those that didn't go in. */
  const accept = (items: readonly Suggestion[], source: AiSource): number[] => {
    let added = 0;
    let skipped: number[] = [];
    const made: MeddlersChallenge[] = [];
    const w = writeWithUndo(handle, {
      label: () => (added === 1 ? "Added a challenge" : `Added ${added} challenges`),
      id: `meddlers-challenges-${game.id}`,
      change: (g) => {
        let next = g;
        added = 0;
        skipped = [];
        items.forEach((item, i) => {
          const one = withChallenge(next, item.text);
          if ("game" in one) {
            next = one.game;
            added++;
            const c = next.challenges.find((x) => x.id === one.challengeId);
            if (c) made.push(c);
          } else skipped.push(i);
        });
        return added > 0 ? next : null;
      },
      // Only the challenges this added go, with any ratings given them since.
      revert: (g) => {
        const reworded = (a: MeddlersChallenge) => {
          const now = challengeOf(g, a.id);
          return now !== undefined && cardKey(now.text) !== cardKey(a.text);
        };
        if (made.some(reworded)) keptNote("the challenges")();
        return withoutAddedChallenges(g, made);
      },
      after: () =>
        log(MEDDLERS_ACTIONS.CHALLENGES_DRAFTED, {
          source: source === "ai" ? "ai" : "fallback",
          count: added,
        }),
    });
    if (!w.ok) {
      setNote(
        w.message ??
          (challengesFull
            ? `A game holds ${MEDDLERS_MAX.challenges} challenges at most.`
            : "That challenge is already in the game.")
      );
      return items.map((_, i) => i);
    }
    setNote(
      skipped.length > 0
        ? `${plural(skipped.length, "challenge")} didn't fit or ${skipped.length === 1 ? "was" : "were"} there already.`
        : null
    );
    return skipped;
  };

  /* ── Rating by hand ────────────────────────────────────────────── */
  const rate = (structureId: string, challengeId: string, score: number) => {
    const w = write((g) => withRating(g, { structureId, challengeId, score, source: "typed" }));
    report(w);
    if (w.ok) log(MEDDLERS_ACTIONS.STRUCTURE_RATED, { source: "typed" });
  };

  return (
    <div className="space-y-4">
      <SectionCard title="People" icon={Users}>
        <div className="space-y-3" data-focus-home="">
          <p className="text-sm text-sub">
            {peopleCount(game.people.length)}
            {game.peopleFrom ? `, ${PEOPLE_FROM[game.peopleFrom]}` : ""}.
          </p>
          <ul ref={peopleRef} className="flex min-w-0 flex-wrap gap-2">
            {game.people.map((p) => (
              <li
                key={p.id}
                className="flex min-w-0 max-w-full items-center gap-1 rounded-full border border-border bg-card pl-3 text-sm text-text sm:pl-1 print:pr-3"
              >
                {/* Two to a row on a phone, as long as the names stand alone there. */}
                <PersonMark
                  label={p.label}
                  tone={paints.get(p.id)}
                  className="mr-1 hidden h-7 w-7 sm:inline-flex"
                />
                <span className="truncate">{p.label}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-touch-coarse h-7 rounded-full px-2"
                  aria-label={`Take ${p.label} out of the game`}
                  data-remove=""
                  onClick={() => removePerson(p.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
          {game.people.length < MEDDLERS_MAX.people && (
            <div className="flex min-w-0 flex-wrap items-end gap-2">
              <Field label="Add a person" className="min-w-0 flex-1 basis-48">
                {(props) => (
                  <Input
                    {...props}
                    value={personLabel}
                    maxLength={MEDDLERS_MAX.label}
                    placeholder="e.g. Designer"
                    onChange={(e) => setPersonLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      addPerson();
                    }}
                  />
                )}
              </Field>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-touch-coarse gap-1"
                onClick={addPerson}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add the person
              </Button>
            </div>
          )}
        </div>
      </SectionCard>

      <SectionCard title="Structures" icon={Layers}>
        <div ref={structuresRef} className="space-y-3">
          {game.structures.length > 0 ? (
            <Tabs value={shownTab} onValueChange={setTab}>
              <TabsList aria-label="Structures" className="h-auto">
                {game.structures.map((s) => (
                  <TabsTrigger
                    key={s.id}
                    value={s.id}
                    className="max-w-[12rem] flex-col gap-1 py-1.5"
                  >
                    <StructurePicture structure={s} paints={paints} />
                    <span className="max-w-full truncate">{s.name}</span>
                    {s.today && <span className="sr-only"> (how it is today)</span>}
                  </TabsTrigger>
                ))}
              </TabsList>
              {game.structures.map((s) => (
                <TabsContent key={s.id} value={s.id} className="pt-2">
                  <StructurePanel
                    handle={handle}
                    structure={s}
                    roster={roster}
                    onCopied={(id) => {
                      setTab(id);
                      focusTab();
                    }}
                    onRemove={() => removeStructure(s.id)}
                  />
                </TabsContent>
              ))}
            </Tabs>
          ) : (
            <AmrBeside picture={AMR_STRUCTURE_GAME}>
              <p className="text-sm text-sub">
                No structures yet. Add the way the teams are set up today first, then the ways they
                could be.
              </p>
            </AmrBeside>
          )}
          {newStructure ? (
            <div
              data-new-structure=""
              className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end"
            >
              <Field label="Structure name">
                {(props) => (
                  <Input
                    {...props}
                    value={newStructure.name}
                    maxLength={NAME_MAX}
                    placeholder="e.g. By customer journey"
                    onChange={(e) => setNewStructure({ ...newStructure, name: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      addStructure();
                    }}
                  />
                )}
              </Field>
              <label className="flex min-h-11 items-center gap-2 text-sm text-text">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-accent"
                  checked={newStructure.today}
                  disabled={game.structures.some((s) => s.today)}
                  onChange={(e) => setNewStructure({ ...newStructure, today: e.target.checked })}
                />
                This is how it is today
              </label>
              <div className="flex gap-2">
                <Button type="button" size="sm" className="min-touch-coarse" onClick={addStructure}>
                  Add it
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-touch-coarse"
                  onClick={() => {
                    setNewStructure(null);
                    focusSoon(() =>
                      structuresRef.current?.querySelector<HTMLElement>("[data-add-structure]")
                    );
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-touch-coarse gap-1"
                data-add-structure=""
                disabled={structureRoomProblem(game) !== null}
                onClick={() => {
                  setNewStructure({
                    name: game.structures.length === 0 ? "Today" : "",
                    today: !game.structures.some((s) => s.today) && game.structures.length === 0,
                  });
                  focusSoon(() =>
                    structuresRef.current?.querySelector<HTMLElement>("[data-new-structure] input")
                  );
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add a structure
              </Button>
              {structureRoomProblem(game) && (
                <p className="text-xs text-sub">{structureRoomProblem(game)}</p>
              )}
            </>
          )}
        </div>
      </SectionCard>

      <SectionCard title="Challenges" icon={Swords}>
        <div ref={challengesRef} className="space-y-3 @container" data-focus-home="">
          {game.challenges.length === 0 ? (
            <p className="text-sm text-sub">
              No challenges yet. Draw one, write your own, or ask Amr.
            </p>
          ) : (
            <ol className="grid min-w-0 gap-2 @xl:grid-cols-2">
              {game.challenges.map((c, i) => (
                <ChallengeRow
                  key={c.id}
                  challenge={c}
                  number={i + 1}
                  live={c.id === liveChallengeId}
                  problemWith={(text) => {
                    const made = withChallengeText(game, c.id, text);
                    return "problem" in made ? made.problem : null;
                  }}
                  onReword={(text) => rewordChallenge(c.id, text)}
                  onRemove={() => removeChallenge(c)}
                />
              ))}
            </ol>
          )}
          {challengesFull ? (
            <p className="text-xs text-sub">
              A game holds {MEDDLERS_MAX.challenges} challenges at most.
            </p>
          ) : (
            <>
              <div data-own-challenge="" className="flex min-w-0 flex-wrap items-end gap-2">
                <Field label="Your own challenge" className="min-w-0 flex-1 basis-48">
                  {(props) => (
                    <Input
                      {...props}
                      value={typed}
                      maxLength={MEDDLERS_MAX.challenge}
                      placeholder="e.g. A big client asks for a custom version"
                      onChange={(e) => setTyped(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        e.preventDefault();
                        addTyped();
                      }}
                    />
                  )}
                </Field>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-touch-coarse gap-1"
                  disabled={!oneLine(typed)}
                  onClick={addTyped}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add the challenge
                </Button>
              </div>
              <div ref={askRef} className="flex min-w-0 flex-wrap items-center gap-2">
                <ChallengeDeck left={cardsLeft(game.challenges)} className="mr-2 print:hidden" />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-touch-coarse"
                  onClick={draw}
                >
                  Draw a challenge
                </Button>
                <AiButton
                  task={meddlersChallengesTask}
                  label="Ask Amr for challenges"
                  fallbackLabel="Draw three without AI"
                  input={() => meddlersChallengesInputFor(handle.read() ?? game)}
                  onResult={(data, meta) => {
                    const have = new Set(
                      (handle.read() ?? game).challenges.map((c) => cardKey(c.text))
                    );
                    setOffer({
                      items: data.challenges.filter((c) => !have.has(cardKey(c.text))),
                      source: meta.source,
                    });
                  }}
                />
              </div>
              {(ai.available || ai.reason === "loading") && (
                <p className="text-xs text-sub">{MEDDLERS_AI_SENDS}</p>
              )}
            </>
          )}
          {offer && offer.items.length === 0 && (
            <p role="status" className="text-sm text-sub">
              Nothing new to add: the game already has these challenges.
            </p>
          )}
          {offer && offer.items.length > 0 && (
            <AiSuggestions<Suggestion>
              items={offer.items}
              source={offer.source}
              title="Challenges to try"
              render={(item) => item.text}
              itemKey={(item) => item.text}
              onAccept={(item) => accept([item], offer.source).length === 0}
              onAcceptAll={(items) => accept(items, offer.source)}
              onDismiss={() => setOffer(null)}
              returnFocus={() => askRef.current?.querySelector<HTMLButtonElement>("button") ?? null}
            />
          )}
        </div>
      </SectionCard>

      {game.structures.length > 0 && game.challenges.length > 0 && (
        <SectionCard title="Rate by hand" icon={Hand}>
          <div className="space-y-4">
            <p className="text-sm text-sub">
              How well does each structure cope with each challenge? Talk it through, then pick a
              score.
            </p>
            {game.challenges.map((c, i) => (
              <fieldset key={c.id} className="min-w-0 space-y-2 border-t border-border pt-3">
                <legend className="w-full break-words text-sm font-medium text-text sm:w-auto sm:pr-3">
                  {i + 1}. {c.text}
                </legend>
                {game.structures.map((s) => {
                  const rating = ratingOf(game, s.id, c.id);
                  return (
                    <ScalePicker
                      key={s.id}
                      label={copeQuestion(s.name)}
                      groupLabel={`Challenge ${i + 1}: ${copeQuestion(s.name)}`}
                      steps={COPE_STEPS}
                      art={rating ? COPE_FACES[moodLevel(rating.score, 5) - 1] : NOT_RATED}
                      value={rating?.score ?? null}
                      onValueChange={(score) => rate(s.id, c.id, score)}
                      hint={
                        rating?.source === "room"
                          ? `From the room, ${plural(rating.answers ?? 0, "answer")}.`
                          : undefined
                      }
                      size="sm"
                      // On a phone the sixth, "Custom: 4.2", is too wide for a fifth of the row.
                      optionsClassName="grid grid-cols-5 sm:inline-flex [&>:nth-child(6)]:col-span-2"
                    />
                  );
                })}
              </fieldset>
            ))}
          </div>
        </SectionCard>
      )}
      {note && (
        <p role="status" className="text-sm text-warning">
          {note}
        </p>
      )}
    </div>
  );
}
