"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Eye, Shuffle, Square } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { InkArt } from "@/components/ink/ink-art";
import { MiniDial } from "@/components/ink/mini-dial";
import { CardBack } from "@/components/ink/play-card";
import { DockOvertime } from "@/components/timer/dock-overtime";
import { DockPauseButton } from "@/components/timer/dock-pause-button";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { useVisibilityTick } from "@/lib/hooks/use-visibility-tick";
import { bankForTemplate } from "@/lib/hiring/bank";
import { HIRING_KIND_LABEL, HIRING_TEMPLATE_LABEL, plural } from "@/lib/hiring/model";
import { HIRING_FILLED_TEMPLATES } from "@/lib/hiring/templates";
import { HIRING_PRACTICE_LINE } from "@/lib/site/hiring-disclosure";
import type { HiringPlan, HiringQuestionKind } from "@/lib/stores/workspace-types";
import {
  claimDock,
  countdown,
  dockOwnedBy,
  formatClock,
  timerRemaining,
  useDockTimer,
} from "@/lib/timer/dock-timer";
import { createBag, drawFromBag, type Bag } from "@/lib/utils/random";
import { focusSoon } from "@/lib/utils/focus-soon";
import { cn } from "@/lib/utils";
import { SELECT_CLASS } from "./fields";
import { KIND_ART } from "./hiring-art";

/** The page that owns Practice's timer on the dock. */
const HREF = "/hiring-kit";
/** The timer chips, in minutes. */
export const PRACTICE_MINUTES = [2, 3, 5] as const;
const PLAN_SOURCE = "plan";

interface PracticeItem {
  key: string;
  text: string;
  kind: HiringQuestionKind;
  lookFor: readonly string[];
  followUps: readonly string[];
}

/**
 * Practice: answer one question at a time, with a timer. Questions come
 * from a template's bank or from the plan shown; Next question draws each
 * once a round (a bag), the timer chips put 2, 3 or 5 minutes on the app's
 * docked timer (never replacing another page's), and "Show what a strong
 * answer covers" lists what to listen for, with ticks. Nothing here is
 * saved or logged: no store write, no history.
 */
