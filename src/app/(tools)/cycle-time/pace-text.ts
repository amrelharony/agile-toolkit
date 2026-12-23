import type { ItemPace } from "@/lib/flow";

/** "4 of 6 this old did", "No, it is past it", or why there is no answer. */
export function chanceText(pace: ItemPace | undefined): string {
  if (!pace) return "—";
  if (pace.missed) return "No, already past it";
  if (!pace.chance) return "Too few got this old to say";
  return `${pace.chance.made} of ${pace.chance.of} that got this old did`;
}
