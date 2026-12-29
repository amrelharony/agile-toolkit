import { Fragment, useMemo, type CSSProperties, type ReactNode } from "react";
import {
  CHECKLIST,
  COG_UNDER_LENS,
  QUERY_SIGNPOST,
  TANGLE,
  TIPPING_DESK,
} from "@/lib/ink/drawings/options/cynefin";
import { draftBox } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { mulberry32, r1 } from "@/lib/ink/rng";
import { PIGMENT_VAR, type InkDrawing, type InkTone } from "@/lib/ink/types";
import type { CynefinDomain } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/**
 * Cynefin's own map, laid under the board: Complex and Complicated above,
 * Chaotic and Clear below, wavy borders between them, a cliff where Clear
 * drops into Chaotic, and Confused in the middle of it all. The regions grow
 * with their problems, so the ground is drawn in bands that stretch, one to a
 * row of the board; only their widths are fixed. All of it is decorative.
 */

export const DOMAIN_ART: Readonly<Record<CynefinDomain, InkDrawing>> = {
  clear: CHECKLIST,
  complicated: COG_UNDER_LENS,
  complex: TANGLE,
  chaotic: TIPPING_DESK,
  confused: QUERY_SIGNPOST,
};

/** Each domain's paint, on the map and on its notes. */
export const DOMAIN_PAINT: Readonly<Record<CynefinDomain, InkTone>> = {
  clear: "success",
  complicated: "info",
  complex: "accent",
  chaotic: "danger",
  confused: "plum",
};

const TINT: Readonly<Record<CynefinDomain, string>> = {
  clear: "ink-tint ink-fill-success",
  complicated: "ink-tint ink-fill-info",
  complex: "ink-tint ink-fill-accent",
  chaotic: "ink-tint ink-fill-danger",
  confused: "ink-tint ink-fill-plum",
};

/** What colours a domain's sticky notes (globals.css `.ink-note`). */
export function noteStyle(domain: CynefinDomain): CSSProperties {
  return { "--note": PIGMENT_VAR[DOMAIN_PAINT[domain]] } as CSSProperties;
}

/** A pen line that keeps its width while its band is stretched. */
function Border({ d, width = 2.2 }: { d: string; width?: number }) {
  return (
    <path
      className="ink-rule ink-tone-ink"
      d={d}
      strokeWidth={width}
      vectorEffect="non-scaling-stroke"
    />
  );
}

/* ── The board's ground, where there is width for it ─────────────────── */

const TOP_WAVE = "C514 16 526 32 509 50C490 68 485 84 500 100";
const LEFT_WAVE = "C70 34 130 62 210 58C290 54 330 36 400 44C440 48.6 470 50 500 50";
const RIGHT_WAVE = "C540 50 570 61 620 56C690 49 740 66 810 60C880 54 940 44 1000 52";

/** The cliff between Chaotic and Clear: a broken edge, hatched down the side it falls to. */
function cliff(steps: number): { edge: string; hatch: string } {
  const rand = mulberry32(17);
  const step = 100 / steps;
  let edge = "";
  let hatch = "";
  for (let i = 1; i <= steps; i++) {
    const y = i * step;
    const x = i === steps ? 500 : 500 + (rand() - 0.5) * 14;
    edge += `L${r1(x)} ${r1(y)}`;
    if (i === steps) break;
    const reach = i % 2 ? 20 : 12;
    hatch += `M${r1(x - 3)} ${r1(y)}L${r1(x - reach - rand() * 5)} ${r1(y + step * (reach / 26))}`;
  }
  return { edge, hatch };
}

const BAND = "pointer-events-none hidden h-full w-full overflow-visible @xl:col-span-2 @xl:block";

