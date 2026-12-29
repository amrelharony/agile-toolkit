"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Eye, EyeOff, Lightbulb, Plus, Trash2 } from "lucide-react";
import { PersonBadge } from "@/components/ink/person-badge";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { part } from "@/components/shared/page-part";
import { PersonPicker } from "@/components/team/person-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { TRUTH_TOPICS } from "@/lib/icebreaker/decks";
import {
  STATEMENT_ORDINALS,
  truthsGame,
  validateTeller,
  type TellerDraft,
  type TellerField,
} from "@/lib/icebreaker/rounds";
import { GAME_SESSION_CAPS, type TruthTeller } from "@/lib/icebreaker/session";
import { TWO_TRUTHS_LIVE_LINE, TWO_TRUTHS_PRIVATE_LINE } from "@/lib/site/icebreaker-disclosure";
import { lineKey } from "@/lib/quiz/bank";
import type { PracticeState } from "@/lib/quiz/practice";
import { pick } from "@/lib/utils/random";
import { undoable } from "@/lib/utils/undoable";
import { StatementCard } from "../components/statement-card";
import { PlayButtons, TabOnlyLine } from "./parts";
import type { GameApi } from "./types";

/** The quiz engine's one-screen runner, loaded once the game starts here. */
const PracticeRunner = dynamic(
  part(() => import("@/components/quiz/practice-runner").then((m) => m.PracticeRunner)),
  { ssr: false, loading: () => <p className="text-sm text-sub">Getting the game ready…</p> }
);

/** In the setup and the guide: a teller's own question isn't theirs to answer. */
export const TELLERS_SKIP_LINE = "Tellers skip their own question.";

const CARD_NUMBERS = [1, 2, 3] as const;

const EMPTY: TellerDraft = { teller: "", statements: ["", "", ""], lie: "" };

/**
 * Two Truths and a Lie: each teller gives three statements, one of them a
 * lie. The page plays them on this screen (the group agrees on a guess, the
 * host locks it in, the reveal shows the lie) or on everyone's phones, one
 * question per teller, with nothing saved from the room. The statements are
 * kept in this tab only (on the phones too once played there: the setup says
 * so), never go to the AI, and Close the game clears them.
 */
export function TwoTruthsGame(api: GameApi) {
  return api.session.mode === "one-screen" ? <TruthsPlay api={api} /> : <TruthsSetup api={api} />;
}

