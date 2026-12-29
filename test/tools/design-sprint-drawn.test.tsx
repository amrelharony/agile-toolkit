import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { buildDesignSprintDays } from "@/lib/design-sprint/plan";
import type { DesignSprintToday } from "@/lib/design-sprint/day";
import type { DesignSprintOutput } from "@/lib/stores/workspace-types";
import { QuestionAnswers } from "@/app/(tools)/design-sprint/answers";
import { OutputSlotSection } from "@/app/(tools)/design-sprint/output-slot";
import { DAY_SLOTS } from "@/app/(tools)/design-sprint/outputs";
import { DayTimeline } from "@/app/(tools)/design-sprint/timeline";

/** What the design sprint's pictures say: how far a day is, which day it is, who said what. */

const WEDNESDAY = {
  status: "running",
  day: 3,
  dates: ["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"],
  startsIn: 0,
} as unknown as DesignSprintToday;

/** The leaves, with this many of each day's tasks done; null takes the day's tasks away. */
function showDays(done: readonly (number | null)[], todayIso = "2026-10-21") {
  const days = buildDesignSprintDays().map((d, i) => {
    const n = done[i];
    return { ...d, tasks: n === null ? [] : d.tasks.map((t, k) => ({ ...t, done: k < n })) };
  });
  render(
    <DayTimeline days={days} today={WEDNESDAY} todayIso={todayIso} viewed={3} onView={vi.fn()} />
  );
  return screen.getAllByRole("button");
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the five leaves on the string", () => {
  it("fills a day's tube with its done tasks, and ticks the day only once all are", () => {
    // Map has six tasks, Sketch and Test four, Decide five; Prototype has none here.
    const leaves = showDays([6, 1, 0, null, 3]);
    const share = (leaf: HTMLElement) =>
      parseFloat(leaf.querySelector<HTMLElement>(".meter-fill")!.style.width);
    expect(leaves.map(share)).toEqual([100, 25, 0, 0, 75]);
    const ticked = leaves.map((leaf) => leaf.querySelector("[data-chosen]") !== null);
    expect(ticked).toEqual([true, false, false, false, false]);
  });

  it("adds no words of its own to a leaf", () => {
    const leaves = showDays([6, 1, 0, null, 3]);
    expect(leaves[0].textContent).toBe("Day 1MapMon 19 Oct100% done");
    expect(leaves[2].textContent).toBe("Day 3TodayDecideWed 21 Oct0% done");
  });

  it.each([
    ["today", "2026-10-21", [false, false, true, false, false]],
    ["no day on a day off", "2026-10-24", [false, false, false, false, false]],
  ])("circles the date of %s", (_, todayIso, expected) => {
    const leaves = showDays([0, 0, 0, 0, 0], todayIso);
    const circled = leaves.map(
      (leaf) => within(leaf).getByText(/ Oct$/).querySelector("svg") !== null
    );
    expect(circled).toEqual(expected);
  });

  it("slides to the open day again when the row gets narrower, as beside the site's menu", () => {
    const resized: (() => void)[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          resized.push(cb);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    let room = 700;
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => room);
    const at = (left: number, right: number) => ({ left, right, width: right - left }) as DOMRect;
    // The open day lies at 280 to 400 of the row, less what the row has slid.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement
    ) {
      const slid = document.querySelector('[role="group"]')?.scrollLeft ?? 0;
      return this.tagName === "BUTTON" ? at(280 - slid, 400 - slid) : at(0, room);
    });
    showDays([0, 0, 0, 0, 0]);
    const row = screen.getByRole("group", { name: "Sprint days" });
    expect(row.scrollLeft).toBe(0);
    room = 300;
    act(() => resized.forEach((cb) => cb()));
    expect(row.scrollLeft).toBe(190);
  });
});

const output = (kind: DesignSprintOutput["kind"], more: Partial<DesignSprintOutput> = {}) =>
  ({ id: "o1", kind, text: "What we saw", ...more }) as DesignSprintOutput;

function showSlot(day: 1 | 5, index: number, outputs: DesignSprintOutput[]) {
  const slot = DAY_SLOTS[day][index];
  const { container } = render(
    <TooltipProvider>
      <OutputSlotSection
        slot={slot}
        outputs={outputs}
        canSend={false}
        planId="p1"
        onAdd={() => null}
        onSave={vi.fn()}
        onRemove={vi.fn()}
        onLinksChange={vi.fn()}
        getLinks={() => undefined}
      />
    </TooltipProvider>
  );
  return container;
}
/** The pictures in `el`, by the name of the drawing. */
const drawings = (el: Element) =>
  Array.from(el.querySelectorAll("[data-ink]"), (d) => d.getAttribute("data-ink"));

describe("what a day produced", () => {
  it("is a dashed outline until there is something", () => {
    expect(showSlot(1, 0, []).querySelector("[data-missing]")).not.toBeNull();
    expect(showSlot(1, 0, [output("long-term-goal")]).querySelector("[data-missing]")).toBeNull();
  });

  it.each([
    [0, "0/5"],
    [4, "4/5"],
    [9, "5/5"],
  ])("draws a finding seen in %i interviews as %s heads", (seenIn, heads) => {
    const row = showSlot(5, 0, [output("finding", { seenIn })]);
    expect(row.querySelector("[data-tally]")).toHaveAttribute("data-tally", heads);
  });

  it("draws no heads for a finding nobody counted", () => {
    expect(showSlot(5, 0, [output("finding")]).querySelector("[data-tally]")).toBeNull();
  });

  it("has the face its signal says, and none before it is judged", () => {
    for (const [signal, face] of [
      ["positive", "signal-positive"],
      ["negative", "signal-negative"],
      ["mixed", "signal-mixed"],
      [undefined, "signal-none"],
    ] as const) {
      const row = showSlot(5, 0, [output("finding", { signal })]).querySelector("li")!;
      expect(drawings(row)).toEqual([face]);
    }
  });
});

describe("who answered a sprint question", () => {
  const question = (id: string, answer?: DesignSprintOutput["answer"]) =>
    output("sprint-question", { id, answer });

  it("is a customer who nods, shakes their head or shrugs, or nobody yet", () => {
    render(
      <QuestionAnswers
        questions={[
          question("a", "yes"),
          question("b", "no"),
          question("c", "unclear"),
          question("d"),
        ]}
        onAnswer={vi.fn()}
        onOpenMap={vi.fn()}
      />
    );
    expect(screen.getAllByRole("listitem").flatMap(drawings)).toEqual([
      "answer-yes",
      "answer-no",
      "answer-unclear",
      "answer-none",
    ]);
  });

  it("shows on Map day once one of them is answered", () => {
    const rows = (outputs: DesignSprintOutput[]) =>
      Array.from(showSlot(1, 1, outputs).querySelectorAll("li")).flatMap(drawings);
    expect(rows([question("a"), question("b")])).toEqual([]);
    expect(rows([question("a"), question("b", "no")])).toEqual(["answer-none", "answer-no"]);
  });
});
