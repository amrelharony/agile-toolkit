import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { registry } from "@/lib/actions/registry";
import { RETRO_CURRENT_ID } from "@/lib/retro/board";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  HEALTH_CHECK_DIMENSIONS,
  HEALTH_CHECK_ID,
  type HealthCheck,
  type HealthCheckEntry,
  type HealthDimension,
  type HealthDimensionScore,
  type HealthVotes,
} from "@/lib/stores/workspace-types";
import {
  emptyHealthCheck,
  hiddenReds,
  lightFromVotes,
  moveSince,
  redTopicTitle,
  saveDraft,
  talkDimensions,
  withRating,
  withVotes,
} from "@/lib/health-check/score";
import { generateHealthCheckPrompts } from "@/lib/ai-prompts/health-check";
import { getNextStepRule, loadAllNextStepRules } from "@/lib/tools/next-steps";

/**
 * Squad Health Check: a light is the average of its votes, so 4 yellow and 4
 * red are yellow and the check said "nothing is red" of half a team voting
 * red. Red votes from a quarter of the team are now named in the sentence
 * and go to the retro with the reds; votes that fell under the same light
 * show as a fall; and a light that turned on one person's vote isn't a slip.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() }),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/app/(tools)/health-check/charts", () => ({ HealthTrendChart: () => null }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { HealthCheckClient } from "@/app/(tools)/health-check/health-check-client";
import { toMarkdown } from "@/app/(tools)/health-check/markdown";
import { healthVerdict } from "@/app/(tools)/health-check/verdict";
import "@/lib/actions/tools/health-check";

const v = (green: number, yellow: number, red: number): HealthVotes => ({ green, yellow, red });
const voted = (votes: HealthVotes): HealthDimensionScore => ({
  light: lightFromVotes(votes)!,
  trend: "same",
  votes,
});
/** A saved check: 8 green votes on every dimension but those given. */
const check = (
  date: string,
  set: Partial<Record<HealthDimension, HealthDimensionScore>>
): HealthCheckEntry => ({
  id: date,
  sprintName: "",
  date,
  scores: Object.fromEntries(
    HEALTH_CHECK_DIMENSIONS.map((d) => [d, set[d] ?? voted(v(8, 0, 0))])
  ) as HealthCheckEntry["scores"],
});
const doc = (...history: HealthCheckEntry[]): HealthCheck => ({ ...emptyHealthCheck(), history });
const NOV = check("2026-11-20", { Speed: voted(v(4, 3, 1)) });
const DEC = check("2026-12-18", { Speed: voted(v(0, 4, 4)) });
const TODAY = "2026-12-23";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 23, 10));
  useWorkspaceStore.setState({ healthChecks: [], sprints: [], retroBoards: [] });
});
afterEach(() => vi.useRealTimers());

describe("red votes a light doesn't show", () => {
  it("count from a quarter of the team, whatever the light", () => {
    expect(hiddenReds(voted(v(0, 4, 4)))).toEqual({ red: 4, total: 8 });
    expect(voted(v(6, 0, 2)).light).toBe("green");
    expect(hiddenReds(voted(v(6, 0, 2)))).toEqual({ red: 2, total: 8 });
    // One of eight would put one person's vote in the headline, and so would
    // one of three or four, where that is already a quarter.
    expect(hiddenReds(voted(v(7, 0, 1)))).toBeNull();
    expect(hiddenReds(voted(v(3, 0, 1)))).toBeNull();
    expect(hiddenReds(voted(v(2, 0, 1)))).toBeNull();
    expect(hiddenReds(voted(v(2, 0, 2)))).toEqual({ red: 2, total: 4 });
    expect(hiddenReds(voted(v(0, 0, 8)))).toBeNull();
    expect(hiddenReds({ light: "yellow", trend: "same" } as HealthDimensionScore)).toBeNull();
  });

  it("are answered by a light the team set by hand", () => {
    expect(hiddenReds({ ...voted(v(0, 4, 4)), light: "green" })).toBeNull();
    // Two votes give no light, so they hide nothing either.
    expect(hiddenReds({ light: "yellow", trend: "same", votes: v(0, 1, 1) } as never)).toBeNull();
  });

  it("are named in the sentence, beside the reds", () => {
    // Was: "…read health 94% (yellow counts half): nothing is red."
    expect(healthVerdict(doc(NOV, DEC), { today: TODAY })).toBe(
      "The last saved check, Check of 2026-12-18, read health 94% (yellow counts half): nothing is red, but 4 of 8 voted red on Speed; Speed slipped since Check of 2026-11-20."
    );
    const both = check("2026-12-18", {
      Fun: voted(v(0, 1, 7)),
      Speed: voted(v(0, 4, 4)),
      Teamwork: voted(v(6, 0, 2)),
    });
    expect(healthVerdict(doc(both), { today: TODAY })).toContain(
      "Fun is red, and 4 of 8 voted red on Speed and 2 of 8 on Teamwork."
    );
  });

  it("go to the retro after the reds, in their own words", () => {
    const e = check("2026-12-18", { Teamwork: voted(v(0, 0, 8)), Speed: voted(v(0, 4, 4)) });
    const [first, second] = talkDimensions(e, doc(e));
    expect([first.name, second.name]).toEqual(["Teamwork", "Speed"]);
    expect(redTopicTitle(e, first)).toBe("Health check: Teamwork is red");
    expect(redTopicTitle({ ...e, sprintName: "Sprint 9" }, second, "Reviews drag")).toBe(
      "Health check: 4 of 8 voted red on Speed (Sprint 9) — Reviews drag"
    );
  });
});