function TruthsSetup({ api }: { api: GameApi }) {
  const truths = useMemo(() => api.session.truths ?? [], [api.session.truths]);
  const [showLie, setShowLie] = useState(false);
  const [topic, setTopic] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const full = truths.length >= GAME_SESSION_CAPS.truths;
  // While a room is open it plays the tellers it was given: they're locked.
  const locked = api.roomOpen;
  const apiRef = useRef(api);
  apiRef.current = api;

  // The tellers changed after Play on everyone's phones (an add, a remove,
  // an Undo) before the room opened, or the room closed: the room's game
  // follows them.
  useEffect(() => {
    const { liveGame, refreshLive } = apiRef.current;
    if (liveGame) refreshLive(truthsGame(truths, { id: liveGame.id, title: liveGame.title }));
  }, [truths, locked]);

  useEffect(() => {
    if (!focusKey) return;
    setFocusKey(null);
    (
      rootRef.current?.querySelector<HTMLElement>(`[data-focus-key="${focusKey}"]`) ??
      rootRef.current?.querySelector<HTMLElement>("[data-teller-field] input")
    )?.focus();
  }, [focusKey]);

  const form = useItemForm<TellerDraft, TruthTeller, TellerField>({
    initial: () => ({ ...EMPTY, statements: ["", "", ""] }),
    validate: (d) => validateTeller(d, truths),
    onSave: (teller) => {
      api.update((s) => ({ ...s, truths: [...(s.truths ?? []), teller] }));
      // A shared screen shows the next teller's form with the lie hidden.
      setShowLie(false);
      setTopic(null);
      setFocusKey("teller");
    },
  });

  const removeTeller = (t: TruthTeller) => {
    const key = lineKey(t.teller);
    const index = truths.findIndex((x) => lineKey(x.teller) === key);
    const after = truths[index + 1] ?? truths[index - 1];
    undoable({
      label: `Removed ${t.teller} from the tellers`,
      id: `ib-teller-remove-${key}`,
      apply: () =>
        api.update((s) => ({
          ...s,
          truths: (s.truths ?? []).filter((x) => lineKey(x.teller) !== key),
        })),
      revert: () =>
        api.update((s) => {
          const list = [...(s.truths ?? [])];
          if (list.some((x) => lineKey(x.teller) === key)) return s;
          list.splice(Math.min(index, list.length), 0, t);
          return { ...s, truths: list };
        }),
    });
    setFocusKey(after ? `remove-${lineKey(after.teller)}` : "teller");
  };

  const statementLabel = (i: number) => `${STATEMENT_ORDINALS[i]} statement`;
  /** The questions the room holds: none after a reload, until Play on everyone's phones. */
  const liveCount = api.liveGame?.questions.length ?? 0;
  const liveGame = () =>
    truthsGame(truths, { id: `ib-truths-${Date.now()}`, title: api.activity.name });

  return (
    <section aria-labelledby="ib-truths-setup" className="space-y-4" ref={rootRef}>
      <h3 id="ib-truths-setup" className="text-base font-semibold text-text">
        Set up the game
      </h3>
      <div className="space-y-1">
        <p className="text-sm text-sub">{TWO_TRUTHS_PRIVATE_LINE}</p>
        {/* Once the room holds the tellers, their names and statements are on the phones too. */}
        {!api.liveGame && <TabOnlyLine />}
        <p className="text-xs text-sub">{TWO_TRUTHS_LIVE_LINE}</p>
      </div>

      {truths.length === 0 ? (
        <p className="text-sm text-sub">No tellers yet. Add the first one below.</p>
      ) : (
        <ul className="flex flex-wrap gap-2" aria-label="Tellers">
          {truths.map((t) => (
            <li
              key={lineKey(t.teller)}
              className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-border bg-card py-0.5 pl-1 pr-0.5 text-sm text-text"
            >
              <PersonBadge name={t.teller} className="h-7 w-7" />
              <span className="min-w-0 break-words">{t.teller}</span>
              <IconButton
                label={`Remove ${t.teller}`}
                tooltip={false}
                icon={<Trash2 className="h-4 w-4" />}
                data-focus-key={`remove-${lineKey(t.teller)}`}
                disabled={locked}
                onClick={() => removeTeller(t)}
              />
            </li>
          ))}
        </ul>
      )}

      {locked ? (
        <p className="text-sm text-sub">End the live round to change this.</p>
      ) : full ? (
        <p className="text-sm text-sub">
          {GAME_SESSION_CAPS.truths} tellers is the most for one game.
        </p>
      ) : (
        <ItemForm form={form} submitLabel="Add teller" submitIcon={<Plus aria-hidden="true" />}>
          <div className="min-w-0" data-teller-field>
            <PersonPicker
              label="Teller"
              value={form.draft.teller}
              onChange={(teller) => form.update({ teller })}
              error={form.errors.teller}
              placeholder="e.g. Ana"
              offerAddToRoster={false}
              hideExamples
            />
          </div>
          {([0, 1, 2] as const).map((i) => (
            <div key={i} className="flex min-w-0 items-start gap-3">
              <StatementCard
                number={CARD_NUMBERS[i]}
                lie={showLie && form.draft.lie === String(i)}
              />
              <Field
                label={statementLabel(i)}
                error={form.errors[`s${i}` as TellerField]}
                className="min-w-0 flex-1"
              >
                {(props) => (
                  <Input
                    {...props}
                    value={form.draft.statements[i]}
                    maxLength={GAME_SESSION_CAPS.statement}
                    autoComplete="off"
                    onChange={(e) => {
                      const statements = [...form.draft.statements] as TellerDraft["statements"];
                      statements[i] = e.target.value;
                      form.update({ statements });
                    }}
                  />
                )}
              </Field>
            </div>
          ))}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1"
                aria-pressed={showLie}
                aria-invalid={!showLie && form.errors.lie ? true : undefined}
                onClick={() => setShowLie((v) => !v)}
              >
                {showLie ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                Show the lie
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1"
                onClick={() =>
                  setTopic(pick(TRUTH_TOPICS, { exclude: topic ? [topic] : [] }) ?? null)
                }
              >
                <Lightbulb aria-hidden="true" />
                Need ideas?
              </Button>
            </div>
            {topic && <p className="text-sm text-text">Try a statement about {topic}.</p>}
            {showLie && (
              <ToggleGroup
                label="Which one is the lie?"
                size="sm"
                value={form.draft.lie === "" ? null : form.draft.lie}
                onValueChange={(lie) => form.update({ lie })}
                options={STATEMENT_ORDINALS.map((label, i) => ({
                  value: String(i) as "0" | "1" | "2",
                  label,
                }))}
              />
            )}
            {form.errors.lie && (
              <p className="text-sm text-danger">
                {showLie ? form.errors.lie : "Show the lie and pick which statement it is."}
              </p>
            )}
          </div>
        </ItemForm>
      )}

      <PlayButtons
        disabledReason={truths.length === 0 ? "Add a teller first." : null}
        note={TELLERS_SKIP_LINE}
        onHere={() => api.playHere({ turn: 0 })}
        onLive={() => {
          const game = liveGame();
          if (game) api.playLive(game, { turn: 0 });
        }}
      />
      {liveCount > 0 && (
        <p className="text-sm text-text" role="status">
          {liveCount === 1 ? "1 teller's question is" : `${liveCount} tellers' questions are`} ready
          for everyone&apos;s phones, in the room below.
        </p>
      )}
    </section>
  );
}

function TruthsPlay({ api }: { api: GameApi }) {
  // One game for this play: going back to the setup and playing again (or a
  // reload) deals it afresh, with any teller added since.
  const [game] = useState(() =>
    truthsGame(api.session.truths ?? [], {
      id: `ib-truths-${Date.now()}`,
      title: api.activity.name,
    })
  );
  const [finished, setFinished] = useState(false);

  const onFinish = (_: unknown, state: PracticeState) => {
    for (const a of state.answers) {
      const q = state.game.questions.find((x) => x.id === a.id);
      if (!q) continue;
      api.saveRound({
        prompt: q.prompt,
        note: a.right ? "The group found the lie." : "The lie got past the group.",
      });
    }
    setFinished(true);
  };

  if (!game) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-sub">No teller is ready to play. Add one in the setup.</p>
        <Button type="button" variant="outline" onClick={api.backToSetup}>
          Back to the setup
        </Button>
      </div>
    );
  }

  return (
    <section aria-label={`${api.activity.name} on this screen`} className="space-y-4">
      <PracticeRunner game={game} onFinish={onFinish} headingLevel={3} />
      <TabOnlyLine />
      <Button type="button" variant={finished ? "default" : "ghost"} onClick={api.backToSetup}>
        Back to the setup
      </Button>
    </section>
  );
}
