import { describe, expect, it, beforeEach } from "vitest";
import {
  exactToolMatch,
  searchToolGroups,
  searchTools,
  resetToolSearchIndex,
  TOOL_ALIASES,
  TOOL_KEYWORDS,
} from "@/lib/search/tool-search";
import { buildKbIndex, matchKb } from "@/lib/search/kb-core";
import { JOBS } from "@/lib/constants/jobs";
import { getToolById, tools } from "@/lib/constants/tools";
import { getVisibleTools, isShelved, isVipOnly } from "@/lib/tools/catalog";

const ids = (q: string, n = 5) => searchTools(q, n).map((t) => t.id);

describe("searchTools", () => {
  beforeEach(() => resetToolSearchIndex());

  it("keeps both formats under the shared title and finds either volume directly", () => {
    expect(ids("Agile at Work", 2)).toEqual(["comics", "book"]);
    for (const q of [
      "Agile at Work, Volume 1",
      "Agile at Work, Volume 2",
      "Who Invited AI to the Standup?",
    ])
      expect(ids(q, 1)).toEqual(["book"]);
  });

  it("only lists vocabulary for tools that exist", () => {
    for (const id of Object.keys(TOOL_KEYWORDS)) {
      expect(getToolById(id), `unknown tool id "${id}"`).toBeDefined();
    }
  });

  it.each([
    ["daily scrum", "standup"],
    ["retrospective", "retro"],
    ["definition of ready", "refinement"],
    ["definition of done", "dod-builder"],
    ["team health", "health-check"],
    ["estimate story points", "planning-poker"],
    ["whiteboard", "canvas"],
    ["1:1 with my report", "one-on-one"],
    ["Q&A", "audience-wall"],
    ["Q & A session", "audience-wall"],
    // SYS-06: "A/B" was two dropped letters, so these read only "test(ing)".
    ["A/B test", "ab-calculator"],
    ["a / b testing", "ab-calculator"],
    ["A/B", "ab-calculator"],
    ["coffee chat", "team-mixer"],
    ["pair rotation", "team-mixer"],
    ["world café", "team-mixer"],
    ["retro questions", "card-decks"],
    ["coaching questions", "card-decks"],
    ["check-in questions", "card-decks"],
    ["side discussions", "parking-lot"],
    ["issue bin", "parking-lot"],
    ["ritual reset", "meeting-audit"],
    ["coaching journal", "sm-notebook"],
    ["scrum master journal", "sm-notebook"],
    ["coaching notes", "sm-notebook"],
    ["observations", "sm-notebook"],
    // The tools plan's phase 2: its new tools, and the words its additions
    // to existing tools bring.
    ["three amigos", "example-mapping"],
    ["magic estimation", "relative-sizing"],
    ["defect triage", "bug-triage"],
    ["uphill", "hill-chart"],
    ["exploratory testing", "test-sessions"],
    ["meeting minutes", "notes-to-actions"],
    ["release notes", "release-readiness"],
    ["vision board", "product-canvas"],
    ["value proposition", "product-canvas"],
    ["shape up", "product-canvas"],
    ["lean ux", "product-canvas"],
    ["elevator pitch", "product-canvas"],
    ["idea intake", "product-canvas"],
    ["impact mapping", "impact-map"],
    ["lean value tree", "strategy-tree"],
    ["hoshin kanri", "strategy-tree"],
    ["user persona", "persona-library"],
    ["now next later", "epic-roadmap"],
    ["north star metric", "product-metrics"],
    ["pirate metrics", "product-metrics"],
    ["sample size", "ab-calculator"],
    ["statistical significance", "ab-calculator"],
    ["evidence-based management", "ebm-dashboard"],
    ["failure demand", "flow-insights"],
    ["flow distribution", "flow-insights"],
    ["definition of workflow", "kanban"],
    ["service level expectation", "kanban"],
    ["blocker clustering", "impediments"],
    ["blocked time", "impediments"],
    ["predictability", "pi-planning"],
    ["a3 report", "improve"],
    ["improvement kata", "improve"],
    ["causal loop", "root-cause"],
    ["emotional seismograph", "retro"],
    ["inception deck", "kickoff"],
    ["team canvas", "kickoff"],
    ["trade-off sliders", "kickoff"],
    ["project kickoff", "kickoff"],
    ["team alignment map", "kickoff"],
    ["time zones", "team-time"],
    ["office days", "team-time"],
    ["urgency ladder", "working-agreement"],
    ["follow the sun", "async-standup"],
    // The tools plan's phase 3: its new tools, the words its additions to
    // existing tools bring, and the neighbours those words must not take.
    ["team effectiveness", "team-assessments"],
    ["tuckman", "team-assessments"],
    ["westrum", "team-assessments"],
    ["zombie scrum", "team-assessments"],
    ["manifesto self-check", "team-assessments"],
    ["levels of conflict", "team-assessments"],
    ["psychological safety", "psych-safety"],
    ["deployment frequency", "dora-scorecard"],
    ["grow model", "coaching-studio"],
    ["clean language", "coaching-studio"],
    ["difficult conversation", "coaching-studio"],
    ["coaching agreement", "coaching-studio"],
    ["scrum master stances", "coaching-studio"],
    ["sbi feedback", "feedback-studio"],
    ["360 feedback", "feedback-studio"],
    ["upward feedback", "feedback-studio"],
    ["feedback wrap", "feedback-studio"],
    ["stakeholder feedback", "sprint-review"],
    ["rlhf", "rlhf-log"],
    ["coin flip", "picker"],
    ["dice", "picker"],
    ["johari window", "know-each-other"],
    ["user manual", "know-each-other"],
    ["personal maps", "know-each-other"],
    ["guess the teammate", "know-each-other"],
    ["scrum guide", "scrum-guide"],
    ["scrum patterns", "scrum-guide"],
    ["yesterday's weather", "scrum-guide"],
    ["live quiz", "quiz"],
    ["trivia", "quiz"],
    ["leaderboard", "quiz"],
    ["competency radar", "sm-growth"],
    ["scrum checklist", "sm-growth"],
    ["learning plan", "sm-growth"],
    ["lesson plan", "training-planner"],
    ["training session", "training-planner"],
    ["community of practice", "community-of-practice"],
    ["guild", "community-of-practice"],
    ["lunch and learn", "community-of-practice"],
    ["interview questions", "hiring-kit"],
    ["structured interview", "hiring-kit"],
    ["user interviews", "user-interviews"],
    ["delegation poker", "management-kit"],
    ["moving motivators", "management-kit"],
    ["merit money", "management-kit"],
    ["team values", "management-kit"],
    ["unconference", "open-space"],
    ["law of two feet", "open-space"],
    ["penny game", "flow-games"],
    ["kanban game", "flow-games"],
    ["technical debt game", "flow-games"],
    ["team topologies", "team-topologies"],
    ["team types", "team-topologies"],
    ["stream-aligned", "team-topologies"],
    ["team cognitive load", "team-topologies"],
    ["cognitive load", "devex-survey"],
    ["reteaming", "reteaming"],
    ["split a team", "reteaming"],
    ["meddlers", "meddlers"],
    ["buzzword bingo", "icebreaker"],
    ["escape room", "icebreaker"],
    ["would you rather", "icebreaker"],
    ["check-in", "icebreaker"],
    ["lightning decision jam", "liberating-structures"],
    ["force field analysis", "liberating-structures"],
    ["futurespective", "buy-a-feature"],
    ["play money", "buy-a-feature"],
    ["pin on image", "quick-vote"],
    ["poll", "quick-vote"],
    ["celebration grid", "retro"],
    ["overall retro", "retro"],
    ["multi-team refinement", "refinement"],
    ["kotter", "adkar"],
    ["lean change", "adkar"],
    ["change curve", "adkar"],
    ["appreciation wall", "kudos"],
  ])("finds the right tool for %j", (query, expected) => {
    expect(ids(query, 3)).toContain(expected);
  });

  // The notebook's name and description already put it in the top 3 for most
  // coaching words, so these two pin what its TOOL_KEYWORDS line adds: without
  // it, "observations" finds nothing and "coaching journal" ranks it third.
  it.each([["coaching journal"], ["observations"]])(
    "ranks the Scrum Master Notebook first for %j",
    (query) => {
      expect(ids(query, 1)).toEqual(["sm-notebook"]);
    }
  );

  // Flow Games adds "kanban game" and "wip game": the board itself stays first.
  it("opens the home page's own jobs with the tool each names", () => {
    for (const job of JOBS) {
      // What the palette's Enter opens: the first row, said in any case.
      const { main } = searchToolGroups(job.title.toLowerCase(), 8, false);
      expect(main[0]?.id, job.title).toBe(job.primaryToolId);
    }
  });

  it.each([
    ["burn down", "burndown"],
    ["Burn-down chart", "burndown"],
    ["burn up", "burnup"],
    ["icebreaker", "icebreaker"],
    ["plan the sprint", "sprint-planning"],
    ["a/b test", "ab-calculator"],
    ["mind map", "canvas"],
    ["flowchart", "canvas"],
    ["learn scrum", "scrum-guide"],
    ["vacation", "capacity-planner"],
    ["when will it be done", "release-planner"],
    ["experiment", "hypothesis-tracker"],
  ])("lists the right tool in the first rows for %j", (query, id) => {
    const { main } = searchToolGroups(query, 12, false);
    expect(main.slice(0, 3).map((t) => t.id)).toContain(id);
  });

  it("still ranks the Kanban board first for 'kanban'", () => {
    expect(ids("kanban", 1)).toEqual(["kanban"]);
  });

  it("surfaces several prioritisation frameworks for 'prioritise my backlog'", () => {
    const found = ids("prioritise my backlog", 8);
    const frameworks = ["prioritizer", "rice-scoring", "wsjf", "moscow", "ice-score"];
    expect(frameworks.filter((f) => found.includes(f)).length).toBeGreaterThanOrEqual(3);
  });

  it("still finds a shelved tool by name, flagged so callers can group it", () => {
    const hit = searchTools("model card", 3).find((t) => t.id === "model-card");
    expect(hit?.shelf).toBe("more");
    expect(searchTools("retro", 1)[0]?.shelf).toBeUndefined();
  });

  it("returns nothing for an empty query", () => {
    expect(searchTools("   ")).toEqual([]);
  });
});

