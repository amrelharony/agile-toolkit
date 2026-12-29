import { Fragment } from "react";
import { PoleFlag } from "@/components/ink/ruler";
import { InkArt } from "@/components/ink/ink-art";
import { levelArt } from "@/components/strategy-map/level-art";
import { draftArrow, nib } from "@/lib/ink/draft";
import type { StrategyMap } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { sentText } from "./markdown";
import { impactPaths, pathStops } from "./view";

/** The ways to the next stop: across to one beside it, down to one under it. */
const SEEDS = [1, 2, 3, 4];
const inked = (x1: number, y1: number, x2: number, y2: number, seed: number) => {
  const { shaft, head } = draftArrow(x1, y1, x2, y2, { seed, head: 7 });
  return [nib(shaft, 2.2, seed), nib(head, 2.2, seed)];
};
const ACROSS = SEEDS.map((seed) => inked(3, 12, 45, 12, seed));
const DOWN = SEEDS.map((seed) => inked(10, 2, 10, 22, seed));

function Way({ focus, seed }: { focus: boolean; seed: number }) {
  const pen = focus ? "ink-fill-accent" : "ink-fill-ink";
  return (
    <>
      <svg
        viewBox="0 0 20 24"
        className="ml-2.5 h-6 w-5 @2xl:hidden"
        aria-hidden="true"
        focusable="false"
      >
        {DOWN[seed % DOWN.length].map((d) => (
          <path key={d} className={pen} d={d} />
        ))}
      </svg>
      <svg
        viewBox="0 0 48 24"
        className="hidden h-6 w-12 justify-self-center @2xl:block"
        aria-hidden="true"
        focusable="false"
      >
        {ACROSS[seed % ACROSS.length].map((d) => (
          <path key={d} className={pen} d={d} />
        ))}
      </svg>
    </>
  );
}

/** The way nobody has walked yet: from the last stop there is, all the way to the empty place. */
function OpenWay({ from }: { from: number }) {
  return (
    <>
      <span
        className="ml-5 h-6 w-0 border-l-2 border-dashed border-sub @2xl:hidden"
        aria-hidden="true"
      />
      <span
        className={cn(
          "ml-2 hidden border-t-2 border-dashed border-sub @2xl:col-end-5 @2xl:block",
          from > 1 ? "@2xl:col-start-4" : "@2xl:col-start-2"
        )}
        aria-hidden="true"
        data-open=""
      />
    </>
  );
}

/**
 * Every path from the goal, the focus path first, with where each deliverable
 * went. A path is a way with three stops: who, how, what. A way that has no
 * deliverable yet ends at an empty place.
 */
export function PathsView({ map }: { map: StrategyMap }) {
  const paths = impactPaths(map).filter((p) => p.actor);
  if (paths.length === 0) {
    return <p className="text-sm text-sub">No paths yet: add an actor under the goal.</p>;
  }
  return (
    <ul className="space-y-2.5 @container" aria-label="Paths">
      {paths.map((p, row) => {
        const stops = pathStops(p);
        const went = p.deliverable ? sentText(p.deliverable) : "";
        return (
          <li
            key={p.key}
            className={cn(
              "ink-box grid grid-cols-1 items-center px-3 py-2.5 text-sm text-text @2xl:grid-cols-[minmax(0,2fr)_3.5rem_minmax(0,3fr)_3.5rem_minmax(0,3fr)]",
              p.focus && "border-[2.5px] border-accent"
            )}
          >
            {stops.map((stop, i) => (
              <Fragment key={stop.node.id}>
                {i > 0 && (
                  <>
                    <span className="sr-only"> → </span>
                    <Way focus={p.focus} seed={row * 2 + i} />
                  </>
                )}
                <span className="flex min-w-0 items-center gap-2.5">
                  <InkArt
                    drawing={levelArt(map.format, stop.node.level)}
                    still
                    className="h-10 w-10 shrink-0"
                  />
                  <span className="min-w-0 break-words">{stop.title}</span>
                </span>
              </Fragment>
            ))}
            {p.focus && (
              <span className="ml-[3.125rem] inline-flex items-end gap-1 text-xs text-accent @2xl:col-start-3 print:ml-0">
                <PoleFlag color="var(--pigment-accent)" className="shrink-0" />
                Work on this first
              </span>
            )}
            {p.deliverable ? (
              <span
                className={cn(
                  "ml-[3.125rem] text-xs text-sub @2xl:col-start-5 print:ml-0",
                  // A stamp lies askew: clear of the line above it.
                  went && "mt-1.5"
                )}
              >
                {went ? (
                  <span className="ink-stamp text-success">Went to: {went}</span>
                ) : (
                  "Not sent yet"
                )}
              </span>
            ) : (
              <>
                <OpenWay from={stops.length} />
                <span className="rounded-lg border-2 border-dashed border-sub px-3 py-2.5 text-xs text-sub @2xl:col-end-6">
                  No deliverable yet
                </span>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
