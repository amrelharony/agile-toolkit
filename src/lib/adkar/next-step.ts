/**
 * ADKAR's two lens next steps (the tools plan's phase 3, P3.10), for the
 * `adkar` rule in lib/tools/next-steps to append after its own two:
 *
 *   - adkar-experiment-review: a Lean Change experiment past its Look back
 *     on day and not done → look back on it;
 *   - adkar-curve-low: a group whose latest change curve reading is Low
 *     point → check in with them.
 *
 * Kept apart from ./lean-change and ./curve so the rule's table, which
 * every tool page loads, carries no labels or templates. Example
 * initiatives are left out, as the rule leaves them out.
 */

import type { AdkarInitiative } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { isExampleId } from "@/lib/utils/example-id";
import { dayText } from "./read";

/** At most this many characters of a typed name in a label. */
const NAME_MAX = 60;

const short = (text: string): string => {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > NAME_MAX ? `${one.slice(0, NAME_MAX - 1).trimEnd()}…` : one;
};

/** The two lens steps, at most one of each, for the initiatives as normalised. */
export function adkarLensSteps(initiatives: readonly AdkarInitiative[], today: string): NextStep[] {
  if (!today) return [];
  const real = initiatives.filter((i) => !isExampleId(i.id));
  const steps: NextStep[] = [];

  // The experiment waiting longest past its Look back on day.
  const due = real
    .flatMap((i) =>
      (i.leanChange?.experiments ?? [])
        .filter((e) => e.stage !== "done" && e.reviewOn && e.reviewOn < today)
        .map((e) => ({ i, e, on: e.reviewOn as string }))
    )
    .sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
  const [first] = due;
  if (first) {
    steps.push({
      id: "adkar-experiment-review",
      label: `Look back on “${short(first.e.text)}”`,
      detail: `Its look-back day for “${short(first.i.name)}” was ${dayText(first.on)}. Note what you learned, then keep, adapt or drop it.`,
      href: "/adkar",
    });
  }

  // A group whose latest reading is the low point.
  for (const i of real) {
    const low = (i.groups ?? []).find((g) => {
      const curve = g.curve ?? [];
      return curve.length > 0 && curve[curve.length - 1].stage === "low";
    });
    if (!low) continue;
    const name = low.name.trim() || "the group";
    steps.push({
      id: "adkar-curve-low",
      label: `Check in with ${short(name)} on “${short(i.name)}”`,
      detail:
        "Their latest place on the change curve is Low point. Listen first, and agree one small next step together.",
      href: "/adkar",
    });
    break;
  }
  return steps;
}
