"use client";

/**
 * Retro phase stepper — renders Write → Vote → Discuss → Actions as a trail
 * of four pictures, the "Previous phase" button (hidden on the first phase)
 * and the "Next Phase" advance button (hidden on the final phase).
 */

import { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { focusSoon } from "../../sprint-goal/focus";
import { PHASES, type BoardPhase } from "../types";
import { PhaseStop } from "./retro-art";

export function PhaseIndicator({
  current,
  onAdvance,
  onBack,
}: {
  current: BoardPhase;
  onAdvance: () => void;
  /** Step back one phase; without it there is no Previous phase button. */
  onBack?: () => void;
}) {
  const idx = PHASES.findIndex((p) => p.key === current);
  const isFirst = idx <= 0;
  const isLast = idx === PHASES.length - 1;
  const currentRef = useRef<HTMLSpanElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  /** At either end the button just pressed goes: focus goes to the phase it reached. */
  const go = (move: () => void, button: typeof nextRef) => {
    move();
    focusSoon(() => (button.current ? null : currentRef.current));
  };

  return (
    <div className="space-y-1.5">
      <div className="flex w-[27rem] max-w-full items-start">
        {PHASES.map((phase, i) => (
          <div key={phase.key} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
            <PhaseStop phase={phase.key} current={current} />
            <span
              ref={i === idx ? currentRef : undefined}
              tabIndex={i === idx ? -1 : undefined}
              aria-current={i === idx ? "step" : undefined}
              className={cn(
                "whitespace-nowrap rounded px-1 text-center text-xs focus:outline-none min-[370px]:text-sm focus-visible:ring-2 focus-visible:ring-ring",
                i === idx ? "font-bold text-text" : "font-medium text-sub"
              )}
            >
              {i + 1}. {phase.label}
            </span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {onBack && !isFirst && (
          <Button
            ref={backRef}
            size="sm"
            variant="ghost"
            onClick={() => go(onBack, backRef)}
            className="h-7 px-3 text-xs text-sub hover:text-accent hover:bg-accent-cyan/10"
          >
            <ChevronLeft className="w-3 h-3 mr-1" aria-hidden="true" /> Previous phase
          </Button>
        )}
        {!isLast && (
          <Button
            ref={nextRef}
            size="sm"
            variant="outline"
            onClick={() => go(onAdvance, nextRef)}
            className="h-7 px-3 text-xs border-border text-sub hover:border-accent-cyan/50 hover:text-accent"
          >
            Next Phase <ChevronRight className="w-3 h-3 ml-1" aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
}
