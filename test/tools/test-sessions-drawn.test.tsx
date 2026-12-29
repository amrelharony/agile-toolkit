import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SessionClock } from "@/app/(tools)/test-sessions/session-clock";
import {
  COVERAGE_ART,
  HourDials,
  KIND_ART,
  NoteKnot,
  NotedDial,
  SplitStrip,
  rimBeads,
} from "@/app/(tools)/test-sessions/session-drawn";
import {
  TEST_NOTE_KINDS,
  TEST_SESSION_COVERAGE,
  type TestNoteKind,
  type TestSession,
} from "@/lib/stores/workspace-types";
import { claimSessionTimer, secondsLeft } from "@/app/(tools)/test-sessions/timer";
import { useDockTimer } from "@/lib/timer/dock-timer";

const START = Date.parse("2026-12-01T09:00:00.000Z");
const session = (minutes: number, ...notes: [number, TestNoteKind][]): TestSession => ({
  id: "tsess_1",
  charter: { target: "search", toLearn: "what breaks" },
  minutes,
  status: "running",
  startedAt: new Date(START).toISOString(),
  notes: notes.map(([min, kind], i) => ({
    id: `n${i}`,
    at: new Date(START + min * 60_000).toISOString(),
    kind,
    text: "x",
  })),
  createdAt: "",
  updatedAt: "",
});

describe("the notes round the clock", () => {
  it("stand where the edge of the time left stood at their minute", () => {
    expect(rimBeads(session(60, [15, "note"], [45, "bug"]))).toEqual([
      { deg: 270, bug: false },
      { deg: 90, bug: true },
    ]);
  });

  it("share a bead when they are close, and it is a bug's when one of them is", () => {
    expect(rimBeads(session(60, [30, "note"], [31, "bug"], [40, "idea"]))).toEqual([
      { deg: 180, bug: true },
      { deg: 120, bug: false },
    ]);
  });

  it("never crowd it, and stay at the top once the time is up", () => {
    const many = Array.from({ length: 200 }, (_, i): [number, TestNoteKind] => [i, "note"]);
    const beads = rimBeads(session(60, ...many));
    expect(beads.length).toBeLessThan(30);
    expect(Math.min(...beads.map((t) => t.deg))).toBeGreaterThanOrEqual(0);
  });

  it("need a start to be placed", () => {
    expect(rimBeads({ ...session(60, [5, "bug"]), startedAt: undefined })).toEqual([]);
  });

  it("draws one bead each beside a dial the page keeps silent about", () => {
    const { container } = render(
      <NotedDial session={session(60, [15, "note"], [45, "bug"])} left={0.2} over={false} paused />
    );
    expect(container.querySelectorAll("[data-bead]")).toHaveLength(2);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });
});

describe("the dial of a running session", () => {
  afterEach(() => act(() => useDockTimer.getState().stop()));

  it("shows the share of the whole session, also once its timer was restarted", () => {
    const running = {
      ...session(60),
      startedAt: new Date(Date.now() - 45 * 60_000).toISOString(),
    };
    const { container } = render(
      <SessionClock session={running} onRestart={() => {}} onEnd={() => {}} />
    );
    const filled = () => {
      const slice = container.querySelector("[stroke-dasharray]")!;
      const [part, round] = slice.getAttribute("stroke-dasharray")!.split(" ").map(Number);
      return part / round;
    };
    expect(filled()).toBeCloseTo(0.25, 2);
    // The dock gets the 15 minutes that are left, not the hour.
    act(() => void claimSessionTimer(running, secondsLeft(running)));
    expect(useDockTimer.getState().timer?.totalSeconds).toBeLessThanOrEqual(15 * 60);
    expect(filled()).toBeCloseTo(0.25, 2);
  });
});

describe("a session's length in clocks", () => {
  const dials = (minutes: number) =>
    render(<HourDials minutes={minutes} />).container.querySelectorAll("svg").length;

  it("has one for each hour begun", () => {
    expect([15, 60, 90, 240].map(dials)).toEqual([1, 1, 2, 4]);
  });
});

describe("where the time went", () => {
  const strip = (testing: number, bugs: number, setup: number) =>
    render(<SplitStrip split={{ testing, bugs, setup }} />).container
      .firstElementChild as HTMLElement | null;
  const widths = (el: HTMLElement | null) =>
    Array.from(el?.children ?? [], (c) => (c as HTMLElement).style.width);

  it("cuts the strip at the percentages, and leaves out what took none", () => {
    expect(widths(strip(70, 20, 10))).toEqual(["70%", "20%", "10%"]);
    expect(widths(strip(0, 60, 40))).toEqual(["60%", "40%"]);
  });

  it("is no strip when nothing is known", () => {
    expect(strip(0, 0, 0)).toBeNull();
  });
});

describe("the pictures", () => {
  it("differ for every kind of note and every step of cover", () => {
    expect(new Set(TEST_NOTE_KINDS.map((k) => KIND_ART[k].name)).size).toBe(4);
    expect(new Set(TEST_SESSION_COVERAGE.map((c) => COVERAGE_ART[c].name)).size).toBe(4);
  });

  it("hang on a thread that ends at the last note", () => {
    const thread = (last: boolean) =>
      render(<NoteKnot note={{ kind: "bug" }} last={last} />).container.querySelector(
        ".border-l-2"
      );
    expect(thread(false)).not.toBeNull();
    expect(thread(true)).toBeNull();
  });
});
