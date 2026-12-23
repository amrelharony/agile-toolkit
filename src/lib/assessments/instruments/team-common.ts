/**
 * What Team Assessments' checks share (the tools plan's P3.1): their
 * scales, the band helpers each dimension's moves go through, the Zombie
 * Scrum areas both of its sets use, and the round-robin order statements
 * reach phones in. Not an instrument: it has no catalog line, and only the
 * instrument files import it. All our own words.
 *
 * The band edges are the engine's (`defaultBands`, equal thirds of the
 * scale), so a score reads the same way in every check; only the words and
 * the small moves change. Pure, type imports aside only `bands.ts`.
 */

import type { VoteScale } from "@/lib/realtime/vote-room/protocol";
import { defaultBands } from "../bands";
import type { AssessmentNextTool } from "../next-tools";
import type { AssessmentBand, AssessmentDimension, AssessmentItem } from "../types";

/** A scale with its values 1 to N, in order. */
function scale(id: string, labels: readonly string[]): VoteScale {
  return { id, points: labels.map((label, i) => ({ value: i + 1, label })) };
}

/** Agreement, five points (the words of Psych Safety's scale, written out so nothing imports it). */
export const AGREE_5 = scale("agree-5", [
  "Strongly disagree",
  "Disagree",
  "Neither agree nor disagree",
  "Agree",
  "Strongly agree",
]);

/** Agreement, seven points (the Culture check). */
export const AGREE_7 = scale("agree-7", [
  "Strongly disagree",
  "Disagree",
  "Somewhat disagree",
  "Neither agree nor disagree",
  "Somewhat agree",
  "Agree",
  "Strongly agree",
]);

/** How often it's true: fits a team's "we" statements and a stakeholder's "I" ones. */
export const TRUE_5 = scale("true-5", [
  "Never true",
  "Rarely true",
  "Sometimes true",
  "Mostly true",
  "Always true",
]);

/** How reliably a zone's skills show. */
export const FLUENCY_4 = scale("fluency-4", [
  "Not yet",
  "Sometimes",
  "Usually",
  "Even under pressure",
]);

/** How far something is in place. */
export const EXTENT_5 = scale("extent-5", ["Not at all", "A little", "Partly", "Mostly", "Fully"]);

/** How often a coach sees a signal (Levels of conflict). */
export const SIGNAL_3 = scale("signal-3", ["Not seen", "Now and then", "Often"]);

/** A small thing to try, and the tool that helps with it (one of ASSESSMENT_NEXT_TOOLS). */
export type Move = readonly [next: string, toolId?: AssessmentNextTool];

const moveOf = ([next, toolId]: Move): Pick<AssessmentBand, "next" | "toolId"> =>
  toolId ? { next, toolId } : { next };

/** The top band's move on every team check: keep what works. */
export const KEEP_NEXT =
  "Write down what makes this work, so the team keeps it when people change.";

/**
 * The engine's three bands ("Needs attention", "Mixed", "Strong") with a
 * dimension's own moves: `low` on the first, `mid` on the second and
 * KEEP_NEXT on the third.
 */
export function teamBands(s: VoteScale, low: Move, mid: Move): AssessmentBand[] {
  const [a, b, c] = defaultBands(s);
  return [
    { ...a, ...moveOf(low) },
    { ...b, ...moveOf(mid) },
    { ...c, next: KEEP_NEXT },
  ];
}

/**
 * A stage's bands, on the same edges: how much the team sounds like it.
 * `notLike` is the move on the first band, `like` on the other two.
 */
export function stageBands(s: VoteScale, notLike: Move, like: Move): AssessmentBand[] {
  const [a, b, c] = defaultBands(s);
  return [
    {
      min: a.min,
      max: a.max,
      label: "Not much like us",
      meaning: "Few of these signs show.",
      ...moveOf(notLike),
    },
    {
      min: b.min,
      max: b.max,
      label: "Partly like us",
      meaning: "Some of these signs show.",
      ...moveOf(like),
    },
    {
      min: c.min,
      max: c.max,
      label: "Very like us",
      meaning: "Most of these signs show.",
      ...moveOf(like),
    },
  ];
}

/** A fluent zone's band label (the verdict reads it). */
export const FLUENT_LABEL = "Fluent";
/** The label of a zone whose skills are habits, but not yet under pressure (the verdict reads it). */
export const USUAL_LABEL = "Usual, not yet under pressure";
/** The fluent band's move. */
export const FLUENT_NEXT =
  "Write down what keeps this zone strong, so it lasts through a busy patch.";
/** The usual band's move. */
export const USUAL_NEXT =
  "Ask which of these skills slips first in a busy week, and practise that one on purpose.";

/** From here up ("Usually"), a zone's band needs each of its skills. */
export const FLUENCY_EVERY_ITEM = 3;

/**
 * A zone's three bands on FLUENCY_4: not yet fluent below "Usually"; usual
 * from it; fluent from halfway to "Even under pressure". The model calls a
 * team fluent only in what it still does under pressure, and the scale
 * asks just that.
 */
