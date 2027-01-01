/**
 * Scoring a round from its counts alone. A score is linear (the mean of the
 * item means, after reverse scoring), so a live round's totals are all it
 * needs: nothing per person is ever read.
 *
 *   - Only current items are scored; a retired item's counts are kept on the
 *     round and left out here.
 *   - An item shows when at least `minN` people answered it.
 *   - A dimension scores when at least half its items (rounded up) show; its
 *     score is the mean of their adjusted means, unrounded (round for display
 *     only). Its band is the score's, or a lower one where the instrument
 *     needs every statement (`everyItem`) and one of them falls short.
 *   - Profile scoring names the highest dimension (ties: all of them);
 *     ladder scoring the last dimension reached at `at` or above, along an
 *     unbroken run from the first one, or the highest reached at all.
 *
 * Pure: no protocol, no React.
 */

import type { AssessmentRound } from "@/lib/stores/workspace-types";
import { adjustedValue, bandOf, bandsFor, defaultBands, scaleRange } from "./bands";
import { countsTotal } from "./counts";
import type { AssessmentBand, AssessmentInstrument } from "./types";

/**
 * A change between two rounds is notable from this share of the scale's
 * range: 0.5 on a 1–5 scale, as Psych Safety's ANOMALY_DROP.
 */
export const CHANGE_NOTABLE = 0.125;

export interface ItemScore {
  id: string;
  dimensionId: string;
  /** People who answered it. */
  responses: number;
  /** The mean answer after reverse scoring; null when it doesn't show. */
  mean: number | null;
  shown: boolean;
  /** Raw count per scale point when it shows; null otherwise. */
  distribution: number[] | null;
}

export interface DimensionScore {
  id: string;
  label: string;
  /** Null when fewer than half its items show. */
  score: number | null;
  /** The score as 0–100 of the scale's range. */
  pct: number | null;
  band: AssessmentBand | null;
  /**
   * The band's place, the lowest 0, where every statement counts
   * (`everyItem`): dimensions are ordered by it, then by score.
   */
  level?: number;
  /** The statements that keep it out of the band above, which its score reaches, lowest first (`everyItem`). */
  heldBy?: string[];
  shownItems: number;
  items: number;
}

export interface RoundScore {
  instrumentId: string;
  /** The round's version. */
  version: number;
  /** The round was taken on another version: "Some questions changed since this round." */
  versionDiffers: boolean;
  /** Separate paper question totals only establish a minimum turnout. */
  minimumResponses?: boolean;
  responses: number;
  minN: number;
  /** The round has `minN` answers (a self round always does). */
  shown: boolean;
  /** The scale's lowest and highest values, for "of 5" and for compareScores. */
  range: { min: number; max: number };
  dimensions: DimensionScore[];
  items: ItemScore[];
  /** The mean of the scored dimensions, for an instrument with `overall`, once half of them score. */
  overall: { score: number; pct: number; band: AssessmentBand | null } | null;
  /** Profile or ladder scoring's result, by dimension id; ties list all. [] otherwise. */
  leading: string[];
}

/** What scoring reads of a round. */
export type ScorableRound = Pick<
  AssessmentRound,
  "instrumentId" | "version" | "responses" | "minN" | "counts"
> &
  Partial<Pick<AssessmentRound, "source">>;

const pctOf = (score: number, range: { min: number; max: number }) =>
  range.max === range.min ? 0 : ((score - range.min) / (range.max - range.min)) * 100;

const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** Scores within float noise of each other count as a tie. */
const EPS = 1e-9;

/** A round's scores on `inst` (see the module comment for the rules). */
export function scoreRound(inst: AssessmentInstrument, round: ScorableRound): RoundScore {
  const range = scaleRange(inst.scale);
  const points = inst.scale.points.length;
  const values = inst.scale.points.map((p) => p.value);
  const minN = Math.max(1, Math.floor(round.minN) || 1);
  const responses = Math.max(0, Math.floor(round.responses) || 0);
  const shown = responses >= minN;

  const items: ItemScore[] = inst.items.map((item) => {
    const raw = round.counts?.[item.id];
    const row = Array.isArray(raw)
      ? Array.from({ length: points }, (_, i) =>
          Number.isInteger(raw[i]) && raw[i] > 0 ? raw[i] : 0
        )
      : null;
    const n = countsTotal(row);
    const itemShown = shown && row !== null && n > 0 && n >= minN;
    const rawMean = itemShown && row ? row.reduce((s, c, i) => s + c * values[i], 0) / n : null;
    return {
      id: item.id,
      dimensionId: item.dimension,
      responses: n,
      mean: rawMean === null ? null : adjustedValue(inst, item, rawMean),
      shown: itemShown,
      distribution: itemShown && row ? row : null,
    };
  });

  const dimensions: DimensionScore[] = inst.dimensions.map((d) => {
    const own = items.filter((i) => i.dimensionId === d.id);
    const showing = own.filter((i) => i.mean !== null);
    const scores = showing.length > 0 && showing.length >= Math.ceil(own.length / 2);
    const score = scores ? mean(showing.map((i) => i.mean as number)) : null;
    const bands = bandsFor(inst, d);
    return {
      id: d.id,
      label: d.label,
      score,
      pct: score === null ? null : pctOf(score, range),
      ...(inst.everyItem !== undefined && score !== null
        ? everyItemBand(
            bands,
            inst.everyItem,
            score,
            showing,
            (range.max - range.min) / (points - 1)
          )
        : { band: bandOf(bands, score) }),
      shownItems: showing.length,
      items: own.length,
    };
  });

  const scored = dimensions.filter((d) => d.score !== null);
  let overall: RoundScore["overall"] = null;
  if (inst.overall && scored.length > 0 && scored.length >= Math.ceil(dimensions.length / 2)) {
    const score = mean(scored.map((d) => d.score as number));
    overall = {
      score,
      pct: pctOf(score, range),
      band: bandOf(inst.bands ?? defaultBands(inst.scale), score),
    };
  }

  return {
    instrumentId: inst.id,
    version: round.version,
    versionDiffers: round.version !== inst.version,
    ...(round.source === "count" && inst.items.length > 1 ? { minimumResponses: true } : {}),
    responses,
    minN,
    shown,
    range,
    dimensions,
    items,
    overall,
    leading: leadingOf(inst, dimensions),
  };
}

