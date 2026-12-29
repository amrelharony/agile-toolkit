import { useMemo, type CSSProperties, type ReactNode } from "react";
import {
  percentText,
  pointsText,
  rateText,
  resultDigits,
  type ConversionAnalysis,
} from "@/lib/experiments/ab";
import type { AbTestPlan } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import {
  bellPath,
  edgePath,
  planBells,
  resultBells,
  shareOf,
  ticksOf,
  type Bell,
  type Scale,
} from "./bell-math";

const pct = (share: number) => `${Math.round(share * 100_000) / 1000}%`;
const B_PAINT: CSSProperties = { fill: "var(--tool-pigment, var(--pigment-accent))" };

/** The picture's sheet: 1000 across, one unit to a pixel down, so a pen line stays a line. */
function Sheet({ height, children }: { height: number; children: ReactNode }) {
  return (
    <svg
      viewBox={`0 0 1000 ${height}`}
      preserveAspectRatio="none"
      className="absolute inset-0 h-full w-full overflow-visible"
      focusable="false"
    >
      {children}
    </svg>
  );
}

function Pen({
  d,
  width = 2,
  sub = false,
  dashed = false,
}: {
  d: string;
  width?: number;
  sub?: boolean;
  dashed?: boolean;
}) {
  return (
    <path
      className={cn("ink-rule", sub ? "ink-tone-sub" : "ink-tone-ink")}
      d={d}
      strokeWidth={width}
      strokeDasharray={dashed ? "1 6" : undefined}
      vectorEffect="non-scaling-stroke"
    />
  );
}

/**
 * A curve: its line, a thin coat over all of it, and a full one between `from`
 * and `to` (the interval, or the share the test is made to catch).
 */
function Hill({
  bell,
  scale,
  top,
  base,
  version,
  full,
}: {
  bell: Bell;
  scale: Scale;
  top: number;
  base: number;
  version: "a" | "b";
  full?: { from?: number; to?: number };
}) {
  const all = bellPath(bell, scale, { top, base });
  const part = full && bellPath(bell, scale, { ...full, top, base });
  if (!all) return null;
  const isA = version === "a";
  return (
    <>
      <path
        className={cn("ink-tint", isA && "ink-fill-sub")}
        style={isA ? undefined : B_PAINT}
        d={all.area}
      />
      {part && (
        <path
          className={cn("ink-paint", isA && "ink-fill-sub")}
          // Grey is a strong paint: a thinner coat of it stands beside the colour.
          style={isA ? { opacity: 0.35 } : B_PAINT}
          d={part.area}
        />
      )}
      <Pen d={all.line} width={2.25} />
    </>
  );
}

/**
 * The two versions' names by their peaks: the lower one's ends at its peak and the
 * higher one's starts there, so they never lie over each other.
 */
function Names({ a, b, textA, textB }: { a: number; b: number; textA?: string; textB?: string }) {
  const swap = b < a;
  const name = (letter: string, text: string | undefined, at: number, before: boolean) => (
    <span
      className="absolute top-0 whitespace-nowrap text-xs leading-4 text-text"
      style={
        before
          ? { right: `clamp(5.5rem, calc(${pct(1 - at)} + 5px), calc(100% - 5rem))` }
          : { left: `clamp(5.5rem, calc(${pct(at)} + 5px), calc(100% - 5rem))` }
      }
    >
      <span className="font-bold">{letter}</span>
      {text && <span className="font-data"> {text}</span>}
    </span>
  );
  return (
    <>
      {name("A", textA, a, !swap)}
      {name("B", textB, b, swap)}
    </>
  );
}

interface Mark {
  /** Its place, as a share of the width. */
  at: number;
  /** Which one it is, counted from zero. */
  n: number;
  text: string;
}

