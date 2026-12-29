import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  AgendaCut,
  agendaDone,
  cutOf,
  MeetingStrip,
  SegmentRibbon,
} from "@/app/(tools)/ceremony-timer/agenda-strip";
import { AgendaPicker } from "@/app/(tools)/ceremony-timer/agenda-picker";
import { allAgendas, resolveAgenda } from "@/app/(tools)/ceremony-timer/agenda";
import {
  advanceSegment,
  runReport,
  runView,
  startRun,
  type RunView,
} from "@/app/(tools)/ceremony-timer/run";
import { RunSummary } from "@/app/(tools)/ceremony-timer/run-summary";
import { SpeakerBadge } from "@/app/(tools)/ceremony-timer/speaker-badge";
import { fitOf, TimerFace } from "@/app/(tools)/ceremony-timer/timer-face";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";

/** The drawn parts of the Ceremony Timer stand where the data puts them. */

const RETRO = resolveAgenda("retro", null, 14); // 10, 30, 20, 20 and 10 minutes
const T0 = 1_000_000;
const at = (minutes: number) => T0 + minutes * 60_000;
const width = (el: Element | null) => (el as HTMLElement).style.width;
const left = (el: Element | null) => (el as HTMLElement).style.left;

/** The retro in its third segment: 9 and 37 minutes gone, then `minutes` more. */
const third = (minutes: number) => {
  let run = startRun("retro", T0);
  run = advanceSegment(run, 5, at(9));
  run = advanceSegment(run, 5, at(46));
  return runView(run, RETRO, [], at(46 + minutes));
};

