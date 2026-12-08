// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GUIDES as CEREMONIES } from "@/lib/tools/guides/ceremonies";
import { GUIDES as DELIVERY } from "@/lib/tools/guides/delivery";
import { GUIDES as LIBRARY } from "@/lib/tools/guides/library";
import { GUIDES as PRIORITIZE } from "@/lib/tools/guides/prioritize";
import { GUIDES as TEAM } from "@/lib/tools/guides/team";

/*
 * The phase 3 guides were written from the drafts before the chains built
 * the buttons. A reader following How this works (or saying the label to
 * voice control) looks for a button by the name the guide gives it, so each
 * guide names its page's AI buttons, and the word that takes a suggestion,
 * exactly as the page labels them. The lead extends this at each landing
 * whose guide names an AI button (p3-chains.md, "Cross-PR steps").
 */

/** Every phase 3 guide this test reads, by chunk. Add a chunk's import when a tool in it lands. */
const GUIDES = [...TEAM, ...LIBRARY, ...CEREMONIES, ...PRIORITIZE, ...DELIVERY];

const guideText = (id: string) => {
  const g = GUIDES.find((x) => x.toolId === id);
  if (!g) throw new Error(`No guide for ${id}`);
  return [g.summary, ...g.steps, ...(g.tips ?? [])].join("\n");
};

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

/**
 * A prop's text in a tag's props: a string literal (`label="…"`), or an
 * UPPER_CASE constant declared in the same file (`fallbackLabel={GUIDE_LABEL}`
 * beside `const GUIDE_LABEL = "…"`).
 */
function propText(src: string, part: string, prop: string): string | undefined {
  const m = new RegExp(`${prop}=(?:"([^"]+)"|\\{([A-Z][A-Z0-9_]*)\\})`).exec(part);
  if (!m) return undefined;
  if (m[1] !== undefined) return m[1];
  return new RegExp(`\\bconst ${m[2]} = "([^"]+)"`).exec(src)?.[1];
}

/** The AI button's own label, for a page that passes no `label`. */
const DEFAULT_LABEL = "Ask Amr";

/**
 * Each `<AiButton label="…" fallbackLabel="…">` pair in a page file, in
 * order (the kit's default label where a button with a fallback passes none).
 */
function aiLabels(file: string): { label: string; fallbackLabel: string }[] {
  const src = read(join("src/app/(tools)", file));
  const pairs: { label: string; fallbackLabel: string }[] = [];
  // Each button's props run to the next button (an arrow's `=>` ends no tag).
  for (const part of src.split(/<AiButton\b/).slice(1)) {
    const fallbackLabel = propText(src, part, "\\bfallbackLabel");
    const label = propText(src, part, "(?<![-\\w])label") ?? DEFAULT_LABEL;
    if (fallbackLabel) pairs.push({ label, fallbackLabel });
  }
  return pairs;
}

/** The suggestions kit's own accept word, for a page that passes no `acceptLabel`. */
const DEFAULT_ACCEPT = "Add";

/** Each `<AiSuggestions>`'s accept word in a page file, in order (the kit's default where none is passed). */
function acceptLabels(file: string): string[] {
  const src = read(join("src/app/(tools)", file));
  return src
    .split(/<AiSuggestions\b/)
    .slice(1)
    .map((part) => {
      // The tag's props run to its own closing `/>`.
      const props = part.slice(0, part.indexOf("/>"));
      return /\bacceptLabel="([^"]+)"/.exec(props)?.[1] ?? DEFAULT_ACCEPT;
    });
}

/** A string constant's value in a source file. */
function constant(file: string, name: string): string {
  const m = new RegExp(`export const ${name} = "([^"]+)"`).exec(read(file));
  if (!m) throw new Error(`No ${name} in ${file}`);
  return m[1];
}

const SUMMARY_PANEL = "src/components/assessments/summary-panel.tsx";

