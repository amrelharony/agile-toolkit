"use client";

/**
 * The practice talk of one plan: type your line and press Say it, and the
 * other person answers (Amr's AI playing them, or the guide's scripted
 * lines), with how they feel now. Hint checks a line before you say it,
 * with no AI. At most 12 of your lines; then, or whenever you like, ask
 * for a debrief and add what helps to the plan's takeaways, with Undo.
 *
 * - The talk is the conversation itself: replies show without an accept
 *   step, live in this tab only (lib/coaching/talk-store) and are never
 *   kept in the plan. One practice at a time: starting one on another plan
 *   asks first, and so does Practise again.
 * - Use the guide's replies keeps the whole practice away from the AI,
 *   the debrief included. So does a word in the setup or your line that
 *   may need support (the support line shows; while it's in your line,
 *   neither Say it nor the debrief sends), or Amr saying so. An example
 *   plan uses the guide's replies only.
 * - The practice counts (the plan's count and its history) once it has a
 *   line, at the debrief or at Practise again.
 */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Lightbulb, RotateCcw } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { AiButton } from "@/components/ai/ai-button";
import { AiSuggestions } from "@/components/ai/ai-suggestions";
import { AmrBeside } from "@/components/shared/amr-still";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  PRACTICE_MOODS,
  PRACTICE_TALK_MAX,
  practiceDebriefTask,
  practiceReplyTask,
  type DebriefOutput,
  type PracticeMood,
  type ReplyOutput,
} from "@/lib/ai/tasks/coaching-practice.lite";
import { answerWithoutAi } from "@/lib/ai/task-ref";
import type { AiSource } from "@/lib/ai/task-types";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import type { NameMap } from "@/lib/coaching/ai-input";
import { restoreNames } from "@/lib/coaching/names";
import {
  MOOD_LABELS,
  TAKEAWAY_LABELS,
  lineHints,
  linesSaid,
  practiceDebriefInputFor,
  practiceInputFor,
  runSource,
  withPractised,
  type PracticeTurn,
} from "@/lib/coaching/practice";
import { anyNeedSupport, mayNeedSupport } from "@/lib/coaching/support";
import {
  endPractice,
  hydrateTalkStore,
  setPractice,
  useTalkHydrated,
  useTalkStore,
  type GuideOnly,
  type PracticeTalk,
} from "@/lib/coaching/talk-store";
import { COACHING_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import { MOOD_ART } from "@/lib/ink/drawings/options/coaching-studio-practice";
import { AMR_WELL_PLAYED } from "@/lib/mascot/pictures/well-played";
import { PRACTICE_AI_LINE, PRACTICE_AI_PAUSED_LINE } from "@/lib/site/coaching-disclosure";
import type { PracticePlan, TakeawayKind } from "@/lib/stores/workspace-types";
import { useTeamRoster } from "@/lib/team/use-team-roster";
import { cn } from "@/lib/utils";
import type { RecordHandle } from "./coaching-handle";
import { AiNotices, EndTalkAsk, SupportNote, TalkLines, type TalkLine } from "./talk-parts";

/** A takeaway the debrief offered. */
export interface OfferedTakeaway {
  kind: TakeawayKind;
  text: string;
}

const isMood = (m: unknown): m is PracticeMood => PRACTICE_MOODS.includes(m as PracticeMood);

/** The plan's role as a speaker: "Our Product Owner". */
const speaker = (who: string) => {
  const w = who.trim() || "Them";
  return w[0].toUpperCase() + w.slice(1);
};

export function PracticeRun({
  handle,
  onKeep,
}: {
  handle: RecordHandle<PracticePlan>;
  /** Add debrief points to the plan's takeaways; returns the indexes it refused. */
  onKeep: (items: readonly OfferedTakeaway[], source: AiSource) => number[];
}) {
  const { record: p, example, read, write, log } = handle;
  const roster = useTeamRoster();
  const announce = useAnnounce();
  const lineId = useId();

  useEffect(() => hydrateTalkStore(), []);
  const ready = useTalkHydrated();
  const stored = useTalkStore((st) => st.practice);
  const run: PracticeTalk | null = stored && stored.planId === p.id ? stored : null;
  const other = stored && stored.planId !== p.id && stored.turns.length > 0;

  const [line, setLine] = useState("");
  const [hints, setHints] = useState<ReturnType<typeof lineHints> | null>(null);
  const [asking, setAsking] = useState(false);
  const [offer, setOffer] = useState<{ items: OfferedTakeaway[]; source: AiSource } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const mapRef = useRef<NameMap>({});
  const lineRef = useRef<HTMLTextAreaElement>(null);
  const buttonsRef = useRef<HTMLDivElement>(null);
  const debriefRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef<"line" | "say" | null>(null);
  const say = useToolAi(practiceReplyTask);

  /** The first button in a row, or in the debrief row while the line box is gone (at the cap). */
  const firstButton = (row: HTMLElement | null) =>
    (row ?? debriefRef.current)?.querySelector<HTMLButtonElement>("button") ?? null;

  useEffect(() => {
    const want = focusNext.current;
    if (!want) return;
    focusNext.current = null;
    // At the 12-line cap the line box and Say it go: focus the debrief.
    if (want === "line" && lineRef.current) lineRef.current.focus();
    else firstButton(want === "line" ? null : buttonsRef.current)?.focus();
  });

  const turns = useMemo<PracticeTurn[]>(
    () =>
      (run?.turns ?? []).map((t) => ({
        role: t.role,
        text: t.text,
        ...(isMood(t.mood) ? { mood: t.mood } : {}),
        ...(t.source ? { source: t.source } : {}),
      })),
    [run]
  );
  const said = linesSaid(turns);
  const atCap = said >= PRACTICE_TALK_MAX.lines;
  const setupHit = anyNeedSupport([p.who, p.about, p.want, p.worry]);
  const lineHit = mayNeedSupport(line);
  const guideOnly: GuideOnly | null = example
    ? "example"
    : (run?.guideOnly ?? (setupHit ? "concern" : null));
  /**
   * A press (Say it or the debrief) asks the AI: the practice isn't the
   * guide's only, and the line typed needs no support, as the paused line
   * says while it shows.
   */
  const sends = guideOnly === null && !lineHit;
  const who = speaker(p.who);

  /** The practice as the store holds it now, or a fresh one for this plan. */
  const current = (): PracticeTalk => {
    const cur = useTalkStore.getState().practice;
    return cur && cur.planId === p.id
      ? cur
      : {
          planId: p.id,
          turns: [],
          guideOnly: example ? "example" : setupHit ? "concern" : null,
          ended: false,
          counted: false,
        };
  };

  const replyInput = () => {
    const { input, map } = practiceInputFor(read() ?? p, turns, line, roster);
    mapRef.current = map;
    return input;
  };

  const takeReply = (data: ReplyOutput, source: AiSource) => {
    const cur = current();
    const mine = { role: "me" as const, text: line.trim() };
    const theirs = {
      role: "them" as const,
      text: restoreNames(data.line, mapRef.current),
      mood: data.mood,
      source,
    };
    const concern = data.concern === true || lineHit || setupHit;
    setPractice({
      ...cur,
      turns: [...cur.turns, mine, theirs].slice(-PRACTICE_TALK_MAX.turns),
      guideOnly: example ? "example" : concern ? "concern" : cur.guideOnly,
      ended: data.ended === true,
    });
    setLine("");
    setHints(null);
    setNote(null);
    announce(`${who}: ${theirs.text}`);
    focusNext.current = "line";
  };

  const sayWithoutAi = () => {
    if (!line.trim()) {
      setNote("Write your line first.");
      return;
    }
    const data = answerWithoutAi(practiceReplyTask, replyInput());
    if (!data) {
      setNote("Fill in the practice's setup first.");
      return;
    }
    takeReply(data, "fallback");
  };

  /** Count this practice once it has a line: the plan's count and its history (never an example's). */
  const countRun = () => {
    const cur = useTalkStore.getState().practice;
    if (!cur || cur.planId !== p.id || cur.counted || linesSaid(cur.turns) === 0) return;
    if (example) {
      setPractice({ ...cur, counted: true });
      return;
    }
    const w = write((plan, now) => withPractised(plan, now));
    if (!w.ok) return;
    log(COACHING_STUDIO_ACTIONS.PRACTICE_RUN, {
      planId: p.id,
      lines: linesSaid(cur.turns),
      source: runSource(cur.turns),
    });
    setPractice({ ...cur, counted: true });
  };

  const debriefInput = () => {
    const { input, map } = practiceDebriefInputFor(read() ?? p, turns, roster);
    mapRef.current = map;
    return input;
  };

  const takeDebrief = (data: DebriefOutput, source: AiSource) => {
    const map = mapRef.current;
    const back = (t: string) => restoreNames(t, map);
    const items: OfferedTakeaway[] = [
      ...data.wentWell.map((t) => ({ kind: "went-well" as const, text: back(t) })),
      ...data.tryNext.map((t) => ({ kind: "try-next" as const, text: back(t) })),
      ...(data.opener.trim() ? [{ kind: "opener" as const, text: back(data.opener) }] : []),
      ...(data.ask.trim() ? [{ kind: "ask" as const, text: back(data.ask) }] : []),
    ];
    countRun();
    setNote(null);
    setOffer({ items, source });
  };

  const debriefWithoutAi = () => {
    const data = answerWithoutAi(practiceDebriefTask, debriefInput());
    if (!data) {
      setNote("Say at least one line first.");
      return;
    }
    takeDebrief(data, "fallback");
  };

  const toggleGuide = () => {
    const cur = current();
    const chosen = cur.guideOnly === "chosen";
    setPractice({ ...cur, guideOnly: chosen ? null : "chosen" });
    announce(chosen ? "Amr will play them again." : "The guide's replies are on.");
  };

  /** End the practice that's open (this plan's, counting it, or another's). */
  const endIt = () => {
    countRun();
    endPractice();
    setAsking(false);
    setOffer(null);
    setLine("");
    setHints(null);
    setNote(null);
    announce("The practice ended.");
    focusNext.current = "say";
  };

  if (!ready) return null;

  const lines: TalkLine[] = turns.map((t, i) =>
    t.role === "me"
      ? { key: `${i}`, who: "You", text: t.text, mine: true }
      : {
          key: `${i}`,
          who,
          tags: [
            t.source === "ai" ? "Amr" : "Guide",
            ...(t.mood ? [{ text: MOOD_LABELS[t.mood], art: MOOD_ART[t.mood] }] : []),
          ],
          text: t.text,
          mine: false,
          from: "person",
        }
  );
  const sayBlocker = line.trim() ? null : "Write your line first.";
  const debriefBlocker = turns.length >= 2 ? null : "Say at least one line first.";
  const showSupport = guideOnly === "concern" || lineHit;

  return (
    <div className="space-y-3">
      {other && !run ? (
        asking ? (
          <EndTalkAsk
            onEnd={endIt}
            onKeep={() => {
              setAsking(false);
              focusNext.current = "say";
            }}
          />
        ) : (
          <div ref={buttonsRef} className="space-y-2">
            <p className="text-sm text-text">A practice of another plan is open in this tab.</p>
            <Button type="button" size="sm" variant="outline" onClick={() => setAsking(true)}>
              Practise this one
            </Button>
          </div>
        )
      ) : (
        <>
          <TalkLines label="The practice so far" lines={lines} />
          {example && (
            <p className="text-sm text-sub">
              Examples use the guide&apos;s replies. Set up your own practice to have Amr play them.
            </p>
          )}
          {showSupport && (
            <SupportNote
              paused={guideOnly === "concern" || lineHit}
              pausedLine={PRACTICE_AI_PAUSED_LINE}
            />
          )}
          {run?.ended && !atCap && (
            <AmrBeside picture={AMR_WELL_PLAYED}>
              <p role="status" className="text-sm text-text">
                The talk reached a clear next step or a stop. Ask for a debrief, or practise again.
              </p>
            </AmrBeside>
          )}

          {atCap ? (
            <AmrBeside picture={AMR_WELL_PLAYED}>
              <p role="status" className="text-sm text-text">
                That&apos;s 12 lines, the most in one practice. Ask for a debrief, or practise
                again.
              </p>
            </AmrBeside>
          ) : (
            <div className="space-y-2">
              <label htmlFor={lineId} className="text-sm font-medium text-text">
                Your line
              </label>
              <Textarea
                id={lineId}
                ref={lineRef}
                rows={2}
                value={line}
                maxLength={PRACTICE_TALK_MAX.turn}
                onChange={(e) => {
                  setLine(e.target.value);
                  setHints(null);
                }}
                placeholder="e.g. Can we look at this sprint's requests?"
              />
              <div ref={buttonsRef} className="flex flex-wrap items-start gap-2">
                {sends ? (
                  <AiButton
                    task={practiceReplyTask}
                    label="Say it"
                    fallbackLabel="Say it"
                    disabledReason={sayBlocker}
                    input={replyInput}
                    onResult={(data, meta) => takeReply(data, meta.source)}
                  />
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="toolkit"
                    onClick={sayWithoutAi}
                    aria-disabled={sayBlocker ? true : undefined}
                    className={cn(sayBlocker && "opacity-60")}
                  >
                    Say it
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() =>
                    line.trim() ? setHints(lineHints(line)) : setNote("Write your line first.")
                  }
                >
                  <Lightbulb className="h-4 w-4" aria-hidden="true" />
                  Hint
                </Button>
              </div>
              {hints && (
                <div
                  role="status"
                  className="space-y-1 rounded-lg border border-border bg-surface/40 p-3 text-sm"
                >
                  {hints.helps.length === 0 && hints.watch.length === 0 ? (
                    <p className="text-text">Nothing to flag. Say it when you&apos;re ready.</p>
                  ) : (
                    <>
                      {hints.helps.length > 0 && (
                        <ul
                          aria-label="What helps"
                          className="list-disc space-y-0.5 pl-5 text-text"
                        >
                          {hints.helps.map((h) => (
                            <li key={h}>{h}</li>
                          ))}
                        </ul>
                      )}
                      {hints.watch.length > 0 && (
                        <ul
                          aria-label="To watch"
                          className="list-disc space-y-0.5 pl-5 text-warning"
                        >
                          {hints.watch.map((h) => (
                            <li key={h}>{h}</li>
                          ))}
                        </ul>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {(guideOnly === null || guideOnly === "chosen") && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-pressed={guideOnly === "chosen"}
              onClick={toggleGuide}
              className={cn(guideOnly === "chosen" && "bg-accent/10 text-text")}
            >
              Use the guide&apos;s replies
            </Button>
          )}

          <div
            ref={debriefRef}
            className="flex flex-wrap items-start gap-2 border-t border-border pt-3"
          >
            {sends ? (
              <AiButton
                task={practiceDebriefTask}
                label="Ask Amr to debrief"
                fallbackLabel="Debrief without AI"
                variant="outline"
                disabledReason={debriefBlocker}
                input={debriefInput}
                onResult={(data, meta) => takeDebrief(data, meta.source)}
              />
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => (debriefBlocker ? setNote(debriefBlocker) : debriefWithoutAi())}
                aria-disabled={debriefBlocker ? true : undefined}
                className={cn(debriefBlocker && "opacity-60")}
              >
                Debrief without AI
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
                Practise again
              </Button>
            )}
          </div>
          {asking && turns.length > 0 && (
            <EndTalkAsk
              onEnd={endIt}
              onKeep={() => {
                setAsking(false);
                focusNext.current = "line";
              }}
            />
          )}
        </>
      )}

      {note && (
        <p role="status" className="text-sm text-sub">
          {note}
        </p>
      )}

      {offer && offer.source === "fallback" && (
        <p className="text-sm text-sub">
          Debrief without AI reads English lines only. Add your own notes below.
        </p>
      )}
      {offer && offer.items.length > 0 && (
        <AiSuggestions<OfferedTakeaway>
          items={offer.items}
          source={offer.source}
          title="Debrief"
          itemKey={(t) => `${t.kind}\u0000${t.text}`}
          render={(t) => ({ title: t.text, detail: TAKEAWAY_LABELS[t.kind] })}
          onAccept={(t) => onKeep([t], offer.source).length === 0}
          onAcceptAll={(items) => onKeep(items, offer.source)}
          onDismiss={() => setOffer(null)}
          returnFocus={() => firstButton(buttonsRef.current)}
        />
      )}

      <AiNotices ai={say} line={PRACTICE_AI_LINE} sending={sends} />
    </div>
  );
}
