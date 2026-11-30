import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROSTER_TOOLS } from "@/app/(meta)/team/roster-tools";
import { getToolById } from "@/lib/constants/tools";
import { STRATEGY_FORMATS, TREE_FORMATS } from "@/lib/strategy-map/formats";

/**
 * The Team page's "Where the team list is used": every entry is a real
 * tool (the page skips an unknown id), each once, and the people tools
 * that stamp roster member ids are listed.
 */
describe("ROSTER_TOOLS", () => {
  it("names real tools, each once", () => {
    const ids = ROSTER_TOOLS.map((t) => t.toolId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(getToolById(id), id).toBeTruthy();
  });

  it("lists the 1:1 log and the onboarding tracker", () => {
    expect(ROSTER_TOOLS.map((t) => t.toolId)).toEqual(
      expect.arrayContaining(["one-on-one", "onboarding-tracker"])
    );
  });

  it("lists the DACI and RAPID pages beside the Decision Log: all three pick people from the roster", () => {
    expect(ROSTER_TOOLS.map((t) => t.toolId)).toEqual(
      expect.arrayContaining(["decision-log", "daci", "rapid-decision"])
    );
    const use = (id: string) => ROSTER_TOOLS.find((t) => t.toolId === id)?.use ?? "";
    expect(use("daci")).toMatch(/Approver, Driver, Contributors and Informed/);
    expect(use("rapid-decision")).toMatch(/Decide, Recommend, Agree, Perform and Input/);
  });

  it("lists the Phase 8 tools whose owner or author comes from the roster's person picker", () => {
    const phase8 = ["okrs", "risk-register", "flaky-tests", "code-review-metrics"];
    expect(ROSTER_TOOLS.map((t) => t.toolId)).toEqual(expect.arrayContaining(phase8));
    // Each of these pages renders a PersonPicker (components/team/person-picker).
    for (const id of phase8) {
      const dir = join(process.cwd(), "src", "app", "(tools)", id);
      const files = readdirSync(dir).filter((f) => f.endsWith(".tsx"));
      expect(
        files.some((f) => readFileSync(join(dir, f), "utf8").includes("<PersonPicker")),
        id
      ).toBe(true);
    }
    const use = (id: string) => ROSTER_TOOLS.find((t) => t.toolId === id)?.use ?? "";
    expect(use("okrs")).toMatch(/objective's owner/);
    expect(use("code-review-metrics")).toMatch(/author/);
  });

  it("lists every tool whose page picks names from the team list", () => {
    const tools = join(process.cwd(), "src", "app", "(tools)");
    const picks = /<PersonPicker|<PeoplePicker|useTeamRoster\(/;
    const readsRoster = (dir: string): boolean =>
      readdirSync(dir, { withFileTypes: true }).some((e) =>
        e.isDirectory()
          ? readsRoster(join(dir, e.name))
          : /\.tsx?$/.test(e.name) && picks.test(readFileSync(join(dir, e.name), "utf8"))
      );
    const found = readdirSync(tools, { withFileTypes: true })
      .filter((e) => e.isDirectory() && readsRoster(join(tools, e.name)))
      .map((e) => e.name);
    // The Strategy Tree's owner field is the shared strategy-map node form's PersonPicker.
    const ids = ROSTER_TOOLS.map((t) => t.toolId);
    expect(ids).toEqual(expect.arrayContaining([...found, "strategy-tree"]));
    const use = (id: string) => ROSTER_TOOLS.find((t) => t.toolId === id)?.use ?? "";
    expect(use("premortem")).toMatch(/each cause's owner/);
    expect(use("premortem")).toMatch(/dot-voting budget/);
  });

  it("says the Strategy Tree offers owners on every level with an Owner field, not only where one is asked for", () => {
    // The node form shows the owner picker wherever a level has the field
    // (the Lean Value Tree's Initiative), not only where the level asks for one.
    const optional = TREE_FORMATS.flatMap((f) =>
      STRATEGY_FORMATS[f].levels.filter(
        (l) => l.fields.includes("owner") && !l.required.includes("owner")
      )
    );
    expect(optional.length).toBeGreaterThan(0);
    const use = ROSTER_TOOLS.find((t) => t.toolId === "strategy-tree")?.use ?? "";
    expect(use).toMatch(/levels with an Owner field/);
    expect(use).not.toMatch(/ask for/);
  });

  it.each([
    [
      "planning-poker",
      "async/async-rounds-panel.tsx",
      'label="Who should reply"',
      /who should reply/,
    ],
    ["notes-to-actions", "item-row.tsx", "<PersonPicker", /each item's owner/],
    ["retro", "components/voter-picker.tsx", 'label="Voting as"', /“Voting as”/],
    ["kickoff", "start-form.tsx", 'label="Who takes part"', /who takes part/],
  ])("names %s's second use of the team list", (id, file, marker, words) => {
    const src = readFileSync(join(process.cwd(), "src", "app", "(tools)", id, file), "utf8");
    expect(src).toContain(marker);
    const use = ROSTER_TOOLS.find((t) => t.toolId === id)?.use ?? "";
    expect(use).toMatch(words);
  });

  it("says the Mood Tracker uses the roster only by name: the anonymous mode keeps team pulses", () => {
    const use = ROSTER_TOOLS.find((t) => t.toolId === "mood-tracker")?.use ?? "";
    expect(use).toMatch(/each person .* by name/);
    expect(use).toMatch(/team pulses only in the anonymous mode/);
  });

  it("lists the tools plan's phase 3 tools that pick from the team list, before their pages land", () => {
    const ids = ROSTER_TOOLS.map((t) => t.toolId);
    expect(ids).toEqual(
      expect.arrayContaining([
        "coaching-studio",
        "feedback-studio",
        "know-each-other",
        "community-of-practice",
        "hiring-kit",
        "management-kit",
        "open-space",
        "flow-games",
        "team-topologies",
        "reteaming",
        "meddlers",
      ])
    );
    // These read the roster another way, or not at all.
    for (const id of ["team-assessments", "scrum-guide", "quiz", "sm-growth", "training-planner"]) {
      expect(ids, id).not.toContain(id);
    }
    const use = (id: string) => ROSTER_TOOLS.find((t) => t.toolId === id)?.use ?? "";
    expect(use("hiring-kit")).toMatch(/Candidates are never picked from the team list/);
    expect(use("coaching-studio")).toMatch(/swaps their names out of anything sent to Amr's AI/);
    expect(use("icebreaker")).toBe(
      "Offers teammates as players and tellers, and counts the team for how many will play."
    );
    expect(use("liberating-structures")).toMatch(/teammates as owners of a run's next steps/);
  });
});
