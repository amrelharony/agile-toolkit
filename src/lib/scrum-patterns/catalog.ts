/**
 * What the toolkit says about each of the 31 Scrum patterns it names: a
 * short summary, the troubles it helps with ("When it helps"), the tools
 * to try it with, and the workspace signals that point to it. Names,
 * languages and addresses are the base's `ids.ts` (from scrumbook.org);
 * every word here is our own. Nobody paraphrases the book's patlets or the
 * scrumbook.org pages: read each pattern in full through its link
 * (`SCRUM_PATTERNS_CREDIT`, Wording 2).
 *
 * Also the "What's the trouble?" chips: a dozen troubles of our own, each
 * pointing to the patterns worth a look, with no AI.
 *
 * Content for P3.5's Scrum Guide & Patterns (the content step). Pure data
 * plus two lookups; type imports only, so the Patterns panel, the matcher
 * and Amr's verbs load it on first use and it reaches nothing else.
 */

import type { AntiPatternId } from "@/lib/analytics/anti-patterns";
import type { PatternId } from "./ids";

/** The caps every card keeps (test/scrum-patterns/catalog.test.ts). */
export const PATTERN_CARD_CAPS = {
  summary: 280,
  minSymptoms: 1,
  symptoms: 5,
  symptom: 80,
  tools: 4,
} as const;

/** One pattern as the toolkit describes it. */
export interface ScrumPatternCard {
  id: PatternId;
  /** Our own summary, at most 280 characters. */
  summary: string;
  /** "When it helps": 1–5 troubles in our own words, each at most 80 characters. */
  symptoms: string[];
  /** "Try it with": up to 4 tool ids. */
  tools: string[];
  /** The workspace signals (runAntiPatternRules) that point to it. */
  signals?: AntiPatternId[];
}