/** The ground of the whole board; `rows` is how many problems its lower regions hold. */
export function MapGround({ rows }: { rows: number }) {
  const { edge, hatch } = useMemo(() => cliff(Math.min(60, 12 + rows * 5)), [rows]);
  const band = (row: string, children: ReactNode) => (
    <svg
      viewBox="0 0 1000 100"
      preserveAspectRatio="none"
      className={cn(BAND, row)}
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
  return (
    <>
      {band(
        "@xl:col-start-1 @xl:row-start-1",
        <>
          <path className={TINT.complex} d={`M3 1.4Q250 0 494 0${TOP_WAVE}L2 100Q5 50 3 1.4Z`} />
          <path
            className={TINT.complicated}
            d={`M998 1Q750 2.4 494 0${TOP_WAVE}L998 100Q995 50 998 1Z`}
          />
          <Border d={`M494 0${TOP_WAVE}`} />
        </>
      )}
      {band(
        "@xl:col-start-1 @xl:row-start-2",
        <>
          <path className={TINT.complex} d={`M0 46${LEFT_WAVE}L500 0L2 0Z`} />
          <path className={TINT.chaotic} d={`M0 46${LEFT_WAVE}L500 100L2 100Z`} />
          <path className={TINT.complicated} d={`M500 50${RIGHT_WAVE}L998 0L500 0Z`} />
          <path className={TINT.clear} d={`M500 50${RIGHT_WAVE}L998 100L500 100Z`} />
          <Border d={`M0 46${LEFT_WAVE}${RIGHT_WAVE}`} />
          <Border d="M500 0L500 100" />
        </>
      )}
      {band(
        "@xl:col-start-1 @xl:row-start-3",
        <>
          <path className={TINT.chaotic} d={`M500 0${edge}Q250 99 3 98.6Q5 50 2 0Z`} />
          <path className={TINT.clear} d={`M500 0${edge}Q750 98 997 99Q995 50 998 0Z`} />
          <Border d={`M500 0${edge}`} width={2.6} />
          <Border d={hatch} width={1.6} />
        </>
      )}
    </>
  );
}

// Every part ends upright, so the three meet without a corner at any height.
const ISLAND_TOP =
  "M1.6 64C1.6 38 4 20 16 11C30 1 42 8 56 4C74 0 88 4 95 19C98.4 32 98.8 46 98.8 64";
const ISLAND_LEFT = "M1.6 0C1.6 24 0 34 0.2 52C0.4 72 1.8 78 1.8 100";
const ISLAND_RIGHT = "M98.8 0C98.8 26 100.2 36 99.8 54C99.4 74 98.6 78 98.6 100";
const ISLAND_FOOT =
  "M1.8 0C1.8 24 4 44 17 54C30 64 44 57 59 60C76 64 90 55 96 38C98.4 26 98.6 14 98.6 0";

/** What Confused lies on: an island over the four borders. Only its sides stretch. */
export function IslandGround() {
  const part = (place: string, height: number, paint: string, lines: string) => (
    <svg
      viewBox={`0 0 100 ${height}`}
      preserveAspectRatio="none"
      className={cn("pointer-events-none absolute inset-x-0 w-full overflow-visible", place)}
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-paint ink-fill-paper" d={paint} />
      <path className={TINT.confused} d={paint} />
      <Border d={lines} />
    </svg>
  );
  return (
    <span className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
      <span className="absolute inset-x-[4%] inset-y-10 bg-card" />
      {part("top-0 h-16", 64, `${ISLAND_TOP}Z`, ISLAND_TOP)}
      {part(
        "bottom-16 top-16 h-[calc(100%-8rem)]",
        100,
        "M1.6 0C1.6 24 0 34 0.2 52C0.4 72 1.8 78 1.8 100L98.6 100C98.6 78 99.4 74 99.8 54C100.2 36 98.8 26 98.8 0Z",
        ISLAND_LEFT + ISLAND_RIGHT
      )}
      {part("bottom-0 h-16", 64, `${ISLAND_FOOT}Z`, ISLAND_FOOT)}
    </span>
  );
}

/* ── The same ground on a phone: one region under the other ──────────── */

const EDGE_WAVE = "C50 4 90 5 140 9C190 13 230 14 280 8C330 3 360 5 400 8";

/** One region's coat, and its wavy border with the region above. Where it is narrow only. */
export function RegionGround({ domain, above }: { domain: CynefinDomain; above?: CynefinDomain }) {
  return (
    <>
      <svg
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full @xl:hidden"
        aria-hidden="true"
        focusable="false"
      >
        <rect className={TINT[domain]} width="100%" height="100%" />
      </svg>
      {above && (
        <svg
          viewBox="0 0 400 16"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-x-0 -top-2 -z-10 h-4 w-full @xl:hidden"
          aria-hidden="true"
          focusable="false"
        >
          <rect className="ink-paint ink-fill-paper" width="400" height="16" />
          <path className={TINT[above]} d={`M0 7${EDGE_WAVE}L400 0L0 0Z`} />
          <path className={TINT[domain]} d={`M0 7${EDGE_WAVE}L400 16L0 16Z`} />
          <Border d={`M0 7${EDGE_WAVE}`} />
        </svg>
      )}
    </>
  );
}

/* ── The map in miniature, beside a suggestion ───────────────────────── */

const FRAME = draftBox(4, 4, 152, 112, { seed: 5, r: 9 });
const NORTH = "C84 15 87 23 82 32C79 37 78 40 80 46";
const SOUTH = "L76.5 82L80 89L75.5 96L79 103L76 109L77 116";
const WEST = "C18 52 32 66 46 61C50 60 54 60 58 60";
const EAST = "C114 64 124 54 138 58C144 60 150 57 156 59";
const ISLE = "M58 60C56 48 67 43 80 44C94 43 104 50 102 61C102 72 92 78 80 77C66 78 58 71 58 60Z";

const REGION: Readonly<Record<CynefinDomain, string>> = {
  complex: `M4 58${WEST}L80 60L80 46C78 40 79 37 82 32C87 23 84 15 80 4L13 4Q4 4 4 13Z`,
  complicated: `M80 4${NORTH}L80 60L102 60${EAST}L156 13Q156 4 147 4Z`,
  chaotic: `M4 58${WEST}L80 60L80 76${SOUTH}L13 116Q4 116 4 107Z`,
  clear: `M80 76${SOUTH}L147 116Q156 116 156 107L156 59C150 57 144 60 138 58C124 54 114 64 102 60L80 60Z`,
  confused: ISLE,
};

/** Where the pin's point stands in each region. */
const PIN: Readonly<Record<CynefinDomain, readonly [number, number]>> = {
  complex: [41, 46],
  complicated: [120, 46],
  chaotic: [40, 104],
  clear: [118, 104],
  confused: [80, 72],
};

function Pin({ at: [x, y] }: { at: readonly [number, number] }) {
  const d = `M${x} ${y}C${x - 3} ${y - 8} ${x - 10} ${y - 11} ${x - 9.6} ${y - 18}C${x - 8} ${y - 27.6} ${x + 8} ${y - 27.6} ${x + 9.6} ${y - 18}C${x + 10} ${y - 11} ${x + 3} ${y - 8} ${x} ${y}Z`;
  return (
    <>
      <path className="ink-paint ink-fill-paper" d={d} />
      <path className="ink-paint ink-fill-warning" d={d} />
      <path className="ink-rule ink-tone-ink" d={d} strokeWidth={2.4} />
      <path className="ink-paint ink-fill-paper" d={disc(x, y - 17, 3.4)} />
      <path className="ink-rule ink-tone-ink" d={ring(x, y - 17, 3.4)} strokeWidth={2} />
    </>
  );
}

/** The five regions, and a pin in the one the answers point to (none yet: all blank). */
export function DomainMiniature({
  lit,
  className,
}: {
  lit: CynefinDomain | null;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 160 120"
      className={cn("pointer-events-none shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-lit={lit ?? ""}
    >
      <path className="ink-paint ink-fill-paper" d={FRAME} />
      {lit && lit !== "confused" && (
        <path className={`ink-paint ink-fill-${DOMAIN_PAINT[lit]}`} d={REGION[lit]} />
      )}
      <path
        className="ink-rule ink-tone-ink"
        strokeWidth={2.2}
        d={`M80 4${NORTH}M80 76${SOUTH}M4 58${WEST}M102 60${EAST}`}
      />
      <path
        className="ink-rule ink-tone-ink"
        strokeWidth={1.6}
        d="M74 83L68 84M77 89.6L70 91M73 97L66.6 98.4M76.4 104L70 105"
      />
      <path className="ink-paint ink-fill-paper" d={ISLE} />
      {lit === "confused" && <path className="ink-paint ink-fill-plum" d={ISLE} />}
      <path className="ink-rule ink-tone-ink" strokeWidth={2.2} d={ISLE} />
      <path className="ink-rule ink-tone-ink" strokeWidth={2.4} d={FRAME} />
      {lit && <Pin at={PIN[lit]} />}
    </svg>
  );
}

/* ── How a domain is worked ──────────────────────────────────────────── */

/** Arrow-shaped cards that fit into each other: the first is flat behind. */
const FIRST_STEP = "M2.4 2.6L87 2L98 14.2L87.4 26L2 25.6Z";
const NEXT_STEP = "M2.4 2.4L87.4 2.2L98 13.8L87 26L2 25.8L12 14.2Z";

/**
 * A recipe such as "Probe → Sense → Respond. Run safe-to-fail experiments.",
 * its steps on arrows in a row. The words are the same text as before; the
 * arrows typed between them are only hidden from the eye.
 */
export function RecipeSteps({ recipe, tint }: { recipe: string; tint: CynefinDomain }) {
  const end = recipe.indexOf(". ");
  const steps = end < 0 ? [] : recipe.slice(0, end).split(" → ");
  if (steps.length < 2) return <>{recipe}</>;
  return (
    <>
      <span className="mb-1 mt-0.5 flex">
        {steps.map((step, i) => (
          <Fragment key={step}>
            {i > 0 && <span className="sr-only"> → </span>}
            <span
              className={cn(
                "relative isolate inline-flex h-7 items-center pr-4 text-xs font-semibold text-text",
                i === 0 ? "pl-2.5" : "-ml-1.5 pl-4"
              )}
            >
              <svg
                viewBox="0 0 100 28"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 -z-10 h-full w-full overflow-visible"
                aria-hidden="true"
                focusable="false"
              >
                <path className="ink-paint ink-fill-paper" d={i === 0 ? FIRST_STEP : NEXT_STEP} />
                <path className={TINT[tint]} d={i === 0 ? FIRST_STEP : NEXT_STEP} />
                <Border d={i === 0 ? FIRST_STEP : NEXT_STEP} width={1.75} />
              </svg>
              {step}
            </span>
          </Fragment>
        ))}
        <span className="sr-only">. </span>
      </span>
      {recipe.slice(end + 2)}
    </>
  );
}
