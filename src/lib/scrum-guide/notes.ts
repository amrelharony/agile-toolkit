/**
 * The toolkit's notes on the 2020 Scrum Guide, one per part that has
 * something to add: what changed in 2020 (facts, in our own words), the
 * tools that help with that part, and the Scrum patterns worth a look. The
 * Reader shows a note after its part's text, in a box labelled "From the
 * toolkit (not part of the Guide)", and the switch "Show the toolkit's
 * notes" hides them all. None of this is the Guide's text, and none of it
 * quotes the Guide: the Guide itself is the generated `guide-2020.ts`.
 *
 * Content for P3.5's Scrum Guide & Patterns (the content step). Pure data;
 * type imports only, so the server-rendered Reader reads it without
 * loading the pattern catalog.
 */

import type { PatternId } from "@/lib/scrum-patterns/ids";
import type { GuideSectionId } from "./ids";

/** What changed in 2020, as scrumguides.org lists it (each `new2020` line links here). */
export const GUIDE_REVISIONS_URL = "https://scrumguides.org/revisions.html";

/** The caps every note keeps (test/scrum-guide/notes.test.ts). */
export const GUIDE_NOTE_CAPS = { new2020: 200, tools: 4, patterns: 4 } as const;

/** The toolkit's note on one part of the Guide. */
export interface GuideNote {
  /** What changed in the 2020 edition, a fact in our own words, at most 200 characters. */
  new2020?: string;
  /** Tools that help with this part, by id (hidden when unknown), up to 4. */
  tools: string[];
  /** Scrum patterns worth a look, up to 4. */
  patterns: PatternId[];
}

/** The notes by part, in the Guide's order. A part with nothing to add has no note. */
export const GUIDE_NOTES: Readonly<Partial<Record<GuideSectionId, GuideNote>>> = {
  definition: {
    tools: ["quiz", "card-decks"],
    patterns: [],
  },
  theory: {
    tools: ["health-check", "retro"],
    patterns: ["information-radiator", "kaizen-pulse"],
  },
  transparency: {
    tools: ["kanban", "health-dashboard"],
    patterns: ["information-radiator", "scrum-board"],
  },
  inspection: {
    tools: ["sprint-review", "burndown"],
    patterns: ["sprint-burndown-chart"],
  },
  adaptation: {
    tools: ["retro-actions", "improve"],
    patterns: ["scrumming-the-scrum", "kaizen-pulse"],
  },
  values: {
    tools: ["working-agreement", "kudos"],
    patterns: ["norms-of-conduct"],
  },
  team: {
    new2020:
      "New in 2020: the Guide calls Scrum Teams self-managing, where earlier editions said self-organising. The team itself chooses who works on what, and how.",
    tools: ["team-topologies", "skills-matrix", "working-agreement"],
    patterns: ["stable-teams", "small-teams", "cross-functional-team"],
  },
  developers: {
    new2020:
      "New in 2020: the Guide speaks of Developers instead of a separate Development Team, so there is one Scrum Team with no team inside it.",
    tools: ["dod-builder", "sprint-planning", "standup"],
    patterns: ["developer-ordered-work-plan", "swarming-one-piece-continuous-flow"],
  },
  "product-owner": {
    tools: ["product-goal", "prioritizer", "refinement"],
    patterns: ["roi-ordered-backlog", "vision", "value-areas"],
  },
  "scrum-master": {
    tools: ["impediments", "sm-notebook", "sm-growth", "coaching-studio"],
    patterns: ["scrumming-the-scrum", "involve-the-managers"],
  },
  events: {
    tools: ["ceremony-timer", "facilitator-timers"],
    patterns: [],
  },
  sprint: {
    tools: ["sprint", "burndown", "interrupt-buffer"],
    patterns: ["illegitimus-non-interruptus", "emergency-procedure"],
  },
  "sprint-planning": {
    tools: ["sprint-planning", "capacity-planner", "planning-poker"],
    patterns: ["yesterdays-weather", "definition-of-ready"],
  },
  "planning-why": {
    new2020:
      "New in 2020: Sprint Planning gained a third topic, why the Sprint is valuable, which shapes the Sprint Goal. Earlier editions covered only what and how.",
    tools: ["sprint-goal"],
    patterns: ["sprint-goal"],
  },
  "planning-what": {
    tools: ["capacity-planner", "velocity"],
    patterns: ["yesterdays-weather", "small-items"],
  },
  "planning-how": {
    tools: ["sprint-planning", "kanban"],
    patterns: ["developer-ordered-work-plan", "dependencies-first"],
  },
  "daily-scrum": {
    new2020:
      "New in 2020: the Guide no longer suggests the three Daily Scrum questions. The Developers pick any format that checks progress towards the Sprint Goal.",
    tools: ["standup", "async-standup"],
    patterns: ["scrum-board", "swarming-one-piece-continuous-flow"],
  },
  "sprint-review": {
    tools: ["sprint-review", "release-readiness"],
    patterns: ["regular-product-increment"],
  },
  "sprint-retrospective": {
    tools: ["retro", "retro-actions", "improve"],
    patterns: ["scrumming-the-scrum", "happiness-metric", "kaizen-pulse"],
  },
  artifacts: {
    new2020:
      "New in 2020: each artifact has its own commitment to measure progress against: the Product Goal, the Sprint Goal and the Definition of Done.",
    tools: [],
    patterns: [],
  },
  "product-backlog": {
    tools: ["refinement", "backlog-health", "story-mapper"],
    patterns: ["refined-product-backlog", "small-items", "definition-of-ready"],
  },
  "product-goal": {
    new2020:
      "New in 2020: the Product Goal, a longer-term target for the product. The Product Backlog works towards it, one goal at a time.",
    tools: ["product-goal", "epic-roadmap"],
    patterns: ["vision", "product-roadmap"],
  },
  "sprint-backlog": {
    tools: ["kanban", "burndown"],
    patterns: ["scrum-board", "sprint-burndown-chart"],
  },
  "sprint-goal": {
    tools: ["sprint-goal"],
    patterns: ["sprint-goal"],
  },
  increment: {
    tools: ["release-readiness", "release-planner"],
    patterns: ["regular-product-increment", "release-range"],
  },
  "definition-of-done": {
    tools: ["dod-builder", "test-pyramid"],
    patterns: ["definition-of-done", "good-housekeeping"],
  },
};

/** A part's note, or undefined when the toolkit has nothing to add there. */
export function guideNote(id: string): GuideNote | undefined {
  return Object.hasOwn(GUIDE_NOTES, id) ? GUIDE_NOTES[id as GuideSectionId] : undefined;
}
