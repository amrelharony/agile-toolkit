"use client";

import { Fragment, useRef, useState } from "react";
import { CircleDot, ListChecks, Minus, Play, Plus, SkipForward } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { TrailStop, type StepState } from "@/components/ink/ink-circle";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  BALL_REMOTE,
  BALL_RULES,
  BALL_STEPS,
  estimateError,
  type BallRoundValues,
} from "@/lib/flow-games/ball-point";
import { runChartData, runTakeaway } from "@/lib/flow-games/model";
import { FLOW_GAMES_LIMITS, type BallLive, type RunOf } from "@/lib/flow-games/state";
import { currentStep, nextStep, startSteps, type StepRun } from "@/lib/timer/step-timer";
import { cn } from "@/lib/utils";
import { focusSoon } from "@/lib/utils/focus-soon";
import { unreadableInputs } from "@/lib/utils/form";
import { BallBasket } from "./basket";
import { FlowClock } from "./flow-clock";
import { STEP_ART } from "./pictures";
import { RunChartView } from "./run-chart";
import { FLOW_GAMES_HREF, holderLine, type DockClaim } from "./timer";

export interface BallActions {
  /** Put a step on the dock (or say who holds it). */
  claimStep: (run: StepRun) => DockClaim;
  /** A round's Plan step began. */
  started: (n: number) => void;
  /** Save a round's numbers so far; `played` once its count is in. Returns the reason when it can't be. */
  record: (n: number, values: BallRoundValues, played: boolean) => string | null;
  /**
   * Mark the round on the step timer and its step in the store (null: it
   * ended), so the page picks it up again after it unmounts. The reason
   * when it can't be saved.
   */
  mark: (live: BallLive | null) => string | null;
  /** The round ended: the dock is this page's to stop. */
  stopClock: () => void;
}

/**
 * The Improve step's field. It is a round note, as the debrief's AI line
 * calls the free text it sends (FLOW_GAMES_AI_LINE), so whoever types
 * names here knows the line covers it.
 */
export const BALL_NOTE_LABEL = "Round note: what will you change next round?";

interface Live {
  n: number;
  steps: StepRun;
  estimate: string;
  change: string;
}

/**
 * The round the store marks as on the step timer, picked up at its step
 * with the numbers saved so far (a close, another game or tool, a reload).
 */
function resumed(run: RunOf<"ball-point">, readOnly: boolean): Live | null {
  const mark = run.play.live;
  if (readOnly || !mark) return null;
  const round = run.play.rounds.find((r) => r.n === mark.n);
  const steps = startSteps(FLOW_GAMES_HREF, `Ball pass round ${mark.n}`, BALL_STEPS);
  return {
    n: mark.n,
    steps: { ...steps, index: Math.min(mark.step, steps.steps.length - 1) },
    estimate: round?.estimate === undefined ? "" : String(round.estimate),
    change: round?.change ?? "",
  };
}

/**
 * A round's three steps on one trail: walked, being walked, still ahead. Hidden from
 * assistive tech, as the sentence under it says which step it is.
 */
function StepTrail({ index }: { index: number }) {
  const at = (i: number): StepState => (i < index ? "done" : i === index ? "now" : "next");
  return (
    <div className="flex max-w-md" aria-hidden="true">
      {BALL_STEPS.map((step, i) => (
        <span key={step.id} className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <TrailStop
            index={i}
            count={BALL_STEPS.length}
            state={at(i)}
            nextState={at(i + 1)}
            markClassName="h-14 w-14"
          >
            <InkArt
              drawing={STEP_ART[i][i === index ? "now" : "next"]}
              still
              prints
              className="h-8 w-8"
            />
          </TrailStop>
          <span className={cn("text-xs", i === index ? "font-semibold text-text" : "text-sub")}>
            {step.label}
          </span>
        </span>
      ))}
    </div>
  );
}

/**
 * Ball pass: the rules (and the remote way), then each round on the step
 * timer: Plan takes the estimate, Play counts the balls with a big "+1
 * ball" and the drops (each press saved at once), Improve takes what the
 * team will change. Next step saves the step's numbers and moves the dock
 * on. The store marks the round and its step, so leaving the page and
 * coming back carries on where it was. The rounds so far and a chart of
 * the estimate against the count follow.
 */
