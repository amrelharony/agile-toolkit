import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ValueStreamStage } from "@/lib/stores/workspace-types";
import { compareStates } from "@/lib/value-stream/summary";

/** The drawn map: every pile, step and stretch is as long as the days it stands for. */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/app/(tools)/value-stream/charts", () => ({ StageTimesChart: () => null }));

import { Comparison } from "@/app/(tools)/value-stream/comparison";
import {
  AccuracySheets,
  FOLDER,
  LeadPicture,
  Queue,
  WorkStep,
  folderDays,
  goodSheets,
  pileHeight,
  timeLine,
} from "@/app/(tools)/value-stream/stream-art";
import { ValueStreamClient } from "@/app/(tools)/value-stream/value-stream-client";

const stage = (id: string, processTime: number, leadTime: number, ca = 100): ValueStreamStage => ({
  id,
  name: id,
  processTime,
  leadTime,
  completeAccurate: ca,
});
const LINE = { up: 0, down: 20, ground: 30 };

describe("the pile in front of a stage", () => {
  it("is as many times taller as the wait is longer", () => {
    const per = folderDays(6);
    expect(per).toBe(1);
    expect(pileHeight(6, per)).toBe(6 * FOLDER);
    expect(pileHeight(3, per)).toBe(3 * FOLDER);
    expect(pileHeight(1.5, per)).toBe(1.5 * FOLDER);
    expect(pileHeight(0, per)).toBe(0);
  });

  it("never has more than eight folders, however long the wait", () => {
    for (const wait of [0.1, 0.5, 1.5, 2, 3, 8, 8.5, 9, 13, 40, 99, 337.5, 5000]) {
      const pile = wait / folderDays(wait);
      expect(pile, `${wait} days`).toBeLessThanOrEqual(8.0001);
      expect(pile, `${wait} days`).toBeGreaterThan(2.9);
    }
    expect(folderDays(0)).toBe(1);
    expect(folderDays(Number.NaN)).toBe(1);
  });

  it("isn't there when nothing waits, and its step stays down", () => {
    const { container, rerender } = render(<Queue wait={0} perFolder={1} index={1} />);
    expect(container.querySelector("[data-pile]")).toBeNull();
    expect(container).toHaveTextContent("waits 0 d");
    rerender(<Queue wait={2} perFolder={1} index={1} />);
    expect(container.querySelector("[data-pile]")).toHaveAttribute("height", String(2 * FOLDER));
  });

  it("leaves a step without paint where nobody works", () => {
    const { container, rerender } = render(<WorkStep days={0} index={0} />);
    expect(container.querySelector(".ink-paint")).toBeNull();
    rerender(<WorkStep days={0.5} index={0} />);
    expect(container.querySelector(".ink-paint")).not.toBeNull();
    expect(container).toHaveTextContent("0.5 d of work");
  });
});

describe("the line of time, to scale", () => {
  const stages = [stage("a", 1, 3), stage("b", 2, 5), stage("c", 0, 2)];

  it("gives each stage its share of the width, waiting first", () => {
    const t = timeLine(stages, 20, LINE);
    expect(t.stages.map((s) => [s.from, s.share])).toEqual([
      [0, 0.15],
      [0.15, 0.25],
      [0.4, 0.1],
    ]);
    expect(t.end).toBe(0.5);
    // Two, three and two days of waiting; one and two of work.
    expect(t.waiting).toBe("M0 0H100V30H0ZM150 0H300V30H150ZM400 0H500V30H400Z");
    expect(t.work).toBe("M100 20H150V30H100ZM300 20H400V30H300Z");
    // The heavy pen goes over the same two stretches.
    expect(t.busy.match(/M[\d. ]+/g)).toEqual(["M100 20", "M300 20"]);
  });

  it("copes with no time, no waiting and work longer than its stage", () => {
    expect(timeLine([], 0, LINE)).toMatchObject({ waiting: "", work: "", end: 0, stages: [] });
    expect(timeLine([stage("a", 0, 0)], 0, LINE)).toMatchObject({ waiting: "", work: "", end: 0 });
    expect(timeLine([stage("a", 2, 2)], 2, LINE)).toMatchObject({ waiting: "", end: 1 });
    expect(timeLine([stage("a", 9, 2)], 2, LINE).end).toBe(1);
    const { container } = render(<LeadPicture stages={[stage("a", 0, 0)]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lays the two maps over each other on one scale", () => {
    const now = [stage("a", 5, 20)];
    const then = [stage("a", 5, 12)];
    const { container } = render(
      <Comparison current={now} future={then} comparison={compareStates(now, then)!} />
    );
    const ends = Array.from(container.querySelectorAll("[data-time-line]"), (e) =>
      e.getAttribute("data-time-line")
    );
    expect(ends).toEqual(["100", "60"]);
    expect(container).toHaveTextContent("-8 d");
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });
});

describe("ten sheets for %C/A", () => {
  it("paints exactly the share, and crosses out what is missing whole", () => {
    expect(goodSheets(0)).toEqual({ painted: "", crossed: 10 });
    expect(goodSheets(100).crossed).toBe(0);
    expect(goodSheets(100).painted.match(/M/g)).toHaveLength(10);
    // Eight and a half: the ninth sheet half painted, the tenth crossed out.
    expect(goodSheets(85).painted.match(/M/g)).toHaveLength(9);
    expect(goodSheets(85).crossed).toBe(1);
    expect(goodSheets(140)).toEqual(goodSheets(100));
    expect(goodSheets(-3)).toEqual(goodSheets(0));
    const { container } = render(<AccuracySheets percent={80} />);
    expect(container.querySelector("svg")).toHaveAttribute("data-crossed", "2");
  });
});

describe("on the page", () => {
  beforeEach(() => {
    localStorage.clear();
    useWorkspaceStore.setState({
      valueStreamStages: [
        stage("a", 1, 3),
        stage("b", 1, 7),
        { ...stage("a2", 1, 2), state: "future" },
      ],
    });
  });
  const renderPage = async () => {
    const view = render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <ValueStreamClient />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    await act(async () => {});
    return view;
  };

  it("adds nothing to the list that a screen reader would count", async () => {
    await renderPage();
    const list = screen.getByRole("list", { name: "Current state stages, in order" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    // A queue in front of each stage, and whoever the work is for at the end.
    expect(list.querySelectorAll(":scope > li[aria-hidden]")).toHaveLength(3);
    expect(list.querySelectorAll("[data-pile]")).toHaveLength(2);
  });

  it("keeps one scale for the piles of both maps", async () => {
    await renderPage();
    const list = screen.getByRole("list", { name: "Current state stages, in order" });
    const tall = Array.from(list.querySelectorAll("[data-pile]"), (p) => p.getAttribute("height"));
    expect(tall).toEqual([String(2 * FOLDER), String(6 * FOLDER)]);
    act(() => screen.getByRole("button", { name: /^Future state/ }).click());
    const next = screen.getByRole("list", { name: "Future state stages, in order" });
    expect(next.querySelector("[data-pile]")).toHaveAttribute("height", String(FOLDER));
  });

  it("puts a needle on both dials", async () => {
    const { container } = await renderPage();
    const dials = Array.from(container.querySelectorAll("[data-gauge]"));
    expect(dials.map((d) => d.getAttribute("data-gauge"))).toEqual(["20", "100"]);
  });
});
