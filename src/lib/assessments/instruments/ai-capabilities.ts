/**
 * Team Assessments' "AI capabilities" check (the tools plan's P3.1): seven
 * capabilities that help teams get value from AI tools, each scored on its
 * own. Results wait for 3 answers. The capability labels are short
 * descriptive phrases of ours, and the statements and moves are our own.
 */

import type { AssessmentDimension, AssessmentInstrument } from "../types";
import { EXTENT_5, roundRobin, statements, teamBands } from "./team-common";

const DIMENSIONS: readonly AssessmentDimension[] = [
  {
    id: "stance",
    label: "Clear rules for AI use",
    about: "Everyone knows which AI tools they may use, for what, and what never to share.",
    bands: teamBands(
      EXTENT_5,
      [
        "Agree your team's AI rules, starting from the Working Agreement's AI-use template.",
        "working-agreement",
      ],
      ["Check your AI rules against one real case from this sprint."]
    ),
  },
  {
    id: "data",
    label: "Healthy data",
    about: "Important data is accurate, current and easy to find, with a known owner.",
    bands: teamBands(
      EXTENT_5,
      ["List the three data sets you rely on most, and who looks after each."],
      ["Raise the worst data problem as an impediment, with its owner.", "impediments"]
    ),
  },
  {
    id: "internal",
    label: "Knowledge within reach",
    about: "AI tools can use the team's own docs, code and tickets, with the right permissions.",
    bands: teamBands(
      EXTENT_5,
      [
        "Take the question you're asked most, and make sure its answer is written down and current.",
      ],
      ["Update or retire one out-of-date page this sprint."]
    ),
  },
  {
    id: "versions",
    label: "Version control",
    about: "Every change, config and prompts included, is versioned and easy to roll back.",
    bands: teamBands(
      EXTENT_5,
      ["Put one thing that isn't versioned yet, such as config or prompts, under version control."],
      ["Practise rolling back one recent change."]
    ),
  },
  {
    id: "batches",
    label: "Small batches",
    about: "Changes are small enough to review in one sitting, and released often.",
    bands: teamBands(
      EXTENT_5,
      ["Split the next big item into pieces you could each review in one sitting.", "refinement"],
      ["Agree a size limit for changes, and check it at review."]
    ),
  },
  {
    id: "users",
    label: "Users first",
    about: "What to build, with AI or without, comes from what users need.",
    bands: teamBands(
      EXTENT_5,
      ["Before the next AI feature, write down the user problem it solves."],
      ["Check one AI-assisted change against what users actually did with it."]
    ),
  },
  {
    id: "platform",
    label: "A good internal platform",
    about: "Teams can build, test and release on their own, and the safe way is the easy way.",
    bands: teamBands(
      EXTENT_5,
      [
        "List where the team waits on another team to release, and raise the worst as an impediment.",
        "impediments",
      ],
      ["Make one safe default easier, such as a template or a checklist.", "platform-maturity"]
    ),
  },
];

const ITEMS = [
  ...statements("stance", [
    "We know which AI tools we may use, and for what.",
    "We know what we must never give an AI tool, such as customer data or secrets.",
  ]),
  ...statements("data", [
    "The data we rely on is accurate, up to date and easy to find.",
    "We know who looks after each important data set and how to ask them about it.",
  ]),
  ...statements("internal", [
    "Our AI tools can use our own docs, code and tickets, with the right permissions.",
    "Our internal docs are current enough to be worth reading, by people or by AI.",
  ]),
  ...statements("versions", [
    "Everything we change, from code to config to prompts, is in version control.",
    "We can roll back any change quickly when it goes wrong.",
  ]),
  ...statements("batches", [
    "We split work so each change is small enough to review in one sitting.",
    "We release small changes often rather than big ones rarely.",
  ]),
  ...statements("users", [
    "We decide what to build, with AI or without, from what users need.",
    "We check AI-assisted work against what users actually do with it.",
  ]),
  ...statements("platform", [
    "Our internal platform lets us build, test and release without waiting on another team.",
    "Our tools make the safe way the easy way.",
  ]),
];

export const instrument: AssessmentInstrument = {
  id: "ai-capabilities",
  version: 1,
  toolId: "team-assessments",
  name: "AI capabilities",
  about:
    "Seven capabilities that help teams get value from AI tools, after DORA's research: clear rules, healthy data, reachable knowledge, version control, small batches, a user focus and a good internal platform.",
  useWhen: "The team is adopting AI tools, or AI use isn't paying off.",
  time: "8 minutes",
  family: "AI",
  respondent: "team",
  credit: {
    text: "After DORA's AI Capabilities Model. The statements are our own.",
    url: "https://dora.dev/",
  },
  scale: EXTENT_5,
  dimensions: DIMENSIONS,
  items: roundRobin(
    DIMENSIONS.map((d) => d.id),
    ITEMS
  ),
  scoring: { kind: "mean" },
  minResponses: 3,
};
