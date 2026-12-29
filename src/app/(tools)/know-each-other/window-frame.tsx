/**
 * The Johari window drawn as one: a painted wooden frame whose bars show
 * between the four panes, and at the top of each pane what it is like to look
 * through it. Open lets the sun in, a blind hangs halfway down the blind spot,
 * a curtain is drawn over what is hidden, and behind the last one it is night.
 * All of it is decoration: every pane keeps its heading and its own sentence.
 */

import { useId, type ReactNode } from "react";
import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import type { JohariPane } from "@/lib/know-each-other/johari";

const SUN = nib(
  `${ring(0, 0, 8.4)}M-13.4 -0.4L-18 -0.8M-9.8 9.4L-13 12.6M0 13.6L0.2 18.2M9.8 9.4L12.8 12.8M13.4 -0.2L18 -0.4`,
  2.2,
  3
);
const MOON = "M5.4 -9.4Q-7.6 -9 -8.6 1.4Q-7.4 11.8 4.8 11Q-1.6 6.6 -1.4 0.2Q-0.8 -6.2 5.4 -9.4Z";
const MOON_LINE = nib(MOON, 2, 4);
const STAR = nib("M0 -4.6L0 4.6M-4.4 0L4.4 0", 1.7, 5);
const CORD = nib("M0 6Q1.4 20 0 33", 1.7, 6);

/** What stands at the right of a pane, however wide it is. */
function AtRight({ by, y, children }: { by: number; y: number; children: ReactNode }) {
  return (
    <svg x="100%" y={0} overflow="visible">
      <g transform={`translate(${-by} ${y})`}>{children}</g>
    </svg>
  );
}

function Glass({ pane, id }: { pane: JohariPane; id: string }) {
  switch (pane) {
    case "open":
      return (
        <>
          <rect className="ink-tint ink-fill-info" width="100%" height="100%" />
          <path
            className="ink-rule ink-tone-sub"
            strokeWidth={2}
            d="M14 34L36 10M24 36L42 17M62 34L72 23"
          />
          <AtRight by={32} y={16}>
            <path className="ink-paint ink-fill-paper" d={disc(0, 0, 8.4)} />
            <path className="ink-paint ink-fill-warning" d={disc(0, 0, 8.4)} />
            <path className="ink-fill-ink" d={SUN} />
          </AtRight>
        </>
      );
    case "blind":
      return (
        <>
          {[0, 1, 2, 3].map((i) => (
            <g key={i}>
              <rect
                className="ink-paint ink-fill-accent2"
                y={3 + i * 9}
                width="100%"
                height={7.4}
              />
              <line
                className="ink-rule ink-tone-ink"
                x1={0}
                x2="100%"
                y1={10 + i * 9}
                y2={10.6 + i * 9}
                strokeWidth={1.5}
              />
            </g>
          ))}
          <line className="ink-rule ink-tone-ink" x1={0} x2="100%" y1={2} y2={2} strokeWidth={3} />
          <AtRight by={22} y={0}>
            <path className="ink-fill-ink" d={CORD} />
            <path className="ink-paint ink-fill-paper" d={disc(0, 37, 3.6)} />
            <path className="ink-rule ink-tone-ink" strokeWidth={1.6} d={ring(0, 37, 3.6)} />
          </AtRight>
        </>
      );
    case "hidden":
      return (
        <>
          <pattern id={id} width={26} height={44} patternUnits="userSpaceOnUse">
            <path
              className="ink-paint ink-fill-plum"
              d="M0 7L26 7L26 37Q22 41.4 13 41Q4 41.4 0 37Z"
            />
            <path
              className="ink-rule ink-tone-ink"
              strokeWidth={1.5}
              d="M0 37Q4 41.4 13 41Q22 41.4 26 37M0.8 8Q2 22 0.8 37M13 11Q11 24 13.6 34M20 10Q19 16 20 22"
            />
          </pattern>
          <rect width="100%" height={44} fill={`url(#${id})`} />
          <line
            className="ink-rule ink-tone-ink"
            x1={1}
            x2="100%"
            y1={5.6}
            y2={5}
            strokeWidth={3}
          />
        </>
      );
    case "unknown":
      return (
        <>
          <pattern id={id} width={9} height={9} patternUnits="userSpaceOnUse">
            <path
              className="ink-rule ink-tone-sub"
              strokeWidth={1.2}
              d="M-1 10L10 -1M-1 1L1 -1M8 10L10 8"
            />
          </pattern>
          <rect width="100%" height="100%" fill={`url(#${id})`} />
          <g transform="translate(24 15)">
            <path className="ink-fill-ink" d={STAR} />
          </g>
          <g transform="translate(66 28)">
            <path className="ink-fill-ink" d={STAR} />
          </g>
          <AtRight by={30} y={21}>
            <path className="ink-paint ink-fill-paper" d={disc(-1, 0.6, 14)} />
            <path className="ink-paint ink-fill-warning" d={MOON} />
            <path className="ink-fill-ink" d={MOON_LINE} />
          </AtRight>
        </>
      );
  }
}

/** Beside the first pane of each row, from `sm`: what its row has in common. */
const ROW: Partial<Record<JohariPane, string>> = {
  open: "Picked by others",
  hidden: "Not picked by others",
};

/** One pane: what hangs in it or shows through, then its own words on plain paper. */
export function Pane({ pane, children }: { pane: JohariPane; children: ReactNode }) {
  const id = useId();
  const row = ROW[pane];
  return (
    <div className="relative min-w-0 border-2 border-text bg-card" data-pane={pane}>
      {row && (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 right-full mr-5 hidden rotate-180 truncate text-center text-xs text-sub [writing-mode:vertical-rl] sm:block"
        >
          {row}
        </span>
      )}
      <svg className="pointer-events-none block h-11 w-full" aria-hidden="true" focusable="false">
        <Glass pane={pane} id={id} />
      </svg>
      <div className="space-y-1 px-3 pb-3 pt-1">{children}</div>
    </div>
  );
}

/** The frame, round four panes in the order Open, Blind, Hidden, Unknown. */
export function WindowFrame({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="min-w-0 sm:pl-6">
      <div
        aria-hidden="true"
        className="hidden grid-cols-2 gap-2.5 px-5 pb-1 text-center text-xs text-sub sm:grid"
      >
        <span className="truncate">Picked by {name}</span>
        <span className="truncate">Not picked by {name}</span>
      </div>
      <div className="relative isolate mx-2 rounded-sm border-2 border-text">
        <Wood />
        <div className="grid min-w-0 gap-2.5 p-2.5 sm:grid-cols-2">{children}</div>
      </div>
      <div className="relative isolate -mt-0.5 h-4 rounded-sm border-2 border-text">
        <Wood />
      </div>
    </div>
  );
}

/** Paint in an SVG, so the frame prints like the lines round it. */
function Wood() {
  return (
    <svg
      className="pointer-events-none absolute inset-0 -z-10 h-full w-full"
      aria-hidden="true"
      focusable="false"
    >
      <rect className="ink-paint ink-fill-paper" width="100%" height="100%" />
      <rect className="ink-paint ink-fill-wood" width="100%" height="100%" />
    </svg>
  );
}
