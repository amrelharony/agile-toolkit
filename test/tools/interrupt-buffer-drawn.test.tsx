/**
 * Interrupt Buffer's drawings against the numbers they stand for: the level in
 * the pail, the lines and the day's flag on the tube, a drop for each point, the
 * sprints' tubes on one scale, and the buffer beside the planned points. The
 * words around them stay what they were.
 */

import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { BufferPace } from "@/lib/sprints/buffer-use";
import {
  EMERGENCY_STEPS,
  bufferHistory,
  interruptBufferStatus,
  type BufferDraft,
} from "@/lib/sprints/interrupts";
import { resetSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { InterruptItem, Sprint } from "@/lib/stores/workspace-types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/interrupt-buffer",
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn(), toolRunId: "t" }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));

import {
  Bucket,
  Drops,
  PlanStrip,
  STEP_ART,
  SprintTube,
  notches,
  planView,
} from "@/app/(tools)/interrupt-buffer/interrupt-art";
import { InterruptBufferClient } from "@/app/(tools)/interrupt-buffer/interrupt-buffer-client";
import {
  BufferForm,
  BufferGauge,
  EmergencyPanel,
  HistoryTable,
} from "@/app/(tools)/interrupt-buffer/parts";

const sprint = (over: Partial<Sprint> = {}): Sprint => ({
  id: "s1",
  name: "Sprint 7",
  startDate: "2026-11-02",
  endDate: "2026-11-13",
  pointsPlanned: 30,
  status: "active",
  ...over,
});
let n = 0;
const item = (size: number | undefined, over: Partial<InterruptItem> = {}): InterruptItem => ({
  id: `i${(n += 1)}`,
  sprintId: "s1",
  title: "Checkout fails for one bank",
  kind: "bug",
  ...(size === undefined ? {} : { size }),
  emergency: false,
  loggedAt: "2026-11-04T09:00:00.000Z",
  ...over,
});
const status = (points: number | undefined, sizes: (number | undefined)[]) =>
  interruptBufferStatus(
    sprint(points === undefined ? {} : { interruptBuffer: { points } }),
    sizes.map((s) => item(s))
  );
const one = (root: Element, selector: string) => root.querySelector<HTMLElement>(selector)!;

describe("the pail", () => {
  const level = (points: number | undefined, sizes: (number | undefined)[]) => {
    const { container, unmount } = render(<Bucket status={status(points, sizes)} />);
    const at = one(container, "[data-level]").dataset.level;
    unmount();
    return at;
  };

  it("fills to the share used, runs over past it, and isn't there without a buffer", () => {
    expect(level(8, [])).toBe("0");
    expect(level(8, [2])).toBe("0.25");
    expect(level(8, [8])).toBe("1");
    expect(level(8, [40])).toBe("1");
    expect(level(undefined, [3])).toBe("none");
    // A buffer of 0 points: empty until the first point, then over.
    expect(level(0, [])).toBe("0");
    expect(level(0, [1])).toBe("1");
    // Something came in, and nobody has said how big.
    expect(level(8, [undefined])).toBe("0");
  });
});

describe("the tube", () => {
  const pace = (over: Partial<BufferPace> = {}): BufferPace => ({
    day: 4,
    days: 10,
    sprintShare: 0.4,
    usedShare: 0.5,
    fast: false,
    runsOutOn: null,
    ...over,
  });

  it("is ruled at every point, and coarser once there are too many to count", () => {
    expect(notches(4)).toEqual([0.25, 0.5, 0.75]);
    expect(notches(4.5).map((at) => at * 4.5)).toEqual([1, 2, 3, 4].map((v) => (v / 4.5) * 4.5));
    expect(notches(1)).toEqual([]);
    expect(notches(0)).toEqual([]);
    expect(notches(Number.NaN)).toEqual([]);
    expect(notches(30)).toHaveLength(29);
    expect(notches(100).map((at) => Math.round(at * 100))[0]).toBe(5);
    for (const points of [31, 100, 999, 12_345.6, 1e9]) {
      expect(notches(points).length).toBeLessThan(31);
      expect(notches(points).every((at) => at > 0 && at < 1)).toBe(true);
    }
  });

  it("stands the day's flag as far along as the sprint has gone, and keeps the bar's values", () => {
    render(<BufferGauge status={status(8, [2, 2])} pace={pace()} />);
    const bar = screen.getByRole("progressbar", { name: "Buffer used" });
    expect(bar).toHaveAttribute("aria-valuenow", "50");
    expect(one(bar, ".meter-fill").style.width).toBe("50%");
    expect(one(bar, "[data-day]").dataset.day).toBe("0.4");
    expect(one(bar, "[data-day]")).toHaveTextContent("Day 4");
  });

  it("spills once more is used than it holds, with the extra beside it for the eye only", () => {
    const { container } = render(<BufferGauge status={status(6, [3, 4.5])} />);
    expect(one(container, "[data-over]")).toBeTruthy();
    const extra = screen.getByText("+1.5");
    expect(extra).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("7.5 of 6 points used: 1.5 points over the buffer.")).toBeVisible();
  });

  it("spills at the first point when the buffer is 0", () => {
    const { container } = render(<BufferGauge status={status(0, [2])} />);
    expect(one(container, "[data-over]")).toBeTruthy();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  });

  it("says the kinds in the words it always did", () => {
    const { container } = render(
      <BufferGauge
        status={interruptBufferStatus(sprint({ interruptBuffer: { points: 8 } }), [
          item(1),
          item(1, { kind: "support" }),
          item(1, { kind: "support", emergency: true }),
        ])}
      />
    );
    expect(container).toHaveTextContent("Bug 1 · Support 2 · 1 emergency");
  });
});

