"use client";

import Link from "@/components/motion/transition-link";
import { ArrowRight } from "lucide-react";
import { InkArrow } from "@/components/ink/diagram";
import { InkArt } from "@/components/ink/ink-art";
import { StepMark, type StepState } from "@/components/ink/ink-circle";
import refinementArt from "@/lib/ink/drawings/tools/refinement";
import retroArt from "@/lib/ink/drawings/tools/retro";
import reviewArt from "@/lib/ink/drawings/tools/sprint-review";
import planningArt from "@/lib/ink/drawings/tools/sprint-planning";
import standupArt from "@/lib/ink/drawings/tools/standup";
import type { InkDrawing } from "@/lib/ink/types";
import type { CeremonyKind } from "@/lib/sprints/cadence";
import { cn } from "@/lib/utils";
import { TOUCH_LINK } from "@/components/ui/touch-target";
import type { FlowCard, FlowState } from "../view";

const STATE_MARK: Record<FlowState, StepState> = { todo: "next", doing: "now", done: "done" };
const STATE_WORD: Record<FlowState, string> = {
  todo: "not started",
  doing: "in progress",
  done: "done",
};
/** Each ceremony wears the drawing of the tool that runs it. */
const PICTURE: Record<CeremonyKind, InkDrawing> = {
  planning: planningArt,
  daily: standupArt,
  refinement: refinementArt,
  review: reviewArt,
  retro: retroArt,
};

/**
 * The sprint's ceremonies left to right — Planning, Daily, Refinement,
 * Review, Retro — each with its picture, where it stands and the tool that runs
 * it, and an arrow to the next where they stand in one row.
 */
export function FlowStrip({ cards }: { cards: FlowCard[] }) {
  return (
    <ol
      aria-label="Sprint ceremonies"
      className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5 lg:gap-x-5"
    >
      {cards.map((card, i) => {
        return (
          <li
            key={card.kind}
            data-flow={card.kind}
            data-state={card.state}
            className="relative flex min-w-0 flex-col gap-1.5 rounded-lg border border-border bg-card p-3"
          >
            {i < cards.length - 1 && (
              <svg
                viewBox="0 0 18 14"
                className="pointer-events-none absolute -right-[19px] top-[29px] hidden h-3.5 w-[18px] lg:block"
                aria-hidden="true"
                focusable="false"
              >
                <InkArrow from={[1, 7]} to={[17, 7]} head={7} width={1.9} seed={i + 2} />
              </svg>
            )}
            {/* Five in a row leave no width beside the picture, so there the name goes under it. */}
            <div className="flex items-center gap-2 text-xs font-medium text-sub lg:flex-wrap lg:justify-between lg:gap-y-1">
              <StepMark state={STATE_MARK[card.state]} seed={i + 1} className="h-6 w-6" decorative>
                {card.state === "doing" && (
                  <span className="h-1.5 w-1.5 rounded-full bg-text [print-color-adjust:exact]" />
                )}
              </StepMark>
              <span className="min-w-0 flex-1 lg:order-last lg:flex-none lg:basis-full">
                {i + 1}. {card.label}
                <span className="sr-only">, {STATE_WORD[card.state]}</span>
              </span>
              <InkArt
                drawing={PICTURE[card.kind]}
                still
                rich
                className="-my-1 -mr-1 h-14 w-14 shrink-0"
              />
            </div>
            <p className="text-sm text-text">{card.line}</p>
            <Link
              href={card.href}
              className={cn(
                "mt-auto inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline",
                TOUCH_LINK
              )}
            >
              {card.cta}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