/** The word the summary panel takes a suggestion with (its own `acceptLabel`). */
const summaryAccept = () => {
  const m = /\bacceptLabel="([^"]+)"/.exec(read(SUMMARY_PANEL));
  if (!m) throw new Error(`No acceptLabel in ${SUMMARY_PANEL}`);
  return m[1];
};

/**
 * Each landed tool: the page files holding its own AI buttons, the words its
 * suggestions are taken with, whether it shows the assessment engine's
 * summary panel (whose button labels are the engine's), and whether its
 * guide also names the word the panel's suggestions are taken with.
 */
const TOOLS: {
  id: string;
  buttons: string[];
  accept: string[];
  summary?: true;
  summaryAccept?: true;
}[] = [
  // P3.3
  {
    id: "feedback-studio",
    buttons: ["feedback-studio/rewrite-panel.tsx"],
    accept: ["Use"],
    summary: true,
  },
  // P3.2: the talk's lines and the practice's debrief points are taken with the kit's "Add".
  {
    id: "coaching-studio",
    buttons: ["coaching-studio/talk-panel.tsx", "coaching-studio/practice-run.tsx"],
    accept: ["Add", "Add"],
  },
  // P3.1: no AI button of its own; the summary panel's, taken with the panel's "Keep".
  {
    id: "team-assessments",
    buttons: [],
    accept: [],
    summary: true,
    summaryAccept: true,
  },
  // P3.4: the prompt ideas are taken with the kit's "Add".
  {
    id: "know-each-other",
    buttons: ["know-each-other/prompts-panel.tsx"],
    accept: ["Add"],
  },
  // P3.6a: the outline's modules are taken with "Add", a module's drafted parts with "Use".
  {
    id: "training-planner",
    buttons: ["training-planner/outline.tsx", "training-planner/module-card.tsx"],
    accept: ["Add", "Use"],
  },
  // P3.6a: the charter's draft lines and the topic ideas are taken with the kit's "Add".
  {
    id: "community-of-practice",
    buttons: ["community-of-practice/charter-tab.tsx", "community-of-practice/topics-tab.tsx"],
    accept: ["Add", "Add"],
  },
  // P3.5a: a suggested pattern is taken with "Mark as trying".
  {
    id: "scrum-guide",
    buttons: ["scrum-guide/patterns-panel.tsx"],
    accept: ["Mark as trying"],
  },
  // P3.5a: the drafted questions are taken with the kit's "Add".
  {
    id: "quiz",
    buttons: ["quiz/draft-panel.tsx"],
    accept: ["Add"],
  },
  // P3.6b: drafted questions are taken with the kit's "Add", a suggested rewrite with "Use".
  {
    id: "hiring-kit",
    buttons: ["hiring-kit/add-questions.tsx", "hiring-kit/review-panel.tsx"],
    accept: ["Add", "Use"],
  },
  // P3.7: suggested decision areas and a value's suggested lines are taken with the kit's "Add".
  {
    id: "management-kit",
    buttons: ["management-kit/delegation-tab.tsx", "management-kit/values-tab.tsx"],
    accept: ["Add", "Add"],
  },
  // P3.5b: no AI button of its own; the summary panel's, taken with the panel's "Keep".
  {
    id: "sm-growth",
    buttons: [],
    accept: [],
    summary: true,
    summaryAccept: true,
  },
  // P3.8b: the drafted summary and actions are taken with "Keep".
  {
    id: "open-space",
    buttons: ["open-space/proceedings.tsx"],
    accept: ["Keep"],
  },
  // P3.8c: the future look-back's drafted themes are taken with "Keep".
  {
    id: "buy-a-feature",
    buttons: ["buy-a-feature/games/look-back.tsx"],
    accept: ["Keep"],
  },
  // P3.10a: the map review's notes are taken with "Add", a load check's summary with the panel's "Keep".
  {
    id: "team-topologies",
    buttons: ["team-topologies/review-panel.tsx"],
    accept: ["Add"],
    summary: true,
    summaryAccept: true,
  },
  // P3.10a: the checklist's drafted lines are taken with the kit's "Add".
  {
    id: "reteaming",
    buttons: ["reteaming/checklist-card.tsx"],
    accept: ["Add"],
  },
  // P3.10a: the drafted challenges are taken with the kit's "Add".
  {
    id: "meddlers",
    buttons: ["meddlers/game-setup.tsx"],
    accept: ["Add"],
  },
  // P3.10c: Lean Change's drafted options and experiments are taken with "Add".
  {
    id: "adkar",
    buttons: ["adkar/components/lean-change.tsx"],
    accept: ["Add"],
  },
  // P3.8a: a wording of the question is taken with "Use", a reframed problem with "Keep".
  {
    id: "liberating-structures",
    buttons: [
      "liberating-structures/components/invite-panel.tsx",
      "liberating-structures/run-reframe.tsx",
    ],
    accept: ["Use", "Keep"],
  },
  // P3.9a: the debrief questions and the takeaway are taken with "Keep".
  {
    id: "flow-games",
    buttons: ["flow-games/debrief-panel.tsx"],
    accept: ["Keep"],
  },
  // P3.9b: suggested pairs and line-ups, and bingo and drawing words, are taken with "Add".
  {
    id: "icebreaker",
    buttons: ["icebreaker/games/ask-amr-pairs.tsx", "icebreaker/games/ask-amr-words.tsx"],
    accept: ["Add", "Add"],
  },
];