describe("an interrupt's drops", () => {
  const drops = (size: number | undefined) => {
    const { container, unmount } = render(<Drops size={size} />);
    const svg = container.querySelector("svg");
    const out = svg && {
      says: svg.dataset.drops,
      drops: (svg.querySelector("path")!.getAttribute("d")!.match(/M/g) ?? []).length,
      dashed: svg.querySelector("[stroke-dasharray]") !== null,
      more: svg.querySelectorAll("path").length === 3,
    };
    unmount();
    return out;
  };

  it("are one for each point, a small one for a part, and a plus past ten", () => {
    expect(drops(1)).toEqual({ says: "1", drops: 1, dashed: false, more: false });
    expect(drops(3)).toMatchObject({ drops: 3, more: false });
    expect(drops(2.5)).toMatchObject({ drops: 3, more: false });
    expect(drops(10)).toMatchObject({ drops: 10, more: false });
    expect(drops(13)).toMatchObject({ drops: 10, more: true });
    expect(drops(100)).toMatchObject({ drops: 10, more: true });
  });

  it("tell no size from a size of 0", () => {
    expect(drops(0)).toBeNull();
    expect(drops(undefined)).toEqual({ says: "unknown", drops: 1, dashed: true, more: false });
    expect(drops(Number.NaN)).toMatchObject({ says: "unknown" });
  });
});

