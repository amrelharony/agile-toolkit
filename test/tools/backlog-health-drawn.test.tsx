import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/backlog-health",
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BacklogHealthClient } from "@/app/(tools)/backlog-health/backlog-health-client";
import { checkTone, DeepLetters, paintLevel } from "@/app/(tools)/backlog-health/deep-letters";
import { DEFAULT_SETTINGS, useBacklogHealthSettings } from "@/app/(tools)/backlog-health/store";
import { DEEP_LABEL, type DeepCheck, type DeepCheckId } from "@/lib/backlog/health";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Story } from "@/lib/stores/workspace-types";

/** Backlog Health, drawn: DEEP in letters filled to each check's share, and where the top ends. */

const IDS: DeepCheckId[] = ["detailed", "estimated", "emergent", "prioritized"];
const checks = (scores: (number | null)[]): DeepCheck[] =>
  IDS.map((id, i) => ({ id, label: DEEP_LABEL[id], score: scores[i], reasons: [] }));

describe("the DEEP letters", () => {
  it("fills a letter from its foot to its check's share, exactly", () => {
    const [foot, head] = [paintLevel(0), paintLevel(1)];
    expect(head).toBeLessThan(foot);
    expect(paintLevel(0.25)).toBeCloseTo(foot - (foot - head) / 4);
    expect(paintLevel(1.4)).toBe(head);

    const { container } = render(<DeepLetters checks={checks([0, 0.5, 1, null])} />);
    const level = (id: string) =>
      container.querySelector(`[data-letter="${id}"] rect`)?.getAttribute("y") ?? null;
    expect(level("detailed")).toBeNull();
    expect(Number(level("estimated"))).toBe((foot + head) / 2);
    expect(Number(level("emergent"))).toBe(head);
    expect(container.innerHTML).not.toMatch(/NaN|undefined/);
  });

  it("leaves a letter that can't be told in dashes, not at zero", () => {
    const { container } = render(<DeepLetters checks={checks([0, 0.5, 1, null])} />);
    const dashed = Array.from(container.querySelectorAll("[data-letter]"))
      .filter((g) => g.querySelector("[stroke-dasharray]"))
      .map((g) => g.getAttribute("data-letter"));
    expect(dashed).toEqual(["prioritized"]);
  });

  it("changes colour at 50 and at 80, as the bars do", () => {
    expect([0, 49, 50, 79, 80, 100].map(checkTone)).toEqual([
      "danger",
      "danger",
      "warning",
      "warning",
      "success",
      "success",
    ]);
  });
});

describe("the pile of stories", () => {
  const story = (n: number, over: Partial<Story> = {}): Story => ({
    id: `s${n}`,
    title: `Pay with a saved card ${n}`,
    status: "backlog",
    points: 40,
    acceptanceCriteria: "Charged once.",
    createdAt: new Date().toISOString(),
    backlogRank: n,
    ...over,
  });
  const show = async (stories: Story[], topN: number) => {
    useBacklogHealthSettings.setState({ ...DEFAULT_SETTINGS, topN });
    useWorkspaceStore.setState({ stories, backlogItems: [] });
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <BacklogHealthClient />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    return screen.findByRole("list", { name: "Backlog stories" });
  };
  const cuts = () =>
    Array.from(document.querySelectorAll("[data-top-ends]")).map((d) => [
      d.closest("[data-story]")?.getAttribute("data-story"),
      d.textContent,
    ]);

  beforeEach(() => {
    localStorage.clear();
    useBacklogHealthSettings.setState(DEFAULT_SETTINGS);
  });

  it("rules a line where the top ends, over the first shown story below it", async () => {
    // The third story has no flag, so it isn't in the pile at first.
    const list = await show([story(1), story(2), story(3, { points: 3 }), story(4)], 2);
    expect(cuts()).toEqual([["s4", "Top 2 above"]]);
    expect(
      within(list)
        .getAllByRole("listitem")
        .filter((li) => li.dataset.story)
    ).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "All 4 stories" }));
    expect(cuts()).toEqual([["s3", "Top 2 above"]]);
  });

  it("rules none when every story shown is on one side of it", async () => {
    await show([story(1), story(2)], 10);
    expect(cuts()).toEqual([]);
  });

  it("gives each flag its own drawing beside its words", async () => {
    const list = await show([story(1, { title: "Reports", points: undefined })], 10);
    const flags = within(list).getByRole("list", { name: "Flags on Reports" });
    expect(
      within(flags)
        .getAllByRole("listitem")
        .map((li) => [li.querySelector("[data-ink]")?.getAttribute("data-ink"), li.textContent])
    ).toEqual([
      ["flag-vague", expect.stringMatching(/^Vague title: /)],
      ["flag-no-points", expect.stringMatching(/^No points: /)],
    ]);
  });
});
