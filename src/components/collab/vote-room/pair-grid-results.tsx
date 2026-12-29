"use client";

/**
 * A revealed grid round (Quick Vote's 2×2 and XY plot, and pin on a
 * picture), for phones, the host and the big screen alike:
 *  - a 2×2 or XY plot shows every item's average spot as a numbered pin on
 *    one plane, with the items listed under it;
 *  - then, per item, a heat grid of how many people put it at each spot
 *    (on a picture: where the taps landed, on the picture), with a sentence
 *    and "View as table".
 * An item with fewer than minN answers says so instead: its counts were
 * never revealed. Nothing names anyone: counts per spot only.
 *
 * The shading is the kit's (`pairCellFill`, capped so a count on it keeps
 * 4.5:1 in every theme). A picture's spot with nobody on it is left clear,
 * so the picture shows. A round on the host's own picture without the
 * picture says to look at the shared screen on a phone, and, on the host's
 * own screen (a saved round), that the picture wasn't saved.
 */

import { useEffect, useId, useRef } from "react";
import { MapAxes, Nib } from "@/components/ink/diagram";
import { draftLine } from "@/lib/ink/draft";
import { ChartFigure } from "@/components/shared/chart-card";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { cn } from "@/lib/utils";
import type { PairSheet, RevealedPair } from "@/lib/realtime/vote-room/pair";
import { OWN_PICTURE, pairLayoutOf } from "@/lib/realtime/vote-room/pair-layout";
import {
  averageText,
  gridItemSummary,
  gridMeans,
  gridResultsVerdict,
  gridRoundSummary,
  spotCount,
  spotIndex,
} from "@/lib/quick-vote/grid";
import { pinnedOnLine } from "@/lib/quick-vote/backdrop-ids";
import { QV_OWN_PICTURE_PHONE } from "@/lib/site/workshop-disclosure";
import { InkPin, PRINTED_CELL, RingedCount, RuledGrid, leaders } from "./marks";
import { PairGridBackdrop, backdropDescription } from "./pair-grid-board";
import { usePairGridOnHost, usePairGridPicture } from "./pair-grid-picture";
import { pairCellFill, type PairResultsProps } from "./pair-results";
import { PlanePin, pinTurns } from "./plane-pins";
import { ResultsIntro } from "./results-intro";

export type PairGridResultsProps = PairResultsProps;

/** Where a pin's point stands on the plane, in % of its side, so a pin at either end stays inside. */
export function planePercent(meanIndex: number, points: number): number {
  const pad = 16;
  return pad + (points > 1 ? meanIndex / (points - 1) : 0.5) * (100 - 2 * pad);
}