/** Every pattern, in the index's order (`SCRUM_PATTERN_IDS`). */
export const SCRUM_PATTERN_CATALOG: readonly ScrumPatternCard[] = [
  {
    id: "yesterdays-weather",
    summary:
      "Forecast the next Sprint from what the team really finished in the last few, not from hope or pressure. The number moves only when real results move, so plans stay honest and the Sprint Goal stays within reach.",
    symptoms: [
      "We plan more than we finish",
      "Forecasts come from pressure, not past results",
      "Velocity swings wildly from Sprint to Sprint",
    ],
    tools: ["velocity", "capacity-planner", "sprint-planning", "sprint-goal"],
    signals: ["COMMITMENT_EROSION"],
  },
  {
    id: "swarming-one-piece-continuous-flow",
    summary:
      "Put several people on the most important item at once and finish it before pulling the next. Less work sits half done, hand-offs shrink, and value reaches Done sooner.",
    symptoms: [
      "Everyone works alone on their own item",
      "Many items are started, few are finished",
      "Work waits on the one person who knows it",
    ],
    tools: ["kanban", "cycle-time", "flow-insights", "skills-matrix"],
    signals: ["BUS_FACTOR_UNDER_TWO"],
  },
  {
    id: "kaizen-pulse",
    summary:
      "Change one thing at a time and give it a few Sprints to settle before judging it or starting the next change. Results often dip right after a change, so measure once things steady.",
    symptoms: [
      "We change our process every Sprint",
      "Improvements are dropped before they settle",
      "Nobody knows which change helped",
    ],
    tools: ["retro-actions", "improve", "retro", "velocity"],
  },
  {
    id: "illegitimus-non-interruptus",
    summary:
      "Set aside a fixed share of each Sprint for urgent requests, and route every interruption through the Product Owner. Once that buffer is spent, more urgent work waits or the team replans in the open.",
    symptoms: [
      "Work arrives mid-sprint",
      "Urgent requests skip the Product Owner",
      "Interruptions keep costing us the Sprint Goal",
    ],
    tools: ["interrupt-buffer", "sprint-planning", "sprint-goal"],
    signals: ["VELOCITY_DECLINE_WITH_SCOPE_CREEP"],
  },
  {
    id: "emergency-procedure",
    summary:
      "Agree in advance what the team does when a Sprint goes badly off course: try another approach, ask for help, cut scope with the Product Owner, and only as a last step stop the Sprint and replan.",
    symptoms: [
      "A Sprint goes off track and nobody acts",
      "We learn at the Review that the goal is lost",
      "Every crisis is handled a different way",
    ],
    tools: ["sprint-goal", "burndown", "impediments", "decision-log"],
  },
  {
    id: "happiness-metric",
    summary:
      "Ask each person regularly how happy they are with their work and what one change would make them happier. Morale tends to move before results do, so the answers point to the next improvement worth trying.",
    symptoms: [
      "Morale drops before results do",
      "Retros miss what really bothers people",
      "We don't know how the team feels",
    ],
    tools: ["mood-tracker", "health-check", "retro"],
  },
  {
    id: "sprint-goal",
    summary:
      "Give each Sprint one clear objective that explains why its work matters. The team can trade individual items with the Product Owner as it learns, as long as the objective holds.",
    symptoms: [
      "Nobody can say the Sprint Goal",
      "The Sprint is a list of unrelated tasks",
      "Scope changes leave no sense of purpose",
    ],
    tools: ["sprint-goal", "sprint-planning", "standup"],
    signals: ["VELOCITY_DECLINE_WITH_SCOPE_CREEP"],
  },
  {
    id: "definition-of-done",
    summary:
      "Write down, as a team, what every item must meet before it counts as finished, and hold every item to it. A clear shared standard keeps quality steady and makes progress honest.",
    symptoms: [
      "Done means different things to different people",
      "Finished work comes back with bugs",
      "Testing is left for later",
    ],
    tools: ["dod-builder", "release-readiness", "test-pyramid"],
  },
  {
    id: "definition-of-ready",
    summary:
      "Agree what a backlog item needs before the team takes it into a Sprint, such as a clear outcome, a rough size and known dependencies. Fewer surprises reach the Sprint, and planning goes faster.",
    symptoms: [
      "Items arrive in the Sprint unclear",
      "Planning stalls on questions nobody can answer",
      "Work gets stuck on missing details",
    ],
    tools: ["refinement", "backlog-health", "example-mapping"],
  },
  {
    id: "refined-product-backlog",
    summary:
      "Keep the top of the backlog clear, sized and in order, about two or three Sprints ahead. Planning then becomes a short conversation instead of a long discovery session.",
    symptoms: [
      "Sprint Planning drags on for hours",
      "The backlog is a long wish list",
      "Only the next item or two is understood",
    ],
    tools: ["refinement", "backlog-health", "story-mapper", "relative-sizing"],
  },
  {
    id: "small-items",
    summary:
      "Split work into pieces small enough to finish in a few days. Small items flow more evenly, show problems sooner and make forecasts easier.",
    symptoms: [
      "Items carry over from Sprint to Sprint",
      "One big item holds up the whole Sprint",
      "Our estimates are often far off",
    ],
    tools: ["refinement", "story-mapper", "example-mapping", "cycle-time"],
  },
  {
    id: "stable-teams",
    summary:
      "Keep the same people working together over many Sprints, and bring the work to the team rather than people to the work. A team that stays together learns its own pace and builds trust, which constant reshuffling breaks.",
    symptoms: [
      "People are moved between teams often",
      "Our pace resets every few Sprints",
      "The team never quite gels",
    ],
    tools: ["reteaming", "skills-matrix", "working-agreement"],
  },
  {
    id: "small-teams",
    summary:
      "Keep a team small enough that everyone can easily talk to everyone. Small teams decide faster and lose less time to coordination, so split a large team rather than keep growing it.",
    symptoms: [
      "Our events feel crowded and slow",
      "Some people never speak in meetings",
      "Coordination takes more time than the work",
    ],
    tools: ["team-topologies", "reteaming", "team-mixer"],
  },
  {
    id: "cross-functional-team",
    summary:
      "Make sure the team holds every skill it needs to take an item from idea to Done without waiting on others. Spread knowledge, so no single person is the only one who can do a kind of work.",
    symptoms: [
      "Work waits on another team's specialist",
      "Only one person can do certain tasks",
      "Hand-offs slow every item down",
    ],
    tools: ["skills-matrix", "team-topologies", "dependency-map"],
    signals: ["BUS_FACTOR_UNDER_TWO"],
  },
  {
    id: "norms-of-conduct",
    summary:
      "Agree as a team how you work together and treat each other, write it where everyone can see it, and revisit it when things change. Shared norms make it easier to raise a problem early.",
    symptoms: [
      "The same arguments come back every Sprint",
      "People disagree on how to work together",
      "New joiners don't know the team's habits",
    ],
    tools: ["working-agreement", "retro", "kickoff"],
  },
  {
    id: "information-radiator",
    summary:
      "Put the team's key information where everyone sees it every day: the work, its progress and its problems. When the picture is in plain view, people act on it without being asked.",
    symptoms: [
      "Nobody knows the real state of the work",
      "Status lives in one person's head",
      "Stakeholders keep asking for updates",
    ],
    tools: ["health-dashboard", "kanban", "sprint-metrics"],
  },
  {
    id: "scrum-board",
    summary:
      "Show the Sprint's work on a simple board the whole team owns and updates itself, with columns for waiting, in progress and done. It anchors the Daily Scrum and shows blocked work at a glance.",
    symptoms: [
      "The Daily Scrum is a report to one person",
      "Blocked work goes unnoticed",
      "Nobody keeps the tracking tool up to date",
    ],
    tools: ["kanban", "standup", "sprint"],
  },
  {
    id: "sprint-burndown-chart",
    summary:
      "Track the work left in the Sprint day by day on a chart the team can read in seconds. The trend shows early whether the Sprint Goal is at risk, while there is still time to act.",
    symptoms: [
      "We find out late that the Sprint is off track",
      "Progress is a feeling, not a fact",
      "Work piles up at the end of the Sprint",
    ],
    tools: ["burndown", "burnup", "sprint-metrics"],
  },
  {
    id: "pop-the-happy-bubble",
    summary:
      "When a team settles into comfort and stops improving, bring in an outside view or hard data that shows the real gap. A small, honest jolt restarts learning before results slide.",
    symptoms: [
      "Retros change nothing",
      "The team says everything is fine",
      "Problems are known but never raised",
    ],
    tools: ["retro", "health-check", "premortem", "dora-scorecard"],
  },
  {
    id: "dependencies-first",
    summary:
      "Spot the work that other work depends on, inside and outside the team, and tackle it early in the Sprint. Late surprises shrink when the riskiest links are dealt with first.",
    symptoms: [
      "We wait on other teams",
      "Blockers show up late in the Sprint",
      "Our plan breaks when one item slips",
    ],
    tools: ["dependency-map", "risk-register", "sprint-planning"],
    signals: ["RISK_STACKING"],
  },
  {
    id: "developer-ordered-work-plan",
    summary:
      "Let the Developers decide the order of work inside the Sprint. They know the technical links and risks best, so a plan of their own usually reaches the Sprint Goal more smoothly than one handed to them.",
    symptoms: [
      "Someone outside the team assigns daily tasks",
      "The team waits to be told what to do next",
      "Work is done in an order that causes rework",
    ],
    tools: ["sprint-planning", "kanban", "standup"],
  },
  {
    id: "whack-the-mole",
    summary:
      "Fix defects as soon as they are found instead of logging them for later. A short bug list keeps quality visible and stops small problems from growing into large ones.",
    symptoms: [
      "The bug list keeps growing",
      "Old defects come back in new work",
      "Fixing bugs is always for next Sprint",
    ],
    tools: ["bug-triage", "tech-debt", "flaky-tests"],
    signals: ["TECH_DEBT_ACCELERATING"],
  },
  {
    id: "good-housekeeping",
    summary:
      "Leave the product and the workspace clean at the end of every day: code tidy, tests passing, nothing half merged. A little daily care stops technical debt from quietly piling up.",
    symptoms: [
      "Technical debt keeps growing",
      "The build is often broken",
      "Cleaning up is always put off",
    ],
    tools: ["tech-debt", "test-pyramid", "code-review-metrics"],
    signals: ["TECH_DEBT_ACCELERATING"],
  },
  {
    id: "regular-product-increment",
    summary:
      "Finish a usable, tested piece of the product every Sprint, whether or not it is released. A steady rhythm of real results builds trust and gives stakeholders something concrete to react to.",
    symptoms: [
      "Sprints end with nothing to show",
      "Integration happens only before a release",
      "Stakeholders see progress only at the end",
    ],
    tools: ["release-readiness", "sprint-review", "walking-skeleton"],
  },
  {
    id: "release-range",
    summary:
      "Forecast a release as a range, from the least to the most the team is likely to deliver by a date, and update it every Sprint. A range admits the uncertainty and helps stakeholders plan honestly.",
    symptoms: [
      "Release dates are promised as a single day",
      "Every forecast is missed",
      "Delays surprise our stakeholders",
    ],
    tools: ["release-planner", "burnup", "velocity"],
  },
  {
    id: "value-areas",
    summary:
      "When a product grows too large for one person to steer, divide it into areas of customer value, each with someone who orders its part of the backlog within the one product view.",
    symptoms: [
      "One Product Owner can't keep up with the product",
      "Many teams pull from one huge backlog",
      "Priorities clash between parts of the product",
    ],
    tools: ["product-goal", "story-mapper", "pi-planning"],
  },
  {
    id: "roi-ordered-backlog",
    summary:
      "Order the backlog by how much value each item brings for what it costs, so the most rewarding work comes first. Revisit the order as costs, value and knowledge change.",
    symptoms: [
      "The backlog is ordered by who shouts loudest",
      "Big, low-value items sit at the top",
      "Nobody can explain why an item comes first",
    ],
    tools: ["wsjf", "cost-of-delay", "rice-scoring", "prioritizer"],
  },
  {
    id: "product-roadmap",
    summary:
      "Sketch the likely path of the product over the coming months as a sequence of goals, not a list of fixed dates and features. It links the vision to the backlog and changes as the team learns.",
    symptoms: [
      "Nobody knows where the product is heading",
      "The backlog has no direction",
      "Plans are lists of features with dates",
    ],
    tools: ["epic-roadmap", "product-goal", "strategy-tree"],
  },
  {
    id: "vision",
    summary:
      "Describe in a few words what the product is for, who it serves and why it matters. A shared picture of the future helps everyone make small decisions the same way.",
    symptoms: [
      "Teams pull the product in different directions",
      "Nobody can say who the product is for",
      "Every request seems equally important",
    ],
    tools: ["product-canvas", "product-goal", "strategy-tree", "okrs"],
  },
  {
    id: "involve-the-managers",
    summary:
      "Bring managers in as partners: give them a clear part in removing obstacles, shaping the organisation and growing people, rather than directing the team's daily work.",
    symptoms: [
      "Managers go around the Product Owner",
      "Blockers in the organisation never get removed",
      "Managers feel left out of Scrum",
    ],
    tools: ["stakeholder-map", "impediments", "raci"],
  },
  {
    id: "scrumming-the-scrum",
    summary:
      "Treat the team's biggest process problem like any other work: choose the one that matters most at the Retrospective, put it into the next Sprint with an owner, and check at the next Retrospective whether it helped.",
    symptoms: [
      "Retro actions never get done",
      "Impediments stay open for weeks",
      "Improvements lose out to feature work",
    ],
    tools: ["retro-actions", "impediments", "retro", "improve"],
    signals: ["STALE_IMPEDIMENT"],
  },
];

