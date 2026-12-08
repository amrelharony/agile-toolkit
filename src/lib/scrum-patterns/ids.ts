/**
 * The 31 Scrum patterns the toolkit names, from A Scrum Book (the Scrum
 * Patterns Group): our id, the pattern's name and the pattern language the
 * index lists it under, exactly as https://scrumbook.org/patterns.html shows
 * them, and the address of its page there. Each address is copied character
 * for character from that page (read 2026-11-30): the slugs are irregular, so
 * none is guessed. We keep names and links only; the summaries are ours
 * (lib/scrum-patterns/catalog.ts).
 *
 * An id is the name in lower case with apostrophes dropped and every other
 * run of characters that aren't letters or digits made one dash.
 *
 * A contract module of the tools plan's phase 3 base: no imports, pure, and
 * frozen. Its exports and their shapes never change.
 */

/** The index's pattern languages, as its headings name them. */
export const SCRUM_PATTERN_LANGUAGES = [
  "Product Organization Pattern Language",
  "Value Stream Pattern Language",
] as const;

export type ScrumPatternLanguage = (typeof SCRUM_PATTERN_LANGUAGES)[number];

/** Every pattern's id, in the index's order below. */
export const SCRUM_PATTERN_IDS = [
  "yesterdays-weather",
  "swarming-one-piece-continuous-flow",
  "kaizen-pulse",
  "illegitimus-non-interruptus",
  "emergency-procedure",
  "happiness-metric",
  "sprint-goal",
  "definition-of-done",
  "definition-of-ready",
  "refined-product-backlog",
  "small-items",
  "stable-teams",
  "small-teams",
  "cross-functional-team",
  "norms-of-conduct",
  "information-radiator",
  "scrum-board",
  "sprint-burndown-chart",
  "pop-the-happy-bubble",
  "dependencies-first",
  "developer-ordered-work-plan",
  "whack-the-mole",
  "good-housekeeping",
  "regular-product-increment",
  "release-range",
  "value-areas",
  "roi-ordered-backlog",
  "product-roadmap",
  "vision",
  "involve-the-managers",
  "scrumming-the-scrum",
] as const;

export type PatternId = (typeof SCRUM_PATTERN_IDS)[number];

export interface ScrumPatternEntry {
  id: PatternId;
  /** As the index shows it. */
  name: string;
  /** The heading the index lists it under. */
  language: ScrumPatternLanguage;
  /** Its page on scrumbook.org. */
  url: string;
}

