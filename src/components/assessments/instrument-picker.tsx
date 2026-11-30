"use client";

/**
 * The catalog's checks as cards, grouped by family in the order given:
 * each with its name, what it is about, when to use it, how long it takes,
 * any line the tool adds (the ways it runs, "Just you") and its credit
 * line, and a "Use {name}" button, whose name is unique on the page. The
 * check in use says "In use" in words and with a heavier border, so it
 * stands out in high contrast too.
 *
 * While a live round is open the tool passes `disabledReason` (usually
 * LIVE_PICKER_REASON): every button is disabled and the reason shows once,
 * so the room's check can't change under it.
 *
 * `useLoadedInstruments` loads the checks a tool lists (pages never import
 * an instrument module: `loadInstrument` does, on first use).
 */

import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionCreditLine } from "@/components/sectioned/section-credit";
import { loadInstrument } from "@/lib/assessments/catalog";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { cn } from "@/lib/utils";

/** What the picker says while a live round is open. */
export const LIVE_PICKER_REASON = "End the live round to change this.";

export interface InstrumentPickerProps {
  instruments: readonly AssessmentInstrument[];
  /** The check in use, by id. */
  value: string | null;
  onPick: (id: string) => void;
  /** Why no other check can be picked now; every button is disabled while it is set. */
  disabledReason?: string | null;
  /** The tool's own line on a card (the ways it runs, "Just you"). */
  details?: (instrument: AssessmentInstrument) => ReactNode;
  /** The group's name; default "Choose a check". */
  label?: string;
  className?: string;
}

/** The instruments grouped by family, in first-appearance order. */
function byFamily(
  instruments: readonly AssessmentInstrument[]
): { family: string; items: AssessmentInstrument[] }[] {
  const out: { family: string; items: AssessmentInstrument[] }[] = [];
  for (const inst of instruments) {
    const group = out.find((g) => g.family === inst.family);
    if (group) group.items.push(inst);
    else out.push({ family: inst.family, items: [inst] });
  }
  return out;
}

export function InstrumentPicker({
  instruments,
  value,
  onPick,
  disabledReason = null,
  details,
  label = "Choose a check",
  className,
}: InstrumentPickerProps) {
  const id = useId();
  const reasonId = `${id}-reason`;
  const groups = byFamily(instruments);
  return (
    <div role="group" aria-label={label} className={cn("min-w-0 space-y-4", className)}>
      {disabledReason && (
        <p id={reasonId} className="text-sm text-sub">
          {disabledReason}
        </p>
      )}
      {groups.map((g, gi) => {
        const familyId = `${id}-family-${gi}`;
        return (
          <div key={g.family} className="min-w-0 space-y-2">
            <p id={familyId} className="text-xs font-semibold uppercase tracking-wide text-sub">
              {g.family}
            </p>
            <ul aria-labelledby={familyId} className="grid min-w-0 gap-3 sm:grid-cols-2">
              {g.items.map((inst) => {
                const inUse = inst.id === value;
                return (
                  <li
                    key={inst.id}
                    data-instrument={inst.id}
                    className={cn(
                      "flex min-w-0 flex-col gap-2 rounded-lg bg-card p-3",
                      inUse ? "border-2 border-accent" : "border border-border"
                    )}
                  >
                    <p className="min-w-0 break-words text-sm font-semibold text-text">
                      {inst.name}
                      {inUse && (
                        <span className="ml-2 text-xs font-medium text-accent">In use</span>
                      )}
                    </p>
                    <p className="min-w-0 break-words text-sm text-sub">{inst.about}</p>
                    <p className="min-w-0 break-words text-xs text-sub">
                      <span className="font-medium text-text">When to use it:</span> {inst.useWhen}
                    </p>
                    {inst.time && <p className="text-xs text-sub">About {inst.time}</p>}
                    {details?.(inst)}
                    <SectionCreditLine credit={inst.credit} />
                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant={inUse ? "toolkit" : "outline"}
                        className="gap-1.5 pointer-coarse:min-h-11"
                        aria-pressed={inUse}
                        disabled={Boolean(disabledReason)}
                        aria-describedby={disabledReason ? reasonId : undefined}
                        onClick={() => onPick(inst.id)}
                      >
                        {inUse && <Check className="h-4 w-4" aria-hidden="true" />}
                        Use {inst.name}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

export type LoadedInstruments =
  | { status: "loading"; instruments: AssessmentInstrument[] }
  | { status: "ready"; instruments: AssessmentInstrument[] }
  | { status: "failed"; instruments: AssessmentInstrument[]; retry: () => void };

/**
 * The checks with these ids, loaded on first use and kept in the order
 * given (an id the catalog doesn't hold is left out). A failed load says
 * so, with `retry`.
 */
export function useLoadedInstruments(ids: readonly string[]): LoadedInstruments {
  const key = ids.join("|");
  const [state, setState] = useState<{
    key: string;
    status: "loading" | "ready" | "failed";
    instruments: AssessmentInstrument[];
  }>({ key, status: "loading", instruments: [] });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    const wanted = key ? key.split("|") : [];
    setState((s) => (s.key === key && s.status === "ready" ? s : { ...s, key, status: "loading" }));
    Promise.all(wanted.map((id) => loadInstrument(id))).then(
      (loaded) => {
        if (!live) return;
        setState({
          key,
          status: "ready",
          instruments: loaded.filter((i): i is AssessmentInstrument => i !== null),
        });
      },
      () => {
        if (live) setState((s) => ({ ...s, key, status: "failed" }));
      }
    );
    return () => {
      live = false;
    };
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const instruments = state.key === key ? state.instruments : [];
  const status = state.key === key ? state.status : "loading";
  if (status === "failed") return { status, instruments, retry };
  return { status, instruments };
}
