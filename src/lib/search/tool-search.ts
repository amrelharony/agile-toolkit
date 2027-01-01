/**
 * Find a tool by what the user is trying to do.
 *
 * Indexes every tool's name, id, category and description (the "More tools"
 * shelf included — callers group hits by `tool.shelf`; VIP tools never), plus
 * a small vocabulary of the words people actually type ("daily scrum",
 * "definition of ready", "prioritise my backlog") that rarely appear in the
 * tool's own copy. Scored by the shared keyword/IDF matcher, which also
 * expands agile synonyms (standup↔daily, blocker↔impediment, …). A query
 * that is a tool's whole name, id or alias (TOOL_ALIASES) puts that tool first.
 */

import { JOBS } from "@/lib/constants/jobs";
import type { ToolDefinition } from "@/lib/constants/tools";
import { getVisibleTools, isShelved, isVipOnly } from "@/lib/tools/catalog";
import { buildKbIndex, matchKb, type KbIndex } from "./kb-core";

/** Extra search vocabulary per tool id. Plain words; phrases are tokenised. */
export const TOOL_KEYWORDS: Record<string, string[]> = {
  book: ["Agile at Work", "Volume 1", "Volume 2", "Who Invited AI to the Standup", "ebook", "epub"],
  standup: [
    "daily scrum",
    "daily standup",
    "stand-up",
    "yesterday today blockers",
    "shuffle speakers",
    "speaking order",
  ],
  "async-standup": [
    "daily scrum",
    "written standup",
    "remote",
    "slack update",
    "ppp",
    "progress plans problems",
    "dri",
    "follow the sun",
    "hand-over",
  ],
  retro: [
    "retrospective",
    "start stop continue",
    "4ls",
    "sailboat",
    "mad sad glad",
    "lean coffee",
    "surprise me",
    "emotional seismograph",
    "seismograph",
    "mood timeline",
    // The tools plan's phase 3: the Celebration Grid format and the overall retro.
    "celebration grid",
    "learning zone",
    "overall retro",
    "overall retrospective",
    "cross-team retro",
    "multi-team retro",
  ],
  "retro-actions": [
    "action items",
    "follow-ups",
    "retro actions",
    "improvement actions",
    "overdue",
    "recurring themes",
  ],
  "root-cause": [
    "5 whys",
    "five whys",
    "fishbone",
    "ishikawa",
    "pareto",
    "countermeasure",
    "causal loop",
    "causal loop diagram",
    "systems thinking",
    "vicious circle",
    "reinforcing loop",
    "balancing loop",
  ],
  "planning-poker": ["estimate", "estimation", "story points", "fibonacci", "t-shirt sizing"],
  "estimation-guide": ["story points", "reference stories", "calibration"],
  "capacity-planner": [
    "sprint planning",
    "availability",
    "time off",
    "days off",
    "vacation",
    "annual leave",
    "focus factor",
  ],
  "sprint-goal": ["sprint planning", "goal", "objective"],
  refinement: [
    "backlog refinement",
    "grooming",
    "definition of ready",
    "dor",
    // The tools plan's phase 3: refining with several teams.
    "multi-team refinement",
    "cross-team refinement",
    "joint refinement",
  ],
  "product-goal": ["product vision", "long-term goal", "north star"],
  "backlog-health": ["deep", "backlog quality", "stale stories", "given when then", "gherkin"],
  "dod-builder": ["definition of done", "dod", "quality criteria"],
  prioritizer: ["prioritise", "prioritize", "backlog", "rank", "moscow", "wsjf", "rice"],
  "rice-scoring": ["prioritise", "prioritize", "reach impact confidence effort"],
  "ice-score": ["prioritise", "prioritize", "impact confidence ease"],
  wsjf: ["prioritise", "prioritize", "cost of delay", "safe"],
  moscow: ["prioritise", "prioritize", "must should could"],
  "value-effort-matrix": ["prioritise", "prioritize", "quick wins", "2x2"],
  "kano-model": ["prioritise", "features", "delight", "customer satisfaction"],
  "cost-of-delay": ["prioritise", "urgency", "wsjf"],
  "health-check": ["team health", "squad health", "spotify", "morale"],
  "psych-safety": ["team health", "psychological safety", "trust"],
  "mood-tracker": ["team health", "morale", "happiness", "niko niko"],
  "health-dashboard": ["insights", "kpis", "metrics overview"],
  sprint: [
    "current sprint",
    "sprint dashboard",
    "cockpit",
    "today",
    "ceremonies",
    "scrum board",
    "sprint overview",
    "goal at risk",
    "wall mode",
  ],
  "sprint-planning": [
    "sprint planning",
    "plan the sprint",
    "commitment",
    "sprint backlog",
    "fill to capacity",
    "what fits",
  ],
  "sprint-metrics": ["sprint dashboard", "sprint status", "sprint health", "close sprint"],
  burndown: ["sprint progress", "remaining work"],
  burnup: ["scope", "release progress"],
  velocity: ["sprint metrics", "throughput", "points per sprint"],
  "cycle-time": ["lead time", "flow metrics", "flow efficiency", "time in status", "wait time"],
  "cumulative-flow": ["cfd", "flow metrics", "wip"],
  kanban: [
    "board",
    "wip limits",
    "flow",
    "definition of workflow",
    "statik",
    "policies",
    "service level expectation",
  ],
  "risk-register": ["risks", "raid", "mitigation"],
  premortem: ["risks", "failure", "what could go wrong"],
  "post-mortem": ["incident review", "postmortem", "blameless", "rca", "root cause"],
  "incident-commander": ["incident", "outage", "on call"],
  impediments: ["blockers", "blocked", "blocker clustering", "blocked time"],
  "interrupt-buffer": ["unplanned work", "interruptions", "firefighting", "emergency procedure"],
  "decision-log": ["adr", "architecture decision record", "decisions"],
  "one-on-one": ["one to one", "1on1", "manager", "direct report", "reports", "coaching"],
  "sm-notebook": ["coaching journal", "scrum master journal", "coaching notes", "observations"],
  "working-agreement": [
    "team norms",
    "ground rules",
    "team charter",
    "core hours",
    "focus time",
    "urgency ladder",
    "response times",
    "ai policy",
  ],
  icebreaker: [
    "warm up",
    "energizer",
    "check-in",
    // "check-in" is only "check" to the tokenizer, a word the phase 3
    // checks share; the joined spelling keeps Ice Breaker in the top 3.
    "checkin",
    // The tools plan's phase 3: the games it plays here.
    "bingo",
    "buzzword bingo",
    "two truths and a lie",
    "would you rather",
    "this or that",
    "draw and guess",
    "drawing game",
    "team spectrum",
    "escape room",
    "party game",
  ],
  picker: [
    "spinner",
    "wheel of names",
    "random name picker",
    "dice",
    "coin flip",
    "role rotation",
    "sprint names",
  ],
  "quick-vote": [
    "poll",
    "fist of five",
    "roman vote",
    "thumbs up",
    "roti",
    "confidence vote",
    "dot voting",
    "gradients of agreement",
    "elmo",
    "esvp",
    "value poker",
    "hold-up cards",
    // The tools plan's phase 3: 2×2 and XY polls, and pins on a picture.
    "2x2 poll",
    "2×2",
    "xy plot",
    "scatter poll",
    "pin on image",
    "image poll",
  ],
  "audience-wall": [
    "word cloud",
    "questions and answers",
    "audience questions",
    "upvote",
    "brainwriting",
    "25/10 crowd sourcing",
    "raise hand queue",
    "town hall",
  ],
  "team-mixer": [
    "breakout groups",
    "random groups",
    "pair rotation",
    "coffee chat",
    "world cafe",
    "random teams",
  ],
  "card-decks": [
    "prompt cards",
    "question cards",
    "retro questions",
    "coaching questions",
    "check-in questions",
    "appreciation",
  ],
  "ceremony-timer": ["timebox", "timer", "meeting", "agenda", "shuffle speakers", "speaking time"],
  "facilitator-timers": [
    "pomodoro",
    "break timer",
    "back at",
    "crazy 8s",
    "meeting cost",
    "focus sounds",
    "white noise",
    "soundboard",
  ],
  "parking-lot": ["parked points", "off topic", "side discussions", "issue bin", "discuss later"],
  "meeting-audit": [
    "too many meetings",
    "calendar audit",
    "ritual reset",
    "meeting load",
    "recurring meetings",
  ],
  "story-mapper": ["user story map", "journey", "release slices", "mvp"],
  "release-planner": [
    "roadmap",
    "release",
    "forecast",
    "throughput",
    "monte carlo",
    "cut line",
    "when will it be done",
  ],
  "epic-roadmap": ["roadmap", "epics", "timeline", "now next later", "outcome roadmap"],
  "pi-planning": ["safe", "program increment", "art", "roam", "confidence vote", "predictability"],
  okrs: ["objectives", "key results", "goals"],
  raci: ["roles", "responsibilities", "accountable"],
  "stakeholder-map": ["stakeholders", "power interest"],
  "dora-scorecard": ["deployment frequency", "lead time", "change failure", "mttr"],
  canvas: ["whiteboard", "sticky notes", "miro", "mural", "diagram", "mind map", "flowchart"],

  // Phase 43, the tools plan's phase 2: its new tools, then two existing
  // tools that gain their first line.
  "example-mapping": [
    "example mapping",
    "specification by example",
    "three amigos",
    "rules and examples",
    "bdd",
    "acceptance tests",
  ],
  "relative-sizing": [
    "magic estimation",
    "silent estimation",
    "silent sorting",
    "affinity estimation",
    "bucket system",
    "relative estimation",
  ],
  "bug-triage": ["bug severity", "defect triage", "bug priority", "severity matrix", "bug bash"],
  "hill-chart": ["hill update", "uphill", "downhill", "project status"],
  "test-sessions": ["exploratory testing", "session based testing", "test charter", "bug hunt"],
  "notes-to-actions": ["meeting minutes", "meeting notes", "extract actions", "notes to tasks"],
  "product-canvas": [
    "vision board",
    "elevator pitch",
    "value proposition",
    "lean ux",
    "pr faq",
    "prfaq",
    "press release",
    "working backwards",
    "business case",
    "shape up",
    "betting table",
    "idea intake",
    "feature requests",
    "opportunity canvas",
  ],
  "impact-map": ["impact mapping", "why who how what", "goal to deliverables", "gojko adzic"],
  "strategy-tree": [
    "dibb",
    "data insight belief bet",
    "lean value tree",
    "hoshin kanri",
    "x-matrix",
    "catchball",
    "strategy deployment",
  ],
  "persona-library": [
    "personas",
    "user persona",
    "proto-persona",
    "anti-persona",
    "customer profile",
  ],
  "product-metrics": [
    "north star metric",
    "heart framework",
    "aarrr",
    "pirate metrics",
    "funnel",
    "input metrics",
    "product kpis",
  ],
  "ab-calculator": [
    "a/b test",
    "ab test",
    "split test",
    "sample size",
    "statistical significance",
    "p-value",
    "confidence interval",
  ],
  "ebm-dashboard": [
    "evidence-based management",
    "ebm",
    "key value areas",
    "time to market",
    "ability to innovate",
    "unrealized value",
  ],
  "flow-insights": [
    "flow distribution",
    "failure demand",
    "work mix",
    "investment balance",
    "team stability",
    "work item types",
  ],
  improve: [
    "a3",
    "a3 report",
    "a3 problem solving",
    "improvement kata",
    "toyota kata",
    "kata",
    "pdca",
    "plan do check act",
    "target condition",
    "kaizen",
    "small experiments",
  ],
  kickoff: [
    "kick off",
    "kick-off",
    "project kickoff",
    "team kickoff",
    "liftoff",
    "team liftoff",
    "inception deck",
    "team canvas",
    "team alignment map",
    "project poster",
    "trade-off sliders",
    "project sliders",
    "problem statement",
    "problem framing",
    "how might we",
    "new team",
    "project start",
  ],
  "team-time": [
    "time zones",
    "timezone",
    "overlap hours",
    "world clock",
    "meeting time poll",
    "office days",
    "hybrid schedule",
    "meeting rotation",
  ],
  "release-readiness": ["release notes", "changelog", "what's new"],
  "hypothesis-tracker": ["value validated", "did it work", "experiment"],

  // Phase 44, the tools plan's phase 3: its new tools, then existing tools
  // that gain their first line.
  "team-assessments": [
    "team assessment",
    "team effectiveness",
    "five dysfunctions",
    "lencioni",
    "project aristotle",
    "hackman",
    "team conditions",
    "tuckman",
    "forming storming norming performing",
    "team stage",
    "drexler sibbet",
    "team performance model",
    "westrum",
    "generative culture",
    "zombie scrum",
    "agile fluency",
    "fluency zones",
    "dora ai capabilities",
    "ai capabilities",
    "manifesto self-check",
    "agile values check",
    "agile principles check",
    "levels of conflict",
    "conflict level",
    "speed leas",
    "conflict escalation",
  ],
  "coaching-studio": [
    "grow model",
    "oskar",
    "clean language",
    "coaching conversation",
    "coaching session",
    "coaching agreement",
    "coaching contract",
    "difficult conversation",
    "hard conversation",
    "role play",
    "rehearse",
    "scrum master stances",
    "eight stances",
    "solution focused",
    "situation coach",
  ],
  "feedback-studio": [
    "sbi",
    "situation behaviour impact",
    "situation behavior impact",
    "coin feedback",
    "feedback wrap",
    "feedback wraps",
    "360 feedback",
    "360 review",
    "upward feedback",
    "anonymous feedback",
    "give feedback",
    "constructive feedback",
    "difficult feedback",
    "feedback model",
  ],
  "know-each-other": [
    "user manual",
    "working with me",
    "how to work with me",
    "johari",
    "johari window",
    "personal map",
    "personal maps",
    "guess who",
    "guess the teammate",
    "get to know",
    "getting to know each other",
    "fun facts",
  ],
  "scrum-guide": [
    "scrum guide",
    "scrum rules",
    "learn scrum",
    "scrum accountabilities",
    "scrum artifacts",
    "empiricism",
    "scrum patterns",
    "pattern language",
    "yesterday's weather",
    "kaizen pulse",
    "swarming",
  ],
  quiz: [
    "quiz",
    "live quiz",
    "team quiz",
    "trivia",
    "knowledge check",
    "practice questions",
    "test your knowledge",
    "leaderboard",
    "scrum quiz",
  ],
  "sm-growth": [
    "competency",
    "competencies",
    "competency radar",
    "self-assessment",
    "scrum master growth",
    "scrum master skills",
    "career growth",
    "learning plan",
    "growth plan",
    "self-audit",
    "scrum checklist",
  ],
  "training-planner": [
    "training plan",
    "training session",
    "lesson plan",
    "workshop plan",
    "teach scrum",
    "teaching",
    "4cs",
    "four cs",
    "learning objectives",
    "course outline",
  ],
  "community-of-practice": [
    "community of practice",
    "cop",
    "guild",
    "chapter",
    "practice community",
    "brown bag",
    "lunch and learn",
    "knowledge sharing",
    "cross-team learning",
    "meetup",
    "lightning talks",
  ],
  "hiring-kit": [
    "hiring",
    "hire",
    "interview questions",
    "interview scorecard",
    "structured interview",
    "scrum master interview",
    "product owner interview",
    "interview practice",
    "recruiting",
    "candidate",
    "scoring rubric",
    "panel interview",
  ],
  "management-kit": [
    "management 3.0",
    "management30",
    "leadership kit",
    "leadership",
    "delegation poker",
    "delegation board",
    "delegation levels",
    "who decides",
    "decision authority",
    "moving motivators",
    "motivators",
    "what motivates",
    "intrinsic motivation",
    "merit money",
    "peer bonus",
    "bonus split",
    "peer points",
    "values sort",
    "value cards",
    "team values",
    "personal values",
    "celebration grid",
  ],
  "open-space": [
    "open space",
    "open space technology",
    "unconference",
    "barcamp",
    "marketplace",
    "session board",
    "law of two feet",
    "agenda wall",
  ],
  "flow-games": [
    "penny game",
    "coin game",
    "batch size game",
    "dot game",
    "kanban game",
    "flow game",
    "technical debt game",
    "dice game",
    "ball game",
    "ball pass",
    "flow simulation",
    "lean game",
    "wip game",
  ],
  "team-topologies": [
    "team topologies",
    "team types",
    "stream-aligned",
    "stream aligned team",
    "platform team",
    "enabling team",
    "complicated subsystem",
    "interaction modes",
    "x-as-a-service",
    "team cognitive load",
    "team api",
    "org design",
  ],
  reteaming: [
    "reteaming",
    "re-teaming",
    "dynamic reteaming",
    "team change",
    "reorg",
    "split a team",
    "merge teams",
    "people moving teams",
  ],
  meddlers: ["meddlers", "team structure game", "org structure game", "organisation design game"],
  "liberating-structures": [
    "liberating structures",
    "1-2-4-all",
    "troika",
    "triz",
    "lightning decision jam",
    "ldj",
    "how now wow",
    "force field",
    "force field analysis",
    "sparring",
    "min specs",
    "15% solutions",
    "what so what now what",
    "wicked questions",
    "workshop formats",
    "facilitation techniques",
  ],
  "buy-a-feature": [
    "buy a feature",
    "buy-a-feature",
    "feature tree",
    "design the box",
    "future look-back",
    "futurespective",
  ],
  adkar: [
    "change management",
    "kotter",
    "8 steps",
    "lean change",
    "change curve",
    "change experiments",
    "adoption",
  ],
  kudos: ["kudos screen", "appreciation wall"],
};