export function PairGridResults({
  sheet,
  revealed,
  minN,
  ballots,
  focusHeading = false,
  amr = false,
}: PairGridResultsProps) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const layout = pairLayoutOf(sheet);
  const kind = layout.kind === "picture" ? "picture" : "grid";
  const backdrop = layout.kind === "picture" ? layout.backdrop : null;
  const ownPicture = usePairGridPicture();
  const onHost = usePairGridOnHost();
  const rows = sheet.items.map((item, i) => ({
    item,
    r: revealed[i] ?? { responses: 0, joint: null },
  }));

  useEffect(() => {
    if (focusHeading) headingRef.current?.focus();
    // On mount only: later renders keep focus wherever the person moved it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <ResultsIntro amr={amr} withheld={rows.every((x) => !x.r.joint)}>
        <h2
          ref={headingRef}
          id={headingId}
          tabIndex={-1}
          className="text-base font-semibold text-text outline-none"
        >
          Results
        </h2>
        <p className="text-sm text-sub">{gridResultsVerdict(kind, revealed, ballots, minN)}</p>
        {kind === "grid" ? (
          <p className="text-xs text-sub">
            Across: {sheet.prompts.first} Up: {sheet.prompts.second}
          </p>
        ) : (
          backdrop === OWN_PICTURE &&
          !ownPicture && (
            // The host's own screen has no shared screen to look at: the
            // picture just wasn't kept (a saved round), as the export says.
            <p className="text-xs text-sub">
              {onHost ? pinnedOnLine(OWN_PICTURE) : QV_OWN_PICTURE_PHONE}
            </p>
          )
        )}
      </ResultsIntro>

      {kind === "grid" && <Plane sheet={sheet} revealed={rows.map((x) => x.r)} />}

      <ol className="space-y-3">
        {rows.map(({ item, r }, i) => (
          <li key={item.id} className="min-w-0 rounded-lg border border-border bg-card p-3">
            <ItemGrid
              index={i}
              text={item.text}
              sheet={sheet}
              layout={kind}
              backdrop={backdrop}
              revealed={r}
              minN={minN}
            />
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A short nib tick across each arrow where an answer lies. */
function PlaneTicks({ points }: { points: number }) {
  return (
    <svg
      viewBox="0 0 400 400"
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
      focusable="false"
    >
      {Array.from({ length: points }, (_, k) => {
        const at = planePercent(k, points) * 4;
        if (at === 200) return null;
        return (
          <Nib
            key={k}
            d={`${draftLine(at, 192, at, 208, { seed: k + 1 })}${draftLine(192, 400 - at, 208, 400 - at, { seed: k + 9 })}`}
            width={1.9}
            seed={k + 2}
          />
        );
      })}
    </svg>
  );
}

/** Every item's average spot on one plane, numbered as the list under it. */
function Plane({ sheet, revealed }: { sheet: PairSheet; revealed: readonly RevealedPair[] }) {
  const points = sheet.answers.length;
  const dots = sheet.items.flatMap((item, i) => {
    const r = revealed[i];
    const m = r?.joint ? gridMeans(r.joint, points) : null;
    return m ? [{ n: i + 1, item, m }] : [];
  });
  if (dots.length === 0) return null;
  const summary =
    gridRoundSummary(
      "grid",
      sheet.answers,
      sheet.items.map((item, i) => ({
        text: item.text,
        responses: revealed[i]?.responses ?? 0,
        joint: revealed[i]?.joint ?? null,
      }))
    ) ?? undefined;
  const lowest = sheet.answers[0];
  const highest = sheet.answers[points - 1];
  const spots = dots.map(({ m }) => ({
    x: planePercent(m.across, points),
    y: planePercent(m.up, points),
  }));
  const turns = pinTurns(spots);
  return (
    <ChartFigure
      label="Where the room put each item, on average"
      summary={summary}
      table={{
        columns: ["Item", `${sheet.prompts.first} (average)`, `${sheet.prompts.second} (average)`],
        rows: dots.map(({ n, item, m }) => [
          `${n}. ${item.text}`,
          `${averageText(m.across)} of ${points}`,
          `${averageText(m.up)} of ${points}`,
        ]),
        caption: "Each item's average answer to the two questions",
      }}
    >
      <div className="space-y-2">
        <div className="flex max-w-sm gap-2">
          <div
            aria-hidden="true"
            className="flex w-14 shrink-0 flex-col justify-between py-1 text-right text-xs leading-tight text-sub"
          >
            <span className="break-words">{highest}</span>
            <span className="break-words">{lowest}</span>
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="relative aspect-square w-full rounded-md border border-border bg-card">
              {/* Both arrows point at "more"; a tick on them for each answer. */}
              <MapAxes />
              <PlaneTicks points={points} />
              {dots.map(({ n }, i) => (
                <PlanePin key={n} n={n} {...spots[i]} {...turns[i]} />
              ))}
            </div>
            <div aria-hidden="true" className="flex justify-between gap-2 text-xs text-sub">
              <span className="min-w-0 break-words">{lowest}</span>
              <span className="min-w-0 break-words text-right">{highest}</span>
            </div>
          </div>
        </div>
        <ol aria-hidden="true" className="space-y-0.5 text-xs text-sub">
          {dots.map(({ n, item }) => (
            <li key={n} className="break-words">
              <span className="font-data font-semibold text-text">{n}.</span> {item.text}
            </li>
          ))}
        </ol>
      </div>
    </ChartFigure>
  );
}

function ItemGrid({
  index,
  text,
  sheet,
  layout,
  backdrop,
  revealed,
  minN,
}: {
  index: number;
  text: string;
  sheet: PairSheet;
  layout: "grid" | "picture";
  backdrop: string | null;
  revealed: RevealedPair;
  minN: number;
}) {
  const titleId = useId();
  const ownPicture = usePairGridPicture();
  const title = (
    <h3 id={titleId} className="text-sm font-medium text-text">
      {index + 1}. {text}
    </h3>
  );
  const joint = revealed.joint;
  if (!joint) {
    return (
      <div className="space-y-2">
        {title}
        {/* The round is closed: say what it lacked, not what to collect now. */}
        <NotEnoughData
          have={revealed.responses}
          need={minN}
          unit={["answer", "answers"]}
          action="It needed"
          what="its results"
        />
      </div>
    );
  }
  const points = sheet.answers.length;
  const top = Math.max(1, ...joint);
  const ups = Array.from({ length: points }, (_, r) => points - 1 - r);
  const acrosses = Array.from({ length: points }, (_, a) => a);
  const table =
    layout === "picture"
      ? {
          columns: ["Row", ...acrosses.map((a) => `Column ${a + 1}`)],
          rows: ups.map((u) => [
            `Row ${points - u}`,
            ...acrosses.map((a) => spotCount(joint, points, { across: a, up: u })),
          ]),
          caption: text,
        }
      : {
          columns: ["Up ↓, across →", ...sheet.answers],
          rows: ups.map((u) => [
            sheet.answers[u],
            ...acrosses.map((a) => spotCount(joint, points, { across: a, up: u })),
          ]),
          caption: text,
        };

  const lead = leaders(joint, 3);
  const count = (a: number, u: number, onPicture: boolean) => {
    const n = spotCount(joint, points, { across: a, up: u });
    return (
      <span
        key={`${a}:${u}`}
        className={cn(
          "relative flex items-center justify-center overflow-hidden",
          !onPicture && PRINTED_CELL
        )}
      >
        <span
          className="absolute inset-0 bg-accent"
          data-pair-fill=""
          style={{ opacity: pairCellFill(n, top) }}
        />
        {onPicture ? (
          n > 0 && (
            <span className="relative flex items-center">
              {/* A pin's size by the people it stands for: as much paint as people. */}
              <InkPin
                style={{
                  height: `${1.1 + 0.9 * Math.sqrt(n / top)}rem`,
                  width: `${(1.1 + 0.9 * Math.sqrt(n / top)) * 0.78}rem`,
                }}
              />
              <span
                className={cn(
                  "-ml-0.5 rounded bg-card px-1 font-data text-xs text-text",
                  n === top && "font-semibold"
                )}
              >
                {n}
              </span>
            </span>
          )
        ) : (
          <RingedCount
            ringed={lead[spotIndex({ across: a, up: u }, points)]}
            className={cn("text-xs", n === top && n > 0 && "font-semibold")}
          >
            {n}
          </RingedCount>
        )}
      </span>
    );
  };

  const description =
    layout === "picture" && backdrop
      ? backdropDescription(backdrop, backdrop !== OWN_PICTURE || Boolean(ownPicture))
      : null;

  return (
    <div className="space-y-2">
      {title}
      <ChartFigure
        labelledBy={titleId}
        summary={gridItemSummary(layout, sheet.answers, joint, revealed.responses)}
        table={table}
      >
        {layout === "picture" ? (
          <div
            className="relative grid aspect-square w-full max-w-xs overflow-hidden rounded-md border border-border bg-card [print-color-adjust:exact]"
            style={{
              gridTemplateColumns: `repeat(${points}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${points}, minmax(0, 1fr))`,
            }}
          >
            {description && <span className="sr-only">{description}</span>}
            {backdrop && <PairGridBackdrop backdrop={backdrop} points={points} />}
            {ups.map((u) => acrosses.map((a) => count(a, u, true)))}
          </div>
        ) : (
          <div
            className="relative grid w-fit max-w-full pr-0.5 text-xs [--cell:3rem] [print-color-adjust:exact] sm:[--cell:3.5rem]"
            style={{
              gridTemplateColumns: `minmax(2.5rem, 5rem) repeat(${points}, var(--cell))`,
              gridTemplateRows: `repeat(${points}, minmax(2.25rem, 1fr)) auto`,
            }}
          >
            {ups.map((u) => (
              <div key={u} className="contents">
                <span className="self-center break-words pr-2 text-right leading-tight text-sub">
                  {sheet.answers[u]}
                </span>
                {acrosses.map((a) => count(a, u, false))}
              </div>
            ))}
            <span />
            {acrosses.map((a) => (
              <span
                key={a}
                className="break-words px-0.5 pt-1.5 text-center leading-tight text-sub"
              >
                {sheet.answers[a]}
              </span>
            ))}
            <RuledGrid
              cols={points}
              rows={points}
              style={{ gridColumn: "2 / -1", gridRow: `1 / span ${points}` }}
            />
          </div>
        )}
      </ChartFigure>
    </div>
  );
}
