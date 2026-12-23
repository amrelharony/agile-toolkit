import { describe, expect, it } from "vitest";
import type { KeyResult, KeyResultCheckIn, Okr } from "@/lib/stores/workspace-types";
import {
  confidenceTrend,
  isConfidence,
  lastCheckIn,
  okrVerdict,
  withCheckIn,
} from "@/lib/okrs/progress";
import { quarterBounds } from "@/lib/roadmap/quarters";
import { isIsoDate, isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import { snapshotValidators } from "@/lib/share/snapshot-import";
import { toMarkdown, toShareState } from "@/app/(tools)/okrs/markdown";

/**
 * An OKR share link's copy ("Copy into my browser") reads as the original
 * does, over objectives drawn from a fixed seed: the same okrVerdict and the
 * same whole Markdown at every day tried, though the link carries only the
 * check-ins those read and never a note. The generator covers ended,
 * current, future and unreadable quarters, check-ins on one day, backdated
 * ones and ones with no real day, typed and scored confidence, decrease key
 * results, and check-ins dated after an ended quarter (whose close is each
 * key result's latest check-in by the quarter's last day).
 */

const { readOkrs } = snapshotValidators;
const viaLink = <T>(state: T): unknown => JSON.parse(JSON.stringify(state));

/** mulberry32: a small seeded generator, so every run draws the same objectives. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const OBJECTIVES = 3000;
/**
 * No check-in is dated after this day: the import leaves out any after the
 * visitor's tomorrow, and this one stays in the past on every later run.
 */
const LAST_DAY = isoDayNumber("2026-12-15")!;
const QUARTERS = [
  "2025 Q4",
  "2026 Q1",
  "2026 Q2",
  "2026-Q3",
  "Q4 2026",
  "2026 Q4",
  "2027 Q1",
  "Someday",
  "",
];
/** Start, target and direction, as the page and rows from before Phase 8 store them. */
const SHAPES: Partial<KeyResult>[] = [
  { baseline: 0, target: 100, direction: "increase" },
  { baseline: 50, target: 10, direction: "decrease" },
  { target: 20, direction: "decrease" },
  { target: 60 },
  { baseline: 30, target: 30, direction: "increase" },
];
const NOTE = "NOTE#";

function objectives(seed: number): Okr[] {
  const r = seeded(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  let notes = 0;
  const out: Okr[] = [];
  for (let i = 0; i < OBJECTIVES; i++) {
    const quarter = pick(QUARTERS);
    const bounds = quarterBounds(quarter);
    // Check-in days around the quarter, some after it ends.
    let lo = bounds ? isoDayNumber(bounds.start)! - 25 : isoDayNumber("2026-01-01")!;
    const hi = Math.min(bounds ? isoDayNumber(bounds.end)! + 45 : LAST_DAY, LAST_DAY);
    if (lo > hi) lo = hi - 60;
    // A few days for the whole objective, so check-ins share them.
    const days = Array.from({ length: int(2, 7) }, () => isoFromDayNumber(int(lo, hi)));
    const keyResults: KeyResult[] = [];
    for (let k = r() < 0.05 ? 0 : int(1, 4); k > 0; k--) {
      const shape = pick(SHAPES);
      const base: KeyResult = {
        id: `kr-${i}-${k}`,
        title: `Key result ${k}`,
        target: 100,
        current: shape.baseline ?? int(0, 40),
        ...shape,
        ...(r() < 0.3 ? { unit: pick(["%", "sign-ups"]) } : {}),
        // Typed: kept over unscored check-ins, replaced by a scored one.
        ...(r() < 0.35 ? { confidence: pick([0, 3, 4, 5, 6.5, 7, 10]) } : {}),
      };
      const checkIns: KeyResultCheckIn[] = [];
      for (let c = int(0, 6); c > 0; c--) {
        const odd = r() < 0.03;
        checkIns.push({
          id: `ci-${i}-${k}-${c}`,
          // Recorded in any order: a later one may be backdated.
          date: odd ? pick(["2026-02-30", "soon"]) : pick(days),
          value: int(0, 120),
          ...(r() < 0.5 ? { confidence: int(0, 10) } : {}),
          ...(r() < 0.35 ? { note: `${NOTE}${notes++} said in the room` } : {}),
        });
      }
      keyResults.push(checkIns.reduce(withCheckIn, base));
    }
    out.push({
      id: `okr-${i}`,
      objective: `Objective ${i}`,
      quarter,
      keyResults,
      ...(r() < 0.5 ? { owner: `Owner ${i % 7}` } : {}),
      ...(r() < 0.3 ? { description: `Why ${i}` } : {}),
    });
  }
  return out;
}

/** Local midnight of a day number. */
function asDate(n: number): Date {
  const [y, m, d] = isoFromDayNumber(n).split("-").map(Number);
  return new Date(y, m - 1, d);
}

/**
 * Days to read an objective on: one from its last check-in on (inside its
 * quarter or before it, often), and one after its quarter has ended.
 */
function daysToRead(o: Okr, r: () => number): Date[] {
  const bounds = quarterBounds(o.quarter);
  const end = bounds ? isoDayNumber(bounds.end)! : LAST_DAY;
  const last = Math.max(
    end - 100,
    ...o.keyResults.map((kr) => isoDayNumber(lastCheckIn(kr)?.date) ?? 0)
  );
  return [
    asDate(last + Math.floor(r() * 20)),
    asDate(Math.max(last, end) + 1 + Math.floor(r() * 40)),
  ];
}

/** The days a link's whole Markdown is read on. */
const FIRST_READ = isoDayNumber("2025-10-01")!;
const LAST_READ = isoDayNumber("2027-02-15")!;

type SentCheckIn = { date: string; value: number; confidence?: number };
type SentOkr = { keyResults: { checkIns?: SentCheckIn[] }[] };

describe("an OKR share link's copy, over seeded objectives", () => {
  it("reads as the original: the same verdict and Markdown, with no note and no check-in nothing reads", () => {
    const okrs = objectives(20261221);
    const r = seeded(7);
    const mismatches: string[] = [];
    const extra: string[] = [];
    const seen = { trend: 0, closedLater: 0, unmovedCarried: 0, sameDay: 0 };
    for (let at = 0; at < okrs.length; at += 50) {
      const chunk = okrs.slice(at, at + 50);
      const link = viaLink(toShareState(chunk));
      expect(JSON.stringify(link)).not.toContain(NOTE);
      const copies = readOkrs(link)!;
      expect(copies).toHaveLength(chunk.length);
      chunk.forEach((o, i) => {
        for (const now of daysToRead(o, r)) {
          if (okrVerdict(copies[i], now) !== okrVerdict(o, now)) {
            mismatches.push(`${o.id} verdict on ${now.toDateString()}`);
          }
        }
        // A key result last scored before the verdict's reading before has
        // had its score since then: its own confidence gives the copy that,
        // so only its last check-in and its quarter's close travel.
        const trend = confidenceTrend(o);
        const before = trend.length >= 2 ? trend[trend.length - 2].date : null;
        if (before !== null) seen.trend += 1;
        const end = quarterBounds(o.quarter)?.end ?? null;
        o.keyResults.forEach((kr, k) => {
          const readable = (kr.checkIns ?? []).filter((c) => isIsoDate(c.date));
          if (new Set(readable.map((c) => c.date)).size < readable.length) seen.sameDay += 1;
          const last = lastCheckIn(kr);
          if (end !== null && last && last.date > end) seen.closedLater += 1;
          const latestScored = lastCheckIn({
            checkIns: (kr.checkIns ?? []).filter((c) => isConfidence(c.confidence)),
          });
          if (before === null || latestScored === null || latestScored.date >= before) return;
          const close =
            end === null
              ? null
              : lastCheckIn({ checkIns: (kr.checkIns ?? []).filter((c) => c.date <= end) });
          if (latestScored !== last && latestScored !== close) seen.unmovedCarried += 1;
          const allowed = new Set([last, close].map((c) => c && `${c.date}|${c.value}`));
          for (const c of (link as SentOkr[])[i].keyResults[k].checkIns ?? []) {
            if (!allowed.has(`${c.date}|${c.value}`)) {
              extra.push(`${o.id} ${kr.title} ${c.date}`);
            }
          }
        });
      });
      // The whole Markdown of the link's objectives, headline included. Past
      // its title, it changes with the day only through each verdict, which
      // is read above on each objective's own days.
      const now = asDate(FIRST_READ + Math.floor(r() * (LAST_READ - FIRST_READ)));
      if (toMarkdown(copies, now) !== toMarkdown(chunk, now)) {
        mismatches.push(`objectives ${at}-${at + chunk.length - 1} Markdown`);
      }
    }
    expect(mismatches.slice(0, 5)).toEqual([]);
    expect(extra.slice(0, 5)).toEqual([]);
    // The draw reaches the cases this guards.
    expect(seen.trend).toBeGreaterThan(500);
    expect(seen.closedLater).toBeGreaterThan(200);
    expect(seen.unmovedCarried).toBeGreaterThan(100);
    expect(seen.sameDay).toBeGreaterThan(200);
  });
});
