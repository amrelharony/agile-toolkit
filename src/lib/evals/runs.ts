/**
 * How much one logged eval run says. A score on three answers isn't a run of
 * the whole test set, and has to count for less.
 *
 * "Live Eval Run" used to save every answer graded by hand as a run of its
 * own. Three hard questions tried by hand then weighed as much as three runs
 * of 200 cases: they raised a regression alert (80.2% → 0.0%) for a prompt
 * that hadn't changed. Answers graded in a row are one run now, with their
 * number, and what averages or compares runs asks here how much each covers.
 *
 * A dataset is one fixed set of test cases, so running it again doesn't make
 * more cases. Runs are weighed by their cases and never added up into a
 * larger sample.
 *
 * A team can also grade by hand and nothing else. There is no full run then,
 * so its sittings are compared with each other.
 *
 * Pure; server-safe.
 */
import type { LLMEval } from "@/lib/stores/workspace-types";

type Run = { dataset?: string; score?: number; cases?: number; gradedByHand?: boolean };

/** Cases a test set is taken to have while no run of it says: a whole set, not a handful. */
const WHOLE_SET = 40;

/**
 * A run on less than this share of its test set isn't compared with the
 * others: on a quarter of the cases a score already swings twice as far.
 */
const MIN_SHARE = 1 / 4;

/**
 * Cases that are enough whatever the largest run had. On 100, a score of 80%
 * is right to about 8 points either way, and one run of 1,000 must not shut
 * out every run of 200.
 */
const ENOUGH_CASES = 100;

/** The same where a dataset is only graded by hand: one long sitting must not shut out the others. */
const ENOUGH_BY_HAND = 5;

/** The number of test cases a run says it had; undefined when it doesn't, or can't be right. */
export function casesOf(run: Run): number | undefined {
  const n = run.cases;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 ? n : undefined;
}

export interface RunSize {
  /** Test cases behind its score. Undefined when it doesn't say: it counts as a full run. */
  cases: number | undefined;
  /** The share of its dataset it covers, from 0 to 1. */
  share: number;
  /** Whether its score speaks for the dataset. A few answers graded by hand don't. */
  full: boolean;
  /** Whether it can stand beside the other runs of its dataset. */
  comparable: boolean;
}

/** Reads the runs of one dataset together: how large it is, and so how much each of them covers. */
function readDataset(runs: readonly Run[]): (run: Run) => RunSize {
  // Before a sitting was saved as one run, every answer graded by hand was a
  // row without a number, right or wrong. A full run is hardly ever at 0%, so
  // rows that are all 0 or 1, with a 0 among them, are one answer each.
  const unsaid = runs.filter((r) => !r.gradedByHand && casesOf(r) === undefined);
  const singles =
    unsaid.some((r) => r.score === 0) && unsaid.every((r) => r.score === 0 || r.score === 1);
  const casesIn = (r: Run) => casesOf(r) ?? (r.gradedByHand || singles ? 1 : undefined);

  // The largest run says how large the dataset is, a full one before a sitting.
  let largest = 0;
  let sitting = 0;
  for (const r of runs) {
    if (r.gradedByHand) sitting = Math.max(sitting, casesIn(r) ?? 0);
    else largest = Math.max(largest, casesOf(r) ?? 0);
  }
  const onlyByHand = largest === 0 && (unsaid.length === 0 || singles);
  const size = largest || Math.max(WHOLE_SET, sitting);
  const enough = onlyByHand
    ? Math.min(sitting * MIN_SHARE, ENOUGH_BY_HAND)
    : Math.min(size * MIN_SHARE, ENOUGH_CASES);

  return (run) => {
    const cases = casesIn(run);
    if (cases === undefined) return { cases, share: 1, full: true, comparable: true };
    const share = Math.min(1, cases / size);
    return {
      cases,
      share,
      full: share >= MIN_SHARE || cases >= ENOUGH_CASES,
      // Single answers from before are all such a team has to compare with.
      comparable: cases >= enough || (onlyByHand && !run.gradedByHand),
    };
  };
}

/**
 * How large each run of `log` is, measured against its own dataset. A run
 * that doesn't say counts as a full one. Answers graded by hand are held
 * against at least WHOLE_SET cases, unless a full run says how many there
 * are; a run somebody logged with its number is taken at its word, so a
 * dataset of eight cases is one.
 */
export function runSizes(log: readonly Run[]): (run: Run) => RunSize {
  const datasets = new Map<string, Run[]>();
  for (const r of log) {
    const rows = datasets.get(r.dataset ?? "");
    if (rows) rows.push(r);
    else datasets.set(r.dataset ?? "", [r]);
  }
  const read = new Map(Array.from(datasets, ([name, runs]) => [name, readDataset(runs)] as const));
  return (run) => (read.get(run.dataset ?? "") ?? readDataset([run]))(run);
}

/**
 * The mean score of `runs`, each weighed by the share of its dataset it
 * covers (the plain mean when all are full runs); null without any. `log` is
 * where the runs come from, when they are only a part of it.
 */
export function averageScore(
  runs: readonly (Run & { score: number })[],
  log: readonly Run[] = runs
): number | null {
  if (runs.length === 0) return null;
  const sizeOf = runSizes(log);
  let sum = 0;
  let weight = 0;
  for (const r of runs) {
    const { share } = sizeOf(r);
    sum += r.score * share;
    weight += share;
  }
  return sum / weight;
}

/** The runs that can stand beside each other, and the ones on far fewer cases. */
export function comparableRuns<T extends Run>(runs: readonly T[]): { runs: T[]; leftOut: T[] } {
  const sizeOf = runSizes(runs);
  return {
    runs: runs.filter((r) => sizeOf(r).comparable),
    leftOut: runs.filter((r) => !sizeOf(r).comparable),
  };
}

/** Why a run isn't in the regression check, for the page and the AI prompt; null when all are. */
export function leftOutText(
  leftOut: readonly Run[],
  name: (dataset: string) => string = (dataset) => dataset
): string | null {
  if (leftOut.length === 0) return null;
  // One without a number is a single answer from before sittings had one.
  const cases = leftOut.map((r) => casesOf(r) ?? 1);
  const least = Math.min(...cases);
  const most = Math.max(...cases);
  const count = `${least === most ? least : `${least} to ${most}`} test ${most === 1 ? "case" : "cases"}`;
  const what =
    leftOut.length === 1
      ? `1 run is left out of the regression check: it covers only ${count} of “${name(leftOut[0].dataset ?? "")}”.`
      : `${leftOut.length} runs are left out of the regression check: they cover only ${count} each.`;
  return `${what} A score on so few swings too far to compare with the other runs.`;
}

/** Answers graded one after another as one run: their mean, and how many. */
export function gradedRun(
  grades: readonly number[]
): Required<Pick<LLMEval, "score" | "cases" | "gradedByHand">> {
  const mean = grades.reduce((sum, g) => sum + g, 0) / grades.length;
  return { score: Math.round(mean * 1e4) / 1e4, cases: grades.length, gradedByHand: true };
}
