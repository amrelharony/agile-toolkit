"use client";

import { useId } from "react";
import { Trash2 } from "lucide-react";
import { Meter } from "@/components/ink/meter";
import { PoleFlag } from "@/components/ink/ruler";
import { AdvancedAnalysis } from "@/components/shared/advanced-analysis";
import { ChartFigure } from "@/components/shared/chart-card";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { IconButton } from "@/components/ui/icon-button";
import { Label } from "@/components/ui/label";
import { NO_VALUE } from "@/lib/charts/chart-text";
import type { AllocationRound, PrioritizationItem } from "@/lib/stores/workspace-types";
import { ALLOCATION_BANDS, allocationAmount, bandAt } from "@/lib/realtime/vote-room/allocation";
import { VOTE_LIMITS } from "@/lib/realtime/vote-room/protocol";
import {
  bandLabels,
  compareSplit,
  dollars,
  spreadKnownOf,
  teamAverages,
  type SplitComparison,
} from "@/lib/hundred-dollar/allocation";
import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";

/** "20 Oct 2026" */
function dayLabel(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

const howOf = (r: AllocationRound) => (r.source === "room" ? "live" : "entered by hand");

/** "20 Oct 2026 · 6 people · live" */
export function roundLabel(r: AllocationRound): string {
  return `${dayLabel(r.date)} · ${r.ballots} ${r.ballots === 1 ? "person" : "people"} · ${howOf(r)}`;
}

/** "20 Oct 2026, live" */
export function roundWhen(r: AllocationRound): string {
  return `${dayLabel(r.date)}, ${howOf(r)}`;
}

/** The chart's one-sentence summary: who leads on average, and how the agreed split compares. */
export function resultsSummary(rows: readonly SplitComparison[], unit: string): string {
  const inRound = rows.filter((x) => x.mean !== null);
  if (inRound.length === 0) return "No answers.";
  const top = Math.max(...inRound.map((x) => x.mean as number));
  const lo = Math.min(...inRound.map((x) => x.mean as number));
  const name = (v: number) =>
    inRound
      .filter((x) => x.mean === v)
      .map((x) => x.text)
      .join(" and ");
  const money = (n: number) => allocationAmount(n, unit);
  if (top === lo) return `Every item averaged ${money(top)}.`;
  return `Highest team average: ${name(top)}, ${money(top)}. Lowest: ${name(lo)}, ${money(lo)}.`;
}

/* ── People at a band ─────────────────────────────────────────────────── */

const A_ROW = 5;
const HEADS_MAX = 2 * A_ROW;
const BODY = 20;
const SHOULDERS = "M2.6 18.8Q3.2 12.6 10 12.4Q17 12.6 17.4 18.8Z";
const PERSON = `${disc(10, 6.6, 4.4)}${SHOULDERS}`;
const PERSON_LINE = nib(`${ring(10, 6.6, 4.4, 4.4, -2.2, 0.3)}${SHOULDERS}`, 1.6, 3);
const TOOL_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };

/** How many people one head stands for, so that no band needs more than two rows of five. */
export function peoplePerHead(most: number): number {
  return [1, 2, 5, 10, 20, 50, 100].find((per) => most / per <= HEADS_MAX) ?? 200;
}

/**
 * The people who gave an amount in one band, in rows of five from the floor up.
 * When a head stands for several, the last is painted for the part of it there is.
 */
function Crowd({ people, per }: { people: number; per: number }) {
  const heads = Math.min(HEADS_MAX, people / per);
  const drawn = Math.ceil(heads);
  const rows = Math.max(1, Math.ceil(drawn / A_ROW));
  return (
    <svg
      viewBox={`0 0 ${A_ROW * BODY} ${rows * BODY}`}
      className="pointer-events-none mx-auto block h-auto w-full max-w-[5.5rem] self-end"
      aria-hidden="true"
      focusable="false"
      data-heads={heads}
    >
      {Array.from({ length: drawn }, (_, i) => {
        const row = Math.floor(i / A_ROW);
        const inRow = Math.min(A_ROW, drawn - row * A_ROW);
        const x = ((A_ROW - inRow) / 2 + (i % A_ROW)) * BODY;
        const painted = Math.min(1, heads - i) * BODY;
        return (
          <g key={i} transform={`translate(${x} ${(rows - 1 - row) * BODY})`}>
            {/* An svg inside another shows nothing past its own edge. */}
            <svg width={painted} height={BODY} viewBox={`0 0 ${painted} ${BODY}`}>
              <path className="ink-paint" d={PERSON} style={TOOL_PAINT} />
            </svg>
            <path className="ink-fill-ink" d={PERSON_LINE} />
          </g>
        );
      })}
    </svg>
  );
}

