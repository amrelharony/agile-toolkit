"use client";

/**
 * Talk it through: the situation coach on a session about your own
 * situation. Amr asks one open question at a time along the session's
 * steps (or the guide asks its own, with no AI); you answer in the box;
 * after up to 8 questions, Sum up offers your points as lines under the
 * steps, and only the lines you add are kept, with Undo.
 *
 * - The talk itself is the conversation: questions show without an accept
 *   step, live in this tab only (lib/coaching/talk-store) and are never
 *   saved in the session. One talk at a time: starting one on another
 *   session asks first.
 * - Before anything is sent, team-list names become "Teammate A" and so
 *   on, and emails and phone numbers are taken out; the names come back in
 *   what shows and what's added.
 * - Where a talk may touch safety (Amr says so, or a word in what you
 *   typed), the support line shows; on a word in what you typed, that
 *   press goes to the guide and sends nothing, and the rest of the talk
 *   stays with the guide.
 * - An example session's talk is the guide's only.
 *
 * The page loads it with next/dynamic and mounts it only on a session
 * about your own situation, keyed by the session.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { MessagesSquare, RotateCcw } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { AiButton } from "@/components/ai/ai-button";
import { AiSuggestions } from "@/components/ai/ai-suggestions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  COACH_TALK_MAX,
  coachNextQuestionTask,
  coachSumUpTask,
  firstStep,
  isModelStep,
  type NextQuestionOutput,
  type SumUpOutput,
} from "@/lib/ai/tasks/coaching-studio.lite";
import { answerWithoutAi } from "@/lib/ai/task-ref";
import type { AiSource } from "@/lib/ai/task-types";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import { getToolById } from "@/lib/constants/tools";
import {
  awaitingAnswer,
  coachSumUpInputFor,
  coachTalkInputFor,
  questionsAsked,
  turnsWithAnswer,
  type CoachTurn,
  type NameMap,
} from "@/lib/coaching/ai-input";
import { COACHING_TOO_BIG, fitsRow, newCoachingItemId } from "@/lib/coaching/model";
import { COACH_FORMATS, coachStep, modelName } from "@/lib/coaching/models";
import { restoreNames } from "@/lib/coaching/names";
import { HELP_TOOLS } from "@/lib/coaching/situations";
import { GUIDE_BOOK } from "@/lib/ink/drawings/options/coaching-studio";
import { mayNeedSupport } from "@/lib/coaching/support";
import {
  endTalk,
  hydrateTalkStore,
  setTalk,
  useTalkHydrated,
  useTalkStore,
  type CoachTalk,
  type GuideOnly,
} from "@/lib/coaching/talk-store";
import { COACHING_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import {
  addDraftLines,
  draftLinesFor,
  removeDraftLines,
  type AddedLine,
  type DraftLine,
} from "@/lib/sectioned/model";
import { COACH_TALK_AI_LINE, COACHING_TALK_NOTICE } from "@/lib/site/coaching-disclosure";
import type { CoachingItem } from "@/lib/stores/workspace-types";
import { useTeamRoster } from "@/lib/team/use-team-roster";
import { cn } from "@/lib/utils";
import { undoable } from "@/lib/utils/undoable";
import type { SessionHandle } from "./coaching-handle";
import { StepTrail } from "./step-path";
import {
  AiNotices,
  EndTalkAsk,
  SupportNote,
  TalkLines,
  countOf,
  type TalkLine,
} from "./talk-parts";

export interface TalkPanelProps {
  /** The session the talk is about: always one about your own situation. */
  handle: SessionHandle;
}

/** What Sum up offered, until it is dismissed. */
interface SumUpOffer {
  lines: DraftLine[];
  /** Lines with no room left in their step. */
  dropped: number;
  tools: { id: string; name: string; path: string }[];
  source: AiSource;
  /** Questions the talk had asked when it was summed up. */
  questions: number;
}

/** "Next guide question": the talk's answer without AI. */
const GUIDE_LABEL = "Next guide question";
const SUM_UP_GUIDE_LABEL = "Sum up without AI";