/** The numbers under a line. When they'd crowd a phone, every other place keeps its own. */
function Numbers({ top, marks }: { top: number; marks: Mark[] }) {
  const tight = marks.reduce((n, m) => n + m.text.length, 0) > 28;
  return (
    <>
      {marks
        .filter((m) => !tight || m.n % 2 === 0)
        .map((m) => (
          <span
            key={m.n}
            // Its paper stands clear of a dotted line that comes down to it.
            className="absolute -mt-[3px] -translate-x-1/2 bg-card px-0.5 py-[3px] font-data text-xs leading-none text-sub"
            style={{ left: pct(m.at), top }}
          >
            {m.text}
          </span>
        ))}
    </>
  );
}

const TOP = 22;
const BASE = 92;
const WORDS = 128;
const BAR = 158;
const FOOT = 172;

/** How a difference is painted: which way it went, or plain while it can't be told. */
const BAR_PAINT = { better: "bg-success", worse: "bg-danger", unclear: "bg-sub" } as const;

/**
 * The counts, drawn: how sure each version's rate is (the full coat is its
 * interval), and under them what B adds to A on the same scale, its zero right
 * under A's peak. A bar clear of that line is a difference. The words and the
 * table beside it say all of it.
 */
export function ResultBells({
  result: r,
  held,
}: {
  result: ConversionAnalysis;
  /** The result can't be read yet: nothing is painted as won or lost. */
  held: boolean;
}) {
  const { a, b, scale } = useMemo(() => resultBells(r), [r]);
  const x = (v: number) => shareOf(scale, v);
  const digits = resultDigits(r);
  const { rates, points } = useMemo(() => {
    const up = ticksOf(scale);
    const across = ticksOf(scale, r.a.rate);
    const places = Math.max(0, -Math.floor(Math.log10(up.step * 100) + 1e-9));
    const mark = (v: number, n: number, text: string): Mark[] => {
      const at = shareOf(scale, v);
      return at > 0.04 && at < 0.96 ? [{ at, n, text }] : [];
    };
    return {
      // A rate stops at 0 and at 100%.
      rates: up.at
        .filter(({ v }) => v > -1e-9 && v < 1 + 1e-9)
        .flatMap(({ v, n }) => mark(v, n, rateText(v, places))),
      points: across.at.flatMap(({ v, n }) => mark(v, n, pointsText(v - r.a.rate, places))),
    };
  }, [scale, r.a.rate]);
  const [dl, dh] = r.differenceInterval;
  const paint = BAR_PAINT[held ? "unclear" : r.outcome];
  const zero = x(r.a.rate) * 1000;
  const peak = x(r.b.rate) * 1000;
  return (
    <div
      className="relative max-w-2xl [print-color-adjust:exact]"
      style={{ height: 194 }}
      aria-hidden="true"
      data-bells=""
    >
      <Sheet height={194}>
        <Hill
          bell={a}
          scale={scale}
          top={TOP}
          base={BASE}
          version="a"
          full={{ from: r.a.interval[0], to: r.a.interval[1] }}
        />
        <Hill
          bell={b}
          scale={scale}
          top={TOP}
          base={BASE}
          version="b"
          full={{ from: r.b.interval[0], to: r.b.interval[1] }}
        />
        <Pen
          d={[
            ...r.a.interval.map((v) => edgePath(a, scale, v, TOP, BASE)),
            ...r.b.interval.map((v) => edgePath(b, scale, v, TOP, BASE)),
          ].join("")}
          width={1.5}
        />
        <Pen d={`M0 ${BASE}H1000`} />
        <Pen d={rates.map((t) => `M${t.at * 1000} ${BASE}v5`).join("")} width={1.5} />
        <Pen d={`M${zero} ${TOP}V${FOOT}`} dashed width={2.25} />
        <Pen d={`M${peak} ${TOP}V${BAR}`} dashed sub width={1.75} />
        <Pen d={`M0 ${FOOT}H1000`} sub width={1.5} />
        <Pen d={points.map((t) => `M${t.at * 1000} ${FOOT}v4`).join("")} sub width={1.5} />
      </Sheet>
      <Names
        a={x(r.a.rate)}
        b={x(r.b.rate)}
        textA={rateText(r.a.rate, digits)}
        textB={rateText(r.b.rate, digits)}
      />
      <Numbers top={BASE + 9} marks={rates} />
      <span
        className="absolute left-0 bg-card pr-1 text-xs leading-4 text-sub"
        style={{ top: WORDS }}
      >
        Difference, B − A
      </span>
      <span
        className="absolute right-0 bg-card pl-1 font-data text-xs font-bold leading-4 text-text"
        style={{ top: WORDS }}
      >
        {pointsText(r.difference, digits)} <span>points</span>
      </span>
      <span
        className={cn(
          "absolute h-2.5 -translate-y-1/2 rounded-full border-[1.75px] border-text",
          paint
        )}
        style={{
          top: BAR,
          left: pct(x(r.a.rate + dl)),
          width: pct((dh - dl) / (scale.max - scale.min)),
        }}
        data-difference=""
      />
      <span
        className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-text bg-card"
        style={{ top: BAR, left: pct(x(r.b.rate)) }}
      />
      <Numbers top={FOOT + 8} marks={points} />
    </div>
  );
}

