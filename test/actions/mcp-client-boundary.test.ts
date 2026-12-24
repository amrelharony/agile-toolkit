// @vitest-environment node
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * Parking Lot's and Facilitator Timers' agent actions run inside the MCP
 * route handler, where a "use client" module's exports are client
 * references, not functions. So:
 *
 *   1. the libraries their MCP handlers call (the parking-lot model and
 *      rules, the hand-off link helpers, the timers' settings) import no
 *      client module, React DOM, zustand or the store, however deep;
 *   2. the action files themselves reach no client module but the
 *      workspace store (which every action reads in the browser and never
 *      calls on the server): not the whole hand-off registry, whose other
 *      targets reach browser-only stores and the toast, and not the docked
 *      timer, which the timers' browser handlers load only when they run.
 */
const ROOT = process.cwd();
const abs = (f: string) => path.join(ROOT, f);
const STORE = abs("src/lib/stores/workspace-store.ts");

/** The specifiers a module imports values from (type-only imports are erased). */
function valueImports(src: string): string[] {
  const from = Array.from(
    src.matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?\bfrom\s+["']([^"']+)["']/gm)
  ).map((m) => m[1]);
  const bare = Array.from(src.matchAll(/^import\s+["']([^"']+)["']/gm)).map((m) => m[1]);
  return [...from, ...bare];
}

/** A source file for an "@/" or relative specifier, or null for a package. */
function resolve(spec: string, importer: string): string | null {
  const base = spec.startsWith("@/")
    ? path.join(ROOT, "src", spec.slice(2))
    : spec.startsWith(".")
      ? path.resolve(path.dirname(importer), spec)
      : null;
  if (base === null) return null;
  for (const ext of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    if (existsSync(base + ext)) return base + ext;
  }
  throw new Error(`${importer} imports ${spec}, which doesn't resolve`);
}

const isClient = (src: string) => /^\s*["']use client["']/.test(src);

/** Every module reached from `entries`, stopping at the workspace store; and the packages. */
function walk(entries: readonly string[]) {
  const seen = new Set<string>();
  const packages = new Set<string>();
  const clients: string[] = [];
  const queue = [...entries];
  while (queue.length) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    if (file === STORE) continue;
    const src = readFileSync(file, "utf8");
    if (isClient(src)) clients.push(path.relative(ROOT, file));
    for (const spec of valueImports(src)) {
      const next = resolve(spec, file);
      if (next) queue.push(next);
      else packages.add(spec);
    }
  }
  return { seen, packages, clients };
}

