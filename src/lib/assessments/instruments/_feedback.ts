/**
 * The parts Feedback Studio's five statement sets share: the scale, the six
 * dimensions with their bands, and every statement by id. Each role's set
 * (`feedback-scrum-master.ts` and the others) builds its instrument from
 * ids here with `feedbackInstrument`, keeping only the dimensions its
 * statements use. Not an instrument itself, so the catalog doesn't list it.
 *
 * Every statement, band and tip is our own words, rated by the people who
 * work with someone: sensitive (results from 5 answers, counts from paper
 * only, asked once), every statement optional ("Skip any you can't
 * judge"), no credit. Item ids are permanent (the engine's versioning
 * rule in `../types.ts`).
 */

import type {
  AssessmentBand,
  AssessmentDimension,
  AssessmentInstrument,
  AssessmentItem,
} from "../types";

/** "How true is this of them?", 1 to 5. */
export const FEEDBACK_SCALE: AssessmentInstrument["scale"] = {
  id: "how-true",
  points: [
    { value: 1, label: "Not at all true" },
    { value: 2, label: "A little true" },
    { value: 3, label: "Partly true" },
    { value: 4, label: "Mostly true" },
    { value: 5, label: "Completely true" },
  ],
};

/** The three bands every dimension reads on 1–5, the lowest with the dimension's own tip. */
function bands(next: string, toolId: string): AssessmentBand[] {
  return [
    {
      min: 1,
      max: 2.5,
      label: "Room to grow",
      meaning: "Most people who answered don't see this much yet.",
      next,
      toolId,
    },
    {
      min: 2.5,
      max: 3.75,
      label: "Mixed",
      meaning: "Some people see this, and others don't yet.",
    },
    {
      min: 3.75,
      max: 5,
      label: "A strength",
      meaning: "Most people who answered see this often.",
    },
  ];
}

/** The six dimensions, in the order every set shows them. */
export const FEEDBACK_DIMENSIONS: readonly AssessmentDimension[] = [
  {
    id: "clarity",
    label: "Clear direction",
    about: "Whether people know what matters now, and why.",
    bands: bands(
      "Before the next change of priority, write two lines on why it matters and share them with the team.",
      "decision-log"
    ),
  },
  {
    id: "support",
    label: "Help when stuck",
    about: "Whether people get help, and blockers get followed up.",
    bands: bands(
      "At the next standup, ask which blocker has waited longest, and take it on that day.",
      "impediments"
    ),
  },
  {
    id: "listening",
    label: "Listening",
    about: "Whether people feel heard before decisions are made.",
    bands: bands(
      "In the next decision, ask two people for their view before you give yours.",
      "card-decks"
    ),
  },
  {
    id: "promises",
    label: "Keeping promises",
    about: "Whether people can count on what was said.",
    bands: bands(
      "Keep a short list of what you've said you'll do, and check it every Friday.",
      "sm-notebook"
    ),
  },
  {
    id: "growth",
    label: "Helping people grow",
    about: "Whether people get better at their work, with useful words on how it lands.",
    bands: bands(
      "Offer each person ten minutes this sprint on one thing they want to get better at.",
      "one-on-one"
    ),
  },
  {
    id: "team",
    label: "Team and meetings",
    about: "Whether the team works well together, and its meetings are worth the time.",
    bands: bands(
      "In the next retro, ask which meeting the team would change first, and change it.",
      "retro"
    ),
  },
];

/** Every statement by id, with its dimension. */
export const FEEDBACK_STATEMENTS: Readonly<Record<string, { dimension: string; text: string }>> = {
  c1: { dimension: "clarity", text: "They explain why a priority matters, not only what it is." },
  c2: { dimension: "clarity", text: "When plans change, I hear it from them early." },
  s1: { dimension: "support", text: "When I'm stuck, they help me find a way forward." },
  s2: { dimension: "support", text: "Blockers I raise with them get followed up." },
  l1: { dimension: "listening", text: "They hear people out before they decide." },
  l2: {
    dimension: "listening",
    text: "I've seen them change course when someone made a good point.",
  },
  p1: {
    dimension: "promises",
    text: "They do what they said they would, or say early when they can't.",
  },
  g1: { dimension: "growth", text: "Talking with them helps me get better at my work." },
  g2: {
    dimension: "growth",
    text: "They tell me how my work lands often enough for me to act on it.",
  },
  t1: { dimension: "team", text: "They help us work through disagreements fairly." },
  t2: { dimension: "team", text: "Meetings they run are worth the time." },
  sm1: { dimension: "team", text: "They help us improve how we work, sprint by sprint." },
  sm2: {
    dimension: "support",
    text: "They keep outside interruptions away from the team's focus.",
  },
  po1: { dimension: "clarity", text: "I understand why the top of the backlog is at the top." },
  po2: { dimension: "clarity", text: "They bring us what users and stakeholders said." },
  ld1: { dimension: "support", text: "They speak up for the team with the rest of the company." },
  ld2: { dimension: "growth", text: "They say so when someone has done good work." },
  tm1: { dimension: "growth", text: "They share what they know with the rest of us." },
  tm2: { dimension: "promises", text: "I can count on their part of the work." },
};

/**
 * One role's statement set: these statements in order (every one
 * optional), the dimensions they use in the shared order, and the shared
 * settings (rated by others, sensitive, results from 5 answers).
 */
export function feedbackInstrument(o: {
  id: string;
  name: string;
  about: string;
  useWhen: string;
  items: readonly string[];
}): AssessmentInstrument {
  const items: AssessmentItem[] = o.items.map((id) => {
    const s = FEEDBACK_STATEMENTS[id];
    if (!s) throw new Error(`Feedback statement "${id}" doesn't exist.`);
    return { id, text: s.text, dimension: s.dimension, optional: true };
  });
  const used = new Set(items.map((i) => i.dimension));
  return {
    id: o.id,
    version: 1,
    toolId: "feedback-studio",
    name: o.name,
    about: o.about,
    useWhen: o.useWhen,
    time: "5 minutes",
    family: "Feedback",
    respondent: "rater",
    scale: FEEDBACK_SCALE,
    dimensions: FEEDBACK_DIMENSIONS.filter((d) => used.has(d.id)),
    items,
    overall: false,
    scoring: { kind: "mean" },
    minResponses: 5,
    sensitive: true,
    listed: true,
  };
}