/** The average and the agreed split are bracketed once they are this share of the budget apart. */
const APART = 0.05;

/**
 * One saved team round: each item's team average as a bar, beside the
 * agreed split, with the round's spread (five bands of the $100, and where
 * the middle half of the people's amounts fell) from 5 answers. The chart's
 * table carries the same numbers; the per-band counts are in Advanced
 * analysis. Only the totals and bands are on screen, never anyone's split.
 */
export function TeamResults({
  round,
  rows,
}: {
  round: AllocationRound;
  rows: readonly PrioritizationItem[];
}) {
  const titleId = useId();
  const money = (n: number) => allocationAmount(n, round.unit);
  const compare = compareSplit(rows, round);
  const averages = new Map(teamAverages(round).map((a) => [a.itemId, a]));
  const labels = bandLabels(round);
  const spreadShown = round.items.some((x) => x.bands !== null);
  const per = peoplePerHead(Math.max(0, ...round.items.flatMap((x) => x.bands ?? [])));
  const spreadNeed = Math.max(round.minN, VOTE_LIMITS.minNSpread);

  const table = {
    columns: ["Item", "Team average", "People who gave something", "Middle half", "Agreed split"],
    rows: compare.map((c) => [
      c.current ? c.text : `${c.text} (deleted since)`,
      c.mean === null ? NO_VALUE : money(c.mean),
      c.backers ?? NO_VALUE,
      c.middleHalf ?? NO_VALUE,
      c.agreed === null ? NO_VALUE : dollars(c.agreed),
    ]),
    caption: `Team round, ${roundLabel(round)}`,
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-lg border border-border bg-card p-3">
        <h3 id={titleId} className="text-sm font-medium text-text">
          Team average per person, of {money(round.budget)}
        </h3>
        <ChartFigure
          labelledBy={titleId}
          summary={resultsSummary(compare, round.unit)}
          table={table}
        >
          <ul className="space-y-5">
            {compare.map((c) => {
              const share = (v: number | null) =>
                v === null ? null : Math.max(0, Math.min(1, v / round.budget));
              const [mean, agreed] = [share(c.mean), share(c.agreed)];
              const bands = averages.get(c.itemId)?.bands ?? null;
              const half = bands && ([bandAt(bands, 0.25), bandAt(bands, 0.75)] as const);
              return (
                <li key={c.itemId} className="space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
                    <span className="min-w-0 truncate text-text">
                      {c.text}
                      {!c.current && <span className="text-sub"> (deleted since)</span>}
                    </span>
                    <span className="font-data text-sub">
                      {c.mean === null ? "Not in this round" : `${money(c.mean)} average`}
                      {c.agreed !== null && ` · agreed ${dollars(c.agreed)}`}
                    </span>
                  </div>
                  <div className="relative pb-2">
                    {/* The agreed split's tick through the tube is its flag's pole. */}
                    <Meter
                      value={(mean ?? 0) * 100}
                      flag={agreed === null ? undefined : agreed * 100}
                      flagColor="var(--tool-pigment, var(--pigment-warning))"
                    />
                    {mean !== null &&
                      agreed !== null &&
                      Math.abs(mean - agreed) >= APART - 1e-9 && (
                        <span
                          className="absolute bottom-0 h-1.5 rounded-b-sm border-x-[1.5px] border-b-[1.5px] border-text"
                          style={{
                            left: `${Math.min(mean, agreed) * 100}%`,
                            width: `${Math.abs(mean - agreed) * 100}%`,
                          }}
                          data-apart=""
                        />
                      )}
                  </div>
                  {bands && (
                    <div className="@container">
                      <ol
                        className="grid grid-cols-5 grid-rows-[auto_auto_auto]"
                        aria-label={`How many people gave ${c.text} each amount`}
                      >
                        {bands.map((n, k) => (
                          <li
                            key={k}
                            className="row-span-3 grid min-w-0 grid-rows-subgrid text-center text-xs"
                          >
                            <Crowd people={n} per={per} />
                            {/* On a phone every band breaks after its dash: "$51–$100" had no room on
                                one line, and stood alone on two. */}
                            <span className="border-t-2 border-text px-0.5 pt-1 text-sub">
                              <span className="mx-auto block w-min break-words @xs:w-auto">
                                {labels[k]}
                              </span>
                            </span>
                            <span className="font-data text-sm font-semibold text-text">{n}</span>
                          </li>
                        ))}
                      </ol>
                      {half && half[0] !== null && half[1] !== null && (
                        <div className="grid grid-cols-5" aria-hidden="true">
                          <span
                            className="mx-1 h-1.5 rounded-b border-x-2 border-b-2 border-text"
                            style={{ gridColumn: `${half[0] + 1} / ${half[1] + 2}` }}
                            data-middle-half={`${half[0]}-${half[1]}`}
                          />
                        </div>
                      )}
                      {c.middleHalf && (
                        <p className="mt-1 text-xs text-sub">
                          The middle half gave {c.middleHalf}.
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </ChartFigure>
        <p className="text-xs leading-6 text-sub sm:leading-4">
          <Meter value={62} small className="mr-1.5 inline-block w-8 align-middle" />
          The bar is the team&apos;s average;{" "}
          {/* On a phone the flag starts the line its words are on. */}
          <br className="sm:hidden" />
          <PoleFlag
            color="var(--tool-pigment, var(--pigment-warning))"
            className="-mt-1.5 mr-0.5 inline-block align-middle sm:ml-1"
          />
          the flag marks the agreed split.
          {spreadShown && per > 1 && <span aria-hidden="true"> Each head is {per} people.</span>}
        </p>
      </div>

      {spreadShown ? (
        <AdvancedAnalysis summary="People per band">
          <p className="text-xs text-sub">
            How many people gave each item an amount in each band of their {money(round.budget)}.
          </p>
          <div className="scroll-x-snap relative">
            <table className="w-full text-sm">
              <caption className="sr-only">People per band, per item</caption>
              <thead>
                <tr className="text-left text-xs text-sub">
                  <th scope="col" className="py-1 pr-3 font-medium">
                    Item
                  </th>
                  {Array.from({ length: ALLOCATION_BANDS }, (_, k) => (
                    <th key={k} scope="col" className="py-1 pr-3 text-right font-medium">
                      {labels[k]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {round.items.map((x) => (
                  <tr key={x.itemId} className="border-t border-border">
                    <th scope="row" className="py-1 pr-3 text-left font-normal text-text">
                      {x.text}
                    </th>
                    {Array.from({ length: ALLOCATION_BANDS }, (_, k) => (
                      <td key={k} className="py-1 pr-3 text-right font-data">
                        {x.bands ? x.bands[k] : NO_VALUE}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AdvancedAnalysis>
      ) : !spreadKnownOf(round) ? (
        <p className="text-sm text-sub">
          The totals were typed in, so how the amounts were spread isn&apos;t known.
        </p>
      ) : (
        <NotEnoughData
          have={round.ballots}
          need={spreadNeed}
          unit={["answer", "answers"]}
          action="It needed"
          what="how the amounts were spread"
        />
      )}
    </div>
  );
}

/** Pick which saved round to show; newest first. */
export function RoundPicker({
  rounds,
  selectedId,
  onSelect,
}: {
  rounds: readonly AllocationRound[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const id = useId();
  if (rounds.length < 2) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Label htmlFor={id} className="text-sm text-sub">
        Round
      </Label>
      <select
        id={id}
        value={selectedId}
        onChange={(e) => onSelect(e.target.value)}
        className="h-9 min-w-0 max-w-full rounded-md border border-border bg-surface px-2 text-sm text-text"
      >
        {rounds.map((r, i) => (
          <option key={r.id} value={r.id}>
            {roundLabel(r)}
            {i === 0 ? " (latest)" : ""}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * The saved rounds, newest first, each with Delete (the page offers Undo).
 * `onEmpty` is where the keyboard goes once the last one is deleted.
 */
export function RoundHistory({
  rounds,
  readOnly,
  onDelete,
  onEmpty,
}: {
  rounds: readonly AllocationRound[];
  readOnly: boolean;
  onDelete: (r: AllocationRound) => void;
  onEmpty: () => HTMLElement | null | undefined;
}) {
  return (
    <ul className="divide-y divide-border" aria-label="Saved team rounds">
      {rounds.map((r) => (
        <li key={r.id} className="flex items-center gap-2 py-2 text-sm">
          <span className="min-w-0 flex-1 text-text">{roundLabel(r)}</span>
          <IconButton
            label={`Delete the round of ${roundLabel(r)}`}
            icon={<Trash2 className="h-4 w-4" />}
            className="text-sub hover:text-danger"
            disabled={readOnly}
            data-remove-row
            onClick={(e) => removeFocusedRow(e.currentTarget, () => onDelete(r), onEmpty)}
          />
        </li>
      ))}
    </ul>
  );
}