export function PracticeTab({ plan }: { plan: HiringPlan | null }) {
  const announce = useAnnounce();
  const planHas = Boolean(plan && plan.questions.length > 0);
  const defaultSource = planHas
    ? PLAN_SOURCE
    : plan && plan.template !== "other"
      ? plan.template
      : "scrum-master";
  const [source, setSource] = useState<string>(defaultSource);
  const effective = source === PLAN_SOURCE && !planHas ? defaultSource : source;

  const deck = useMemo((): PracticeItem[] => {
    if (effective === PLAN_SOURCE && plan) {
      return plan.questions.map((q) => ({
        key: q.id,
        text: q.text,
        kind: q.kind,
        lookFor: q.lookFor,
        followUps: q.followUps ?? [],
      }));
    }
    return bankForTemplate(effective).map((q) => ({
      key: q.id,
      text: q.text,
      kind: q.kind,
      lookFor: q.lookFor,
      followUps: q.followUps ?? [],
    }));
  }, [effective, plan]);
  const deckKey = deck.map((d) => `${d.key}:${d.text}`).join("|");

  const [bag, setBag] = useState<Bag<PracticeItem> | null>(null);
  const [current, setCurrent] = useState<PracticeItem | null>(null);
  const [reveal, setReveal] = useState(false);
  const [ticks, setTicks] = useState<ReadonlySet<number>>(new Set());
  const questionRef = useRef<HTMLParagraphElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);

  // A new deck (another source, or the plan's questions changed) starts afresh.
  useEffect(() => {
    setBag(null);
    setCurrent(null);
    setReveal(false);
    setTicks(new Set());
  }, [deckKey]);

  const next = () => {
    const drawn = drawFromBag(bag ?? createBag(deck));
    setBag(drawn.bag);
    setCurrent(drawn.item ?? null);
    setReveal(false);
    setTicks(new Set());
    focusSoon(() => questionRef.current);
  };

  const done = bag ? deck.length - bag.remaining.length : 0;
  const options = [
    ...(planHas ? [{ value: PLAN_SOURCE, label: "This plan's questions" }] : []),
    ...HIRING_FILLED_TEMPLATES.map((t) => ({ value: t, label: HIRING_TEMPLATE_LABEL[t] })),
  ];

  return (
    <section aria-labelledby="hiring-practice" className="space-y-4">
      <h2 id="hiring-practice" className="font-display text-lg text-text">
        Practice
      </h2>
      <p className="text-sm text-sub">{HIRING_PRACTICE_LINE}</p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Questions from" className="min-w-0 flex-1 basis-56 sm:max-w-xs">
          {(props) => (
            <select
              {...props}
              className={SELECT_CLASS}
              value={effective}
              onChange={(e) => setSource(e.target.value)}
            >
              {options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Button type="button" onClick={next} disabled={deck.length === 0}>
          <Shuffle aria-hidden="true" />
          Next question
        </Button>
      </div>

      {current ? (
        <DeckCard left={bag?.remaining.length ?? 0}>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-xs text-sub">
                Question {done} of {deck.length}
                {bag && bag.round > 1 ? ` · round ${bag.round}` : ""} ·{" "}
                {HIRING_KIND_LABEL[current.kind]}
              </p>
              <p
                ref={questionRef}
                tabIndex={-1}
                className="font-display text-lg text-text outline-none"
              >
                {current.text}
              </p>
            </div>
            <InkArt drawing={KIND_ART[current.kind]} still rich className="h-14 w-14 shrink-0" />
          </div>
          <PracticeTimer onStart={(m) => announce(`Timer started: ${m} minutes.`)} />
          {reveal ? (
            <div ref={answerRef} className="space-y-2">
              <fieldset className="min-w-0 space-y-1">
                <legend className="text-sm font-medium text-text">
                  What a strong answer covers
                </legend>
                {current.lookFor.map((l, i) => (
                  <label
                    key={i}
                    className="flex min-w-0 cursor-pointer items-start gap-2 text-sm pointer-coarse:min-h-11"
                  >
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 shrink-0 accent-accent"
                      checked={ticks.has(i)}
                      onChange={() =>
                        setTicks((s) => {
                          const t = new Set(s);
                          if (t.has(i)) t.delete(i);
                          else t.add(i);
                          return t;
                        })
                      }
                    />
                    <span className="min-w-0 text-text">{l}</span>
                  </label>
                ))}
              </fieldset>
              {current.followUps.length > 0 && (
                <div className="text-sm">
                  <p className="font-medium text-text">Follow-ups to expect</p>
                  <ul className="ink-points space-y-0.5 text-sub">
                    {current.followUps.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setReveal(true);
                focusSoon(() => answerRef.current?.querySelector("input"));
              }}
            >
              <Eye aria-hidden="true" />
              Show what a strong answer covers
            </Button>
          )}
        </DeckCard>
      ) : (
        <div className="flex items-center gap-4">
          {deck.length > 0 && <FaceDownDeck />}
          <p className="min-w-0 text-sm text-sub">
            {deck.length === 0
              ? "There are no questions to practise here yet."
              : `${plural(deck.length, "question")}, each drawn once a round. Press Next question to start.`}
          </p>
        </div>
      )}
    </section>
  );
}

/** Card edges that still read as edges; the count is written on the card. */
const EDGES_MAX = 3;

/** The question drawn, on top of the ones still to come this round. */
function DeckCard({ left, children }: { left: number; children: ReactNode }) {
  const edges = Math.min(EDGES_MAX, left);
  return (
    // The room for all three edges stays while the deck runs down, so nothing under it moves.
    <div className="relative isolate pb-[18px]">
      {Array.from({ length: edges }, (_, i) => (
        <span
          key={i}
          className="pointer-events-none absolute h-10 rounded-b-lg border border-text bg-surface"
          style={{
            left: 7 * (i + 1),
            right: 7 * (i + 1),
            bottom: 18 - 6 * (i + 1),
            zIndex: -1 - i,
          }}
          aria-hidden="true"
          data-deck-edge=""
        />
      ))}
      <div className="ink-box space-y-3 p-4">{children}</div>
    </div>
  );
}

/** The questions before the first is drawn: their backs up. */
function FaceDownDeck() {
  return (
    <span className="ink-slot relative h-20 w-[4.25rem] shrink-0" aria-hidden="true">
      {[8, 4, 0].map((x) => (
        <span
          key={x}
          className="absolute top-0 h-20 w-[3.55rem] overflow-hidden rounded-md border-2 border-text bg-card"
          style={{ left: x }}
        >
          {x === 0 && <CardBack />}
        </span>
      ))}
    </span>
  );
}

/** The timer chips, or the running clock with Pause and Stop, on the app's docked timer. */
function PracticeTimer({ onStart }: { onStart: (minutes: number) => void }) {
  const dock = useDockTimer((s) => s.timer);
  const mine = dockOwnedBy(HREF, dock);
  const [now, setNow] = useState(() => Date.now());
  const [blocked, setBlocked] = useState<string | null>(null);
  // The chips and the running clock take each other's place: focus goes with them.
  const boxRef = useRef<HTMLDivElement>(null);
  const focusTimer = () => focusSoon(() => boxRef.current?.querySelector("button"));
  const running = Boolean(mine && mine.endsAt !== null);
  useVisibilityTick(running, 1000, () => setNow(Date.now()));
  // A resume shows at once, not on the next tick.
  useEffect(() => setNow(Date.now()), [dock]);

  const start = (minutes: number) => {
    const t = countdown("Hiring Kit practice", HREF, minutes * 60);
    const claim = claimDock({ ...t, endsAt: Date.now() + t.totalSeconds * 1000 });
    if (!claim.ok) {
      setBlocked(
        `The “${claim.holder.label}” timer is running. Stop it first to time this answer.`
      );
      return;
    }
    setBlocked(null);
    setNow(Date.now());
    onStart(minutes);
    focusTimer();
  };

  if (mine) {
    const remaining = timerRemaining(mine, now);
    const over = remaining === 0;
    return (
      <div
        ref={boxRef}
        role="group"
        aria-label="Answer timer"
        className={cn(
          "flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2",
          over ? "border-warning/50 bg-warning/10" : "border-border bg-surface"
        )}
      >
        <MiniDial left={remaining / mine.totalSeconds} over={over} />
        {/* No live region: the dock says "time's up" once and rings the shared alarm. */}
        <span
          role="timer"
          className={cn("font-mono text-lg tabular-nums", over ? "text-warning" : "text-text")}
        >
          {over ? "Time's up" : formatClock(remaining)}
          {over && <DockOvertime timer={mine} className="ml-2 text-sm font-semibold" />}
        </span>
        {!over && !running && <span className="text-sm text-sub">Paused</span>}
        <span className="ml-auto flex items-center gap-2">
          {!over && <DockPauseButton timer={mine} />}
          <IconButton
            label="Stop the timer"
            icon={<Square aria-hidden="true" />}
            onClick={() => {
              useDockTimer.getState().stop();
              focusTimer();
            }}
          />
        </span>
      </div>
    );
  }

  return (
    <div ref={boxRef} className="space-y-1.5">
      <div role="group" aria-label="Time your answer" className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-sub">Time your answer:</span>
        {PRACTICE_MINUTES.map((m) => (
          <Button
            key={m}
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Time your answer: ${m} minutes`}
            onClick={() => start(m)}
          >
            <MiniDial left={m / Math.max(...PRACTICE_MINUTES)} className="!h-5 !w-5" />
            {m} min
          </Button>
        ))}
      </div>
      {blocked && (
        <p role="status" className="text-xs text-warning">
          {blocked}
        </p>
      )}
    </div>
  );
}
