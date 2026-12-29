"use client";

/**
 * Count hands, or collect paper answers, and enter the totals: the vote
 * round for when live rooms are off (flag off, no Supabase, no WebCrypto,
 * a squad guest, questions the protocol can't carry) or not wanted. With
 * `paperOnly` it asks for paper slips only, never a show of hands.
 *
 * Same aggregate code, same minN rule (never under the tool's floor) and
 * the same `onSave` as a live round, with `source: "facilitator"`. Only
 * counts are entered, never who gave which answer. A blank box counts as
 * nobody; text a number box can't read is refused, not read as blank. Once
 * a round is saved its boxes lock until "Enter another round" (or Undo),
 * so an edit can't quietly become a second saved round.
 */

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Calculator, Check, RotateCcw } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { focusSoon } from "@/lib/utils/focus-soon";
import { focusFirstInvalid } from "@/lib/utils/form";
import { cn } from "@/lib/utils";
import {
  effectiveMinN,
  emptyTally,
  foldCounts,
  revealTally,
  toRoundResult,
  type VoteRoundResult,
} from "@/lib/realtime/vote-room/aggregate";
import {
  VOTE_LIMITS,
  type Questionnaire,
  type VoteRoomTool,
} from "@/lib/realtime/vote-room/protocol";
import { announceToolMoment } from "@/lib/agent/mascot/tool-moments";
import { scaleArt } from "./answer-art";
import { useSaveRound, type SaveVoteRound } from "./save-round";
import { VoteResults } from "./vote-results";

export interface FacilitatorTallyProps {
  tool: VoteRoomTool;
  questionnaire: Questionnaire;
  /** Never below the tool's floor (`voteMinNFloor`), which is also the default. */
  minN?: number;
  /**
   * Totals only, once per round. Return an undo to get Undo in the kit's
   * toast, or false when nothing was stored (the boxes stay open).
   */
  onSave: SaveVoteRound;
  /** Shown under the results, before Save round. */
  renderResults?: (result: VoteRoundResult) => ReactNode;
  /**
   * Counted from paper slips only, never a show of hands: nobody's answer
   * may be seen even in the room (Quick Vote's safety check).
   */
  paperOnly?: boolean;
  /**
   * The line above the form already says how to collect the answers (live
   * rounds are off, say): the form starts at the blank-box rule, so the
   * same instruction isn't read twice in a row.
   */
  ledIn?: boolean;
}

type Cells = Record<string, string[]>;

function blankCells(q: Questionnaire): Cells {
  return Object.fromEntries(q.questions.map((x) => [x.id, q.scale.points.map(() => "")]));
}

const COUNT_ERROR = "Enter a whole number, 0 or more.";
const OVER_CAP_ERROR = `At most ${VOTE_LIMITS.maxTallyBallots}.`;
const WHOLE_RE = /^\d+$/;