// SYS-06 / D03 / S03: the matcher weighs a word in a tool's name no more than
// the same word in another tool's description, so a tool's own name tied with
// a neighbour and lost on registry order ("Squad Health Check" gave Sprint
// Comparison, whose description quotes it). A whole name or id now wins.
describe("a query that names a tool outright", () => {
  beforeEach(() => resetToolSearchIndex());

  const searchable = () => getVisibleTools(true).filter((t) => !isVipOnly(t));

  it.each([
    // The five names that lost: the audit's T028, T045, T144 and T149 among them.
    ["Squad Health Check", "health-check"],
    ["Dependency Map", "dependency-map"],
    ["Sprint Metrics", "sprint-metrics"],
    ["A/B Calculator", "ab-calculator"],
    ["Team Time", "team-time"],
    // Case, spacing and punctuation folded, "&" read as "and".
    ["squad health check", "health-check"],
    ["  Team   time ", "team-time"],
    ["a/b calculator", "ab-calculator"],
    ["SLO and Error Budget Builder", "slo-builder"],
    // An id, the end of the tool's address: one-word method names among them.
    ["health-check", "health-check"],
    ["health check", "health-check"],
    ["dependency map", "dependency-map"],
    ["velocity", "velocity"],
    ["WSJF", "wsjf"],
    ["MoSCoW", "moscow"],
    ["DACI", "daci"],
    ["burndown", "burndown"],
    // An alias (TOOL_ALIASES): "A/B" on its own read as "ab", which the
    // matcher also finds inside other words ("capable": Agile at Work).
    ["A/B", "ab-calculator"],
    ["a/b", "ab-calculator"],
    ["A / B", "ab-calculator"],
    ["a b", "ab-calculator"],
    ["AB", "ab-calculator"],
  ])("ranks %j's tool first, even with room for one result", (query, id) => {
    expect(ids(query, 1)).toEqual([id]);
    // Listed once, and a cap only cuts the list's end.
    const list = ids(query, 50);
    expect(list[0]).toBe(id);
    expect(new Set(list).size).toBe(list.length);
    expect(ids(query, 6)).toEqual(list.slice(0, 6));
  });

  it("names every searchable tool by its whole name and by its id", () => {
    const misses: string[] = [];
    for (const t of searchable()) {
      for (const q of [t.name, t.id]) {
        if (exactToolMatch(q)?.id !== t.id || ids(q, 1)[0] !== t.id) misses.push(`${q} → ${t.id}`);
      }
    }
    expect(misses).toEqual([]);
  });

  it("gives each alias to one searchable tool, which it names", () => {
    const searchableIds = new Set(searchable().map((t) => t.id));
    for (const [id, aliases] of Object.entries(TOOL_ALIASES)) {
      expect(searchableIds.has(id), `alias for a tool search hides or lacks: "${id}"`).toBe(true);
      // A key two tools shared would name neither.
      for (const alias of aliases) expect(exactToolMatch(alias)?.id, alias).toBe(id);
    }
  });

  it("names nothing search hides, and nothing for a partial or empty query", () => {
    const vip = tools.find(isVipOnly);
    expect(vip).toBeDefined();
    expect(exactToolMatch(vip!.name)).toBeUndefined();
    expect(searchTools(vip!.name, 12).filter(isVipOnly)).toEqual([]);
    for (const q of [
      "",
      "   ",
      "&",
      "/",
      "Squad Health",
      "Squad Health Checks",
      "health",
      // An alias names its tool only as the whole query.
      "A/B test results",
      "AB testing",
      "a b c",
      "ab calc",
    ]) {
      expect(exactToolMatch(q), q).toBeUndefined();
    }
  });

  // The control: any other query keeps the matcher's own order, item for item.
  it.each([
    ["daily scrum"],
    ["prioritise my backlog"],
    ["health"],
    ["squad health"],
    ["Squad Health Checks"],
    ["health check sprint"],
    ["dependency"],
    ["calculator"],
    ["error budget"],
    ["estimate story points"],
    ["sprint review demo"],
    ["burn down by severity"],
    ["ab test"],
    ["AB testing"],
  ])("keeps the matcher's order for %j", (query) => {
    const seeds = searchable().map((t) => ({
      id: t.id,
      toolId: t.id,
      name: t.name,
      category: t.category,
      description: t.description,
      longDescription: [t.category, ...(TOOL_KEYWORDS[t.id] ?? [])].join(" "),
    }));
    const raw = matchKb(query, buildKbIndex(seeds), { limit: 12 }).matches.map((m) => m.entry.id);
    expect(raw.length).toBeGreaterThan(0);
    expect(ids(query, 12)).toEqual(raw);
  });
});

