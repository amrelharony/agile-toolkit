import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { mannKendall } from "@/lib/analytics/trend-test";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { MoodPulse } from "@/lib/stores/workspace-types";

/**
 * Mood Tracker's trend: the tile, the sentence, the Markdown and the
 * Advanced panel read one Mann-Kendall test. The tile and the sentence used
 * to count the days that went up, which called every order of six days a
 * rise or a fall, and a climb from 3 to 4.8 "falling".
 */

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown?: string }) => (
    <pre data-testid="export-markdown">{markdown}</pre>
  ),
}));
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {} }));
vi.mock("@/app/(tools)/mood-tracker/charts", () => ({ DailyMoodChart: () => null }));

import { MoodTrackerClient } from "@/app/(tools)/mood-tracker/mood-tracker-client";
import { moodTrend } from "@/app/(tools)/mood-tracker/verdict";

/** One pulse a day ending today, `people` answers averaging each value. */
const pulses = (averages: number[], people: number): MoodPulse[] =>
  averages.map((avg, i) => {
    const date = new Date(Date.UTC(2026, 9, 26 - (averages.length - 1 - i)))
      .toISOString()
      .slice(0, 10);
    const low = Math.min(4, Math.floor(avg)) as 1 | 2 | 3 | 4;
    const high = Math.round((avg - low) * people);
    return {
      id: `pulse_${i}`,
      date,
      counts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, [low]: people - high, [low + 1]: high },
      source: "facilitator" as const,
      createdAt: `${date}T09:00:00.000Z`,
    };
  });

const show = (moodPulses: MoodPulse[]) => {
  useWorkspaceStore.setState({ moodPulses });
  render(
    <TooltipProvider>
      <MoodTrackerClient />
    </TooltipProvider>
  );
  return {
    tile: screen.getByText("Trend").parentElement!.parentElement!.textContent,
    sentence: screen.getByTestId("mood-verdict").textContent,
    markdown: screen.getByTestId("export-markdown").textContent,
    advanced: screen.getByText(/Mann-Kendall, p [=<]/).textContent,
  };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 26, 10, 0, 0));
  useWorkspaceStore.setState({
    teamMembers: [],
    moodEntries: [],
    moodPulses: [],
    moodTrackerDocs: [],
    retroBoards: [],
  });
});
afterEach(() => vi.useRealTimers());

describe("the mood trend", () => {
  it("isn't falling while mood climbs from 3 to 4.8 in steps", () => {
    // Was: "…from 90 check-ins, and falling."
    const r = show(pulses([3, 2.9, 2.8, 4, 3.9, 3.8, 5, 4.9, 4.8], 10));
    expect(r.sentence).toBe(
      "Team mood averaged 3.9 out of 5 over the last 14 days, from 90 check-ins (90 anonymous), with no clear trend."
    );
    expect(r.tile).toBe("TrendNot clearNo steady rise or fall");
    expect(r.advanced).toContain("not clearly moving (Mann-Kendall, p = 0.075)");
    expect(r.markdown).toContain("with no clear trend");
  });

  it("isn't rising on six days that go up and down", () => {
    // Was: "…from 24 check-ins, and rising."
    const r = show(pulses([3.5, 3.75, 3.25, 3.75, 3.25, 3.5], 4));
    expect(r.sentence).toMatch(/from 24 check-ins \(24 anonymous\), with no clear trend\.$/);
  });

  it("says rising or falling when the days clearly do, everywhere alike", () => {
    const up = [2.8, 3, 3.1, 3.3, 3.2, 3.5, 3.6, 3.8, 3.9, 4.1];
    const r = show(pulses(up, 10));
    expect(r.sentence).toMatch(/, and rising\.$/);
    expect(r.tile).toBe("TrendrisingOver the last 14 days");
    expect(r.advanced).toContain("is rising (Mann-Kendall");
    expect(moodTrend(mannKendall(up.slice().reverse()))).toBe("falling");
  });

  it("calls a trend in few of the orders six days can come in, not in all of them", () => {
    const orders = (xs: number[]): number[][] =>
      xs.length < 2
        ? [xs]
        : xs.flatMap((x, i) =>
            orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((o) => [x, ...o])
          );
    const read = orders([3, 3.1, 3.2, 3.3, 3.4, 3.5]).map((o) => moodTrend(mannKendall(o)));
    expect(read).toHaveLength(720);
    // It was 360 rising, 360 falling and none flat.
    const called = read.filter((t) => t !== "none").length;
    expect(called / 720).toBeLessThan(0.05);
    expect(read.filter((t) => t === "rising")).toHaveLength(called / 2);
  });

  it("waits for six days", () => {
    useWorkspaceStore.setState({ moodPulses: pulses([2.8, 3, 3.2, 3.4, 3.6], 10) });
    render(
      <TooltipProvider>
        <MoodTrackerClient />
      </TooltipProvider>
    );
    expect(screen.getByTestId("mood-verdict").textContent).toMatch(
      /from 50 check-ins \(50 anonymous\)\.$/
    );
    expect(moodTrend(null)).toBeNull();
  });
});
