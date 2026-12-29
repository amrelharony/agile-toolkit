import { InkArt } from "@/components/ink/ink-art";
import { draftArrow, draftBox, nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { LIGHT_VALUE, votesMean, votesTotal } from "@/lib/health-check/score";
import { DIMENSION_ART, OWN_DIMENSION } from "@/lib/ink/drawings/options/health-check";
import type {
  HealthDimensionScore,
  HealthTrafficLight,
  HealthVotes,
} from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/*
 * The drawn parts of a health check: the lamps a dimension is rated with, the
 * coloured cards its votes were, how it moved, and the small light of a saved
 * check. All decorative but SmallLight, which names its light.
 */

export const LIGHT_LABEL: Record<HealthTrafficLight, string> = {
  green: "Green",
  yellow: "Yellow",
  red: "Red",
};

const PAINT: Record<HealthTrafficLight, string> = {
  green: "var(--success)",
  yellow: "var(--warning)",
  red: "var(--danger)",
};

/* ── One lamp of a row's light ─────────────────────────────────────────── */

const LAMP = nib(ring(18, 18, 10.4, 10.4, -2.2, 0.28), 2.4, 3);
/** What a lit lamp throws: it says "on" where its colour can't be told. */
const RAYS = Array.from({ length: 8 }, (_, i) => {
  const a = (Math.PI / 4) * i + 0.2;
  const [x, y] = [Math.cos(a), Math.sin(a)];
  const at = (r: number) => `${(18 + x * r).toFixed(1)} ${(18 + y * r).toFixed(1)}`;
  return `M${at(13.8)}L${at(16.6)}`;
}).join("");

export function Lamp({ light, lit }: { light: HealthTrafficLight; lit: boolean }) {
  return (
    <svg
      viewBox="0 0 36 36"
      // Smaller on a phone, where the three stand in one row only just.
      className="pointer-events-none h-7 w-7 shrink-0 @[22rem]:h-9 @[22rem]:w-9"
      aria-hidden="true"
      focusable="false"
      data-lamp={lit ? "on" : "off"}
    >
      <circle cx={18} cy={18} r={10} fill="var(--card)" />
      {/* Off, it keeps a trace of its colour, so a light can be chosen by it. */}
      <circle cx={18} cy={18} r={10} fill={PAINT[light]} opacity={lit ? 1 : 0.22} />
      {lit && (
        <>
          <path
            d="M12.4 15.6Q13.4 11.8 17 11.4"
            fill="none"
            stroke="white"
            strokeOpacity={0.75}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
          <path className="ink-rule" d={RAYS} stroke={PAINT[light]} strokeWidth={2.2} />
        </>
      )}
      <path className={lit ? "ink-fill-ink" : "ink-fill-sub"} d={LAMP} />
    </svg>
  );
}

/* ── A saved check's light ─────────────────────────────────────────────── */

const CASE = draftBox(1, 1, 14, 32, { seed: 3, r: 5 });
const PLACE: Record<HealthTrafficLight, number> = { red: 7.8, yellow: 17, green: 26.2 };

/**
 * A saved light, small enough for a table: red on top, green below, so its place
 * tells it apart as well as its colour. A dash where the check had none.
 */
export function SmallLight({ light }: { light: HealthTrafficLight | null }) {
  if (!light) return <span className="text-sub">—</span>;
  return (
    <svg
      viewBox="0 0 16 34"
      className="h-[2.125rem] w-4 shrink-0"
      role="img"
      aria-label={LIGHT_LABEL[light]}
      focusable="false"
      data-lit={light}
    >
      <title>{LIGHT_LABEL[light]}</title>
      <path d={CASE} fill="var(--card)" stroke="var(--text)" strokeWidth={1.5} />
      {(["red", "yellow", "green"] as const).map((l) => (
        <circle
          key={l}
          cx={8}
          cy={PLACE[l]}
          r={l === light ? 4.7 : 2}
          fill={l === light ? PAINT[l] : "var(--rule)"}
        />
      ))}
    </svg>
  );
}

/* ── The votes, as the cards people hold up ────────────────────────────── */

/** More votes than this stay a bar: that many cards can't be counted. */
export const CARDS_MAX = 15;

const CARD = draftBox(1.2, 1.2, 13.6, 19.6, { seed: 5, r: 2.4 });
const CARD_LINE = nib(CARD, 1.7, 3);

/** A card a vote, green first; its spot stands where its lamp would. */
export function VoteCards({ votes }: { votes: HealthVotes }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1" aria-hidden="true">
      {(["green", "yellow", "red"] as const).map((l) =>
        votes[l] > 0 ? (
          <span key={l} className="inline-flex gap-0.5" data-votes={`${l}:${votes[l]}`}>
            {Array.from({ length: votes[l] }, (_, i) => (
              <svg key={i} viewBox="0 0 16 22" className="h-[1.375rem] w-4" focusable="false">
                <path d={CARD} fill={PAINT[l]} />
                <path
                  d={disc(8, l === "red" ? 6 : l === "yellow" ? 11 : 16, 2.3)}
                  fill="var(--card)"
                />
                <path className="ink-fill-ink" d={CARD_LINE} />
              </svg>
            ))}
          </span>
        ) : null
      )}
    </span>
  );
}

