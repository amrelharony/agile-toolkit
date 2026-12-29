import { memo } from "react";
import { achievementRarity } from "@/lib/gamification/celebrations";
import type { Achievement, AchievementCategory } from "@/lib/gamification/types";
import type { Rarity } from "@/lib/notify/inbox";
import { nib } from "@/lib/ink/draft";
import { disc } from "@/lib/ink/pen";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { CATEGORY_EMBLEMS, EMBLEMS, type Emblem } from "./badge-emblems";
import { lobes } from "./lobes";

const PAINT: Record<AchievementCategory, InkTone> = {
  exploration: "moss",
  "tool-mastery": "warning",
  collaboration: "plum",
  flow: "info",
  delivery: "success",
  discovery: "accent3",
  streak: "danger",
  meta: "wood",
  secret: "accent2",
};

/** The medal's middle. */
const AT = [22, 32] as const;

const STAR = lobes(...AT, 18.4, 14, 2.6, { pointed: true });
/** The more a badge is worth, the richer its edge. */
const EDGES: Record<Rarity, string> = {
  common: lobes(...AT, 16.6, 12, 0.35),
  rare: lobes(...AT, 17, 12, 1.3),
  epic: STAR,
  legendary: STAR,
};
const inked = (d: string, seed: number) => nib(d, 2, seed);
const RIMS: Record<Rarity, string> = {
  common: inked(EDGES.common, 3),
  rare: inked(EDGES.rare, 4),
  epic: inked(STAR, 5),
  legendary: inked(STAR, 5),
};
const PLACE = disc(...AT, 17);

const RIBBONS = [
  "M11.4 2.6L20.4 2.2L25 14.6L16.6 17.6Z",
  "M32.8 2.3L23.8 2.4L18.8 14.8L27.6 17.6Z",
].map((d, i) => ({ d, line: nib(d, 1.9, i + 2) }));

/**
 * A badge as a medal on its ribbon, in its category's paint, with a picture of
 * what it is for; one not earned yet is the empty place for it, under its nail.
 * Decorative: the card says the badge's name and whether it is unlocked.
 */
export const BadgeMedal = memo(function BadgeMedal({
  achievement: a,
  unlocked,
  secret = false,
  className,
}: {
  achievement: Pick<Achievement, "id" | "category" | "xp" | "hidden">;
  unlocked: boolean;
  /** Not to be given away: it shows a keyhole. */
  secret?: boolean;
  className?: string;
}) {
  const emblem: Emblem = secret
    ? CATEGORY_EMBLEMS.secret
    : (EMBLEMS[a.id] ?? CATEGORY_EMBLEMS[a.category]);
  const rarity = achievementRarity(a, a.xp);
  const paint = `ink-paint ink-fill-${PAINT[a.category]}`;
  return (
    <svg
      viewBox="0 0 44 52"
      className={cn("ink-still pointer-events-none h-[52px] w-11 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-badge={unlocked ? "earned" : "empty"}
    >
      {unlocked ? (
        <>
          {RIBBONS.map(({ d, line }, i) => (
            <g key={d}>
              <path className="ink-paint ink-fill-paper" d={d} />
              {i > 0 && <path className={paint} d={d} />}
              <path className="ink-fill-ink" d={line} />
            </g>
          ))}
          <path className="ink-shade" d={EDGES[rarity]} transform="translate(1.6 1.8)" />
          <path className="ink-paint ink-fill-paper" d={EDGES[rarity]} />
          <path className={paint} d={EDGES[rarity]} />
          <path className="ink-fill-ink" d={RIMS[rarity]} />
        </>
      ) : (
        <>
          <path
            className="ink-rule ink-tone-sub"
            d="M22 7.8L22 12M19.6 7.6L24.4 7.4"
            strokeWidth={2}
          />
          <path
            className="ink-rule ink-tone-sub"
            d={PLACE}
            strokeWidth={1.4}
            strokeDasharray="3 3.3"
          />
        </>
      )}
      <g
        className={unlocked ? "ink-tone-ink" : "ink-tone-sub"}
        transform={`translate(${AT[0] - 12} ${AT[1] - 12})`}
        fill="none"
        strokeWidth={unlocked ? 1.7 : 1.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {emblem.body?.map((d) => (
          <path key={d} d={d} fill={unlocked ? "var(--card)" : "none"} />
        ))}
        {emblem.line && <path d={emblem.line} />}
      </g>
    </svg>
  );
});
