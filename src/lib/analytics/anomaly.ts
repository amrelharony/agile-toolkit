export interface AnomalyResult {
  index: number;
  value: number;
  zScore: number;
  direction: "high" | "low";
  severity: "mild" | "moderate" | "extreme";
}

export function mean(series: number[]): number {
  // Filter non-finite values so a single NaN/Infinity in a series can't
  // poison every downstream calculation. Empty (or all-non-finite) series
  // returns 0 — callers already handle that as "no data".
  const clean = series.filter((v) => Number.isFinite(v));
  if (clean.length === 0) return 0;
  return clean.reduce((a, b) => a + b, 0) / clean.length;
}

export function stdDev(series: number[]): number {
  const clean = series.filter((v) => Number.isFinite(v));
  const n = clean.length;
  if (n < 2) return 0;
  const m = mean(clean);
  // Sample variance (n-1), not population — this matches the convention
  // used by R, NumPy default, and our forecast residual estimator.
  return Math.sqrt(clean.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1));
}

export function quantile(sortedSeries: number[], q: number): number {
  if (sortedSeries.length === 0) return 0;
  // R8: clamp q to [0,1]. A caller passing q<0 indexed sorted[NaN] →
  // undefined → NaN propagated downstream silently. q>1 indexed past
  // the end and returned `undefined`. Both produced sticky NaN bugs in
  // forecasts and CI bands.
  const clamped = Math.max(0, Math.min(1, Number.isFinite(q) ? q : 0));
  const pos = (sortedSeries.length - 1) * clamped;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (base + 1 < sortedSeries.length) {
    return sortedSeries[base] + rest * (sortedSeries[base + 1] - sortedSeries[base]);
  }
  return sortedSeries[base];
}

export function zScoreAnomalies(series: number[], threshold = 2): AnomalyResult[] {
  if (series.length < 3) return [];
  const m = mean(series);
  const s = stdDev(series);
  if (s === 0) return [];
  const out: AnomalyResult[] = [];
  for (let i = 0; i < series.length; i++) {
    const z = (series[i] - m) / s;
    if (Math.abs(z) >= threshold) {
      const abs = Math.abs(z);
      out.push({
        index: i,
        value: series[i],
        zScore: z,
        direction: z > 0 ? "high" : "low",
        severity: abs >= 3 ? "extreme" : abs >= 2.5 ? "moderate" : "mild",
      });
    }
  }
  return out;
}

export function iqrOutliers(series: number[]): {
  lowerFence: number;
  upperFence: number;
  outliers: number[];
} {
  if (series.length < 4) return { lowerFence: 0, upperFence: 0, outliers: [] };
  const sorted = series.slice().sort((a, b) => a - b);
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const iqr = q3 - q1;
  const lowerFence = q1 - 1.5 * iqr;
  const upperFence = q3 + 1.5 * iqr;
  const outliers = series.filter((v) => v < lowerFence || v > upperFence);
  return { lowerFence, upperFence, outliers };
}