export function FacilitatorTally({
  tool,
  questionnaire,
  minN,
  onSave,
  renderResults,
  paperOnly = false,
  ledIn = false,
}: FacilitatorTallyProps) {
  const need = effectiveMinN(minN, tool);
  const [cells, setCells] = useState<Cells>(() => blankCells(questionnaire));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<VoteRoundResult | null>(null);
  const [focusPending, setFocusPending] = useState(false);
  const { save, isSaved } = useSaveRound(onSave);
  const formRef = useRef<HTMLFormElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const saved = isSaved(result?.roundId);
  const art = scaleArt(questionnaire.id, questionnaire.scale);

  const signature = questionnaire.id + questionnaire.questions.map((x) => x.id).join("|");
  useEffect(() => {
    setCells(blankCells(questionnaire));
    setErrors({});
    setFormError(null);
    setResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  // A custom scale changed under the form has other boxes: each answer that
  // is still there keeps its counts, and so does one that was reworded.
  const answers = questionnaire.scale.points.map((p) => p.label);
  const answersWas = useRef(answers);
  const answersKey = answers.join("|");
  useEffect(() => {
    const was = answersWas.current;
    answersWas.current = answers;
    if (was.join("|") === answersKey) return;
    const gone = was.filter((a) => !answers.includes(a));
    const reworded = was.length === answers.length && gone.length === 1;
    const from = answers.map((a) => was.indexOf(reworded && !was.includes(a) ? gone[0] : a));
    setCells((c) =>
      saved
        ? blankCells(questionnaire)
        : Object.fromEntries(
            Object.entries(c).map(([id, row]) => [id, from.map((i) => row[i] ?? "")])
          )
    );
    setErrors({});
    setFormError(null);
    setResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answersKey]);

  // A question reworded after its totals were shown: they'd be saved under
  // the old words. The counts stay, and Show totals gives them again.
  const words = [questionnaire.title, ...questionnaire.questions.map((x) => x.text)].join("|");
  useEffect(() => {
    setResult((r) => (isSaved(r?.roundId) ? r : null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words]);

  useEffect(() => {
    if (!focusPending) return;
    setFocusPending(false);
    focusFirstInvalid(formRef.current);
  }, [focusPending]);

  const cellKey = (qid: string, i: number) => `${qid}:${i}`;

  const setCell = (qid: string, i: number, value: string) => {
    if (saved) return;
    setCells((c) => ({ ...c, [qid]: c[qid].map((v, j) => (j === i ? value : v)) }));
    setErrors((e) => {
      if (!e[cellKey(qid, i)]) return e;
      const next = { ...e };
      delete next[cellKey(qid, i)];
      return next;
    });
    // Changed counts: the totals shown are stale.
    setResult(null);
    setFormError(null);
  };

  const showTotals = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saved) return;
    // A number box reports text it can't read ("5a", "1e") as "": ask the
    // box itself, so that isn't counted as nobody.
    const unreadable = new Set<string>();
    formRef.current?.querySelectorAll<HTMLInputElement>("input[data-tally-cell]").forEach((el) => {
      if (el.validity?.badInput === true && el.dataset.tallyCell) {
        unreadable.add(el.dataset.tallyCell);
      }
    });
    const nextErrors: Record<string, string> = {};
    const counts: number[][] = [];
    for (const q of questionnaire.questions) {
      const row: number[] = [];
      (cells[q.id] ?? []).forEach((raw, i) => {
        const key = cellKey(q.id, i);
        const trimmed = raw.trim();
        if (unreadable.has(key) || (trimmed !== "" && !WHOLE_RE.test(trimmed))) {
          nextErrors[key] = COUNT_ERROR;
          row.push(0);
          return;
        }
        const n = trimmed === "" ? 0 : Number(trimmed);
        if (n > VOTE_LIMITS.maxTallyBallots) nextErrors[key] = OVER_CAP_ERROR;
        row.push(n);
      });
      counts.push(row);
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFormError(null);
      setFocusPending(true);
      return;
    }
    // People who answered: the question with the most answers.
    const ballots = Math.max(0, ...counts.map((row) => row.reduce((a, b) => a + b, 0)));
    const tally = foldCounts(emptyTally("facilitator", questionnaire), counts, ballots);
    if (!tally) {
      setFormError(`Enter at most ${VOTE_LIMITS.maxTallyBallots} people.`);
      return;
    }
    if (tally.ballots < need) {
      setFormError(
        `Results show from ${need} answers, so small groups' answers stay hidden. You've entered ${tally.ballots}.`
      );
      return;
    }
    setFormError(null);
    setResult(
      toRoundResult(questionnaire, revealTally(tally, need), {
        tool,
        roundId: `tally-${Date.now().toString(36)}`,
        closedAt: new Date().toISOString(),
        minN: need,
        ballots: tally.ballots,
        source: "facilitator",
      })
    );
    announceToolMoment(tool, "round_revealed");
  };

  const startOver = () => {
    setCells(blankCells(questionnaire));
    setErrors({});
    setFormError(null);
    setResult(null);
    focusSoon(() => formRef.current?.querySelector("input"));
  };

  return (
    <div className="space-y-4">
      <form ref={formRef} onSubmit={showTotals} noValidate className="space-y-4">
        <p className="text-sm text-sub">
          {ledIn
            ? "Enter how many people chose each answer."
            : paperOnly
              ? "Collect paper slips, so nobody's answer is seen, count them, then enter how many people chose each answer."
              : "Count hands or collect paper answers, then enter how many people chose each answer."}{" "}
          A blank box counts as nobody. Results show from {need} answers.
        </p>
        <ol className="space-y-3">
          {questionnaire.questions.map((q, qi) => (
            <li key={q.id}>
              <fieldset
                className="min-w-0 rounded-lg border border-border bg-card p-3 @container"
                disabled={saved}
              >
                {/* Floated, so a statement that wraps sits inside the box
                    instead of breaking its top border. */}
                <legend className="float-left mb-2 w-full text-sm font-medium text-text">
                  {qi + 1}. {q.text}
                  {q.optional === true && <span className="ml-1 text-xs text-sub">(optional)</span>}
                </legend>
                <div
                  className={cn(
                    "clear-both grid grid-cols-2 gap-2 @md:grid-cols-3",
                    // Six boxes in two rows of three, not five and a straggler.
                    questionnaire.scale.points.length !== 6 && "@2xl:grid-cols-5"
                  )}
                >
                  {questionnaire.scale.points.map((p, i) => (
                    // Each box sits at the bottom of its cell, so a label
                    // that wraps never lifts its box above the one beside it.
                    <Field
                      key={p.value}
                      label={p.label}
                      error={errors[cellKey(q.id, i)]}
                      className="justify-end"
                    >
                      {(props) => (
                        <div className="flex items-center gap-2">
                          {art && <InkArt drawing={art[i]} still className="h-9 w-9 shrink-0" />}
                          <Input
                            {...props}
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={VOTE_LIMITS.maxTallyBallots}
                            step={1}
                            className="min-w-0 flex-1"
                            data-tally-cell={cellKey(q.id, i)}
                            value={cells[q.id]?.[i] ?? ""}
                            onChange={(e) => setCell(q.id, i, e.target.value)}
                          />
                        </div>
                      )}
                    </Field>
                  ))}
                </div>
              </fieldset>
            </li>
          ))}
        </ol>
        {formError && (
          <p className="text-sm text-danger" role="alert">
            {formError}
          </p>
        )}
        {saved ? (
          <p className="text-sm text-sub">
            This round is saved. Enter another round to type new counts.
          </p>
        ) : (
          <Button type="submit" variant="toolkit" className="gap-1.5">
            <Calculator className="h-4 w-4" aria-hidden="true" />
            Show totals
          </Button>
        )}
      </form>

      {result && (
        <div className="space-y-3">
          <VoteResults
            questionnaire={questionnaire}
            revealed={result.questions.map((x) => ({
              responses: x.responses,
              distribution: x.distribution,
            }))}
            minN={result.minN}
            ballots={result.ballots}
          />
          {renderResults?.(result)}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="toolkit"
              className="gap-1.5"
              onClick={() => {
                save(result);
                // Saved, this button greys out: on to the one for the next round.
                focusSoon(() => againRef.current);
              }}
              disabled={saved}
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {saved ? "Round saved" : "Save round"}
            </Button>
            {saved && (
              <Button
                ref={againRef}
                type="button"
                variant="outline"
                className="gap-1.5"
                onClick={startOver}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Enter another round
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