export const SCRUM_PATTERNS_INDEX: readonly ScrumPatternEntry[] = [
  {
    id: "yesterdays-weather",
    name: "Yesterday's Weather",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/estimation-points/yesterday-s-weather.html",
  },
  {
    id: "swarming-one-piece-continuous-flow",
    name: "Swarming: One-Piece Continuous Flow",
    language: "Product Organization Pattern Language",
    url: "https://scrumbook.org/product-organization-pattern-language/development-team/swarming--one-piece-continuous-flow.html",
  },
  {
    id: "kaizen-pulse",
    name: "Kaizen Pulse",
    language: "Product Organization Pattern Language",
    url: "https://scrumbook.org/product-organization-pattern-language/kaizen-pulse.html",
  },
  {
    id: "illegitimus-non-interruptus",
    name: "Illegitimus Non Interruptus",
    language: "Product Organization Pattern Language",
    url: "https://scrumbook.org/product-organization-pattern-language/illegitimus-non-interruptus.html",
  },
  {
    id: "emergency-procedure",
    name: "Emergency Procedure",
    language: "Product Organization Pattern Language",
    url: "https://scrumbook.org/product-organization-pattern-language/emergency-procedure.html",
  },
  {
    id: "happiness-metric",
    name: "Happiness Metric",
    language: "Product Organization Pattern Language",
    url: "https://scrumbook.org/retrospective-pattern-language/happiness-metric.html",
  },
  {
    id: "sprint-goal",
    name: "Sprint Goal",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/sprint-goal.html",
  },
  {
    id: "definition-of-done",
    name: "Definition of Done",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/definition-of-done.html",
  },
  {
    id: "definition-of-ready",
    name: "Definition of Ready",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/product-backlog/definition-of-ready.html",
  },
  {
    id: "refined-product-backlog",
    name: "Refined Product Backlog",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/product-backlog/refined-product-backlog.html",
  },
  {
    id: "small-items",
    name: "Small Items",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/small-items.html",
  },
  {
    id: "stable-teams",
    name: "Stable Teams",
    language: "Product Organization Pattern Language",
    url: "https://scrumbook.org/product-organization-pattern-language/development-team/stable-teams.html",
  },
  {
    id: "small-teams",
    name: "Small Teams",
    language: "Product Organization Pattern Language",
    url: "https://scrumbook.org/product-organization-pattern-language/development-team/small-teams.html",
  },
  {
    id: "cross-functional-team",
    name: "Cross-Functional Team",
    language: "Product Organization Pattern Language",
    url: "https://scrumbook.org/product-organization-pattern-language/development-team/cross-functional-team.html",
  },
  {
    id: "norms-of-conduct",
    name: "Norms of Conduct",
    language: "Product Organization Pattern Language",
    url: "https://scrumbook.org/product-organization-pattern-language/norms-of-conduct.html",
  },
  {
    id: "information-radiator",
    name: "Information Radiator",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/information-radiator.html",
  },
  {
    id: "scrum-board",
    name: "Scrum Board",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/information-radiator/scrum-board.html",
  },
  {
    id: "sprint-burndown-chart",
    name: "Sprint Burndown Chart",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/information-radiator/sprint-burndown-chart.html",
  },
  {
    id: "pop-the-happy-bubble",
    name: "Pop the Happy Bubble",
    language: "Product Organization Pattern Language",
    url: "https://scrumbook.org/product-organization-pattern-language/pop-the-happy-bubble.html",
  },
  {
    id: "dependencies-first",
    name: "Dependencies First",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/sprint-backlog/dependencies-first.html",
  },
  {
    id: "developer-ordered-work-plan",
    name: "Developer-Ordered Work Plan",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/sprint-backlog/developer-ordered-work-plan.html",
  },
  {
    id: "whack-the-mole",
    name: "Whack the Mole",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/whack-the-mole.html",
  },
  {
    id: "good-housekeeping",
    name: "Good Housekeeping",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/good-housekeeping.html",
  },
  {
    id: "regular-product-increment",
    name: "Regular Product Increment",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/regular-product-increment.html",
  },
  {
    id: "release-range",
    name: "Release Range",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/release-plan/release-range.html",
  },
  {
    id: "value-areas",
    name: "Value Areas",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/value-areas.html",
  },
  {
    id: "roi-ordered-backlog",
    name: "ROI-Ordered Backlog",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/product-backlog/roi-ordered-backlog.html",
  },
  {
    id: "product-roadmap",
    name: "Product Roadmap",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/release-plan/product-roadmap.html",
  },
  {
    id: "vision",
    name: "Vision",
    language: "Value Stream Pattern Language",
    url: "https://scrumbook.org/value-stream/vision.html",
  },
  {
    id: "involve-the-managers",
    name: "Involve the Managers",
    language: "Product Organization Pattern Language",
    url: "https://scrumbook.org/unlinked-patterns/involve-the-managers.html",
  },
  {
    id: "scrumming-the-scrum",
    name: "Scrumming the Scrum",
    language: "Product Organization Pattern Language",
    url: "https://scrumbook.org/retrospective-pattern-language/scrumming-the-scrum.html",
  },
];

const IDS = new Set<string>(SCRUM_PATTERN_IDS);

/** Whether `id` is one of the 31 patterns. */
export function isPatternId(id: unknown): id is PatternId {
  return typeof id === "string" && IDS.has(id);
}