describe("what the MCP handlers call", () => {
  it("imports no client module, React DOM, zustand or the store", () => {
    const { seen, packages, clients } = walk(
      [
        "src/app/(tools)/estimation-guide/references.ts",
        "src/app/(tools)/icebreaker/filter.ts",
        "src/app/(tools)/icebreaker/sizes.ts",
        "src/app/(tools)/release-planner/describe.ts",
        "src/app/(tools)/release-planner/scope-source.ts",
        "src/app/(tools)/release-planner/velocity-source.ts",
        "src/lib/adkar/curve.ts",
        "src/lib/adkar/kotter.ts",
        "src/lib/adkar/lean-change.ts",
        "src/lib/adkar/read.ts",
        "src/lib/analytics/distributions.ts",
        "src/lib/assessments/bands.ts",
        "src/lib/assessments/catalog.ts",
        "src/lib/assessments/counts.ts",
        "src/lib/assessments/format.ts",
        "src/lib/assessments/instrument.ts",
        "src/lib/assessments/instruments/ai-capabilities.ts",
        "src/lib/assessments/instruments/conflict-level.ts",
        "src/lib/assessments/instruments/five-layers.ts",
        "src/lib/assessments/instruments/fluency-zones.ts",
        "src/lib/assessments/instruments/manifesto.ts",
        "src/lib/assessments/instruments/team-common.ts",
        "src/lib/assessments/instruments/team-conditions.ts",
        "src/lib/assessments/instruments/team-dynamics.ts",
        "src/lib/assessments/instruments/team-journey.ts",
        "src/lib/assessments/instruments/team-stage.ts",
        "src/lib/assessments/instruments/westrum.ts",
        "src/lib/assessments/instruments/zombie-scrum-outside.ts",
        "src/lib/assessments/instruments/zombie-scrum.ts",
        "src/lib/assessments/markdown.ts",
        "src/lib/assessments/next-tools.ts",
        "src/lib/assessments/questionnaire.ts",
        "src/lib/assessments/rounds.ts",
        "src/lib/assessments/score.ts",
        "src/lib/assessments/summary.ts",
        "src/lib/assessments/types.ts",
        "src/lib/boards/model.ts",
        "src/lib/bug-triage/model.ts",
        "src/lib/buy-a-feature/live.ts",
        "src/lib/buy-a-feature/product-games.ts",
        "src/lib/card-decks/decks.ts",
        "src/lib/coaching/agreement.ts",
        "src/lib/coaching/model.ts",
        "src/lib/coaching/models.ts",
        "src/lib/coaching/rows.ts",
        "src/lib/coaching/scenes.ts",
        "src/lib/coaching/stances.ts",
        "src/lib/community/cadence.ts",
        "src/lib/community/charter.ts",
        "src/lib/community/health.ts",
        "src/lib/community/model.ts",
        "src/lib/community/pulse.ts",
        "src/lib/community/topics.ts",
        "src/lib/estimation/async-pack.ts",
        "src/lib/estimation/similar.ts",
        "src/lib/estimation/three-point.ts",
        "src/lib/experiments/ab.ts",
        "src/lib/experiments/model.ts",
        "src/lib/experiments/tests.ts",
        "src/lib/parking-lot/model.ts",
        "src/lib/parking-lot/route-rules.ts",
        "src/lib/pi-planning/confidence.ts",
        "src/lib/pi-planning/model.ts",
        "src/lib/pi-planning/predictability.ts",
        "src/lib/pi-planning/roam.ts",
        "src/lib/handoffs/links.ts",
        "src/lib/example-mapping/model.ts",
        "src/lib/facilitator-timers/settings.ts",
        "src/lib/facilitator-timers/model.ts",
        "src/lib/facilitator-timers/sounds.ts",
        "src/lib/feedback-studio/asks.ts",
        "src/lib/feedback-studio/checks.ts",
        "src/lib/feedback-studio/models.ts",
        "src/lib/feedback-studio/names.ts",
        "src/lib/feedback-studio/next-step.ts",
        "src/lib/feedback-studio/state.ts",
        "src/lib/ebm/model.ts",
        "src/lib/ebm/sources.ts",
        "src/lib/flow-games/ball-point.ts",
        "src/lib/flow-games/dice-of-debt.ts",
        "src/lib/flow-games/dots.ts",
        "src/lib/flow-games/featureban.ts",
        "src/lib/flow-games/games.ts",
        "src/lib/flow-games/markdown.ts",
        "src/lib/flow-games/model.ts",
        "src/lib/flow-games/next-steps.ts",
        "src/lib/flow-games/penny.ts",
        "src/lib/flow-games/state.ts",
        "src/lib/flow/blocks.ts",
        "src/lib/flow/distribution.ts",
        "src/lib/flow/stability.ts",
        "src/lib/flow/throughput.ts",
        "src/lib/hill-chart/model.ts",
        "src/lib/hiring/bank.ts",
        "src/lib/hiring/flags.ts",
        "src/lib/hiring/ids.ts",
        "src/lib/hiring/lock.ts",
        "src/lib/hiring/model.ts",
        "src/lib/hiring/templates.ts",
        "src/lib/hypotheses/value.ts",
        "src/lib/hypotheses/value-steps.ts",
        "src/lib/icebreaker/bingo-lists.ts",
        "src/lib/icebreaker/bingo.ts",
        "src/lib/icebreaker/decks.ts",
        "src/lib/icebreaker/draw-words.ts",
        "src/lib/icebreaker/escape-clues.ts",
        "src/lib/icebreaker/escape-locks.ts",
        "src/lib/icebreaker/games-state.ts",
        "src/lib/icebreaker/games.ts",
        "src/lib/icebreaker/play-pack.ts",
        "src/lib/icebreaker/rounds.ts",
        "src/lib/icebreaker/session.ts",
        "src/lib/icebreaker/settings.ts",
        "src/lib/icebreaker/text.ts",
        "src/lib/impediments/blockers.ts",
        "src/lib/impediments/clusters.ts",
        "src/lib/improve/coaching.ts",
        "src/lib/improve/model.ts",
        "src/lib/kanban/statik.ts",
        "src/lib/kanban/workflow-view.ts",
        "src/lib/kanban/workflow.ts",
        "src/lib/kickoff/formats.ts",
        "src/lib/kickoff/model.ts",
        "src/lib/kickoff/next-step.ts",
        "src/lib/know-each-other/common.ts",
        "src/lib/know-each-other/credit.ts",
        "src/lib/know-each-other/game.ts",
        "src/lib/know-each-other/ids.ts",
        "src/lib/know-each-other/johari.ts",
        "src/lib/know-each-other/live.ts",
        "src/lib/know-each-other/model.ts",
        "src/lib/know-each-other/next-step.ts",
        "src/lib/know-each-other/pack.ts",
        "src/lib/know-each-other/prompts.ts",
        "src/lib/know-each-other/replies.ts",
        "src/lib/know-each-other/state.ts",
        "src/lib/know-each-other/words.ts",
        "src/lib/liberating-structures/capture.ts",
        "src/lib/liberating-structures/catalog.ts",
        "src/lib/liberating-structures/next-step.ts",
        "src/lib/liberating-structures/rooms.ts",
        "src/lib/liberating-structures/run-events.ts",
        "src/lib/liberating-structures/run-head.ts",
        "src/lib/liberating-structures/runs.ts",
        "src/lib/management-kit/credit.ts",
        "src/lib/management-kit/decks.ts",
        "src/lib/management-kit/live.ts",
        "src/lib/management-kit/model.ts",
        "src/lib/management-kit/next-step.ts",
        "src/lib/management-kit/rows.ts",
        "src/lib/management-kit/sorts.ts",
        "src/lib/meddlers/deck.ts",
        "src/lib/meddlers/model.ts",
        "src/lib/meddlers/next-step.ts",
        "src/lib/meddlers/rating.ts",
        "src/lib/notes-to-actions/due.ts",
        "src/lib/notes-to-actions/extract.ts",
        "src/lib/notes-to-actions/model.ts",
        "src/lib/open-space/model.ts",
        "src/lib/open-space/next-step.ts",
        "src/lib/open-space/setup.ts",
        "src/lib/personas/from-notes.ts",
        "src/lib/personas/interviews.ts",
        "src/lib/personas/model.ts",
        "src/lib/product-canvas/bets.ts",
        "src/lib/product-canvas/fields.ts",
        "src/lib/product-canvas/intake.ts",
        "src/lib/product-canvas/model.ts",
        "src/lib/product-canvas/starter.ts",
        "src/lib/product-metrics/model.ts",
        "src/lib/product-metrics/templates.ts",
        "src/lib/quick-vote/backdrop-ids.ts",
        "src/lib/quick-vote/grid.ts",
        "src/lib/quick-vote/results.ts",
        "src/lib/quick-vote/spot.ts",
        "src/lib/quiz-tool/format.ts",
        "src/lib/quiz-tool/links.ts",
        "src/lib/quiz-tool/pick.ts",
        "src/lib/quiz-tool/refs.ts",
        "src/lib/quiz-tool/runs.ts",
        "src/lib/quiz/bank.ts",
        "src/lib/quiz/banks/index.ts",
        "src/lib/quiz/drafts.ts",
        "src/lib/quiz/live.ts",
        "src/lib/refinement/multi-team.ts",
        "src/lib/refinement/story-state.ts",
        "src/lib/relative-sizing/model.ts",
        "src/lib/relative-sizing/state.ts",
        "src/lib/releases/notes-steps.ts",
        "src/lib/releases/notes.ts",
        "src/lib/reteaming/model.ts",
        "src/lib/reteaming/next-step.ts",
        "src/lib/reteaming/patterns.ts",
        "src/lib/retro/celebration-grid.ts",
        "src/lib/retro/overall-format.ts",
        "src/lib/retro/overall.ts",
        "src/lib/retro/seismograph.ts",
        "src/lib/roadmap/epic-source.ts",
        "src/lib/roadmap/horizons.ts",
        "src/lib/root-cause/loops.ts",
        "src/lib/scrum-guide/credit.ts",
        "src/lib/scrum-guide/guide-2020.ts",
        "src/lib/scrum-guide/ids.ts",
        "src/lib/scrum-guide/search.ts",
        "src/lib/scrum-patterns/catalog.ts",
        "src/lib/scrum-patterns/ids.ts",
        "src/lib/scrum-patterns/match.ts",
        "src/lib/scrum-patterns/model.ts",
        "src/lib/sm-growth/audit.ts",
        "src/lib/sm-growth/model.ts",
        "src/lib/standup/digest-ai.ts",
        "src/lib/standup/entries.ts",
        "src/lib/strategy-map/checks.ts",
        "src/lib/strategy-map/drafts.ts",
        "src/lib/strategy-map/formats.ts",
        "src/lib/strategy-map/model.ts",
        "src/lib/strategy-map/rules.ts",
        "src/lib/strategy-map/send.ts",
        "src/lib/team-assessments/checks.ts",
        "src/lib/team-assessments/conflict.ts",
        "src/lib/team-assessments/day.ts",
        "src/lib/team-assessments/private-views.ts",
        "src/lib/team-assessments/rounds.ts",
        "src/lib/team-assessments/verdict.ts",
        "src/lib/team-time/model.ts",
        "src/lib/team-time/next-step.ts",
        "src/lib/team-time/note.ts",
        "src/lib/team-time/rotation.ts",
        "src/lib/team-time/sun.ts",
        "src/lib/team-time/validate.ts",
        "src/lib/team-topologies/labels.ts",
        "src/lib/team-topologies/model.ts",
        "src/lib/team-topologies/next-step.ts",
        "src/lib/test-sessions/model.ts",
        "src/lib/timer/split.ts",
        "src/lib/training/model.ts",
        "src/lib/training/next-step.ts",
        "src/lib/training/parts.ts",
        "src/lib/trees/parent-tree.ts",
        "src/lib/utils/hash-pack.ts",
        "src/lib/utils/well-formed.ts",
        "src/lib/working-agreement/model.ts",
        "src/lib/working-agreement/templates.ts",
      ].map(abs)
    );
    expect(clients).toEqual([]);
    expect(seen.has(STORE)).toBe(false);
    // It did walk the libraries (a broken walk would pass vacuously).
    expect(seen.size).toBeGreaterThan(6);
    for (const banned of ["react-dom", "zustand"]) {
      expect(Array.from(packages)).not.toContain(banned);
    }
  });
});

