import { InkArrow } from "@/components/ink/diagram";
import { InkArt } from "@/components/ink/ink-art";
import { PersonBadge } from "@/components/ink/person-badge";
import { BARRIER } from "@/lib/ink/drawings/options/signs";
import { seedFrom } from "@/lib/ink/rng";

/**
 * The team that waits, and an arrow to the one it needs; across a blocker's arrow stands
 * the barrier. Decorative: the card names the one, and the sentence beside it the other.
 */
export function TeamWaits({
  team,
  needs,
  blocked,
}: {
  team: string;
  needs: string;
  /** A blocker, not a dependency. */
  blocked: boolean;
}) {
  const width = blocked ? 68 : 42;
  return (
    <span
      className="pointer-events-none inline-flex shrink-0 items-center"
      aria-hidden="true"
      data-waits={blocked ? "blocked" : "waits"}
    >
      <PersonBadge name={team} />
      <span className="relative inline-flex items-center">
        <svg
          viewBox={`0 0 ${width} 24`}
          width={width}
          height={24}
          className="shrink-0"
          focusable="false"
        >
          <InkArrow
            from={[3, 12]}
            to={[width - 3, 12]}
            head={8}
            seed={seedFrom(`${team} ${needs}`) % 1000}
          />
        </svg>
        {blocked && (
          <InkArt
            drawing={BARRIER}
            still
            prints
            className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-[58%] -translate-y-1/2"
          />
        )}
      </span>
      <PersonBadge name={needs} />
    </span>
  );
}