describe("an agenda cut to scale", () => {
  it("cuts where the segments end", () => {
    expect(cutOf([600, 1800, 1200])).toEqual([
      { from: 0, to: 600 / 3600 },
      { from: 600 / 3600, to: 2400 / 3600 },
      { from: 2400 / 3600, to: 1 },
    ]);
    expect(cutOf([])).toEqual([]);
    expect(cutOf([0, 0])).toEqual([]);
  });

  it("draws a piece for each segment, and nothing for one alone", () => {
    const { container, rerender } = render(
      <AgendaCut seconds={RETRO.segments.map((s) => s.seconds)} />
    );
    const pieces = Array.from(container.querySelectorAll("[data-cut] > span"));
    expect(pieces.map((p) => [left(p), width(p)])).toEqual([
      ["0%", "11.11%"],
      ["11.11%", "33.33%"],
      ["44.44%", "22.22%"],
      ["66.67%", "22.22%"],
      ["88.89%", "11.11%"],
    ]);
    rerender(<AgendaCut seconds={[900]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("gives every agenda its picture, and adds nothing to what its button says", () => {
    render(
      <AgendaPicker
        agendas={allAgendas(null, 14, null, [
          {
            id: "saved-x",
            name: "Office hours",
            segments: [{ id: "s", label: "Talk", minutes: 30, speakers: false }],
          },
        ])}
        selected="retro"
        onPick={() => {}}
      />
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(8);
    for (const b of buttons) expect(b.querySelectorAll(".ink-art")).toHaveLength(1);
    expect(document.querySelectorAll("[data-chosen]")).toHaveLength(1);
    const retro = screen.getByRole("button", { name: /^Sprint Retrospective/, pressed: true });
    expect(retro).toHaveAccessibleName(/^Sprint Retrospective\s?5 segments\s?1 h 30 min$/);
    expect(retro.querySelector("[data-chosen]")).not.toBeNull();
  });
});

describe("the meeting under the clock", () => {
  it("fills what is done, and stands its hand at the time really spent", () => {
    const view = third(5);
    expect(agendaDone(view.lines)).toEqual([1, 1, 0.25, 0, 0]);
    const { container } = render(
      <MeetingStrip
        lines={view.lines}
        totalSpent={view.totalSpent}
        totalPlanned={view.totalPlanned}
      />
    );
    // 51 of 90 minutes, while the paint ends at 45: six minutes behind.
    expect(container.querySelector("[data-meeting-strip]")).toHaveAttribute(
      "data-meeting-strip",
      "56.67%"
    );
    expect(left(container.querySelector("svg"))).toBe("56.67%");
  });

  it("stops the paint at the segment's end and the hand at the meeting's", () => {
    expect(agendaDone(third(30).lines)[2]).toBe(1);
    const late = third(80);
    const { container } = render(
      <MeetingStrip
        lines={late.lines}
        totalSpent={late.totalSpent}
        totalPlanned={late.totalPlanned}
      />
    );
    expect(left(container.querySelector("svg"))).toBe("100%");
  });

  it("runs on past the planned end by what the meeting is over", () => {
    const strip = (minutes: number) => {
      const view = third(minutes);
      const { container } = render(
        <MeetingStrip
          lines={view.lines}
          totalSpent={view.totalSpent}
          totalPlanned={view.totalPlanned}
        />
      );
      return {
        planned: width(container.querySelector("[data-planned]")),
        over: container.querySelector("[data-over]")?.getAttribute("data-over") ?? null,
      };
    };
    expect(strip(44)).toEqual({ planned: "100%", over: null });
    // 126 minutes of a 90-minute retro.
    expect(strip(80)).toEqual({ planned: "71.43%", over: "2160" });
  });

  it("stands at the start before the meeting", () => {
    const view = runView(null, RETRO, [], T0);
    expect(agendaDone(view.lines)).toEqual([0, 0, 0, 0, 0]);
  });
});

describe("the clock", () => {
  const face = (view: RunView) => {
    const { container } = render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <TimerFace
            agenda={RETRO}
            view={view}
            canStart
            onToggle={() => {}}
            onNextSpeaker={() => {}}
            onSkipSpeaker={() => {}}
            onNextSegment={() => {}}
            restart={null}
            summaryRef={{ current: null }}
            chime={false}
            onChime={() => {}}
          />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    const arc = container.querySelector("circle[stroke-dasharray]")!;
    return (
      1 -
      Number(arc.getAttribute("stroke-dashoffset")) / Number(arc.getAttribute("stroke-dasharray"))
    );
  };

  it("runs its time out with the segment, and has none left once the meeting is over", () => {
    expect(face(third(5))).toBeCloseTo(0.75);
    let run = startRun("retro", T0);
    // The last segment ends with half of its ten minutes left.
    for (const m of [10, 40, 60, 80, 85]) run = advanceSegment(run, 5, at(m));
    const over = runView(run, RETRO, [], at(85));
    expect(over.finished).toBe(true);
    expect(face(over)).toBeCloseTo(0);
  });

  it("fills a whole screen as far as its content fits, twice its size at most", () => {
    const content = document.createElement("div");
    const line = content.appendChild(document.createElement("div"));
    Object.defineProperty(content, "offsetHeight", { value: 600 });
    Object.defineProperty(line, "offsetWidth", { value: 500 });
    expect(fitOf(content, 1920, 1080)).toBeCloseTo(1.8);
    expect(fitOf(content, 390, 844)).toBeCloseTo(0.78);
    expect(fitOf(content, 3840, 2160)).toBe(2);
  });
});

describe("a segment's ribbon", () => {
  const ribbon = (planned: number, spent: number, longest: number) => {
    const { container } = render(
      <SegmentRibbon planned={planned} spent={spent} longest={longest} />
    );
    return {
      box: width(container.querySelector(".meter")),
      fill: width(container.querySelector(".meter-fill")),
      over: container.querySelector("[data-over]") as HTMLElement | null,
    };
  };

  it("is as long as the plan and filled with the time it had", () => {
    expect(ribbon(600, 540, 2400)).toEqual({ box: "25%", fill: "90%", over: null });
    expect(ribbon(1200, 0, 2400)).toEqual({ box: "50%", fill: "0%", over: null });
  });

  it("sticks out by what the segment took beyond its plan", () => {
    const { box, fill, over } = ribbon(1800, 2220, 2220);
    expect([box, fill, over?.style.width]).toEqual(["81.08%", "100%", "18.92%"]);
    expect(over).toHaveAttribute("data-over", "420");
  });
});

describe("planned and actual", () => {
  it("flags the plan and paints the overrun apart", () => {
    let run = startRun("retro", T0);
    for (const m of [9, 46, 60, 85, 92]) run = advanceSegment(run, 5, at(m));
    const { container } = render(<RunSummary report={runReport(run, RETRO, at(92))!} />);
    // Gather data: 37 of 30 minutes, and the longest of all.
    const row = Array.from(container.querySelectorAll("li")).find((li) =>
      li.textContent?.includes("Gather data")
    )!;
    const parts = Array.from(row.querySelectorAll<HTMLElement>(".meter-fill"));
    expect(parts.map((p) => parseFloat(p.style.width))).toEqual([
      expect.closeTo((30 / 37) * 100, 1),
      expect.closeTo((7 / 37) * 100, 1),
    ]);
    expect(within(row).getByText("37:00 / 30:00")).toBeInTheDocument();
  });
});

describe("a speaker's badge", () => {
  const badge = (props: Parameters<typeof SpeakerBadge>[0]) =>
    render(<SpeakerBadge {...props} />).container;

  it("leaves the role out of the initials", () => {
    expect(badge({ name: "Priya (PM)" }).textContent).toBe("P");
    expect(badge({ name: "Ann Lee" }).textContent).toBe("AL");
    expect(badge({ name: "(PM)" }).textContent).not.toBe("");
  });

  it("runs the time left round whoever speaks, and ticks whoever has spoken", () => {
    const [, ring] = Array.from(
      badge({ name: "Ann", status: "current", left: 0.25 }).querySelectorAll("[data-left] circle")
    );
    const [dash, gap] = ring.getAttribute("stroke-dasharray")!.split(" ").map(Number);
    expect(dash / gap).toBeCloseTo(0.25, 5);
    expect(badge({ name: "Ann", status: "done" }).querySelector("[data-chosen]")).not.toBeNull();
    expect(badge({ name: "Ann", status: "skipped" }).querySelector("[data-chosen]")).toBeNull();
    expect(badge({ name: "Ann", status: "next" }).querySelector("[data-left]")).toBeNull();
  });
});