describe("the action files", () => {
  it.each([
    // One tool id per line, so tools added side by side merge cleanly.
    "ab-calculator",
    "adkar",
    "async-standup",
    "bug-triage",
    "buy-a-feature",
    "coaching-studio",
    "community-of-practice",
    "parking-lot",
    "pi-planning",
    "planning-poker",
    "ebm-dashboard",
    "example-mapping",
    "facilitator-timers",
    "epic-roadmap",
    "feedback-studio",
    "flow-games",
    "flow-insights",
    "hill-chart",
    "hiring-kit",
    "hypothesis-tracker",
    "icebreaker",
    "impact-map",
    "impediments",
    "improve",
    "kanban",
    "kickoff",
    "know-each-other",
    "liberating-structures",
    "management-kit",
    "meddlers",
    "notes-to-actions",
    "open-space",
    "persona-library",
    "product-canvas",
    "product-metrics",
    "quick-vote",
    "quiz",
    "refinement",
    "relative-sizing",
    "release-readiness",
    "reteaming",
    "retro",
    "root-cause",
    "scrum-guide",
    "sm-growth",
    "strategy-tree",
    "team-assessments",
    "team-time",
    "team-topologies",
    "test-sessions",
    "training-planner",
    "working-agreement",
  ])("%s reaches no client module but the workspace store", (tool) => {
    const { seen, clients } = walk([abs(`src/lib/actions/tools/${tool}.ts`)]);
    expect(clients).toEqual([]);
    expect(seen.has(abs("src/lib/handoffs/registry.ts"))).toBe(false);
    expect(seen.has(abs("src/lib/timer/dock-timer.ts"))).toBe(false);
    expect(seen.has(abs("src/lib/facilitator-timers/store.ts"))).toBe(false);
    expect(seen.size).toBeGreaterThan(4);
  });
});
