/**
 * What the fishbone is drawn with (DNA-SPEC §9, "Inside a tool"): the head round
 * the effect, the spine, its ribs and tail, and the tally of how often a cause
 * came up. All of it is decoration: the boxes and their words say everything.
 * Where each part goes is fishbone.module.css's; a rib or a spine is as long as
 * the room between two boxes, so it is stretched one way only and its line keeps
 * its width.
 */

import type { CSSProperties } from "react";
import { Nib } from "@/components/ink/diagram";
import { draftLine, nib } from "@/lib/ink/draft";
import { dot, ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";
import styles from "./fishbone.module.css";

/** The most categories the fish has room for lying down: three over the spine, three under. */
const ACROSS_MAX = 6;

/** How `n` categories lie on the fish. */
export function fishPlan(n: number): { across: boolean; cols: number; pairs: number } {
  return {
    across: n > 0 && n <= ACROSS_MAX,
    cols: Math.max(1, Math.ceil(n / 2)),
    pairs: Math.max(1, Math.ceil(n / 2)),
  };
}

/** Category `i` of `n`: over or under the spine lying down, left or right of it standing up. */
export function bonePlace(i: number, n: number) {
  const { cols } = fishPlan(n);
  return {
    "data-half": i < cols ? "upper" : "lower",
    "data-side": i % 2 === 0 ? "left" : "right",
    "data-first": i === 0 ? "" : undefined,
    style: {
      "--i": i,
      "--pair": Math.floor(i / 2),
      "--col": (i % cols) + 1,
    } as CSSProperties,
  } as const;
}

/* ── The head ─────────────────────────────────────────────────────────── */

const HEAD = "M7 11C30 -3 86 -2 99 45L83 55L95 65C80 97 34 103 7 89C-1 67 -1 33 7 11Z";

/** Paper, paint and outline, stretched round the words the head holds. */
export function FishHead() {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 -z-10 h-full w-full overflow-visible"
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-paint ink-fill-paper" d={HEAD} />
      <path className="ink-tint ink-fill-danger" d={HEAD} />
      <path
        className="ink-rule ink-tone-ink"
        d={HEAD}
        strokeWidth={2.5}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

const EYE = nib(ring(9, 9, 7, 7, -2, 0.3), 2.2, 3);
const PUPIL = nib(dot(10, 9), 5, 2);

/** The eye keeps its shape: it isn't stretched with the head. */
export function FishEye() {
  return (
    <span className={styles.eye} aria-hidden="true">
      <svg viewBox="0 0 18 18" className="h-full w-full" focusable="false">
        <circle className="ink-paint ink-fill-paper" cx={9} cy={9} r={7} />
        <path className="ink-fill-ink" d={EYE} />
        <path className="ink-fill-ink" d={PUPIL} />
      </svg>
    </span>
  );
}

/* ── The bones ────────────────────────────────────────────────────────── */

const SPINE_DOWN = nib(draftLine(7, 0, 7, 1000, { seed: 4, bow: 1.6 }), 4.4, 3);
const SPINE_ACROSS = nib(draftLine(0, 7, 1000, 7, { seed: 9, bow: 1.6 }), 4.6, 5);
const TAIL_DOWN = "M14.4 2L2.4 32Q14 25.6 26 32.2Z";
const TAIL_ACROSS = "M42 27L4 3.4Q15.4 27.4 4.6 51Z";
const RIB_UPPER = nib("M2 -3Q12.6 46 34 102", 3.4, 2);
const RIB_LOWER = nib("M2 103Q12.6 54 34 -2", 3.4, 6);
const RIB_ASIDE = nib("M-1.6 1.6Q12 4.6 29 25", 3, 4);

function Tail({ d, className, box }: { d: string; className: string; box: string }) {
  return (
    <svg viewBox={box} className={cn("absolute", className)} focusable="false">
      <path className="ink-paint ink-fill-paper" d={d} />
      <path className="ink-tint ink-fill-danger" d={d} />
      <Nib d={d} width={2.6} seed={7} />
    </svg>
  );
}

/** A category that holds no cause yet hangs on a fainter bone. */
const boneTone = (filled: boolean) => (filled ? "ink-fill-ink" : "ink-fill-sub");

/** The bones behind the boxes, for all three ways the fish can lie. */
export function FishBones({ filled }: { filled: readonly boolean[] }) {
  const { across, cols } = fishPlan(filled.length);
  return (
    <>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className={styles.neck}
        aria-hidden="true"
        focusable="false"
        data-fish-neck=""
      >
        <path
          className="ink-rule ink-tone-ink"
          d="M106 48Q50 50 50 101"
          strokeWidth={4}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className={styles.spine} aria-hidden="true">
        <svg
          viewBox="0 0 14 1000"
          preserveAspectRatio="none"
          className="absolute h-[calc(100%-1.5rem)] w-3.5"
          focusable="false"
        >
          <path className="ink-fill-ink" d={SPINE_DOWN} />
        </svg>
        <Tail d={TAIL_DOWN} box="0 0 28 34" className="bottom-0 h-[2.125rem] w-7" />
      </div>
      {across && (
        <div className={styles.across} aria-hidden="true">
          <svg
            viewBox="0 0 1000 14"
            preserveAspectRatio="none"
            className="absolute left-9 top-1/2 h-3.5 w-[calc(100%-3rem)] -translate-y-1/2"
            focusable="false"
          >
            <path className="ink-fill-ink" d={SPINE_ACROSS} />
          </svg>
          <Tail
            d={TAIL_ACROSS}
            box="0 0 44 54"
            className="left-0 top-1/2 h-[3.375rem] w-11 -translate-y-1/2"
          />
          {Array.from({ length: cols }, (_, j) => (
            <div key={j} className={styles.pair}>
              {[j, cols + j].map(
                (i) =>
                  i < filled.length && (
                    <svg
                      key={i}
                      viewBox="0 0 36 100"
                      preserveAspectRatio="none"
                      data-half={i < cols ? "upper" : "lower"}
                      data-rib={i}
                      focusable="false"
                    >
                      <path className={boneTone(filled[i])} d={i < cols ? RIB_UPPER : RIB_LOWER} />
                    </svg>
                  )
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** The rib into one box, while the fish stands up. */
export function FishRib({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 28 28"
      preserveAspectRatio="none"
      className={cn("!mt-0", styles.rib)}
      aria-hidden="true"
      focusable="false"
    >
      <path className={boneTone(filled)} d={RIB_ASIDE} />
    </svg>
  );
}

/* ── How often ────────────────────────────────────────────────────────── */

/** Three gates of five are as many strokes as anybody reads at a glance. */
const GATES_MAX = 3;

/** A count as a check sheet has it: strokes in gates of five, and whether there are more. */
export function tallyOf(count: number): { gates: number[]; more: boolean } {
  const n = Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0;
  const shown = Math.min(n, GATES_MAX * 5);
  return {
    gates: Array.from({ length: Math.ceil(shown / 5) }, (_, g) => Math.min(5, shown - g * 5)),
    more: n > shown,
  };
}

const PITCH = 13;
/** Each gate's strokes, by its row: four uprights, then the slash across them. */
const STROKES = Array.from({ length: GATES_MAX }, (_, g) => {
  const y = g * PITCH + 1;
  return [
    nib(`M2.4 ${y + 0.4}L2 ${y + 10.6}`, 1.9, g * 5 + 1),
    nib(`M6.8 ${y}L6.6 ${y + 10.8}`, 1.9, g * 5 + 2),
    nib(`M11 ${y + 0.6}L11.2 ${y + 10.4}`, 1.9, g * 5 + 3),
    nib(`M15.4 ${y + 0.2}L15.2 ${y + 10.8}`, 1.9, g * 5 + 4),
    nib(`M-0.4 ${y + 9}L18.2 ${y + 1.6}`, 1.9, g * 5 + 5),
  ];
});
/** Before the last gate, in the room the words leave. */
const MORE = nib(
  `M-5.4 ${PITCH * 2 + 3}L-5.4 ${PITCH * 2 + 10}M-8.9 ${PITCH * 2 + 6.5}L-1.9 ${PITCH * 2 + 6.5}`,
  1.8,
  9
);

/** How often a cause came up, as strokes on a check sheet. The number stands beside it. */
export function TallyStrokes({ count }: { count: number }) {
  const { gates, more } = tallyOf(count);
  return (
    <svg
      viewBox="-1 0 20 39"
      className="pointer-events-none ml-1 mt-0.5 w-5 shrink-0 overflow-visible"
      style={{ height: `${Math.max(1, gates.length) * PITCH}px` }}
      preserveAspectRatio="xMinYMin slice"
      aria-hidden="true"
      focusable="false"
      data-tally={gates.join(" ")}
    >
      {gates.map((n, g) =>
        STROKES[g]
          .slice(0, n)
          .map((d, i) => <path key={`${g}-${i}`} className="ink-fill-ink" d={d} />)
      )}
      {more && <path className="ink-fill-sub" d={MORE} data-more="" />}
    </svg>
  );
}