const BY_ID = new Map<string, ScrumPatternCard>(SCRUM_PATTERN_CATALOG.map((c) => [c.id, c]));

/** A pattern's card, or undefined for an id the catalog doesn't hold. */
export function patternCard(id: string): ScrumPatternCard | undefined {
  return BY_ID.get(id);
}

/** The patterns a fired workspace signal points to, in the catalog's order. */
export function patternsForSignal(signal: AntiPatternId): PatternId[] {
  return SCRUM_PATTERN_CATALOG.filter((c) => c.signals?.includes(signal)).map((c) => c.id);
}

/* ── "What's the trouble?" ───────────────────────────────────────────── */

/** The caps every trouble chip keeps. */
export const PATTERN_TROUBLE_CAPS = { label: 40, minPatterns: 2, patterns: 4 } as const;

/** A trouble chip: our words for a common problem, and the patterns worth a look. */
export interface PatternTrouble {
  /** Stable, lower case with dashes. */
  id: string;
  /** The chip's text, at most 40 characters. */
  label: string;
  /** 2–4 patterns, best first. */
  patterns: PatternId[];
}

/** The chips, in the order the page shows them. */
export const PATTERN_TROUBLES: readonly PatternTrouble[] = [
  {
    id: "mid-sprint-work",
    label: "Work arrives mid-sprint",
    patterns: ["illegitimus-non-interruptus", "sprint-goal", "emergency-procedure"],
  },
  {
    id: "plan-too-much",
    label: "We plan more than we finish",
    patterns: ["yesterdays-weather", "small-items", "swarming-one-piece-continuous-flow"],
  },
  {
    id: "retros-change-nothing",
    label: "Retros change nothing",
    patterns: ["scrumming-the-scrum", "kaizen-pulse", "pop-the-happy-bubble"],
  },
  {
    id: "no-sprint-goal",
    label: "Nobody can say the Sprint Goal",
    patterns: ["sprint-goal", "information-radiator", "vision"],
  },
  {
    id: "waiting-on-others",
    label: "We wait on other teams",
    patterns: ["dependencies-first", "cross-functional-team", "involve-the-managers"],
  },
  {
    id: "too-much-wip",
    label: "Too much work in progress",
    patterns: ["swarming-one-piece-continuous-flow", "scrum-board", "small-items"],
  },
  {
    id: "review-skipped",
    label: "Stakeholders skip the Review",
    patterns: ["regular-product-increment", "information-radiator", "product-roadmap"],
  },
  {
    id: "wish-list-backlog",
    label: "The backlog is a long wish list",
    patterns: ["refined-product-backlog", "roi-ordered-backlog", "vision"],
  },
  {
    id: "bugs-pile-up",
    label: "Bugs and debt keep piling up",
    patterns: ["whack-the-mole", "good-housekeeping", "definition-of-done"],
  },
  {
    id: "done-unclear",
    label: "Done means different things",
    patterns: ["definition-of-done", "definition-of-ready", "norms-of-conduct"],
  },
  {
    id: "teams-reshuffled",
    label: "People keep changing teams",
    patterns: ["stable-teams", "small-teams", "cross-functional-team"],
  },
  {
    id: "dates-slip",
    label: "Release dates keep slipping",
    patterns: ["release-range", "yesterdays-weather", "product-roadmap"],
  },
];