describe("the sprints' tubes", () => {
  it("share one scale: the buffer, what was used of it, and what ran past its end", () => {
    const { container, rerender } = render(<SprintTube buffer={8} used={11} max={20} />);
    expect(one(container, ".meter").style.width).toBe("40%");
    expect(one(container, ".meter-fill").style.width).toBe("100%");
    expect(one(container, "[data-spill]").style.width).toBe("15%");
    expect(one(container, "[data-spill]").dataset.spill).toBe("3");

    rerender(<SprintTube buffer={10} used={4} max={20} />);
    expect(one(container, ".meter").style.width).toBe("50%");
    expect(one(container, ".meter-fill").style.width).toBe("40%");
    expect(container.querySelector("[data-spill]")).toBeNull();
  });

  it("have no tube without a buffer, and all of it runs over a buffer of 0", () => {
    const { container, rerender } = render(<SprintTube buffer={null} used={4} max={8} />);
    expect(one(container, ".meter")).toHaveClass("border-dashed");
    expect(one(container, ".meter").style.width).toBe("50%");
    rerender(<SprintTube buffer={0} used={4} max={8} />);
    expect(container.querySelector(".meter")).toBeNull();
    expect(one(container, "[data-spill]").style.width).toBe("50%");
    // Nothing kept and nothing sized anywhere: nothing to draw to scale.
    rerender(<SprintTube buffer={null} used={0} max={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("stand in the table without a word of their own", () => {
    const rows = bufferHistory(
      [
        sprint({ interruptBuffer: { points: 5 } }),
        sprint({
          id: "s0",
          name: "Sprint 6",
          startDate: "2026-10-19",
          interruptBuffer: { points: 4 },
        }),
      ],
      [item(2), item(7, { sprintId: "s0" })]
    );
    const { container } = render(<HistoryTable rows={rows} />);
    const table = screen.getByRole("table", { name: "Interrupts by sprint" });
    expect(
      within(table)
        .getAllByRole("rowheader")
        .map((c) => c.textContent)
    ).toEqual(["Sprint 7", "Sprint 6over"]);
    expect(container.querySelectorAll("[data-tube]")).toHaveLength(2);
    // The most of any sprint is the 7 of Sprint 6.
    expect(one(container, "[data-tube='5'] .meter").style.width).toBe(`${(5 / 7) * 100}%`);
  });
});

describe("the buffer beside the planned points", () => {
  const draft = (value: string, mode: BufferDraft["mode"] = "pct"): BufferDraft => ({
    mode,
    value,
  });

  it("comes on top of the stories, as Sprint Planning counts it", () => {
    // 30 points of stories and 20% of that beside them: 36 in all.
    const view = planView(30, draft("20"), 3)!;
    expect(view.stories).toBeCloseTo(30 / 36);
    expect(view.kept).toBeCloseTo(6 / 36);
    expect(view.need).toBeCloseTo(33 / 36);
    expect(planView(30, draft("6", "points"), 3)).toEqual(view);
  });

  it("makes room for what earlier sprints needed when that is more", () => {
    const view = planView(30, draft("2", "points"), 10)!;
    expect(view).toMatchObject({ stories: 30 / 40, kept: 2 / 40, need: 1 });
  });

  it("holds with nothing typed, something unreadable, or no planned points", () => {
    expect(planView(30, draft(""), null)).toEqual({
      stories: 1,
      kept: 0,
      need: null,
      unplanned: false,
    });
    expect(planView(30, draft("-"), null)).toMatchObject({ stories: 1, kept: 0 });
    expect(planView(30, draft("-5", "points"), null)).toMatchObject({ stories: 1, kept: 0 });
    // A share is a share of anything; points can't be put beside an unknown.
    expect(planView(0, draft("25"), 4)).toMatchObject({
      stories: 0.8,
      kept: 0.2,
      need: null,
      unplanned: true,
    });
    expect(planView(0, draft(""), 4)).toBeNull();
    expect(planView(0, draft("6", "points"), 4)).toBeNull();
  });

  it("puts the words of what was needed on the side that has room for them", () => {
    const at = (value: string) => {
      const { container, unmount } = render(
        <PlanStrip planned={30} draft={draft(value, "points")} need={3} />
      );
      const style = one(container, "[data-need]").getAttribute("style")!;
      unmount();
      return style;
    };
    expect(at("6")).toMatch(/^right: 8\.33/);
    expect(at("300")).toMatch(/^left: 10%/);
  });

  it("moves as the number is typed, and isn't read out", () => {
    const { container } = render(<BufferForm sprint={sprint()} record={null} onSave={() => {}} />);
    const strip = one(container, "[data-plan]");
    expect(strip).toHaveAttribute("aria-hidden", "true");
    expect(strip.querySelector("[data-part='kept']")).toBeNull();
    fireEvent.change(screen.getByLabelText("Buffer share (%)"), { target: { value: "50" } });
    expect(parseFloat(one(strip, "[data-part='kept']").style.width)).toBeCloseTo(100 / 3);
    fireEvent.change(screen.getByLabelText("Buffer share (%)"), { target: { value: "" } });
    expect(strip.querySelector("[data-part='kept']")).toBeNull();
  });
});

describe("the Emergency Procedure's trail", () => {
  it("has a picture for every step", () => {
    for (const step of EMERGENCY_STEPS) expect(STEP_ART[step.id], step.id).toBeTruthy();
  });

  it("numbers the steps before it starts; then the boxes speak and the trail only shows", () => {
    const { container, rerender } = render(
      <EmergencyPanel run={undefined} onStart={() => {}} onToggle={() => {}} />
    );
    const steps = () => within(screen.getByRole("list")).getAllByRole("listitem");
    expect(steps()[0]).toHaveTextContent(/^1\. ?Stop and look/);
    rerender(
      <EmergencyPanel
        run={{ startedAt: "2026-11-05", done: ["stop"] }}
        onStart={() => {}}
        onToggle={() => {}}
      />
    );
    expect(screen.getByLabelText(/^Stop and look/)).toBeChecked();
    // Every mark on the trail is out of the way of a screen reader.
    for (const li of steps()) {
      expect(li.querySelector("span > span")).toHaveAttribute("aria-hidden", "true");
    }
    expect(container).toHaveTextContent("1 of 6 steps done");
  });
});

describe("the slips", () => {
  beforeEach(() => {
    localStorage.clear();
    resetSelectedSprint();
  });

  it("are ticked once resolved, ring a bell when it couldn't wait, and take a kind nobody knows", async () => {
    useWorkspaceStore.setState({
      sprints: [sprint({ interruptBuffer: { points: 8 } })],
      interruptItems: [
        item(2, { id: "open", title: "Open" }),
        item(1, { id: "done", title: "Done", resolvedAt: "2026-11-05T09:00:00.000Z" }),
        item(undefined, {
          id: "odd",
          title: "Odd",
          kind: "gone" as InterruptItem["kind"],
          emergency: true,
        }),
      ],
    });
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <InterruptBufferClient />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    await screen.findByText("Open");
    const slip = (id: string) => one(document.body, `[data-interrupt="${id}"]`);
    expect(slip("open").querySelector("[data-chosen]")).toBeNull();
    expect(slip("done").querySelector("[data-chosen]")).not.toBeNull();
    expect(slip("open").querySelector('[data-drops="2"]')).not.toBeNull();
    expect(slip("odd").querySelector('[data-drops="unknown"]')).not.toBeNull();
    // Its stub, its bell: a drawing more than a slip that could wait.
    expect(slip("odd").querySelectorAll(".ink-art")).toHaveLength(2);
    expect(slip("open").querySelectorAll(".ink-art")).toHaveLength(1);
  });
});
