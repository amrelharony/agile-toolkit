"use client";

/**
 * Loading a tool's checks, and the line its picker shows while a live round
 * is open, without the picker's cards: a page that only needs the checks
 * (Team Types, SM Growth, Feedback Studio) or only the line imports this
 * module, so the InstrumentPicker UI stays in the chunk of the one tool
 * that shows it. `instrument-picker.tsx` re-exports all three.
 *
 * Pages never import an instrument module: `loadInstrument` does, on first
 * use.
 */

import { useCallback, useEffect, useState } from "react";
import { loadInstrument } from "@/lib/assessments/catalog";
import type { AssessmentInstrument } from "@/lib/assessments/types";

/** What the picker says while a live round is open. */
export const LIVE_PICKER_REASON = "End the live round to change this.";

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
