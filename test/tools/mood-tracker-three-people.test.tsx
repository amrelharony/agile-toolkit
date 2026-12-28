import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { registry } from "@/lib/actions/registry";
import { addDays } from "@/lib/impediments/model";
import { todayLocalISO } from "@/lib/utils/formatters";
import type { MoodEntry, MoodPulse, MoodTrackerDoc } from "@/lib/stores/workspace-types";

/** The Mood Tracker page and its agent action when fewer than three people checked in. */

const exported = vi.hoisted(() => ({ markdown: "", rows: [] as unknown[][] }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown, csvData }: { markdown: string; csvData: { rows: unknown[][] } }) => {
    exported.markdown = markdown;
    exported.rows = csvData.rows;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/app/(tools)/mood-tracker/charts", () => ({
  DailyMoodChart: () => <div data-testid="daily-chart" />,
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { MoodTrackerClient } from "@/app/(tools)/mood-tracker/mood-tracker-client";
import "@/lib/actions/tools/mood-tracker";

const TODAY = todayLocalISO();
const WHY =
  "3 check-ins in the last 14 days, all from one person: a team average needs three people.";
const checkIns = (ids: string[]): MoodEntry[] =>
  ids.map((memberId, i) => ({
    id: `m${i}`,
    memberId,
    date: addDays(TODAY, -i)!,
    score: 1,
  }));
const setup = (
  moodEntries: MoodEntry[],
  mode: MoodTrackerDoc["mode"],
  moodPulses: MoodPulse[] = []
) => {
  useWorkspaceStore.setState({
    teamMembers: ["ana", "ben", "cy"].map((id) => ({ id, name: id })),
    moodEntries,
    moodPulses,
    moodTrackerDocs: [{ id: "moodTracker:current", mode }],
  });
  render(
    <TooltipProvider>
      <MoodTrackerClient />
    </TooltipProvider>
  );
};
const state = () =>
  registry
    .get("tool.mood_tracker.list_state")!
    .handler({}, { userId: "u", source: "agent", squadProfileIds: [] }) as Promise<
    Record<string, unknown>
  >;

beforeEach(() => {
  exported.markdown = "";
});

describe("fewer than three people", () => {
  it.each(["named", "anonymous"] as const)("%s: no average anywhere, and why", async (mode) => {
    setup(checkIns(["ana", "ana", "ana"]), mode);
    expect(screen.getByTestId("mood-verdict")).toHaveTextContent(WHY);
    // The average and the trend alike.
    expect(screen.getAllByText("Needs 3 people")).toHaveLength(2);
    // The daily "team average" would be that person's face, day by day.
    expect(screen.queryByTestId("daily-chart")).toBeNull();
    expect(screen.queryByText(/No check-ins in the last/)).toBeNull();
    expect(exported.markdown).toContain(WHY);
    expect(exported.markdown).not.toContain("out of 5");
    expect(exported.markdown).not.toContain("Team average");
    expect(await state()).toMatchObject({ average: null, checkIns: 3, people: 1 });
  });

  it("anonymous: the faces picked aren't counted out either", async () => {
    setup(checkIns(["ana", "ana", "ana"]), "anonymous");
    expect(exported.markdown).not.toContain("Rough");
    expect(await state()).toMatchObject({ distribution: null });
  });

  it("by name: no table of faces that leaves out answers the line above it counts", () => {
    const two: MoodPulse = {
      id: "two",
      date: TODAY,
      counts: { 1: 2, 2: 0, 3: 0, 4: 0, 5: 0 },
      source: "facilitator",
      createdAt: `${TODAY}T09:00:00.000Z`,
    };
    setup(checkIns(["ana"]), "named", [two]);
    expect(exported.markdown).toContain("**Check-ins:** 3 in the last 14 days, 2 of them anon");
    expect(exported.markdown).not.toContain("| Face |");
  });

  it("by name: the faces stay when every check-in counted is in them", () => {
    setup(checkIns(["ana", "ana", "ana"]), "named");
    expect(exported.markdown).toContain("**Check-ins:** 3 in the last 14 days");
    expect(exported.markdown).toContain("| 1 Rough | 3 |");
  });

  it.each(["named", "anonymous"] as const)(
    "%s: a pulse of one or two answers shows neither its average nor its faces",
    async (mode) => {
      // The page never saves one; an import or an agent can.
      const pulse = (id: string, low: number): MoodPulse => ({
        id,
        date: TODAY,
        counts: { 1: low, 2: 0, 3: 0, 4: 0, 5: 0 },
        source: "facilitator",
        createdAt: `${TODAY}T09:00:00.000Z`,
      });
      setup([], mode, [pulse("two", 2), pulse("three", 3)]);
      const row = (n: number) =>
        screen.getByText(new RegExp(`${n} answers ·`)).closest("li") as HTMLElement;
      expect(row(2)).toHaveTextContent("2 answers · needs 3 for an average · counted by hand");
      expect(row(2)).not.toHaveTextContent("Rough");
      expect(row(3)).toHaveTextContent("3 answers · average 1 · counted by hand");
      expect(row(3)).toHaveTextContent("3 Rough");
      // Nor can they be read elsewhere, or worked out from the totals.
      expect(exported.markdown).toContain("| 1 Rough | 3 |");
      expect(exported.markdown).toContain(`| ${TODAY} | 1 | 3 |`);
      expect(exported.rows).toHaveLength(mode === "named" ? 3 : 1);
      expect(await state()).toMatchObject({ checkIns: 3, distribution: { 1: 3 } });
      const { pulses } = (await state()) as { pulses: { id: string }[] };
      expect(pulses.find((p) => p.id === "two")).toMatchObject({ answers: 2, counts: null });
      expect(pulses.find((p) => p.id === "three")).toMatchObject({ answers: 3, counts: { 1: 3 } });
    }
  );

  it("three people, one check-in each: as before", async () => {
    setup(checkIns(["ana", "ben", "cy"]), "named");
    expect(screen.getByTestId("mood-verdict")).toHaveTextContent(
      "Team mood averaged 1 out of 5 over the last 14 days, from 3 check-ins."
    );
    expect(await screen.findByTestId("daily-chart")).toBeInTheDocument();
    expect(exported.markdown).toContain("| 1 Rough | 3 |");
    expect(await state()).toMatchObject({ average: 1, distribution: { 1: 3 } });
  });
});
