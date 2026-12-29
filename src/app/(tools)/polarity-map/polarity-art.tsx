import type { CSSProperties, ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { draftLine } from "@/lib/ink/draft";
import { FEAR, PURPOSE } from "@/lib/ink/drawings/options/polarity-map";
import { cn } from "@/lib/utils";

/**
 * The polarity map as it is drawn on a wall: two poles side by side, what is
 * good about each above the line, what goes wrong below it, and the one loop
 * that runs through all four. All of it decorative: the lists keep their words.
 */

const W = 800;
const H = 128;
const [CX, CY] = [W / 2, H / 2];

/** Down one pole's bad side and up into the other's good one: the strand that lies on top. */
const OVER = `M215 116C290 116 340 98 ${CX} ${CY}C460 30 510 12 585 12`;
const LOOP =
  `M${CX} ${CY}C340 30 290 12 215 12C130 12 72 34 72 64C72 94 130 116 215 116` +
  `C290 116 340 98 ${CX} ${CY}C460 30 510 12 585 12C670 12 728 34 728 64C728 94 670 116 585 116` +
  `C510 116 460 98 ${CX} ${CY}Z`;

/**
 * Which way it runs: out over each good side, back under each bad one. The loop is
 * drawn as wide as its map, so a head is made wider where that squeezes it.
 */
const heads = (wide: number) =>
  [
    [215, 12, -1],
    [215, 116, 1],
    [585, 12, 1],
    [585, 116, -1],
  ]
    .map(([x, y, dir]) => {
      const [back, notch, tip] = [-9, -5, 12].map((d) => x + d * wide * dir);
      return `M${back} ${y - 10.5}Q${notch} ${y} ${back} ${y + 10.5}L${tip} ${y}Z`;
    })
    .join("");
const WAY = heads(1);
const WAY_SMALL = heads(2);

const LINE_OF_ZERO = draftLine(0, CY, W, CY, { seed: 6, bow: 1.4 });

/**
 * The ground over the line and under it, as solid colours: two pieces of it may
 * then overlap by a hair, where a seam would show between them.
 */
export const GROUND: Readonly<Record<"good" | "bad", string>> = {
  good: "color-mix(in srgb, var(--success) 10%, var(--card))",
  bad: "color-mix(in srgb, var(--danger) 10%, var(--card))",
};

const PAINT: CSSProperties = {
  stroke: "var(--tool-pigment, var(--pigment-warning))",
  opacity: 1,
};
const EVEN = { vectorEffect: "non-scaling-stroke" as const };

function Strand({ d }: { d: string }) {
  return (
    <>
      <path className="ink-rule ink-tone-ink" d={d} strokeWidth={11} {...EVEN} />
      <path className="ink-rule ink-tone-paper" d={d} strokeWidth={6.5} {...EVEN} />
      <path className="ink-paint fill-none" d={d} strokeWidth={6.5} style={PAINT} {...EVEN} />
    </>
  );
}

/** The middle of the map: the line between good and bad, and the loop across it. */
export function PolarityLoop({
  small = false,
  className,
}: {
  /** In the small map beside the form. */
  small?: boolean;
  className?: string;
}) {
  const sheet = {
    viewBox: `0 0 ${W} ${H}`,
    preserveAspectRatio: "none",
    className: "absolute inset-0 h-full w-full overflow-visible",
    focusable: false,
  };
  return (
    <div className={cn("pointer-events-none", className)} aria-hidden="true" data-loop="">
      <svg {...sheet}>
        <path d={`M0 -2H${W}V${CY}H0Z`} style={{ fill: GROUND.good }} />
        <path d={`M0 ${CY}H${W}V${H + 2}H0Z`} style={{ fill: GROUND.bad }} />
        <path className="ink-rule ink-tone-ink" d={LINE_OF_ZERO} strokeWidth={1.75} {...EVEN} />
      </svg>
      {/* The same border the panes have, so the line between the poles runs on without a step. */}
      <span className="absolute inset-y-0 left-0 w-1/2 border-r-[1.75px] border-text" />
      <svg {...sheet}>
        <Strand d={LOOP} />
        <Strand d={OVER} />
        <path className="ink-fill-ink" d={small ? WAY_SMALL : WAY} />
      </svg>
    </div>
  );
}

/** The plus over the good side, the minus over the bad one. */
export function PoleSign({ good, className }: { good: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("h-6 w-6 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
    >
      <path
        className={cn("ink-rule", good ? "ink-tone-success" : "ink-tone-danger")}
        d={
          good ? "M12.2 4Q11.6 12 12 20.4M3.8 12.2Q12 11.6 20.4 12" : "M3.8 12.4Q12 11.4 20.4 12.2"
        }
        strokeWidth={4}
      />
    </svg>
  );
}

/** What stands over both poles, or under them: the purpose they share, the fear. */
export function OverBoth({ kind, children }: { kind: "purpose" | "fear"; children: ReactNode }) {
  return (
    <div className="flex items-center justify-center gap-3">
      <InkArt
        drawing={kind === "purpose" ? PURPOSE : FEAR}
        still
        rich
        className="h-12 w-12 shrink-0"
      />
      <div
        className="ink-note min-w-0 px-3 py-1.5 text-sm text-text [overflow-wrap:anywhere]"
        style={
          {
            "--note": kind === "purpose" ? "var(--pigment-success)" : "var(--pigment-danger)",
          } as CSSProperties
        }
      >
        {children}
      </div>
    </div>
  );
}

/**
 * The map before there is one: what goes where, with the poles as they are being
 * typed. The form beside it names all of this, so none of it is read out.
 */
export function BlankMap({
  left,
  right,
  className,
}: {
  left: string;
  right: string;
  className?: string;
}) {
  const pane = "flex items-center justify-center gap-1.5 px-2 py-2.5 text-xs text-text";
  return (
    <div className={className} aria-hidden="true">
      <div className="mx-auto mb-1 flex max-w-sm items-end justify-center">
        <InkArt drawing={PURPOSE} still rich className="h-11 w-11" />
      </div>
      <div className="relative mx-auto grid max-w-sm grid-cols-2 overflow-hidden rounded-md border-[1.75px] border-text bg-card">
        <div className="relative col-span-2 row-start-2 grid h-24 grid-cols-2">
          <PolarityLoop small className="absolute inset-0" />
          {[left, right].map((name, k) => (
            <span
              key={k}
              className={cn(
                "relative flex min-w-0 items-center justify-center",
                k === 0 ? "pl-8 pr-6" : "pl-6 pr-8"
              )}
            >
              {name.trim() ? (
                <span className="line-clamp-2 max-w-full hyphens-auto bg-card px-0.5 text-center text-xs font-bold text-text [overflow-wrap:anywhere]">
                  {name}
                </span>
              ) : (
                <span className="h-5 w-16 rounded border border-dashed border-sub bg-card" />
              )}
            </span>
          ))}
        </div>
        {[true, false].map((good) => (
          <div
            key={String(good)}
            className={cn(
              "relative col-span-2 grid grid-cols-2",
              good ? "row-start-1" : "row-start-3"
            )}
            style={{ backgroundColor: good ? GROUND.good : GROUND.bad }}
          >
            {[0, 1].map((k) => (
              <span key={k} className={cn(pane, k === 0 && "border-r-[1.75px] border-text")}>
                <PoleSign good={good} className="h-4 w-4" />
                {good ? "Upsides" : "Downsides"}
              </span>
            ))}
          </div>
        ))}
      </div>
      <div className="mx-auto mt-1.5 flex max-w-sm items-start justify-center">
        <InkArt drawing={FEAR} still rich className="h-11 w-11" />
      </div>
    </div>
  );
}
