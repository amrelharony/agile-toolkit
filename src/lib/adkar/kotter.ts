/**
 * ADKAR's Kotter check (the tools plan's phase 3, P3.10): an initiative
 * against the eight steps for leading a change, each Not yet, Partly or
 * Done, with a note. ADKAR looks at each person's journey; these steps look
 * at how the change is led.
 *
 * The step labels are our own words (credited as "after" Kotter's 8 steps,
 * Decision D5). Pure and server-safe: the page, Amr's verbs, the markdown
 * and the AI task's input read the same summary.
 */

import {
  ADKAR_ADD_MAX,
  KOTTER_STEPS,
  type AdkarInitiative,
  type AdkarKotterStep,
  type KotterStatus,
  type KotterStep,
} from "@/lib/stores/workspace-types";
import { cleanLine, cleanDay } from "./read";

export { KOTTER_STEPS };

/** Each step, in our own words. */
export const KOTTER_LABEL: Record<KotterStep, string> = {
  urgency: "People see why it can't wait",
  coalition: "A group with enough pull leads it",
  vision: "There's a clear picture of where we're going",
  volunteers: "Many people want to help",
  barriers: "What's in the way is being removed",
  wins: "Early wins are shown",
  momentum: "We keep going after the first wins",
  anchor: "It's part of how we work now",
};

export const KOTTER_STATUS_LABEL: Record<KotterStatus, string> = {
  "not-yet": "Not yet",
  partly: "Partly",
  done: "Done",
};

/** What the tab says it is for. */
export const KOTTER_INTRO =
  "ADKAR looks at each person's journey; Kotter's steps look at how the change is led.";

/** Decision D5's credit: plain text with a link. */
export const KOTTER_CREDIT = {
  text: "After John Kotter's 8 steps for leading change. The step wording is our own.",
  href: "https://www.kotterinc.com/methodology/8-steps/",
} as const;

type KotterCheck = AdkarInitiative["kotter"];

/** A step's status; a step not checked yet is Not yet. */
export const kotterStatusOf = (kotter: KotterCheck, step: KotterStep): KotterStatus =>
  kotter?.[step]?.status ?? "not-yet";

/** The first step, in order, that isn't Done; null when all eight are. */
export function kotterGap(kotter: KotterCheck): KotterStep | null {
  return KOTTER_STEPS.find((s) => kotterStatusOf(kotter, s) !== "done") ?? null;
}

/** The steps not Done yet, in order (what Ask Amr sends). */
export const kotterGaps = (kotter: KotterCheck): KotterStep[] =>
  KOTTER_STEPS.filter((s) => kotterStatusOf(kotter, s) !== "done");

export interface KotterSummary {
  done: number;
  partly: number;
  firstGap: KotterStep | null;
}

export function kotterSummary(kotter: KotterCheck): KotterSummary {
  let done = 0;
  let partly = 0;
  for (const s of KOTTER_STEPS) {
    const status = kotterStatusOf(kotter, s);
    if (status === "done") done += 1;
    else if (status === "partly") partly += 1;
  }
  return { done, partly, firstGap: kotterGap(kotter) };
}

/** "3 of 8 done. First gap: People see why it can't wait", or "All 8 done." */
export function kotterSummaryText(kotter: KotterCheck): string {
  const { done, firstGap } = kotterSummary(kotter);
  if (!firstGap) return `All ${KOTTER_STEPS.length} done.`;
  return `${done} of ${KOTTER_STEPS.length} done. First gap: ${KOTTER_LABEL[firstGap]}`;
}

/** Whether any step has been checked. */
export const kotterChecked = (kotter: KotterCheck): boolean =>
  KOTTER_STEPS.some((s) => kotter?.[s] !== undefined);

/** Why a step can't be dated `on`, or null: a real day, not after today. */
export function kotterDayError(on: string, today: string): string | null {
  if (!cleanDay(on)) return "Pick a real day.";
  if (on.slice(0, 10) > today) return "It can't be checked in the future.";
  return null;
}

/**
 * The initiative with one step set. `note: null` (or blank) clears the
 * note, and a note left out keeps the stored one; `on` dates the check
 * (the page passes today). The note is kept on one line, cut to its cap.
 */
export function withKotterStep(
  i: AdkarInitiative,
  step: KotterStep,
  value: { status?: KotterStatus; note?: string | null; on?: string }
): AdkarInitiative {
  const before: AdkarKotterStep | undefined = i.kotter?.[step];
  const status = value.status ?? before?.status ?? "not-yet";
  const note =
    value.note === undefined
      ? before?.note
      : (cleanLine(value.note, ADKAR_ADD_MAX.note) ?? undefined);
  const on = cleanDay(value.on) ?? before?.on;
  const next: AdkarKotterStep = {
    status,
    ...(note ? { note } : {}),
    ...(on ? { on } : {}),
  };
  return { ...i, kotter: { ...(i.kotter ?? {}), [step]: next } };
}