/**
 * The band of a dimension whose bands from `from` up need every statement:
 * the highest its score reaches with no statement more than one person's one
 * step (`step`) under it, and the statements that kept it out of the next.
 * The average alone called a zone fluent though nobody did one of its skills
 * under pressure; without the slack, one answer of one person would do it.
 */
function everyItemBand(
  bands: readonly AssessmentBand[],
  from: number,
  score: number,
  items: readonly ItemScore[],
  step: number
): Pick<DimensionScore, "band" | "level" | "heldBy"> {
  const reached = bandOf(bands, score);
  if (!reached) return { band: null };
  let level = bands.indexOf(reached);
  let short: ItemScore[] = [];
  while (level > 0 && bands[level].min >= from - EPS) {
    const { min } = bands[level];
    const under = items.filter((i) => (i.mean as number) < min - step / i.responses - EPS);
    if (under.length === 0) break;
    short = under;
    level--;
  }
  const heldBy = [...short]
    .sort((a, b) => (a.mean as number) - (b.mean as number))
    .map((i) => i.id);
  return { band: bands[level], level, ...(heldBy.length > 0 ? { heldBy } : {}) };
}

function leadingOf(inst: AssessmentInstrument, dims: readonly DimensionScore[]): string[] {
  const s = inst.scoring;
  if (s.kind === "profile") {
    const scored = dims.filter((d) => d.score !== null);
    if (scored.length === 0) return [];
    const top = Math.max(...scored.map((d) => d.score as number));
    return scored.filter((d) => (d.score as number) >= top - EPS).map((d) => d.id);
  }
  if (s.kind === "ladder") {
    const reached = (d: DimensionScore) => d.score !== null && d.score >= s.at - EPS;
    if (s.mode === "unbroken") {
      let last: string | null = null;
      for (const d of dims) {
        if (!reached(d)) break;
        last = d.id;
      }
      return last ? [last] : [];
    }
    const hit = dims.filter(reached);
    return hit.length > 0 ? [hit[hit.length - 1].id] : [];
  }
  return [];
}

export interface ScoreChange {
  /** The dimension's id. */
  id: string;
  from: number | null;
  to: number | null;
  /** to − from; null when either side has no score. */
  delta: number | null;
  /** |delta| ≥ CHANGE_NOTABLE × the scale's range. */
  notable: boolean;
}

/**
 * Two scores of one instrument side by side (`a` the earlier, or the other
 * view): each dimension's change, `b`'s dimensions first in its order, then
 * any only `a` has.
 */
export function compareScores(a: RoundScore, b: RoundScore): ScoreChange[] {
  const span = b.range.max - b.range.min;
  const ids = [
    ...b.dimensions.map((d) => d.id),
    ...a.dimensions.map((d) => d.id).filter((id) => !b.dimensions.some((d) => d.id === id)),
  ];
  return ids.map((id) => {
    const from = a.dimensions.find((d) => d.id === id)?.score ?? null;
    const to = b.dimensions.find((d) => d.id === id)?.score ?? null;
    const delta = from === null || to === null ? null : to - from;
    return {
      id,
      from,
      to,
      delta,
      notable: delta !== null && Math.abs(delta) >= CHANGE_NOTABLE * span - EPS,
    };
  });
}

export interface TrendPoint {
  roundId: string;
  date: string;
  /** Dimension id → score, null when it didn't score that round. */
  dims: Record<string, number | null>;
}

/**
 * Each round of `inst` (others are skipped) as one point per dimension,
 * oldest first by date, then by when it was saved. The view claims a
 * direction only from MIN_SAMPLE.trend points.
 */
export function trendOf(
  inst: AssessmentInstrument,
  rounds: readonly (ScorableRound & Pick<AssessmentRound, "id" | "date" | "createdAt">)[]
): TrendPoint[] {
  return rounds
    .filter((r) => r.instrumentId === inst.id)
    .map((r, i) => ({ r, i }))
    .sort((x, y) =>
      x.r.date === y.r.date
        ? (x.r.createdAt ?? "").localeCompare(y.r.createdAt ?? "") || x.i - y.i
        : x.r.date < y.r.date
          ? -1
          : 1
    )
    .map(({ r }) => {
      const score = scoreRound(inst, r);
      return {
        roundId: r.id,
        date: r.date,
        dims: Object.fromEntries(score.dimensions.map((d) => [d.id, d.score])),
      };
    });
}