describe("the move since the check before", () => {
  const since = (before: HealthVotes, after: HealthVotes) =>
    moveSince(check("2026-11-20", { Speed: voted(before) }), "Speed", lightFromVotes(after), after);

  it("shows votes that fell or rose under the same light", () => {
    expect(since(v(4, 3, 1), v(0, 4, 4))).toEqual({ trend: "down", votesOnly: true });
    expect(since(v(0, 4, 4), v(4, 3, 1))).toEqual({ trend: "up", votesOnly: true });
    // Two people a step lower each: within what a vote varies by.
    expect(since(v(2, 5, 1), v(1, 5, 2))).toEqual({ trend: "same" });
  });

  it("says when a light turned on a vote or two, without hiding that it turned", () => {
    expect(since(v(4, 4, 0), v(4, 3, 1))).toEqual({ trend: "down", slight: true });
    expect(since(v(4, 1, 0), v(3, 1, 1))).toEqual({ trend: "down", slight: true });
    expect(since(v(8, 0, 0), v(0, 8, 0))).toEqual({ trend: "down" });
    // The average fell by half a vote, but at least five people changed theirs.
    expect(since(v(6, 0, 2), v(3, 5, 0))).toEqual({ trend: "down" });
    const slight = doc(
      check("2026-11-20", { Speed: voted(v(4, 4, 0)) }),
      check("2026-12-18", { Speed: voted(v(4, 3, 1)) })
    );
    // Was: "Speed slipped since Check of 2026-11-20."
    expect(healthVerdict(slight, { today: TODAY })).toMatch(
      /: nothing is red; Speed turned yellow on a vote or two since Check of 2026-11-20\.$/
    );
  });

  it("goes by the lights where a check has no votes, or was set by hand", () => {
    const plain = (light: "green" | "yellow" | "red") =>
      check("2026-11-20", { Speed: { light, trend: "same" } });
    expect(moveSince(plain("green"), "Speed", "yellow", v(4, 3, 1))).toEqual({ trend: "down" });
    expect(moveSince(plain("yellow"), "Speed", "yellow", v(0, 4, 4))).toEqual({ trend: "same" });
    expect(moveSince(NOV, "Speed", "green", v(0, 4, 4))).toEqual({ trend: "up" });
    expect(moveSince(null, "Speed", "green", v(8, 0, 0))).toBeNull();
  });

  it("is stamped on a saved check", () => {
    let d = doc(NOV);
    for (const dim of HEALTH_CHECK_DIMENSIONS) d = withRating(d, dim, "green");
    d = withVotes(d, "Speed", v(0, 4, 4));
    const saved = saveDraft(d, { id: "x", today: TODAY });
    expect(saved.ok && saved.entry.scores.Speed).toMatchObject({ light: "yellow", trend: "down" });
  });
});

