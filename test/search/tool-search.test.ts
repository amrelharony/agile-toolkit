import { describe, expect, it, beforeEach } from "vitest";
import { searchTools, resetToolSearchIndex, TOOL_KEYWORDS } from "@/lib/search/tool-search";
import { getToolById } from "@/lib/constants/tools";

const ids = (q: string, n = 5) => searchTools(q, n).map((t) => t.id);

describe("searchTools", () => {
  beforeEach(() => resetToolSearchIndex());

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
