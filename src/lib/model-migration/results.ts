/**
 * What a model migration has measured, apart from what has been ticked.
 *
 * All ten steps can be ticked with no result written down. The page then
 * read "10/10 steps complete (100%)" and asked an AI for a go or no-go with
 * "Eval delta: %" in the prompt, while the evals logged for both models were
 * in neither place.
 *
 * Pure; server-safe.
 */
import { casesOf, runSizes } from "@/lib/evals/runs";
import type { LLMEval, ModelMigration } from "@/lib/stores/workspace-types";
import { formatDate } from "@/lib/utils/formatters";

/** A document written by an agent can lack either field. */
type Results = Partial<Pick<ModelMigration, "evalDeltaPct" | "costDeltaPct">>;

/** Typed in a box whose result is still to come. "0", "same" and "no change" are results. */
const STILL_TO_COME = /^(?:tb[acd]|n[./]?a|pending|unknown|to ?do|\?+|[-–—]+)\.?$/i;

/** The change as typed; "" while there is none. */
function typedChange(text: string | undefined): string {
  const change = text?.trim() ?? "";
  return STILL_TO_COME.test(change) ? "" : change;
}

/**
 * The results nobody has recorded yet. The page, Amr and the AI prompt all
 * ask here. Logged evals of both models (see loggedPair) are the eval result,
 * whether or not the change is typed in as well.
 */
export function missingResults(m: Results, logged: LoggedPair | null): ("eval" | "cost")[] {
  return [
    ...(typedChange(m.evalDeltaPct) || logged ? [] : (["eval"] as const)),
    ...(typedChange(m.costDeltaPct) ? [] : (["cost"] as const)),
  ];
}

/**
 * The line under the progress bar. The bar counts ticks and is left alone; a
 * full one says what is missing instead of 100%.
 */
export function progressText(
  done: number,
  total: number,
  m: Results,
  logged: LoggedPair | null
): string {
  if (total === 0) return "No steps yet.";
  const ticked = `${done} of ${total} steps ticked`;
  const missing = missingResults(m, logged);
  if (done < total || missing.length === 0) {
    return `${ticked} (${Math.round((done / total) * 100)}%)`;
  }
  if (missing.length === 2) {
    return `${ticked}. No results recorded: enter the eval and cost change before you decide.`;
  }
  return `${ticked}. No ${missing[0]} change recorded: enter it before you decide.`;
}

/** The change with its unit, unless it ends in one already; `none` while there isn't one. */
export function resultText(typed: string | undefined, unit: string, none = "not recorded"): string {
  const change = typedChange(typed);
  if (!change) return none;
  return /\d$/.test(change) ? `${change}${unit}` : change;
}

export interface LoggedPair {
  dataset: string;
  from: LLMEval;
  to: LLMEval;
}

/**
 * The latest full eval run of each model on a dataset both have run, or null.
 * With several, the dataset the new model ran last. Names are matched as
 * typed, apart from case and spaces around them. A few answers graded by hand
 * aren't an eval result, also when nobody ran the whole dataset.
 */
export function loggedPair(
  evals: readonly LLMEval[],
  fromModel: string,
  toModel: string
): LoggedPair | null {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  if (!fromModel.trim() || !toModel.trim() || same(fromModel, toModel)) return null;
  const time = (e: LLMEval) => Date.parse(e.recordedAt) || 0;
  const sizeOf = runSizes(evals);
  const newest = evals.filter((e) => sizeOf(e).full).sort((a, b) => time(b) - time(a));
  for (const to of newest) {
    if (!same(to.model, toModel)) continue;
    const from = newest.find((e) => e.dataset === to.dataset && same(e.model, fromModel));
    if (from) return { dataset: to.dataset, from, to };
  }
  return null;
}

/**
 * The logged scores in one line, for the page and the AI prompt. The prompt
 * version is there because only a score of the final prompt counts (AI-12).
 * `clean` makes what people typed safe to put in a prompt.
 */
export function loggedText(
  { dataset, from, to }: LoggedPair,
  clean: (typed: string) => string = (typed) => typed.trim()
): string {
  const run = (e: LLMEval) => {
    const cases = casesOf(e);
    const facts = [
      `${clean(e.model)} ${(e.score * 100).toFixed(1)}%`,
      ...(e.promptVersion ? [`prompt ${clean(e.promptVersion)}`] : []),
      ...(cases === undefined ? [] : [`${cases} test ${cases === 1 ? "case" : "cases"}`]),
    ];
    return `${facts.join(", ")} (${clean(formatDate(e.recordedAt))})`;
  };
  return `Logged evals on “${clean(dataset)}”: ${run(from)}; ${run(to)}`;
}