describe("the phase 3 guides name the AI buttons as the pages label them", () => {
  it("pins the assessment summary panel's labels and the suggestions' all button", () => {
    expect(constant(SUMMARY_PANEL, "SUMMARY_ASK_LABEL")).toBe("Ask Amr for a summary");
    expect(constant(SUMMARY_PANEL, "SUMMARY_FALLBACK_LABEL")).toBe("Suggest without AI");
    // The all button reads "{acceptLabel} all {n}": "Use all 3", "Keep all 2".
    expect(read("src/components/ai/ai-suggestions.tsx")).toContain(
      "{acceptLabel} all {left.length}"
    );
    // A page that passes no acceptLabel takes suggestions with the kit's "Add".
    expect(read("src/components/ai/ai-suggestions.tsx")).toContain(
      `acceptLabel = "${DEFAULT_ACCEPT}"`
    );
    // A button that passes no label reads the kit's "Ask Amr".
    expect(read("src/components/ai/ai-button.tsx")).toContain(`label = "${DEFAULT_LABEL}"`);
  });

  it.each(TOOLS.map((t) => [t.id, t] as const))("%s", (id, t) => {
    const text = guideText(id);
    for (const file of t.buttons) {
      const pairs = aiLabels(file);
      expect(pairs.length, file).toBeGreaterThan(0);
      for (const { label, fallbackLabel } of pairs) {
        expect(text, label).toContain(label);
        expect(text, fallbackLabel).toContain(fallbackLabel);
      }
    }
    const accepts = t.buttons.flatMap(acceptLabels);
    expect(accepts, id).toEqual(t.accept);
    for (const word of t.accept) expect(text).toMatch(new RegExp(`\\b${word}\\b`));
    if (t.summary) {
      expect(text).toContain(constant(SUMMARY_PANEL, "SUMMARY_ASK_LABEL"));
      expect(text).toContain(constant(SUMMARY_PANEL, "SUMMARY_FALLBACK_LABEL"));
    }
    if (t.summaryAccept) expect(text).toMatch(new RegExp(`\\b${summaryAccept()}\\b`));
  });

  it("pins the summary panel's accept word, which Team Assessments' guide names", () => {
    expect(summaryAccept()).toBe("Keep");
  });

  it("pins Feedback Studio's own AI labels", () => {
    expect(aiLabels("feedback-studio/rewrite-panel.tsx")).toEqual([
      { label: "Ask Amr to reword", fallbackLabel: "Tidy without AI" },
    ]);
  });

  it("pins Know Each Other's own AI labels", () => {
    expect(aiLabels("know-each-other/prompts-panel.tsx")).toEqual([
      { label: "Ask Amr for prompts", fallbackLabel: "Suggest without AI" },
    ]);
    // The guide names the Add that takes a prompt idea in the same step as the buttons.
    const step = GUIDES.find((g) => g.toolId === "know-each-other")?.steps.find((x) =>
      x.includes("Ask Amr for prompts")
    );
    expect(step).toMatch(/\bpress Add\b/);
  });

  it("pins Training Planner's own AI labels", () => {
    expect(aiLabels("training-planner/outline.tsx")).toEqual([
      { label: "Ask Amr for an outline", fallbackLabel: "Outline without AI" },
    ]);
    expect(aiLabels("training-planner/module-card.tsx")).toEqual([
      { label: "Ask Amr to draft the parts", fallbackLabel: "Draft without AI" },
    ]);
    // The guide names each accept word in the same step as its buttons.
    const steps = GUIDES.find((g) => g.toolId === "training-planner")?.steps ?? [];
    expect(steps.find((x) => x.includes("Ask Amr for an outline"))).toMatch(/\bpress Add\b/);
    expect(steps.find((x) => x.includes("Ask Amr to draft the parts"))).toMatch(/\bUse\b/);
  });

  it("pins the Community of Practice Kit's own AI labels", () => {
    expect(aiLabels("community-of-practice/charter-tab.tsx")).toEqual([
      { label: "Ask Amr to draft the charter", fallbackLabel: "Draft without AI" },
    ]);
    expect(aiLabels("community-of-practice/topics-tab.tsx")).toEqual([
      { label: "Ask Amr for topic ideas", fallbackLabel: "Ideas without AI" },
    ]);
    // The guide names the Add that takes a charter line in the same step as the buttons.
    const step = GUIDES.find((g) => g.toolId === "community-of-practice")?.steps.find((x) =>
      x.includes("Ask Amr to draft the charter")
    );
    expect(step).toMatch(/\bpress Add\b/);
  });

  it("pins Scrum Guide & Patterns' own AI labels", () => {
    expect(aiLabels("scrum-guide/patterns-panel.tsx")).toEqual([
      { label: "Ask Amr", fallbackLabel: "Find without AI" },
    ]);
    // The guide names the word that keeps a suggested pattern in the same step as the buttons.
    const step = GUIDES.find((g) => g.toolId === "scrum-guide")?.steps.find((x) =>
      x.includes("Find without AI")
    );
    expect(step).toMatch(/\bAsk Amr suggests\b/);
    expect(step).toMatch(/\bMark as trying\b/);
  });

  it("pins Quiz's own AI labels", () => {
    expect(aiLabels("quiz/draft-panel.tsx")).toEqual([
      { label: "Ask Amr to draft", fallbackLabel: "Draft without AI" },
    ]);
    // The guide names the Add that takes a drafted question in the same step as the buttons.
    const step = GUIDES.find((g) => g.toolId === "quiz")?.steps.find((x) =>
      x.includes("Ask Amr to draft")
    );
    expect(step).toMatch(/\bAdd\b/);
  });

  it("pins the Hiring Kit's own AI labels", () => {
    expect(aiLabels("hiring-kit/add-questions.tsx")).toEqual([
      { label: "Ask Amr for questions", fallbackLabel: "Questions from the bank" },
    ]);
    // Check the questions reads the same with AI or without, so the guide holds either way.
    expect(aiLabels("hiring-kit/review-panel.tsx")).toEqual([
      { label: "Check the questions", fallbackLabel: "Check the questions" },
    ]);
    // The guide names each accept word in the same step as its buttons.
    const step = GUIDES.find((g) => g.toolId === "hiring-kit")?.steps.find((x) =>
      x.includes("Ask Amr for questions")
    );
    expect(step).toMatch(/\bthen Add the ones you want\b/);
    expect(step).toMatch(/\bUse takes a rewrite\b/);
  });

  it("pins the Management Kit's own AI labels", () => {
    expect(aiLabels("management-kit/delegation-tab.tsx")).toEqual([
      { label: "Ask Amr for decision areas", fallbackLabel: "Suggest without AI" },
    ]);
    expect(aiLabels("management-kit/values-tab.tsx")).toEqual([
      { label: "Ask Amr what it looks like", fallbackLabel: "Use the cards' lines" },
    ]);
    // The guide names the Add that takes a suggestion in the same step as each button.
    const steps = GUIDES.find((g) => g.toolId === "management-kit")?.steps ?? [];
    expect(steps.find((x) => x.includes("Ask Amr for decision areas"))).toMatch(/\bpress Add\b/);
    expect(steps.find((x) => x.includes("Ask Amr what it looks like"))).toMatch(/\bpress Add\b/);
  });

  it("pins Scrum Master Growth's summary step: Keep puts a focus line on the plan", () => {
    // The page shows the engine's summary panel and no AI button of its own.
    expect(aiLabels("sm-growth/check-tab.tsx")).toEqual([]);
    const step = GUIDES.find((g) => g.toolId === "sm-growth")?.steps.find((x) =>
      x.includes("Ask Amr for a summary")
    );
    expect(step).toContain("Suggest without AI");
    expect(step).toMatch(/\bKeep\b/);
  });

  it("pins Open Space's own AI labels", () => {
    expect(aiLabels("open-space/proceedings.tsx")).toEqual([
      { label: "Ask Amr to draft the proceedings", fallbackLabel: "Draft without AI" },
    ]);
    // The guide names the Keep that takes a drafted line in the same step as the buttons.
    const step = GUIDES.find((g) => g.toolId === "open-space")?.steps.find((x) =>
      x.includes("Ask Amr to draft the proceedings")
    );
    expect(step).toContain("Draft without AI");
    expect(step).toMatch(/\bKeep\b/);
  });

  it("pins Buy-a-Feature's look-back AI labels", () => {
    expect(aiLabels("buy-a-feature/games/look-back.tsx")).toEqual([
      { label: "Ask Amr to group", fallbackLabel: "Group by shared words" },
    ]);
    // The guide names the Keep that takes a drafted theme in the same step as the buttons.
    const step = GUIDES.find((g) => g.toolId === "buy-a-feature")?.steps.find((x) =>
      x.includes("Ask Amr to group")
    );
    expect(step).toContain("Group by shared words");
    expect(step).toMatch(/\bKeep\b/);
  });

  it("pins Team Types' own AI labels", () => {
    expect(aiLabels("team-topologies/review-panel.tsx")).toEqual([
      { label: "Ask Amr to review", fallbackLabel: "Review without AI" },
    ]);
    // The guide names the Add that takes a note in the same step as the review's buttons,
    // and the Keep that takes a load check's summary in the same step as the panel's.
    const steps = GUIDES.find((g) => g.toolId === "team-topologies")?.steps ?? [];
    expect(steps.find((x) => x.includes("Ask Amr to review"))).toMatch(/\bpress Add\b/);
    const summary = steps.find((x) => x.includes("Ask Amr for a summary"));
    expect(summary).toContain("Suggest without AI");
    expect(summary).toMatch(/\bKeep\b/);
  });

  it("pins Reteaming's own AI labels", () => {
    expect(aiLabels("reteaming/checklist-card.tsx")).toEqual([
      { label: "Ask Amr for more", fallbackLabel: "Suggest lines without AI" },
    ]);
    // The guide names the Add that takes a drafted line in the same step as the buttons.
    const step = GUIDES.find((g) => g.toolId === "reteaming")?.steps.find((x) =>
      x.includes("Ask Amr for more")
    );
    expect(step).toMatch(/\bpress Add\b/);
  });

  it("pins the Team Structure Game's own AI labels", () => {
    expect(aiLabels("meddlers/game-setup.tsx")).toEqual([
      { label: "Ask Amr for challenges", fallbackLabel: "Draw three without AI" },
    ]);
    // The guide names the Add that takes a drafted challenge in the same step as the buttons.
    const step = GUIDES.find((g) => g.toolId === "meddlers")?.steps.find((x) =>
      x.includes("Ask Amr for challenges")
    );
    expect(step).toMatch(/\bpress Add\b/);
  });

  it("pins ADKAR's Lean Change AI labels", () => {
    expect(aiLabels("adkar/components/lean-change.tsx")).toEqual([
      { label: "Ask Amr for options", fallbackLabel: "Suggest without AI" },
    ]);
    // The guide names both buttons and the Add that takes a suggestion in one step.
    const step = GUIDES.find((g) => g.toolId === "adkar")?.steps.find((x) =>
      x.includes("Ask Amr for options")
    );
    expect(step).toContain("Suggest without AI");
    expect(step).toMatch(/\bpress Add\b/);
  });

  it("pins Liberating Structures & Workshops' own AI labels", () => {
    expect(aiLabels("liberating-structures/components/invite-panel.tsx")).toEqual([
      { label: "Ask Amr for the question", fallbackLabel: "Use the card's question" },
    ]);
    expect(aiLabels("liberating-structures/run-reframe.tsx")).toEqual([
      { label: "Ask Amr to reframe", fallbackLabel: "Reframe without AI" },
    ]);
    // The guide names each accept word in the same step as its buttons.
    const steps = GUIDES.find((g) => g.toolId === "liberating-structures")?.steps ?? [];
    expect(steps.find((x) => x.includes("Ask Amr for the question"))).toMatch(
      /\bUse the wording you want\b/
    );
    const reframe = steps.find((x) => x.includes("Ask Amr to reframe"));
    expect(reframe).toContain("Reframe without AI");
    expect(reframe).toMatch(/\bKeep\b/);
  });

  it("pins Flow Games' debrief AI labels", () => {
    expect(aiLabels("flow-games/debrief-panel.tsx")).toEqual([
      { label: "Ask Amr for debrief questions", fallbackLabel: "Suggest without AI" },
    ]);
    // The guide names both buttons and the Keep that takes a line in one step.
    const step = GUIDES.find((g) => g.toolId === "flow-games")?.steps.find((x) =>
      x.includes("Ask Amr for debrief questions")
    );
    expect(step).toContain("Suggest without AI");
    expect(step).toMatch(/\bpress Keep\b/);
  });

  it("names Flow Games' example button as the empty state labels it", () => {
    // The empty state uses LoadExampleButton's own label, "Load an example".
    const page = read("src/app/(tools)/flow-games/flow-games-client.tsx");
    expect(page).toMatch(/<LoadExampleButton onLoad=\{loadExample\} \/>/);
    const tips = GUIDES.find((g) => g.toolId === "flow-games")?.tips ?? [];
    expect(tips.some((t) => t.includes("Load an example"))).toBe(true);
    expect(tips.some((t) => /\bLoad example\b/.test(t))).toBe(false);
  });

  it("pins Ice Breaker's list AI labels", () => {
    // Both list editors use the kit's own label, Ask Amr.
    for (const file of [
      "icebreaker/games/ask-amr-pairs.tsx",
      "icebreaker/games/ask-amr-words.tsx",
    ]) {
      expect(aiLabels(file), file).toEqual([
        { label: "Ask Amr", fallbackLabel: "Suggest without AI" },
      ]);
    }
    // The guide names both buttons, what they suggest and the Add that takes one, in one step.
    const step = GUIDES.find((g) => g.toolId === "icebreaker")?.steps.find((x) =>
      x.includes("Suggest without AI")
    );
    expect(step).toMatch(/^Ask Amr suggests pairs, line-ups and words\b/);
    expect(step).toMatch(/\bclick Add\b/);
  });

  it("pins Coaching Studio's own AI labels", () => {
    expect(aiLabels("coaching-studio/talk-panel.tsx")).toEqual([
      { label: "Ask Amr", fallbackLabel: "Next guide question" },
      { label: "Ask Amr to sum up", fallbackLabel: "Sum up without AI" },
    ]);
    expect(aiLabels("coaching-studio/practice-run.tsx")).toEqual([
      { label: "Say it", fallbackLabel: "Say it" },
      { label: "Ask Amr to debrief", fallbackLabel: "Debrief without AI" },
    ]);
  });
});