/**
 * Other whole queries that name a tool outright, as its own name and id do
 * (exactToolMatch): a short form people type for the tool alone. Keep it to
 * spellings no other tool could answer to; a TOOL_KEYWORDS phrase is not one.
 * The home page's own jobs ("Plan a sprint") are such queries too, each for its
 * primary tool (getIndex adds them from JOBS).
 */
export const TOOL_ALIASES: Record<string, string[]> = {
  book: [
    "Agile at Work Volume 1",
    "Agile at Work Volume 2",
    "Agile at Work Vol 1",
    "Agile at Work Vol 2",
    "Agile at Work book",
    "Who Invited AI to the Standup",
    "26 Stories About Working Better Together",
  ],
  // "A/B" ("a/b", "a b") and "AB" on their own. As words they're "ab", and
  // the matcher's part-word rule also finds "ab" inside "capable", so with
  // Show all off Agile at Work led the palette and Enter opened /comics.
  "ab-calculator": ["A/B", "AB", "A/B test", "split test"],
  // Two words to the matcher, which then finds "burn" and "down" anywhere:
  // OKR Tracker led "burn down", and the Burndown Generator wasn't listed.
  burndown: ["burn down", "burn down chart", "burndown chart"],
  burnup: ["burn up", "burn up chart", "burnup chart"],
  icebreaker: ["icebreaker", "icebreakers", "ice breakers"],
  "sprint-planning": ["plan sprint", "plan the sprint", "sprint plan"],
  prioritizer: ["prioritise a backlog"],
};

