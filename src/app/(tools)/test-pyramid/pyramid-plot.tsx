/**
 * The suite as a building: a slab of stone for every layer, centred one on the
 * other, each as wide as its share of the whole. A healthy suite makes a
 * pyramid, and a bad one stands there as the cone or the hourglass it is.
 */

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Nib } from "@/components/ink/diagram";
import { draftBox, draftLine } from "@/lib/ink/draft";
import { TEST_LAYERS, TEST_LAYER_LABEL, type LayerShares } from "@/lib/quality/pyramid";
import type { TestLayerRuntime } from "@/lib/stores/workspace-types";
import { count, minutes, shareText } from "./view";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const TOP_DOWN = [...TEST_LAYERS].reverse();

interface Slab {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where a layer's slab stands, `row` counted from the top: its width is exactly its share. */
export function slabOf(share: number, row: number, w: number, h: number): Slab {
  const part = Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 0;
  return { x: (w * (1 - part)) / 2, y: (h * row) / 3, w: w * part, h: h / 3 };
}

/**
 * A pyramid's own outline on the same scale. Its three layers, equally high,
 * are 1 to 3 to 5 wide, so with a base of two thirds they come to one whole.
 * Only its two sides: the line under the lowest row is its base.
 */
const idealOutline = (w: number, h: number) =>
  `M${w / 2} 1L${(w * 5) / 6} ${h}M${w / 2} 1L${w / 6} ${h}`;

/** The joints between a slab's stones: one course over the other, half a stone along. */
function joints({ x, y, w, h }: Slab, seed: number): string {
  const [stone, middle] = [46, y + h / 2];
  if (w < 14) return "";
  const upright = (top: number, from: number) => {
    const n = Math.max(0, Math.ceil((w - from - 8) / stone));
    return Array.from({ length: n }, (_, i) => x + from + i * stone)
      .filter((at) => at > x + 8 && at < x + w - 8)
      .map((at) => `M${at.toFixed(1)} ${(top + 3).toFixed(1)}V${(top + h / 2 - 3).toFixed(1)}`);
  };
  return [
    draftLine(x + 2, middle, x + w - 2, middle, { seed, bow: 0.8 }),
    ...upright(y, 30),
    ...upright(middle, 53),
  ].join("");
}

const Slabs = memo(function Slabs({
  shares,
  w,
  h,
}: {
  shares: LayerShares | null;
  w: number;
  h: number;
}) {
  return (
    <>
      <path
        className="ink-rule ink-tone-sub"
        d={idealOutline(w, h)}
        strokeWidth={1.6}
        strokeDasharray="7 6"
        data-ideal=""
      />
      {shares &&
        TOP_DOWN.map((layer, row) => {
          const slab = slabOf(shares[layer], row, w, h);
          // No tests, no stone; the sliver of one test in a thousand is still a line.
          if (slab.w <= 0) return null;
          const inset = { ...slab, y: slab.y + 1.5, h: slab.h - 3 };
          const width = Math.max(1, slab.w);
          const d = draftBox(slab.x, inset.y, width, inset.h, {
            seed: row + 3,
            r: Math.min(4, width / 3),
            bow: 0.7,
          });
          return (
            <g key={layer} data-slab={layer} data-width={slab.w.toFixed(1)}>
              <path className="ink-fill-paper" d={d} />
              <path
                className="ink-paint"
                d={d}
                style={{ fill: "var(--tool-pigment, var(--pigment-accent))" }}
              />
              <path
                className="ink-rule ink-tone-sub"
                d={joints(inset, row + 5)}
                strokeWidth={1.3}
              />
              <Nib d={d} width={width < 6 ? 1.6 : 2.4} seed={row + 3} />
            </g>
          );
        })}
    </>
  );
});

export function PyramidPlot({
  counts,
  runtime,
  shares,
  percents,
}: {
  counts: LayerShares;
  runtime?: TestLayerRuntime | null;
  /** By the weighting in use; none when there is nothing to share out. */
  shares: LayerShares | null;
  percents: LayerShares | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Before the page has a layout to measure.
  const [{ w, h }, setSize] = useState({ w: 420, h: 216 });
  useIsomorphicLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const read = () => {
      const [w, h] = [box.clientWidth, box.clientHeight];
      if (w > 0 && h > 0) setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(read);
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  // The same three numbers, the same picture: a key press in a form redraws nothing.
  const { unit, integration, e2e } = shares ?? { unit: -1, integration: -1, e2e: -1 };
  const drawn = useMemo(
    () => (unit < 0 ? null : { unit, integration, e2e }),
    [unit, integration, e2e]
  );

  return (
    <div className="relative">
      <ol className="grid auto-rows-fr" aria-label="Layers, top of the pyramid first">
        {TOP_DOWN.map((l) => {
          const time = runtime?.[l];
          return (
            <li
              key={l}
              className="flex min-h-16 flex-col justify-center gap-0.5 border-b border-border sm:min-h-[4.5rem]"
            >
              <span className="w-28 text-xs font-semibold text-text sm:w-44 sm:text-sm">
                {TEST_LAYER_LABEL[l]}
              </span>
              <span className="flex w-28 flex-wrap gap-x-2 font-data text-xs sm:w-44">
                <span className="text-text">{count(counts[l])}</span>
                {typeof time === "number" && <span className="text-sub">{minutes(time)}</span>}
                <span className="text-sub">({shareText(percents ? percents[l] : null)})</span>
              </span>
            </li>
          );
        })}
      </ol>
      <div className="absolute inset-y-0 left-32 right-1 sm:left-48" aria-hidden="true">
        {/* No wider than this, or the layers lie there like steps. */}
        <div ref={ref} className="relative mx-auto h-full max-w-[34rem]">
          <svg
            viewBox={`0 0 ${w} ${h}`}
            // On paper the box is narrower than the one measured: the slabs still fill their rows.
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full overflow-visible"
            focusable="false"
          >
            <Slabs shares={drawn} w={w} h={h} />
          </svg>
        </div>
      </div>
    </div>
  );
}
