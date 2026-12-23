import { plural } from "@/lib/charts/chart-text";
import type { RelaxableFilter } from "./filter";

/** The filters by the names on the page, for "remove the … filter". */
export const FILTER_NAME: Record<RelaxableFilter, string> = {
  people: "People",
  maxMinutes: "Time",
  energy: "Energy",
  category: "Category",
  favoritesOnly: "Favorites only",
};

export interface IcebreakerVerdictInput {
  /** Activities offered. */
  matches: number;
  /** Headcount filtered on; null for any size. */
  people: number | null;
  /** "Up to N minutes"; null for any length. */
  maxMinutes: number | null;
  /** Matches left out because they were used in the last two weeks. */
  hiddenRecent: number;
  /** When nothing matches: the filter that would bring the most back. */
  relax?: { filter: RelaxableFilter; count: number } | null;
  /**
   * People holds a number the filter can't use (its field shows why), so
   * `people` is null: said, rather than reading as "any size" on purpose.
   */
  peopleInvalid?: boolean;
}

/** The verdict with group size left out because People can't be used. */
const IGNORED_PEOPLE = "People isn't a number the filter can use, so group size is ignored";

/**
 * The one-sentence answer above the cards: how many activities fit the
 * group and the time, what "used recently" hides, and with no match, which
 * filter to relax. A People value the filter can't use is named as
 * ignored, and Random Pick waits for it (the page disables it).
 */
export function icebreakerVerdict(input: IcebreakerVerdictInput): string {
  const text = verdictText(input);
  if (!input.peopleInvalid) return text;
  const rest = text.replace("your filters", "your other filters");
  const pick = input.matches > 0 ? " Fix People to use Random Pick." : "";
  return `${IGNORED_PEOPLE}: ${rest.charAt(0).toLowerCase()}${rest.slice(1)}${pick}`;
}

function verdictText({
  matches,
  people,
  maxMinutes,
  hiddenRecent,
  relax,
}: IcebreakerVerdictInput): string {
  const time = maxMinutes !== null ? `in up to ${plural(maxMinutes, "minute")}` : "";
  const fits = (n: number) => (n === 1 ? "fits" : "fit");
  const scope = [people !== null ? plural(people, "person", "people") : "", time]
    .filter(Boolean)
    .join(" ");

  if (matches === 0) {
    if (hiddenRecent > 0) {
      return hiddenRecent === 1
        ? "The only match was used in the last two weeks."
        : `All ${hiddenRecent} matches were used in the last two weeks.`;
    }
    const lead = scope ? `Nothing fits ${scope}` : "Nothing matches your filters";
    if (!relax) return `${lead}. Clear the filters to see every activity.`;
    return `${lead}. Remove the ${FILTER_NAME[relax.filter]} filter to see ${relax.count}.`;
  }

  const what = plural(matches, "activity", "activities");
  const lead = scope
    ? `${what} ${fits(matches)} ${scope}`
    : `${what} ${matches === 1 ? "matches" : "match"} your filters`;
  if (hiddenRecent === 0) return `${lead}.`;
  return `${lead}; ${hiddenRecent} used in the last two weeks ${hiddenRecent === 1 ? "is" : "are"} hidden.`;
}