export function fluencyBands(s: VoteScale, notYet: Move): AssessmentBand[] {
  const { value: min } = s.points[0];
  const { value: max } = s.points[s.points.length - 1];
  return [
    {
      min,
      max: FLUENCY_EVERY_ITEM,
      label: "Not yet fluent",
      meaning: "Not every one of these skills shows reliably yet.",
      ...moveOf(notYet),
    },
    {
      min: FLUENCY_EVERY_ITEM,
      max: 3.5,
      label: USUAL_LABEL,
      meaning: "These skills usually show, but not yet when the pressure is on.",
      next: USUAL_NEXT,
    },
    {
      min: 3.5,
      max,
      label: FLUENT_LABEL,
      meaning: "These skills show even under pressure.",
      next: FLUENT_NEXT,
    },
  ];
}

/** A conflict level's "signals present" band label (the conflict reader reads it). */
export const PRESENT_LABEL = "Present";

/**
 * A conflict level's two bands on SIGNAL_3: not clear below "Now and then",
 * present from it, with the level's move on the present band.
 */
export function signalBands(s: VoteScale, present: Move): AssessmentBand[] {
  const { value: min } = s.points[0];
  const { value: max } = s.points[s.points.length - 1];
  return [
    {
      min,
      max: 2,
      label: "Not clear",
      meaning: "On average, these signals show less than now and then.",
    },
    {
      min: 2,
      max,
      label: PRESENT_LABEL,
      meaning: "These signals show now and then, or often.",
      ...moveOf(present),
    },
  ];
}

/**
 * The Culture check's overall bands on AGREE_7: a rough guide of ours, not a
 * published cut-off (the verdict says so).
 */
export const CULTURE_BANDS: readonly AssessmentBand[] = [
  {
    min: 1,
    max: 3.5,
    label: "Power-oriented",
    meaning: "Information is held back, and failure is punished.",
  },
  {
    min: 3.5,
    max: 5.5,
    label: "Rule-oriented",
    meaning: "Information follows the rules and the chain of command.",
  },
  {
    min: 5.5,
    max: 7,
    label: "Performance-oriented",
    meaning: "Information goes to whoever needs it, and failure leads to learning.",
  },
];

/** The Zombie Scrum check's four areas (the labels are ours), shared by both of its sets. */
export const ZOMBIE_DIMENSIONS: readonly AssessmentDimension[] = [
  {
    id: "needs",
    label: "Meeting real needs",
    about: "The team knows who it builds for and what problem the work solves.",
    bands: teamBands(
      TRUE_5,
      ["Talk to one person who uses the product before the next Sprint Planning."],
      ["Write the Sprint Goal as a problem you'll solve for someone.", "sprint-goal"]
    ),
  },
  {
    id: "release",
    label: "Getting work to users",
    about: "Finished work reaches real users often, with little risk.",
    bands: teamBands(
      TRUE_5,
      ["Pick one finished item and put it in front of a real user before the next Sprint Review."],
      ["Check the Definition of Done: what's missing for 'could go live'?", "dod-builder"]
    ),
  },
  {
    id: "learning",
    label: "Learning as we go",
    about: "Retros lead to visible change, and small experiments get checked.",
    bands: teamBands(
      TRUE_5,
      [
        "Leave the next retro with one change and one owner, and check it next time.",
        "retro-actions",
      ],
      ["Try one small experiment this sprint, and say how you'll know it worked.", "improve"]
    ),
  },
  {
    id: "autonomy",
    label: "Running our own work",
    about: "The team decides how to work, clears its own blockers and helps across skills.",
    bands: teamBands(
      TRUE_5,
      [
        "List the decisions the team waits for others to make, and ask to take one over.",
        "impediments",
      ],
      [
        "Each pick up one item outside your usual skills this sprint, with a teammate.",
        "skills-matrix",
      ]
    ),
  },
];

/** A statement worded the other way: agreeing means less. */
export type StatementText = string | { text: string; reversed: true };

/** A reverse-scored statement. */
export const rev = (text: string): StatementText => ({ text, reversed: true });

/**
 * A dimension's statements in id order, as items `<dimension>-<n>` from 1
 * (or `<dimension>-s<n>` with `prefix` "s"). An id never changes meaning
 * (the engine's versioning rule).
 */
export function statements(
  dimension: string,
  texts: readonly StatementText[],
  opts: { prefix?: string; optional?: boolean } = {}
): AssessmentItem[] {
  return texts.map((t, i) => ({
    id: `${dimension}-${opts.prefix ?? ""}${i + 1}`,
    text: typeof t === "string" ? t : t.text,
    dimension,
    ...(typeof t === "string" ? {} : { reversed: true }),
    ...(opts.optional ? { optional: true } : {}),
  }));
}

/**
 * The order statements reach phones in: the first of each dimension in
 * dimension order, then the second of each, and so on, skipping a
 * dimension that has run out. So no dimension's statements sit together,
 * and nothing hints which one a statement belongs to.
 */
export function roundRobin<T extends { dimension: string }>(
  dimensionIds: readonly string[],
  items: readonly T[]
): T[] {
  const queues = dimensionIds.map((d) => items.filter((i) => i.dimension === d));
  const out: T[] = [];
  for (let n = 0; out.length < items.length && queues.some((q) => q.length > n); n++) {
    for (const q of queues) if (n < q.length) out.push(q[n]);
  }
  return out;
}