describe("everywhere the check is read", () => {
  const show = (d: HealthCheck) => {
    useWorkspaceStore.setState({ healthChecks: [d] });
    render(
      <TooltipProvider>
        <HealthCheckClient />
      </TooltipProvider>
    );
  };

  it("the page marks the row, and the button sends the topic", () => {
    show(withVotes(doc(NOV, DEC), "Speed", v(0, 5, 3)));
    const row = document.querySelector('[data-dimension="Speed"]')!;
    expect(row).toHaveTextContent("3 of 8 voted red: talk about it");
    expect(row).not.toHaveTextContent("Split view");

    const button = screen.getAllByRole("button", {
      name: "Send 1 dimension of Check of 2026-12-18 to the retro",
    })[0];
    expect(button).toHaveTextContent("Send 1 to retro");
    act(() => {
      fireEvent.click(button);
    });
    const cards =
      useWorkspaceStore.getState().retroBoards?.find((b) => b.id === RETRO_CURRENT_ID)?.cards ?? [];
    expect(cards.map((c) => c.text)).toEqual(["Health check: 4 of 8 voted red on Speed"]);
    const saved = useWorkspaceStore.getState().healthChecks?.[0].history[1].scores.Speed;
    expect(saved?.sentTo).toHaveLength(1);
  });

  it("the row says how the votes moved", () => {
    show(withVotes(doc(NOV), "Speed", v(0, 4, 4)));
    const row = document.querySelector('[data-dimension="Speed"]')!;
    expect(row).toHaveTextContent("Votes down since Check of 2026-11-20");
  });

  it("the Markdown marks it", () => {
    const md = toMarkdown(withVotes(doc(NOV), "Speed", v(0, 4, 4)), {
      now: new Date(2026, 11, 23),
    });
    expect(md).toContain("| Speed | 🟡 Yellow | ↓ Votes down | 0/4/4 (talk about it) |");
    // As on the page, that comes before the split.
    const marks = (votes: HealthVotes) =>
      /\d\/\d\/\d \(([a-z ]+)\)/.exec(toMarkdown(withVotes(doc(NOV), "Speed", votes)))?.[1];
    expect(marks(v(4, 2, 2))).toBe("talk about it");
    expect(marks(v(5, 2, 1))).toBe("split");
  });

  it("the next step offers it", async () => {
    await loadAllNextStepRules();
    const rule = getNextStepRule("health-check")!;
    const step = rule.steps(
      rule.select({ healthChecks: [doc(NOV, DEC)], retroBoards: [], sprints: [] } as never)
    )[0];
    // Was: "See team health on the Team Dashboard", "Health held at 94%…".
    expect(step).toMatchObject({
      label: "Send the 1 dimension to the retro",
      detail:
        "4 of 8 voted red on Speed in the check of 18 Dec. “Send 1 to retro” under Saved checks makes it a topic.",
    });
  });

  it("agents and the AI prompt get it", async () => {
    useWorkspaceStore.setState({
      healthChecks: [withVotes(doc(NOV, DEC), "Speed", v(0, 4, 4))],
    });
    expect(useWorkspaceStore.getState().healthChecks?.[0].id).toBe(HEALTH_CHECK_ID);
    const r = (await registry
      .get("tool.health_check.list_state")!
      .handler({}, { userId: "u", source: "agent", squadProfileIds: [] })) as {
      votes: Record<string, unknown>;
      history: { hiddenReds: unknown; trends: Record<string, string> }[];
    };
    expect(r.votes.Speed).toMatchObject({ red: 4, total: 8, talk: true });
    expect(r.history[1].hiddenReds).toEqual([
      { key: "Speed", name: "Speed", red: 4, total: 8, sent: false },
    ]);
    expect(r.history[1].trends.Speed).toBe("down");

    const [prompt] = generateHealthCheckPrompts({
      current: {
        label: "Check",
        dimensions: [
          { name: "Speed", light: "yellow", votes: v(0, 4, 4), hidden: { red: 4, total: 8 } },
        ],
      },
    });
    expect(prompt.prompt).toContain("Red votes behind another light: 4 of 8 voted red on Speed");
    expect(prompt.prompt).toMatch(/\| Speed \| YELLOW \| First check \| 0\/4\/4 \|/);
  });
});