interface ToolSearchIndex {
  index: KbIndex;
  byId: Map<string, ToolDefinition>;
  /**
   * exactKey of each tool's name, id and TOOL_ALIASES → that tool; null where
   * two tools share a key.
   */
  exact: Map<string, ToolDefinition | null>;
}

let cached: ToolSearchIndex | null = null;

/**
 * A name, id or query reduced for whole-title comparison: accents, case and
 * punctuation folded, "&" read as "and". So "A/B Calculator" and "a/b
 * calculator" are one key, and "health-check" and "Health check" another.
 * Words of one letter stay ("a b calculator"): the matcher drops them.
 */
function exactKey(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join(" ");
}

function getIndex(): ToolSearchIndex {
  if (cached) return cached;
  // Everything but an unshipped comic: shelved tools must stay findable by name.
  // VIP tools stay out for everyone, the hint included: the index is built once
  // and shared, and a search result is no way to find a printed-book extra.
  const visible = getVisibleTools(true).filter((t) => !isVipOnly(t));
  const index = buildKbIndex(
    visible.map((t) => ({
      id: t.id,
      toolId: t.id,
      name: t.name,
      category: t.category,
      description: t.description,
      longDescription: [t.category, ...(TOOL_KEYWORDS[t.id] ?? [])].join(" "),
    }))
  );
  // Built from the same tools as the index, so it names nothing search hides.
  const exact = new Map<string, ToolDefinition | null>();
  for (const t of visible) {
    for (const key of [t.name, t.id, ...(TOOL_ALIASES[t.id] ?? [])].map(exactKey)) {
      if (!key) continue;
      const owner = exact.get(key);
      exact.set(key, owner === undefined || owner?.id === t.id ? t : null);
    }
  }
  // The jobs the home page offers, said the same way: each opens its own tool,
  // unless the words are already a tool's.
  const byId = new Map(visible.map((t) => [t.id, t]));
  for (const job of JOBS) {
    const key = exactKey(job.title);
    const tool = byId.get(job.primaryToolId);
    if (tool && !exact.has(key)) exact.set(key, tool);
  }
  cached = { index, byId, exact };
  return cached;
}

