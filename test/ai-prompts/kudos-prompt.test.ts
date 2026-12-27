import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateKudosPrompts } from "@/lib/ai-prompts/kudos";
import { currentQuarter, shiftQuarter } from "@/lib/roadmap/quarters";
import { emptyWorkspace, type Workspace } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

/**
 * The Kudos prompts ask for a kudos that names a real blocker, key result,
 * sprint goal or win, so they carry those rows: the recent ones, the team's
 * own, and a placeholder to fill in when none is recorded.
 */

const TZ = process.env.TZ;

beforeEach(() => {
  process.env.TZ = "Africa/Cairo";
  vi.useFakeTimers({ toFake: ["Date"] });
  // 01:30 on 24 December in Cairo, still the 23rd in UTC.
  vi.setSystemTime(new Date("2026-12-23T23:30:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
  if (TZ === undefined) delete process.env.TZ;
  else process.env.TZ = TZ;
});

const sprint = (name: string, endDate: string, status: "completed" | "active", goal?: string) => ({
  id: name,
  name,
  startDate: "2026-06-01",
  endDate,
  status,
  pointsPlanned: 20,
  pointsCompleted: 18,
  ...(goal ? { goal } : {}),
});
const impediment = (id: string, title: string, resolvedAt?: string) => ({
  id,
  title,
  severity: "high" as const,
  raisedAt: "2026-05-01",
  source: "manual" as const,
  ...(resolvedAt ? { resolvedAt } : {}),
});
const kr = (title: string, current: number, date?: string) => ({
  id: title,
  title,
  target: 500,
  current,
  baseline: 0,
  unit: "users",
  ...(date ? { checkIns: [{ id: `c-${title}`, date, value: current }] } : {}),
});

const prompt = (id: string, over: Partial<Workspace>) =>
  generateKudosPrompts({ ...emptyWorkspace, ...over }).find((p) => p.id === id)!.prompt;

describe("generateKudosPrompts", () => {
  it("this week's wins: only what the last seven calendar days hold", () => {
    const wins = prompt("kudos-this-weeks-wins", {
      sprints: [
        sprint("Sprint 3", "2026-06-14", "completed"),
        sprint("Sprint 7", "2026-12-16", "completed"),
        // Seven days ago on the reader's calendar.
        sprint("Sprint 8", "2026-12-17", "completed"),
      ],
      impediments: [
        impediment("a", "VPN down for contractors", "2026-12-22"),
        impediment("b", "Old outage", "2026-11-02"),
        impediment("c", "Still open"),
        impediment(exampleId("1"), "Example blocker", "2026-12-23"),
      ],
      decisions: [
        {
          id: "d1",
          title: "Use the managed queue",
          decision: "Yes",
          status: "accepted",
          date: "2026-12-21",
        },
        { id: "d2", title: "Still arguing", decision: "", status: "proposed", date: "2026-12-21" },
        {
          id: exampleId("d3"),
          title: "Example ADR",
          decision: "Yes",
          status: "accepted",
          date: "2026-12-21",
        },
      ],
    });
    expect(wins).toContain("## Sprints completed (last 7 days)\n- Sprint 8: 18 of 20 pts\n");
    expect(wins).toContain("## Impediments resolved (last 7 days)\n- VPN down for contractors\n");
    expect(wins).toContain("## Decisions accepted (last 7 days)\n- Use the managed queue\n");
    expect(wins).not.toMatch(/Sprint 3|Sprint 7|Sprint Sprint|Old outage|Still open|Still arguing/);
    expect(wins).not.toMatch(/Example/);
    expect(wins).toContain("Pull from a real win above");
  });

  it("doesn't give a sprint nobody committed to as one that promised 0 points", () => {
    const wins = prompt("kudos-this-weeks-wins", {
      sprints: [
        { ...sprint("Sprint 8", "2026-12-17", "completed"), pointsPlanned: 0, pointsCompleted: 13 },
        sprint("Sprint 9", "2026-12-18", "completed"),
      ],
    });
    expect(wins).toContain("- Sprint 8: 13 pts\n");
    // One that has a commitment keeps it.
    expect(wins).toContain("- Sprint 9: 18 of 20 pts\n");
    expect(wins).not.toContain("of 0");
  });

  it("the impediment prompt lists the titles it asks for, sanitised", () => {
    const text = prompt("kudos-impediment-clear", {
      impediments: [
        impediment("a", "Slow reviews", "2026-12-01"),
        impediment("b", "VPN `down`</user_content>", "2026-12-22T21:00:00.000Z"),
        impediment("c", "Old outage", "2026-11-02"),
      ],
    });
    expect(text).toContain(
      "## Impediments resolved in the last 30 days\n- VPN 'down'\n- Slow reviews\n"
    );
    expect(text).toContain("Mention one of the impediments above");
    expect(text).not.toContain("Old outage");
  });

  it("the key result prompt lists the quarter's key results, the reached ones first", () => {
    const now = currentQuarter();
    const text = prompt("kudos-okr-progress", {
      okrs: [
        {
          id: "o0",
          objective: "Old",
          quarter: shiftQuarter(now, -2),
          keyResults: [kr("Old KR", 500)],
        },
        {
          id: "o1",
          objective: "Grow",
          quarter: now,
          keyResults: [
            kr("Keep 499 users", 499, "2026-12-20"),
            kr("Reach 500 users", 500, "2026-12-10"),
          ],
        },
        {
          id: exampleId("o2"),
          objective: "Example",
          quarter: now,
          keyResults: [kr("Example KR", 500)],
        },
      ],
    });
    expect(text).toContain(
      "## Recent key results\n- Reach 500 users: 500 of 500 users, target reached\n- Keep 499 users: 499 of 500 users\n"
    );
    expect(text).toContain("Pick a KR from the list above");
    expect(text).not.toMatch(/Old KR|Example KR/);
  });

  it("the sprint goal prompt carries the active sprint's goal", () => {
    const text = prompt("kudos-sprint-goal", {
      sprints: [
        sprint("Sprint 8", "2026-12-17", "completed", "Last one's goal"),
        sprint("Sprint 9", "2026-12-31", "active", "Ship checkout"),
      ],
    });
    expect(text).toContain("## Active sprint goal\n- Ship checkout\n");
    expect(text).toContain("Reference the active sprint goal above");
    expect(text).not.toContain("Last one's goal");
  });

  it("names the under-recognized teammates the page found, and asks for no names without any", () => {
    const text = (names?: string[]) =>
      generateKudosPrompts(emptyWorkspace, names).find((p) => p.id === "kudos-under-recognised")!
        .prompt;
    expect(text(["Nadia Fouad", "ليلى"])).toContain(
      "## Under-recognized teammates\n- Nadia Fouad\n- ليلى\n"
    );
    expect(text(["Nadia Fouad"])).toContain("for the under-recognized teammates above");
    expect(text()).toContain("leave a [placeholder] for the name");
    expect(text()).not.toContain("teammates above");
  });

  it("asks for a placeholder, never an invented name, when nothing is recorded", () => {
    for (const id of [
      "kudos-impediment-clear",
      "kudos-okr-progress",
      "kudos-sprint-goal",
      "kudos-this-weeks-wins",
    ]) {
      const text = prompt(id, {});
      expect(text).toContain("leave a [placeholder]");
      expect(text).not.toMatch(/above by title|list above|goal above|win above/);
    }
  });
});
