import { Medal } from "@/components/ink/medal";
import { PersonBadge } from "@/components/ink/person-badge";
import { draftLine, nib } from "@/lib/ink/draft";
import type { QuizBoardRow } from "@/lib/realtime/quiz-room/protocol";
import { cn } from "@/lib/utils";
import { pointsText } from "./points-text";

/** More people than this tied into the top three don't fit side by side on a phone. */
export const PODIUM_MAX = 4;

type Place = 1 | 2 | 3;

/** How high each place's step stands, in px: by the place alone, so a tie stands level. */
const STEPS: Record<"md" | "lg", Record<Place, number>> = {
  md: { 1: 96, 2: 72, 3: 50 },
  lg: { 1: 136, 2: 100, 3: 68 },
};
/** The step's top edge, above its face. */
const LIP = 7;

/** One step's lines, drawn 100 wide and stretched over its column. */
function stepLines(height: number, seed: number) {
  const side = (x: number, k: number) => draftLine(x, 0, x, height, { seed: seed + k, bow: 0.5 });
  return {
    outline: `${side(0, 1)}${draftLine(0, 0, 100, 0, { seed: seed + 2, bow: 1 })}${side(100, 3)}`,
    lip: draftLine(0, LIP, 100, LIP, { seed: seed + 5, bow: 0.8 }),
  };
}
const LINES = {
  md: { 1: stepLines(96, 1), 2: stepLines(72, 9), 3: stepLines(50, 17) },
  lg: { 1: stepLines(136, 3), 2: stepLines(100, 11), 3: stepLines(68, 19) },
} as const;
const FLOOR = nib(draftLine(2, 3, 398, 3.4, { seed: 8, bow: 1.4 }), 3, 4);

function Step({ place, size, own }: { place: Place; size: "md" | "lg"; own?: boolean }) {
  const height = STEPS[size][place];
  const { outline, lip } = LINES[size][place];
  return (
    <svg
      viewBox={`0 0 100 ${height}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-paint ink-fill-paper" d={`M0 0H100V${height}H0Z`} />
      <path
        className="ink-paint"
        d={`M0 ${LIP}H100V${height}H0Z`}
        style={{ fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 0.42 }}
      />
      <path
        className="ink-rule ink-tone-ink"
        d={lip}
        strokeWidth={1.4}
        vectorEffect="non-scaling-stroke"
      />
      <path
        className={cn("ink-rule", own ? "ink-tone-accent" : "ink-tone-ink")}
        d={outline}
        strokeWidth={own ? 3 : 2.2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** First in the middle, second on its left, the rest to its right. The list itself stays in order. */
const ORDER = ["order-2", "order-1", "order-3", "order-4"] as const;

/**
 * The end of a quiz: everyone in the first three places standing on a podium,
 * each step as high as its place. A list in order of place, with the place
 * written for a screen reader; with fewer than three people the steps left over
 * stand empty.
 */
export function QuizPodium({
  rows,
  selfId,
  size = "md",
}: {
  /** The rows ranked 1 to 3, best first, at most `PODIUM_MAX`. */
  rows: readonly QuizBoardRow[];
  selfId?: string;
  size?: "md" | "lg";
}) {
  const lg = size === "lg";
  const empty = ([1, 2, 3] as const).slice(rows.length);
  return (
    <div className={cn("min-w-0 pt-1", lg ? "max-w-3xl" : "max-w-lg")}>
      <ol className="flex min-w-0 items-end">
        {rows.map((r, i) => {
          const you = r.id === selfId;
          const place = Math.min(3, Math.max(1, r.rank)) as Place;
          return (
            <li
              key={r.id}
              className={cn(
                "flex min-w-0 flex-1 flex-col items-center text-center",
                ORDER[i] ?? "order-last"
              )}
            >
              <span className="sr-only">{r.rank}.</span>
              <span
                className={cn(
                  "max-w-full px-1 font-medium text-text [overflow-wrap:anywhere]",
                  lg ? "text-xl" : "text-sm"
                )}
              >
                {r.name}
                {you && <span className="font-normal text-sub"> (you)</span>}
              </span>
              <span
                className={cn("max-w-full px-1 font-data text-text", lg ? "text-lg" : "text-xs")}
              >
                {pointsText(r.points)}
              </span>
              <PersonBadge
                name={r.name}
                className={cn("mt-1.5", lg ? "h-14 w-14 text-lg" : "h-10 w-10 text-sm")}
              />
              <span
                className="relative flex w-full items-center justify-center"
                style={{ height: STEPS[size][place], paddingTop: LIP }}
              >
                <Step place={place} size={size} own={you} />
                <Medal
                  place={place}
                  className={cn("relative", lg ? "h-14 w-[3.04rem]" : "h-10 w-[2.17rem]")}
                />
              </span>
            </li>
          );
        })}
        {empty.map((place) => (
          <li
            key={place}
            className={cn("relative min-w-0 flex-1", ORDER[place - 1])}
            style={{ height: STEPS[size][place] }}
            aria-hidden="true"
            data-empty-step={place}
          >
            <Step place={place} size={size} />
          </li>
        ))}
      </ol>
      <svg
        viewBox="0 0 400 7"
        preserveAspectRatio="none"
        className="pointer-events-none -mt-0.5 block h-[7px] w-full overflow-visible"
        aria-hidden="true"
        focusable="false"
      >
        <path className="ink-fill-ink" d={FLOOR} />
      </svg>
    </div>
  );
}