/**
 * The tool `query` names outright: its whole name ("Squad Health Check"),
 * its id, the last part of its address ("health-check", "wsjf"), or one of
 * its TOOL_ALIASES ("A/B"), with case, accents and punctuation folded.
 * Undefined when no tool, or more than one, answers to it.
 */
export function exactToolMatch(query: string): ToolDefinition | undefined {
  const key = exactKey(query);
  return (key && getIndex().exact.get(key)) || undefined;
}

/**
 * Spellings the tokenizer would otherwise drop ("1:1", "Q&A" and "A/B" are
 * each two 1-char tokens).
 */
function normalizeQuery(query: string): string {
  return query
    .replace(/\b1\s*[:\-/]\s*1s?\b/gi, " one on one ")
    .replace(/\bq\s*(?:&|and|n)\s*a\b/gi, " questions and answers ")
    .replace(/\ba\s*\/\s*b\b/gi, " ab ");
}

/**
 * Best tools for `query`, most relevant first. Empty query → [].
 *
 * A query that names a tool outright (exactToolMatch) puts that tool first.
 * The matcher weighs a word in a tool's name no more than the same word in
 * another tool's description, so "Squad Health Check" tied with Sprint
 * Comparison, whose description quotes it, and lost on registry order. Every
 * other query keeps the matcher's order.
 */