describe("searchToolGroups", () => {
  beforeEach(() => resetToolSearchIndex());

  const groupIds = (q: string, limit: number, showAll: boolean) => {
    const { main, shelved } = searchToolGroups(q, limit, showAll);
    return { main: main.map((t) => t.id), shelved: shelved.map((t) => t.id) };
  };

  it.each([
    ["Agentic Workflow Designer", "agentic-workflow"],
    ["SLO & Error Budget Builder", "slo-builder"],
    ["A/B Calculator", "ab-calculator"],
    ["SPACE Pulse", "space-pulse"],
    // An alias: Agile at Work was first for these, since "ab" is in "capable".
    ["A/B", "ab-calculator"],
    ["a/b", "ab-calculator"],
    ["a b", "ab-calculator"],
    ["AB", "ab-calculator"],
  ])("puts a shelved tool named outright (%j) first, out of the shelf's group", (query, id) => {
    expect(isShelved(getToolById(id)!)).toBe(true);
    const { main, shelved } = groupIds(query, 12, false);
    expect(main[0]).toBe(id);
    expect(shelved).not.toContain(id);
    // Every other shelved hit stays in its own group.
    expect(main.slice(1).filter((x) => isShelved(getToolById(x)!))).toEqual([]);
    expect([...main, ...shelved].sort()).toEqual(ids(query, 12).sort());
  });

  it("keeps every shelved hit in its own group for any other query", () => {
    const { main, shelved } = groupIds("error budget", 12, false);
    expect(shelved).toContain("slo-builder");
    expect(main.filter((x) => isShelved(getToolById(x)!))).toEqual([]);
    expect([...main, ...shelved].sort()).toEqual(ids("error budget", 12).sort());
  });

  it("lists every hit in one group, in rank order, with Show all on", () => {
    expect(groupIds("Agentic Workflow Designer", 12, true)).toEqual({
      main: ids("Agentic Workflow Designer", 12),
      shelved: [],
    });
  });

  it("finds nothing for an empty query", () => {
    expect(groupIds("  ", 12, false)).toEqual({ main: [], shelved: [] });
  });
});