/** Words of a typed answer, as the Clean Language chips show them. */
const wordsOf = (text: string): string[] =>
  text
    .split(/\s+/)
    .map((w) => w.replace(/^[“"'‘(]+|[.!?…,;:”"'’)]+$/g, ""))
    .filter(Boolean)
    .slice(0, 60);

export function TalkPanel({ handle }: TalkPanelProps) {
  const { record: s, example, read, write, log } = handle;
  const roster = useTeamRoster();
  const announce = useAnnounce();
  const headingId = useId();
  const answerId = useId();

  useEffect(() => hydrateTalkStore(), []);
  const ready = useTalkHydrated();
  const stored = useTalkStore((st) => st.talk);
  const talk: CoachTalk | null = stored && stored.sessionId === s.id ? stored : null;
  const other = stored && stored.sessionId !== s.id && stored.turns.length > 0;

  const [answer, setAnswer] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [asking, setAsking] = useState(false);
  const [offer, setOffer] = useState<SumUpOffer | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const mapRef = useRef<NameMap>({});
  const answerRef = useRef<HTMLTextAreaElement>(null);
  const buttonsRef = useRef<HTMLDivElement>(null);
  const sumRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef<"answer" | "ask" | null>(null);
  const ask = useToolAi(coachNextQuestionTask);

  /** The first button to ask with, or the first to sum up with once the talk asks no more. */
  const firstButton = () =>
    (buttonsRef.current ?? sumRef.current)?.querySelector<HTMLButtonElement>("button") ?? null;

  useEffect(() => {
    const want = focusNext.current;
    if (!want) return;
    focusNext.current = null;
    if (want === "answer" && answerRef.current) answerRef.current.focus();
    else firstButton()?.focus();
  });

  const format = COACH_FORMATS[s.model];
  const turns = useMemo(() => talk?.turns ?? [], [talk]);
  const asked = questionsAsked(turns);
  const waiting = awaitingAnswer(turns);
  const atCap = asked >= COACH_TALK_MAX.questions;
  const finished = talk?.finished === true;
  const about = s.about?.trim() ?? "";
  const aboutHit = mayNeedSupport(about);
  const answerHit = mayNeedSupport(answer);
  const guideOnly: GuideOnly | null = example
    ? "example"
    : (talk?.guideOnly ?? (aboutHit ? "concern" : null));
  /** A press asks the AI: the talk isn't the guide's only, and nothing typed needs support. */
  const sends = guideOnly === null && !answerHit;
  const words = s.model === "clean" ? wordsOf(answer) : [];
  const focus = picked
    .filter((i) => i < words.length)
    .sort((a, b) => a - b)
    .map((i) => words[i])
    .join(" ")
    .slice(0, COACH_TALK_MAX.focus);
  const said = turnsWithAnswer(turns, answer);
  const canSum = said.some((t) => t.role === "me");

  const latest = useCallback(() => read() ?? s, [read, s]);

  /** A question from Amr or the guide joins the talk, with the typed answer before it. */
  const takeQuestion = (data: NextQuestionOutput, source: AiSource) => {
    const map = mapRef.current;
    const cur = useTalkStore.getState().talk;
    const mine = cur && cur.sessionId === s.id ? cur : null;
    const before = turnsWithAnswer(mine?.turns ?? [], answer);
    const step = isModelStep(s.model, data.step)
      ? data.step
      : mine && isModelStep(s.model, mine.step)
        ? mine.step
        : firstStep(s.model);
    const question: CoachTurn = {
      role: "coach",
      text: restoreNames(data.question, map),
      step,
      source,
    };
    const concern = data.concern === true || answerHit || aboutHit;
    setTalk({
      sessionId: s.id,
      model: s.model,
      step,
      turns: [...before, question].slice(-COACH_TALK_MAX.turns),
      guideOnly: example ? "example" : concern ? "concern" : (mine?.guideOnly ?? null),
      finished: data.finish === true,
    });
    setAnswer("");
    setPicked([]);
    setNote(null);
    announce(`${source === "ai" ? "Amr" : "The guide"} asks: ${question.text}`);
    focusNext.current = "answer";
  };

  const talkInput = () => {
    const { input, map } = coachTalkInputFor(latest(), talk, answer, roster, focus);
    mapRef.current = map;
    return input;
  };

  const askGuide = () => {
    const data = answerWithoutAi(coachNextQuestionTask, talkInput());
    if (!data) {
      setNote("Write what's going on first.");
      return;
    }
    takeQuestion(data, "fallback");
  };

  const sumInput = () => {
    const { input, map } = coachSumUpInputFor(latest(), turns, answer, roster);
    mapRef.current = map;
    return input;
  };

  const takeSumUp = (data: SumUpOutput, source: AiSource) => {
    const map = mapRef.current;
    const cur = useTalkStore.getState().talk;
    // The answer you typed is part of what was summed up: it joins the talk.
    // A word in it that may need support keeps the rest of the talk with the
    // guide, as a question would (so the next press can't send it).
    if (cur && cur.sessionId === s.id && answer.trim() && awaitingAnswer(cur.turns)) {
      setTalk({
        ...cur,
        turns: turnsWithAnswer(cur.turns, answer).slice(-COACH_TALK_MAX.turns),
        guideOnly: example ? "example" : answerHit || aboutHit ? "concern" : cur.guideOnly,
      });
      setAnswer("");
      setPicked([]);
    }
    const lines = data.lines
      .filter((l) => isModelStep(s.model, l.step))
      .map((l) => ({ sectionId: l.step, text: restoreNames(l.text, map) }));
    const shown = draftLinesFor(format, latest().sections, lines);
    const seen = new Set<string>();
    const tools = data.tools.flatMap((id) => {
      const tool = HELP_TOOLS.includes(id) && !seen.has(id) ? getToolById(id) : undefined;
      seen.add(id);
      return tool ? [{ id: tool.id, name: tool.name, path: tool.path }] : [];
    });
    setNote(null);
    setOffer({ lines: shown.lines, dropped: shown.dropped, tools, source, questions: asked });
  };

  const sumGuide = () => {
    const data = answerWithoutAi(coachSumUpTask, sumInput());
    if (!data) {
      setNote("Answer at least one question first.");
      return;
    }
    takeSumUp(data, "fallback");
  };

  /**
   * Add summed-up lines to the session, one by one, so a line with no room
   * stays in the list (its index comes back refused). One write, with Undo.
   */
  const accept = (picks: readonly DraftLine[]): number[] => {
    const cur = read();
    if (!cur || !offer) return picks.map((_, i) => i);
    let sections = cur.sections;
    const added: AddedLine[] = [];
    const refused: number[] = [];
    picks.forEach((line, i) => {
      const r = addDraftLines<CoachingItem>(sections, [line], newCoachingItemId, format);
      if (r.skipped > 0) refused.push(i);
      sections = r.sections;
      added.push(...r.added);
    });
    setNote(refused.length > 0 ? `${countOf(refused.length, "line")} didn't fit.` : null);
    if (added.length === 0) return refused;
    const now = new Date().toISOString();
    const next = { ...cur, sections, updatedAt: now };
    if (!fitsRow(next)) {
      setNote(COACHING_TOO_BIG);
      return picks.map((_, i) => i);
    }
    const { source, questions } = offer;
    undoable({
      id: `coaching-talk-lines-${s.id}`,
      label: `Added ${countOf(added.length, "line")} from the talk`,
      kind: "success",
      apply: () => {
        const w = write(() => next);
        if (!w.ok) {
          setNote(w.message);
          return;
        }
        const bySteps = new Map<string, number>();
        for (const a of added) bySteps.set(a.sectionId, (bySteps.get(a.sectionId) ?? 0) + 1);
        bySteps.forEach((count, step) =>
          log(COACHING_STUDIO_ACTIONS.LINES_ADDED, { sessionId: s.id, step, count })
        );
        log(COACHING_STUDIO_ACTIONS.TALK_SUMMED_UP, {
          sessionId: s.id,
          model: s.model,
          questions,
          kept: added.length,
          source,
        });
      },
      revert: () => {
        write((c, at) => ({ ...c, sections: removeDraftLines(c.sections, added), updatedAt: at }));
      },
    });
    return refused;
  };

  /** End the talk that's open (this session's, or another's before one starts here). */
  const startAgain = () => {
    endTalk();
    setAsking(false);
    setOffer(null);
    setAnswer("");
    setPicked([]);
    setNote(null);
    announce("The talk ended.");
    focusNext.current = "ask";
  };

  if (s.status === "done") {
    return (
      <p className="rounded-lg border border-border bg-surface/40 p-3 text-sm text-sub">
        Open the session again to talk it through.
      </p>
    );
  }
  if (!ready) return null;

  const askBlocker = !about
    ? "Write what's going on first."
    : waiting && !answer.trim()
      ? "Answer the question first."
      : null;
  const stepDef = talk ? coachStep(s.model, talk.step) : undefined;
  const lines: TalkLine[] = turns.map((t, i) =>
    t.role === "coach"
      ? {
          key: `${i}`,
          who: t.source === "ai" ? "Amr" : "Guide",
          tags: [coachStep(s.model, t.step ?? "")?.label].filter((x): x is string => !!x),
          text: t.text,
          mine: false,
          from: t.source === "ai" ? undefined : GUIDE_BOOK,
        }
      : { key: `${i}`, who: "You", text: t.text, mine: true }
  );
  const showSupport = guideOnly === "concern" || answerHit;

  return (
    <section
      aria-labelledby={headingId}
      className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-3 sm:p-4"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} className="flex items-center gap-2 font-display text-base text-text">
          <MessagesSquare className="h-4 w-4 text-accent" aria-hidden="true" />
          Talk it through
        </h3>
        {stepDef && (
          <span className="flex min-w-0 flex-wrap items-end gap-x-3 gap-y-1.5">
            <StepTrail format={COACH_FORMATS[s.model]} current={stepDef.id} />
            <span className="rounded-full border border-border px-2.5 py-0.5 text-xs text-sub">
              Step: {stepDef.label}
            </span>
          </span>
        )}
      </div>
      <p className="text-sm text-sub">
        One question at a time, along the {modelName(s.model)} steps. Answer in your own words.
      </p>

      {other && !talk ? (
        asking ? (
          <EndTalkAsk
            onEnd={startAgain}
            onKeep={() => {
              setAsking(false);
              focusNext.current = "ask";
            }}
          />
        ) : (
          <div ref={buttonsRef} className="space-y-2">
            <p className="text-sm text-text">A talk on another session is open in this tab.</p>
            <Button type="button" size="sm" variant="outline" onClick={() => setAsking(true)}>
              Start a talk here
            </Button>
          </div>
        )
      ) : (
        <>
          <TalkLines label="The talk so far" lines={lines} />

          {example && (
            <p className="text-sm text-sub">
              Examples use the guide&apos;s questions. Start your own session to ask Amr.
            </p>
          )}
          {showSupport && <SupportNote paused={guideOnly === "concern" || answerHit} />}

          {waiting && (
            <div className="space-y-2">
              <label htmlFor={answerId} className="text-sm font-medium text-text">
                Your answer
              </label>
              <Textarea
                id={answerId}
                ref={answerRef}
                rows={3}
                value={answer}
                maxLength={COACH_TALK_MAX.turn}
                onChange={(e) => {
                  setAnswer(e.target.value);
                  setPicked([]);
                }}
                placeholder="e.g. I'd like the team to run it"
              />
              {words.length > 0 && !atCap && !finished && (
                <fieldset className="min-w-0 space-y-1.5">
                  <legend className="text-xs font-medium text-sub">
                    Ask about these words (optional)
                  </legend>
                  <div className="flex min-w-0 flex-wrap gap-1">
                    {words.map((w, i) => (
                      <button
                        key={`${i}-${w}`}
                        type="button"
                        aria-pressed={picked.includes(i)}
                        aria-label={`Ask about “${w}”, word ${i + 1}`}
                        onClick={() =>
                          setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]))
                        }
                        className={cn(
                          "inline-flex min-h-8 max-w-full items-center justify-center rounded-md border px-2 text-xs [overflow-wrap:anywhere] pointer-coarse:min-h-11 pointer-coarse:min-w-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                          picked.includes(i)
                            ? "border-accent bg-accent/15 text-text"
                            : "border-border bg-card text-sub hover:border-accent/40"
                        )}
                      >
                        {w}
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}
            </div>
          )}

          {atCap ? (
            <p role="status" className="text-sm text-text">
              That&apos;s 8 questions, the most in one talk. Sum it up, or start again.
            </p>
          ) : finished ? (
            <p role="status" className="text-sm text-text">
              That was the last step. Sum it up, or start again.
            </p>
          ) : (
            <div ref={buttonsRef} className="flex flex-wrap items-start gap-2">
              {sends ? (
                <>
                  <AiButton
                    task={coachNextQuestionTask}
                    label="Ask Amr"
                    fallbackLabel={GUIDE_LABEL}
                    disabledReason={askBlocker}
                    input={talkInput}
                    onResult={(data, meta) => takeQuestion(data, meta.source)}
                  />
                  {ask.available && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      // Held back as Ask Amr is; its reason already shows under Ask Amr.
                      onClick={() => (askBlocker ? announce(askBlocker) : askGuide())}
                      aria-disabled={askBlocker ? true : undefined}
                      className={cn(askBlocker && "opacity-60")}
                    >
                      {GUIDE_LABEL}
                    </Button>
                  )}
                </>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="toolkit"
                  onClick={() => (askBlocker ? setNote(askBlocker) : askGuide())}
                  aria-disabled={askBlocker ? true : undefined}
                  className={cn(askBlocker && "opacity-60")}
                >
                  {GUIDE_LABEL}
                </Button>
              )}
            </div>
          )}

          <div
            ref={sumRef}
            className="flex flex-wrap items-start gap-2 border-t border-border pt-3"
          >
            {sends ? (
              <AiButton
                task={coachSumUpTask}
                label="Ask Amr to sum up"
                fallbackLabel={SUM_UP_GUIDE_LABEL}
                variant="outline"
                disabledReason={canSum ? null : "Answer at least one question first."}
                input={sumInput}
                onResult={(data, meta) => takeSumUp(data, meta.source)}
              />
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  canSum ? sumGuide() : setNote("Answer at least one question first.")
                }
                aria-disabled={canSum ? undefined : true}
                className={cn(!canSum && "opacity-60")}
              >
                {SUM_UP_GUIDE_LABEL}
              </Button>
            )}
            {turns.length > 0 && !asking && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="gap-1.5"
                onClick={() => setAsking(true)}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Start again
              </Button>
            )}
          </div>
          {asking && turns.length > 0 && (
            <EndTalkAsk
              onEnd={startAgain}
              onKeep={() => {
                setAsking(false);
                focusNext.current = waiting ? "answer" : "ask";
              }}
            />
          )}

          {note && (
            <p role="status" className="text-sm text-sub">
              {note}
            </p>
          )}

          {offer && offer.lines.length === 0 && (
            <p role="status" className="text-sm text-sub">
              Nothing new to add: the steps already hold these lines, or have no room.
            </p>
          )}
          {offer && offer.dropped > 0 && (
            <p className="text-sm text-sub">
              {countOf(offer.dropped, "line")} didn&apos;t fit the steps and{" "}
              {offer.dropped === 1 ? "was" : "were"} left out.
            </p>
          )}
          {offer && offer.lines.length > 0 && (
            <AiSuggestions<DraftLine>
              items={offer.lines}
              source={offer.source}
              title="Your points from the talk"
              itemKey={(l) => `${l.sectionId}\u0000${l.text}`}
              render={(l) => ({
                title: l.text,
                detail: coachStep(s.model, l.sectionId)?.label ?? l.sectionId,
              })}
              onAccept={(l) => accept([l]).length === 0}
              onAcceptAll={(items) => accept(items)}
              onDismiss={() => setOffer(null)}
              returnFocus={firstButton}
            />
          )}
          {offer && offer.tools.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-medium text-sub">Tools that might help</p>
              <ul className="flex flex-wrap gap-2">
                {offer.tools.map((t) => (
                  <li key={t.id}>
                    <Link
                      href={t.path}
                      className="min-touch-coarse inline-flex items-center rounded-md border border-border px-2.5 py-1 text-sm text-accent underline-offset-2 hover:underline"
                    >
                      {t.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <div className="space-y-1 border-t border-border pt-3">
        <p className="text-xs text-sub">{COACHING_TALK_NOTICE}</p>
        <AiNotices ai={ask} line={COACH_TALK_AI_LINE} sending={sends} />
      </div>
    </section>
  );
}
