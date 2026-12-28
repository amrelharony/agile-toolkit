/**
 * What the Management Kit says about people's sorts, Merit Money and Amr's
 * AI (the tools plan's phase 3, P3.7 Wording). lib/site/disclosures
 * re-exports them for the privacy page; components import them from here,
 * never through disclosures.ts. The practices' credit lines and the
 * "independent" sentence live in lib/management-kit/credit.ts.
 *
 * A module of its own so the text ships only with the kit's page. No
 * imports. Each line is true for a visitor (saved in this browser only) and
 * for the signed-in owner (boards, sorts and value sets sync to the
 * account; Merit Money saves nothing). Drafts the owner approves (D4, D6,
 * D14).
 */

/** Beside Ask Amr for decision areas, shown only while it will send. */
export const AREAS_AI_LINE =
  "Ask Amr sends this board's note and its decision areas, and suggests more. It never suggests a level: the team decides that. Nothing is added until you accept it.";

/** Beside Ask Amr what it looks like, shown only while it will send. */
export const BEHAVIOURS_AI_LINE =
  "Ask Amr sends the values you agreed, their meanings, this set's note and the lines it already has, and suggests what each value looks like at work. Nothing is added until you accept it.";

/** Under the ticks for who handed in a Merit Money slip, asked when fewer came in than people. */
export const MERIT_WRITERS_NOTE =
  "Only who handed one in, never what they gave. It's never saved, and the export leaves the points out: beside the shares they would show it.";

/** Under Merit Money's pool. */
export const MERIT_POOL_NOTE =
  "This splits a number by the shares, for example a bonus pool. Whether it means money is your team's call; the toolkit pays no one.";

/** Above Merit Money's boxes. */
export const MERIT_SLIPS_NOTE =
  "Type each paper slip and click Add slip: it's added to the totals and the boxes clear. Whoever types sees each slip, so pick someone the team trusts, or add the slips up on paper and use Totals only. The page shows the totals from 3 slips, in name order, and saves nothing, so copy or download them before you leave.";

/** Under the person field on Motivators. */
export const PERSON_SORT_NOTE =
  "A sort with a name says what matters to that person. Save one under a name only if they agree, and delete it when they ask. It's saved in this browser, and in your account too when you're signed in. An AI agent you connect sees only how many sorts there are and, from 3 sorts, the team's average order, never a name or one person's order.";

/** Under the team values heading. */
export const TEAM_VALUES_KICKOFF_NOTE =
  "Your Team Canvas in Kickoff keeps its own list under What we hold to. Agreeing values here doesn't change it, so copy them across if you want one list.";

/** Under the person field on Values: what a connected AI agent sees of values sorts (chain C23; owner approval, D14). */
export const VALUES_SORT_NOTE =
  "A sort with a name says what matters to that person. Save one under a name only if they agree, and delete it when they ask. It's saved in this browser, and in your account too when you're signed in. An AI agent you connect sees only how many sorts there are and, from 3 sorts with a top five, how many top fives hold each value, never a name or one person's sort.";

/** Over Merit Money's totals: how many slips they're from, and the floor they show from. */
export function meritTotalsLine(slips: number, minSlips: number): string {
  return `From ${slips} ${slips === 1 ? "slip" : "slips"}, in name order. They show from ${minSlips} slips.`;
}

// Chains append their own constants below this line.