export function searchTools(query: string, limit = 8): ToolDefinition[] {
  const { index, byId } = getIndex();
  const exact = exactToolMatch(query);
  const ranked = matchKb(normalizeQuery(query), index, { limit: exact ? limit + 1 : limit })
    .matches.map((m) => byId.get(m.entry.id))
    .filter((t): t is ToolDefinition => Boolean(t));
  if (!exact) return ranked;
  // The comics and the books have the same title. Keep the exact tool
  // first but always offer the books alongside it for the shared title.
  const book =
    exact.id === "comics" && exactKey(query) === "agile at work" ? byId.get("book") : undefined;
  return [
    exact,
    ...(book ? [book] : []),
    ...ranked.filter((t) => t.id !== exact.id && t.id !== book?.id),
  ].slice(0, limit);
}

export interface ToolSearchGroups {
  /**
   * Listed first: the everyday tools' hits (every hit with Show all on), led
   * by the tool the query names outright, shelved or not.
   */
  main: ToolDefinition[];
  /** Hits from the "More tools" shelf, listed under their own heading. */
  shelved: ToolDefinition[];
}

/**
 * searchTools split the way the palette and the home search list it: hits
 * from the "More tools" shelf under their own heading unless `showAll`. A
 * shelved tool the query names outright stays first in `main` instead: the
 * palette's Enter opens the first row.
 */
export function searchToolGroups(query: string, limit: number, showAll: boolean): ToolSearchGroups {
  if (!query.trim()) return { main: [], shelved: [] };
  const hits = searchTools(query, limit);
  if (showAll) return { main: hits, shelved: [] };
  const exactId = exactToolMatch(query)?.id;
  return {
    main: hits.filter((t) => !isShelved(t) || t.id === exactId),
    shelved: hits.filter((t) => isShelved(t) && t.id !== exactId),
  };
}

/** Test hook: forget the memoised index. */
export function resetToolSearchIndex(): void {
  cached = null;
}
