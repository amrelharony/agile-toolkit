import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ActionTally, BOXES_SHOWN, DueLeaf } from "@/app/(tools)/retro-actions/action-marks";
import { ActionRow } from "@/app/(tools)/retro-actions/action-row";
import { LINE_RETROS, ThemeLine, themeLine } from "@/app/(tools)/retro-actions/theme-line";
import { retroFormats } from "@/lib/constants/retro-formats";
import type { RetroAction } from "@/lib/retro/actions";
import type { RetroBoard } from "@/lib/stores/workspace-types";

/** What Retro Actions draws says what its words and its boxes say: how many, whose, and when. */

afterEach(cleanup);

const board = (n: number, archivedAt: string): RetroBoard => ({
  id: `r${n}`,
  format: retroFormats[0],
  phase: "actions",
  cards: [],
  userVotes: 0,
  timerSeconds: 0,
  timerRunning: false,
  discussingIndex: 0,
  archivedAt,
});
/** A retro every other Thursday from 1 January, oldest first. */
const retros = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    board(i, new Date(Date.UTC(2026, 0, 1 + i * 14, 10)).toISOString())
  );
/** Cards named after the retro they are on: "r2-a" is on r2. */
const boardOf = (id: string) => id.split("-")[0];
const back = (actionId: string, doneAt: string, boardId: string) => ({
  actionId,
  actionText: "",
  doneAt,
  boardId,
  archivedAt: "",
});

describe("a recurring theme's line", () => {
  it("stands each card on the retro it was on, oldest first, and leaves the others bare", () => {
    const line = themeLine(
      { cardIds: ["r0-a", "r0-b", "r2-a", "r3-a", "gone-1"], cameBack: null },
      retros(4),
      boardOf
    );
    expect(line).toEqual({ piles: [2, 0, 1, 1], older: false, done: null, back: null });
  });

  it("ticks the day the action was done between the two retros round it", () => {
    // Done on 20 January: after the second retro (15 January), before the third.
    const theme = { cardIds: ["r0-a", "r4-a"], cameBack: back("r0-a", "2026-01-20", "r4") };
    expect(themeLine(theme, retros(5), boardOf)).toMatchObject({ done: 1.5, back: 4 });
  });

  it("never ticks it before the retro that agreed it, or after the one it came back in", () => {
    const early = { cardIds: ["r1-a", "r2-a"], cameBack: back("r1-a", "2026-01-03", "r2") };
    expect(themeLine(early, retros(3), boardOf).done).toBe(1.5);
    const late = { cardIds: ["r0-a", "r1-a"], cameBack: back("r0-a", "2026-03-01", "r1") };
    expect(themeLine(late, retros(3), boardOf).done).toBe(0.5);
  });

  it("shows the newest twelve of a long history, and leads in from the ones before", () => {
    const theme = {
      cardIds: ["r0-a", "r30-a", "r51-a"],
      cameBack: back("r0-a", "2026-01-05", "r30"),
    };
    const line = themeLine(theme, retros(52), boardOf);
    expect(line.piles).toHaveLength(LINE_RETROS);
    expect(line).toMatchObject({ older: true, done: null, back: null });
    expect(line.piles.reduce((a, b) => a + b, 0)).toBe(1);
    // An action done before the first retro shown is ticked before it.
    const old = { cardIds: ["r0-a", "r45-a"], cameBack: back("r0-a", "2026-01-05", "r45") };
    expect(themeLine(old, retros(52), boardOf)).toMatchObject({ done: -0.5, back: 5 });
  });

  it("numbers a pile too high to count, and draws the arrow only where it came back", () => {
    const { container, rerender } = render(
      <ThemeLine line={{ piles: [4, 0, 50], older: false, done: 1.5, back: 2 }} first="" last="" />
    );
    expect(Array.from(container.querySelectorAll("text"), (t) => t.textContent)).toEqual(["50"]);
    expect(container.querySelector(".fill-warning")).not.toBeNull();
    expect(container.innerHTML).not.toContain("NaN");
    rerender(
      <ThemeLine
        line={{ piles: [1, 1, 1], older: true, done: null, back: null }}
        first=""
        last=""
      />
    );
    expect(container.querySelector(".fill-warning")).toBeNull();
    expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
  });
});