/* ── How a dimension moved ─────────────────────────────────────────────── */

export interface MoveEnds {
  from: HealthTrafficLight;
  to: HealthTrafficLight;
  /** What each is worth, 0 (red) to 1 (green). */
  start: number;
  end: number;
}

/**
 * What the last check's light and today's are worth, for the slope between them.
 * Under one light the votes may have moved: then each is worth its votes' average.
 */
export function moveEnds(
  before: HealthDimensionScore | undefined,
  now: HealthTrafficLight,
  votes: HealthVotes | undefined,
  votesOnly = false
): MoveEnds | null {
  if (!before) return null;
  const from = before.light;
  const byVotes = votesOnly && votesTotal(before.votes) > 0 && votesTotal(votes) > 0;
  return {
    from,
    to: now,
    start: (byVotes ? votesMean(before.votes) : null) ?? LIGHT_VALUE[from],
    end: (byVotes ? votesMean(votes) : null) ?? LIGHT_VALUE[now],
  };
}

/** How far today's light stands above or below the last one: red to green is the whole of it. */
const CLIMB = 17;

/** The last check's light, today's, and the way from one to the other. */
export function MoveMark({ from, to, start, end }: MoveEnds) {
  const half = ((end - start) * CLIMB) / 2;
  const [y1, y2] = [15 + half, 15 - half];
  const long = Math.hypot(34, y2 - y1);
  const [ux, uy] = [34 / long, (y2 - y1) / long];
  const arrow = draftArrow(7 + ux * 7.6, y1 + uy * 7.6, 41 - ux * 8, y2 - uy * 8, {
    seed: 4,
    head: 6.5,
    bow: 0.6,
  });
  return (
    <svg
      viewBox="0 0 48 30"
      className="pointer-events-none h-[1.875rem] w-12 shrink-0"
      aria-hidden="true"
      focusable="false"
      data-move={`${from}-${to}`}
    >
      <path className="ink-fill-ink" d={nib(arrow.shaft, 2, 3)} />
      <path className="ink-fill-ink" d={nib(arrow.head, 2, 5)} />
      {(
        [
          [7, y1, from],
          [41, y2, to],
        ] as const
      ).map(([x, y, light]) => (
        <circle
          key={x}
          cx={x}
          cy={y}
          r={5}
          fill={PAINT[light]}
          stroke="var(--text)"
          strokeWidth={1.5}
        />
      ))}
    </svg>
  );
}

/* ── What a dimension is about ─────────────────────────────────────────── */

export function DimensionPicture({
  name,
  custom = false,
  className,
}: {
  name: string;
  custom?: boolean;
  className?: string;
}) {
  const art = custom ? OWN_DIMENSION : (DIMENSION_ART[name] ?? OWN_DIMENSION);
  return <InkArt drawing={art} still rich className={cn("h-11 w-11 shrink-0", className)} />;
}