const PLAN_BASE = 88;

/** A stretch under the curves, and what the form calls it. */
function Stretch({ from, to, children }: { from: number; to: number; children: ReactNode }) {
  return (
    <span
      className="absolute flex justify-center border-x-2 border-t-2 border-text pt-0.5 text-xs leading-4 text-sub"
      style={{ top: PLAN_BASE + 7, left: pct(from), width: `calc(${pct(to - from)} - 3px)` }}
    >
      <span className="whitespace-nowrap">{children}</span>
    </span>
  );
}

/**
 * The plan, drawn: A's curve if nothing changes and B's if the change is real, as
 * far apart as this confidence and power ask for. Past the line B is called
 * different: the red tails are how often that is wrong, B's full coat how often
 * the change is found.
 */
export function PlanBells({
  confidence,
  power,
  sided,
  direction,
  rateA,
  rateB,
}: Pick<AbTestPlan, "confidence" | "power" | "sided" | "direction"> & {
  /** The rates, once the plan can be read. */
  rateA?: string;
  rateB?: string;
}) {
  const { a, b, scale, line, other } = useMemo(
    () => planBells({ confidence, power, sided, direction }),
    [confidence, power, sided, direction]
  );
  const x = (v: number) => shareOf(scale, v);
  const up = line > 0;
  const past = up ? { from: line } : { to: line };
  const wrong = [
    bellPath(a, scale, { ...past, top: TOP, base: PLAN_BASE }),
    other === null
      ? null
      : bellPath(a, scale, {
          ...(up ? { to: other } : { from: other }),
          top: TOP,
          base: PLAN_BASE,
        }),
  ];
  const far = other ?? (up ? scale.min : scale.max);
  return (
    <div className="relative max-w-2xl" style={{ height: 118 }} aria-hidden="true" data-bells="">
      <Sheet height={118}>
        <Hill bell={b} scale={scale} top={TOP} base={PLAN_BASE} version="b" full={past} />
        <Hill bell={a} scale={scale} top={TOP} base={PLAN_BASE} version="a" />
        {wrong.map((w, i) => w && <path key={i} d={w.area} fill="var(--danger)" />)}
        <Pen d={`M0 ${PLAN_BASE}H1000`} />
        {[line, other].map(
          (v) =>
            v !== null && (
              <Pen key={v} d={`M${x(v) * 1000} ${TOP}V${PLAN_BASE + 8}`} dashed width={2.25} />
            )
        )}
      </Sheet>
      <Names a={x(a.at)} b={x(b.at)} textA={rateA} textB={rateB} />
      <Stretch from={Math.min(x(line), x(far))} to={Math.max(x(line), x(far))}>
        Confidence {percentText(confidence)}
      </Stretch>
      <Stretch from={up ? x(line) : 0} to={up ? 1 : x(line)}>
        Power {percentText(power)}
      </Stretch>
    </div>
  );
}