describe("every action as a box", () => {
  const states = (done: number, open: number, overdue: number) => {
    cleanup();
    const { container } = render(<ActionTally done={done} open={open} overdue={overdue} />);
    return Array.from(container.querySelectorAll("[data-tick]")).map((b) =>
      b.getAttribute("data-tick")
    );
  };

  it("has one for each: done, then late, then open", () => {
    expect(states(2, 3, 1)).toEqual(["done", "done", "late", "open", "open"]);
    expect(states(0, 1, 0)).toEqual(["open"]);
    expect(states(0, 0, 0)).toEqual([]);
    expect(states(BOXES_SHOWN, 0, 0)).toHaveLength(BOXES_SHOWN);
  });

  it("lays more of them in a tube, by their share", () => {
    expect(states(30, 30, 6)).toEqual([]);
    const { container } = render(<ActionTally done={30} open={30} overdue={6} />);
    const widths = Array.from(container.querySelectorAll<HTMLElement>(".meter-fill")).map(
      (part) => part.style.width
    );
    expect(widths).toEqual(["50%", "10%"]);
  });
});

describe("a row", () => {
  const ACTION: RetroAction = {
    id: "a1",
    boardId: "r0",
    retroLabel: "",
    current: false,
    text: "Pair on the flaky tests",
    assignee: "",
    done: false,
    closedByTarget: false,
    overdue: false,
    sentTo: [],
  };
  const row = (over: Partial<RetroAction>) => {
    cleanup();
    const noop = vi.fn();
    render(
      <TooltipProvider>
        <LiveAnnouncerProvider>
          <ul>
            <ActionRow
              action={{ ...ACTION, ...over }}
              preview={false}
              today="2026-12-28"
              onDone={noop}
              onDoneDay={noop}
              onText={noop}
              onOwner={noop}
              onDueDate={noop}
              onCarryOver={noop}
              onDelete={noop}
              onLinksChange={noop}
            />
          </ul>
        </LiveAnnouncerProvider>
      </TooltipProvider>
    );
    return screen.getByRole("listitem");
  };
  const drawn = (el: HTMLElement, name: string) =>
    el.querySelector(`[data-${name}]`)?.getAttribute(`data-${name}`) ?? null;

  it("draws its box as the real one stands, and keeps the real one in the page", () => {
    expect(drawn(row({}), "tick")).toBe("open");
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(drawn(row({ done: true, doneAt: "2026-12-20T10:00:00Z" }), "tick")).toBe("done");
    expect(screen.getByRole("checkbox")).toBeChecked();
  });

  it("has a dotted leaf while an open action has no day, and none once it is done", () => {
    expect(drawn(row({}), "leaf")).toBe("blank");
    expect(row({ dueDate: "2026-12-30" }).querySelector("[data-leaf]")).toHaveTextContent(/^30$/);
    expect(drawn(row({ done: true }), "leaf")).toBeNull();
  });

  it("marks one that was carried over, and one nobody owns", () => {
    expect(row({ carriedFrom: "a0" }).querySelector("[data-carried]")).not.toBeNull();
    expect(row({}).querySelector("[data-carried]")).toBeNull();
    expect(drawn(row({}), "owner")).toBe("none");
    expect(drawn(row({ assignee: "Sam" }), "owner")).toBeNull();
  });

  it("paints the band of a late day amber", () => {
    const { container, rerender } = render(<DueLeaf date="2026-12-20" overdue />);
    expect(container.querySelector(".ink-fill-warning")).not.toBeNull();
    rerender(<DueLeaf date="2026-12-20" overdue={false} />);
    expect(container.querySelector(".ink-fill-warning")).toBeNull();
  });
});