export function BallView({
  run,
  readOnly,
  actions,
}: {
  run: RunOf<"ball-point">;
  readOnly: boolean;
  actions: BallActions;
}) {
  const rounds = run.play.rounds;
  const chart = runChartData(run);
  const [live, setLive] = useState<Live | null>(() => resumed(run, readOnly));
  const [holder, setHolder] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const estimateRef = useRef<HTMLInputElement>(null);
  const nextN = rounds.length + 1;
  // The counts as saved, so a second tab on this round counts on from them.
  const counted = rounds.find((r) => r.n === live?.n);
  const passed = counted?.actual ?? 0;
  const dropped = counted?.dropped ?? 0;
  const full = rounds.length >= FLOW_GAMES_LIMITS.ballRounds;

  const start = () => {
    const steps = startSteps(FLOW_GAMES_HREF, `Ball pass round ${nextN}`, BALL_STEPS);
    const claim = actions.claimStep(steps);
    if (!claim.ok) {
      setHolder(holderLine(claim.holder));
      return;
    }
    const why = actions.mark({ n: nextN, step: 0 });
    if (why) {
      actions.stopClock();
      setProblem(why);
      return;
    }
    setHolder(null);
    setProblem(null);
    actions.started(nextN);
    setLive({ n: nextN, steps, estimate: "", change: "" });
    focusSoon(() => estimateRef.current);
  };

  /** A Play count changed: saved at once, so leaving the page never loses it. */
  const count = (patch: { actual?: number; dropped?: number }) => {
    if (!live) return;
    setProblem(actions.record(live.n, { actual: passed, dropped, ...patch }, false));
  };

  /** Save this step's numbers, then move the dock on (or end the round after Improve). */
  const next = () => {
    if (!live) return;
    const step = currentStep(live.steps)?.id;
    let values: BallRoundValues = {};
    if (step === "plan") {
      const e = live.estimate.trim();
      const n = Number(e);
      // Half a number ("1e") reads as blank: never taken for no estimate.
      const unread = unreadableInputs(estimateRef.current?.parentElement).length > 0;
      if (unread || (e !== "" && (!Number.isInteger(n) || n < 0 || n > FLOW_GAMES_LIMITS.count))) {
        setProblem(`The estimate is a whole number from 0 to ${FLOW_GAMES_LIMITS.count}.`);
        estimateRef.current?.focus();
        return;
      }
      values = e === "" ? {} : { estimate: n };
    } else if (step === "play") {
      values = { actual: passed, dropped };
    } else if (step === "improve") {
      const change = live.change.replace(/\s+/g, " ").trim();
      values = change ? { change } : {};
    }
    if (Object.keys(values).length > 0) {
      const why = actions.record(live.n, values, step === "play");
      if (why) {
        setProblem(why);
        return;
      }
    }
    const moved = nextStep(live.steps);
    if (moved.finished) {
      setProblem(actions.mark(null));
      actions.stopClock();
      setLive(null);
      // The last round has no Start after it: the game's heading.
      focusSoon(
        () => startRef.current ?? document.querySelector<HTMLElement>("[data-run-heading]")
      );
      return;
    }
    const claim = actions.claimStep(moved);
    setHolder(claim.ok ? null : holderLine(claim.holder));
    setProblem(actions.mark({ n: live.n, step: moved.index }));
    setLive({ ...live, steps: moved });
  };

  const step = live ? currentStep(live.steps) : undefined;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <ul className="list-disc space-y-1 pl-5 text-sm text-text">
          {BALL_RULES.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
        <p className="text-sm text-sub">{BALL_REMOTE}</p>
      </div>

      {!readOnly && (
        <SectionCard
          title={live ? `Round ${live.n}` : full ? "Rounds" : `Round ${nextN}`}
          icon={CircleDot}
          contentClassName="space-y-3"
        >
          {!live && full && (
            <p className="text-sm text-sub">
              This game has its {FLOW_GAMES_LIMITS.ballRounds} rounds. Finish it to debrief.
            </p>
          )}
          {!live && !full && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-0 flex-1 basis-56 text-sm text-sub">
                Each round has three steps on the timer: Plan (2 minutes), Play (2 minutes) and
                Improve (1 minute).
              </p>
              <Button ref={startRef} type="button" onClick={start}>
                <Play aria-hidden="true" />
                Start round
              </Button>
            </div>
          )}
          {live && step && (
            <>
              <StepTrail index={live.steps.index} />
              <p className="text-sm font-medium text-text">
                Step {live.steps.index + 1} of {live.steps.steps.length}: {step.label}
              </p>
              <FlowClock />
              {step.id === "plan" && (
                <Field label="How many balls will you pass?" hint="The team's estimate.">
                  {(props) => (
                    <Input
                      {...props}
                      ref={estimateRef}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={FLOW_GAMES_LIMITS.count}
                      className="max-w-40"
                      value={live.estimate}
                      onChange={(e) => setLive({ ...live, estimate: e.target.value })}
                    />
                  )}
                </Field>
              )}
              {step.id === "play" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                    <Button
                      type="button"
                      className="min-h-16 min-w-40 text-lg"
                      aria-label={`+1 ball (${passed} passed)`}
                      onClick={() =>
                        count({ actual: Math.min(FLOW_GAMES_LIMITS.count, passed + 1) })
                      }
                    >
                      <Plus aria-hidden="true" />
                      +1 ball
                    </Button>
                    <p className="min-w-36 font-data text-3xl text-text">
                      {passed} <span className="text-base text-sub">passed</span>
                    </p>
                    <BallBasket passed={passed} dropped={dropped} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={`Take one off (${passed} passed)`}
                      // Greyed at 0 but still focusable, so the press that got there keeps its place.
                      aria-disabled={passed === 0 || undefined}
                      className={cn(passed === 0 && "opacity-50")}
                      onClick={() => {
                        if (passed > 0) count({ actual: passed - 1 });
                      }}
                    >
                      <Minus aria-hidden="true" />
                      Take one off
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={`Dropped (${dropped} so far)`}
                      onClick={() =>
                        count({ dropped: Math.min(FLOW_GAMES_LIMITS.count, dropped + 1) })
                      }
                    >
                      <Plus aria-hidden="true" />
                      Dropped
                    </Button>
                    <span className="text-sm text-sub">{dropped} dropped</span>
                  </div>
                </div>
              )}
              {step.id === "improve" && (
                <Field label={BALL_NOTE_LABEL}>
                  {(props) => (
                    <Input
                      {...props}
                      autoComplete="off"
                      maxLength={FLOW_GAMES_LIMITS.note}
                      placeholder="e.g. Stand in a circle"
                      value={live.change}
                      onChange={(e) => setLive({ ...live, change: e.target.value })}
                    />
                  )}
                </Field>
              )}
              <Button type="button" variant="outline" onClick={next}>
                <SkipForward aria-hidden="true" />
                {step.id === "improve" ? "Finish round" : "Next step"}
              </Button>
            </>
          )}
          {holder && (
            <p role="status" className="text-sm text-warning">
              {holder}
            </p>
          )}
          {problem && <p className="text-sm text-danger">{problem}</p>}
        </SectionCard>
      )}

      {rounds.length > 0 ? (
        <SectionCard title="Rounds played" icon={ListChecks} contentClassName="space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="pb-2 text-left text-xs text-sub">Balls, by round</caption>
              <thead>
                <tr className="text-xs text-sub">
                  <th scope="col" className="px-2 py-1 text-left font-medium">
                    Round
                  </th>
                  <th scope="col" className="px-2 py-1 text-right font-medium">
                    Estimate
                  </th>
                  <th scope="col" className="px-2 py-1 text-right font-medium">
                    Passed
                  </th>
                  <th scope="col" className="px-2 py-1 text-right font-medium">
                    Off by
                  </th>
                  <th scope="col" className="px-2 py-1 text-right font-medium">
                    Dropped
                  </th>
                  {/* A phone shows each round's note on its own line instead. */}
                  <th scope="col" className="hidden px-2 py-1 text-left font-medium md:table-cell">
                    Round note
                  </th>
                </tr>
              </thead>
              <tbody>
                {rounds.map((r) => {
                  const off = estimateError(r);
                  return (
                    <Fragment key={r.n}>
                      <tr className="border-t border-border align-top">
                        <th scope="row" className="px-2 py-1 text-left font-normal text-text">
                          {r.n}
                        </th>
                        <td className="px-2 py-1 text-right font-data">{r.estimate ?? "–"}</td>
                        <td className="px-2 py-1 text-right font-data">{r.actual ?? "–"}</td>
                        <td className="px-2 py-1 text-right font-data">
                          {off === null ? "–" : off > 0 ? `+${off}` : off}
                        </td>
                        <td className="px-2 py-1 text-right font-data">{r.dropped ?? "–"}</td>
                        <td className="hidden min-w-40 px-2 py-1 text-text md:table-cell">
                          {r.change ?? "–"}
                        </td>
                      </tr>
                      {r.change && (
                        <tr className="md:hidden">
                          <td
                            colSpan={5}
                            className="px-2 pb-2 text-xs text-sub [overflow-wrap:anywhere]"
                          >
                            Round note: <span className="text-text">{r.change}</span>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          {chart && (
            <RunChartView chart={chart} summary={runTakeaway(run) || "One round so far."} />
          )}
        </SectionCard>
      ) : (
        readOnly && <p className="text-sm text-sub">No rounds were played in this game.</p>
      )}
    </div>
  );
}
