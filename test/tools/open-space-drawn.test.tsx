import { describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { render, screen, within } from "@testing-library/react";
import { AgendaPanel } from "@/app/(tools)/open-space/agenda";
import type { OpenSpaceHandle } from "@/app/(tools)/open-space/event-handle";
import { EventView } from "@/app/(tools)/open-space/event-view";
import { Marketplace } from "@/app/(tools)/open-space/marketplace";
import { OnTheDay } from "@/app/(tools)/open-space/on-the-day";
import {
  CROWD_MAX,
  Crowd,
  DayLine,
  dayHours,
  roomPaints,
  slotRuns,
} from "@/app/(tools)/open-space/room-art";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { lanePaint } from "@/components/boards/board-art";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PRINCIPLE_ART } from "@/lib/ink/drawings/options/open-space";
import { OPEN_SPACE_PRINCIPLES, minutesOf, nowAndNext } from "@/lib/open-space/model";
import type { OpenSpaceEvent, OpenSpaceSession, OpenSpaceSlot } from "@/lib/stores/workspace-types";

/** What the page draws from an event: whose room, how many, when. Its words are tested in open-space-upgrade. */

vi.mock("@/lib/celebrate/cheer", () => ({ cheer: vi.fn() }));

const slot = (id: string, start?: string, minutes?: number): OpenSpaceSlot => ({
  id,
  label: start ?? id,
  ...(start ? { start } : {}),
  ...(minutes ? { minutes } : {}),
});

const session = (id: string, over: Partial<OpenSpaceSession> = {}): OpenSpaceSession => ({
  id,
  text: `Session ${id}`,
  col: null,
  row: null,
  order: 0,
  ...over,
});

const event = (over: Partial<OpenSpaceEvent> = {}): OpenSpaceEvent => ({
  id: "ospace_1",
  title: "Guild day",
  theme: "What slows our releases down?",
  date: "2026-12-04",
  spaces: [
    { id: "big", name: "Big room", seats: 30 },
    { id: "small", name: "Small room", seats: 4 },
  ],
  slots: [slot("s1", "10:00", 45), slot("s2", "11:00", 45)],
  sessions: [],
  status: "open",
  createdAt: "2026-11-20T09:00:00.000Z",
  updatedAt: "2026-11-20T09:00:00.000Z",
  ...over,
});

const handleOf = (e: OpenSpaceEvent): OpenSpaceHandle => ({
  event: e,
  example: false,
  read: () => e,
  write: () => ({ ok: false, message: null }),
  log: () => {},
});

const show = (node: React.ReactNode) =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>{node}</LiveAnnouncerProvider>
    </TooltipProvider>
  );

const left = (el: Element | null | undefined) => parseFloat((el as HTMLElement).style.left);
const width = (el: Element | null | undefined) => parseFloat((el as HTMLElement).style.width);

describe("a room's paint", () => {
  it("goes by its place in the event's list", () => {
    const paints = roomPaints(event().spaces);
    expect(paints.get("big")).toBe(lanePaint(0));
    expect(paints.get("small")).toBe(lanePaint(1));
    expect(paints.get("gone")).toBeUndefined();
  });

  it("is on the door beside its name, and not on a session without a place", () => {
    show(
      <Marketplace
        handle={handleOf(
          event({
            sessions: [
              session("a", { col: "small", row: "s1", interest: 2 }),
              session("b", { interest: 1 }),
              // In a room that is gone: it waits for a place again.
              session("c", { col: "cellar", row: "s1" }),
            ],
          })
        )}
        boardOpen={false}
        onOpenBoard={() => {}}
        onBoardChange={() => {}}
      />
    );
    const cards = screen.getAllByRole("listitem");
    expect(cards[0].querySelector("[data-room]")).toHaveAttribute("data-room", lanePaint(1));
    expect(cards[0]).not.toHaveClass("border-dashed");
    for (const card of cards.slice(1)) {
      expect(card.querySelector("[data-room]")).toBeNull();
      expect(card).toHaveClass("border-dashed");
      expect(card).toHaveTextContent("Not placed yet");
    }
  });
});

describe("the people who'd go", () => {
  const heads = (going: number, most = going) => {
    const { container } = render(<Crowd going={going} most={most} tone="wood" />);
    return container;
  };

  it("draws a head each, twenty to a row", () => {
    for (const [n, box] of [
      [1, "0 0 10 12"],
      [7, "0 0 70 12"],
      [20, "0 0 200 12"],
      [21, "0 0 200 25"],
      [CROWD_MAX, "0 0 200 25"],
    ] as const) {
      const svg = heads(n).querySelector("svg")!;
      expect(svg.getAttribute("viewBox"), String(n)).toBe(box);
      // A head and its shoulders: two closed shapes to a person.
      expect(svg.querySelector("path")!.getAttribute("d")!.match(/Z/g)).toHaveLength(2 * n);
      expect(svg.innerHTML).not.toMatch(/NaN|undefined/);
    }
  });

  it("draws nothing for nobody", () => {
    expect(heads(0, 9)).toBeEmptyDOMElement();
    expect(heads(0, 300)).toBeEmptyDOMElement();
  });

  it("draws every session as a bar against the most wanted once one passes two rows", () => {
    const fill = heads(45, 180).querySelector<HTMLElement>(".meter-fill")!;
    expect(fill.style.width).toBe("25%");
    expect(heads(180).querySelector<HTMLElement>(".meter-fill")!.style.width).toBe("100%");
  });
});

describe("going against the seats", () => {
  const cardOf = (interest: number, seats?: number) => {
    show(
      <AgendaPanel
        handle={handleOf(
          event({
            spaces: [{ id: "big", name: "Big room", ...(seats ? { seats } : {}) }],
            sessions: [session("a", { col: "big", row: "s1", interest })],
          })
        )}
      />
    );
    return screen.getByRole("button", { name: "Move to…: Session a" }).closest("li")!;
  };

  it("fills the room by the share of its seats that are taken", () => {
    const card = cardOf(9, 12);
    expect(card.querySelector<HTMLElement>(".meter-fill")!.style.width).toBe("75%");
    expect(card.querySelector("[data-over]")).toBeNull();
  });

  it("is full, not over, with a seat for everyone", () => {
    const card = cardOf(12, 12);
    expect(card.querySelector<HTMLElement>(".meter-fill")!.style.width).toBe("100%");
    expect(card.querySelector("[data-over]")).toBeNull();
  });

  it("spills once there are too few seats, as the words say", () => {
    const card = cardOf(13, 12);
    expect(card.querySelector("[data-over]")).not.toBeNull();
    expect(card).toHaveTextContent("12 seats, too few");
  });

  it("draws no bar for a room whose seats nobody counted", () => {
    expect(cardOf(13).querySelector(".meter")).toBeNull();
  });
});

describe("the slots of the day", () => {
  const days: Record<string, OpenSpaceSlot[]> = {
    plain: [slot("a", "10:00", 45), slot("b", "11:00", 45), slot("c", "13:30", 45)],
    "no minutes": [slot("a", "09:00"), slot("b", "10:30"), slot("c", "14:00")],
    "out of order, one without a start": [slot("b", "11:00", 30), slot("x"), slot("a", "09:15")],
    "two at once": [slot("a", "10:00", 60), slot("b", "10:00", 30), slot("c", "10:00")],
    "over midnight": [slot("a", "22:30", 60), slot("b", "23:30", 60)],
  };

  it("run by the rule Now and next goes by, at every minute", () => {
    for (const [name, slots] of Object.entries(days)) {
      const runs = slotRuns(slots);
      for (let m = 0; m < 1440; m += 1) {
        const on = runs.filter((r) => r.from <= m && m < r.to).at(-1)?.id ?? null;
        const { now } = nowAndNext({ slots }, m);
        if (on !== (now?.id ?? null)) throw new Error(`${name} at minute ${m}: ${on}, ${now?.id}`);
      }
    }
  });

  it("stand on whole hours, with five numbers at most", () => {
    for (const slots of Object.values(days)) {
      const runs = slotRuns(slots);
      const { start, end, step } = dayHours(runs, 12 * 60);
      expect(start * 60).toBeLessThanOrEqual(Math.min(...runs.map((r) => r.from)));
      expect(end * 60).toBeGreaterThanOrEqual(Math.max(...runs.map((r) => r.to)));
      expect(Math.floor((end - start) / step) + 1).toBeLessThanOrEqual(5);
    }
    expect(dayHours(slotRuns(days.plain), 12 * 60)).toEqual({ start: 10, end: 15, step: 2 });
  });

  it("begin at the clock when the first slot is near", () => {
    const runs = slotRuns(days.plain);
    expect(dayHours(runs, minutesOf("08:10")).start).toBe(8);
    expect(dayHours(runs, minutesOf("07:59")).start).toBe(10);
  });

  it("lie on the strip at their own times, with the pole at the clock", () => {
    const { container } = render(
      <DayLine slots={days.plain} minute={minutesOf("11:15")} now="b" />
    );
    const strip = container.querySelector("[data-day-strip]")!;
    const bars = Array.from(strip.querySelectorAll<HTMLElement>("[class*=' inset-y-1 ']"));
    expect(bars.map(left).map(Math.round)).toEqual([0, 20, 70]);
    expect(bars.map(width).map(Math.round)).toEqual([15, 15, 15]);
    expect(bars.map((b) => b.classList.contains("bg-accent/40"))).toEqual([false, true, false]);
    expect(left(strip.querySelector(".bg-danger"))).toBeCloseTo(25);
  });

  it("draw nothing without a start, and no pole long before the first", () => {
    expect(
      render(<DayLine slots={[slot("a"), slot("b")]} minute={600} now={null} />).container
    ).toBeEmptyDOMElement();
    const { container } = render(<DayLine slots={days.plain} minute={60} now={null} />);
    expect(container.querySelector("[data-day-strip]")).not.toBeNull();
    expect(container.querySelector(".bg-danger")).toBeNull();
  });
});

describe("how an open space works", () => {
  it("has each principle's own picture beside it", () => {
    render(<OnTheDay event={event({ date: "2030-01-01" })} />);
    const said: [RegExp, string][] = [
      [/whoever turns up/, "whoever-comes"],
      [/people in it take it/, "own-way"],
      [/group is ready/, "when-ready"],
      [/when it's done/, "when-done"],
      [/two feet/, "two-feet"],
    ];
    expect(PRINCIPLE_ART).toHaveLength(OPEN_SPACE_PRINCIPLES.length);
    for (const [words, name] of said) {
      const line = screen.getByText(words).closest("li")!;
      expect(line.querySelector("[data-ink]")).toHaveAttribute("data-ink", name);
    }
  });
});

describe("the event's heading", () => {
  const view = (over: Partial<OpenSpaceEvent>) =>
    show(
      <EventView
        handle={handleOf(event(over))}
        headingRef={createRef<HTMLSpanElement>()}
        onBoardChange={() => {}}
      />
    );

  it("is stamped once the event is closed, for the eye only", () => {
    const open = view({});
    expect(open.container.querySelector(".ink-stamp")).toBeNull();
    open.unmount();
    const { container } = view({ status: "closed" });
    expect(container.querySelector(".ink-stamp")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("4 Dec 2026 · Closed · 0 sessions")).toBeInTheDocument();
  });

  it("has a leaf of the day, and the plain mark without one", () => {
    const dated = view({});
    expect(dated.container.querySelector("[data-leaf]")).toHaveTextContent("Dec4");
    expect(screen.getByRole("heading", { name: "Guild day" })).toBeInTheDocument();
    dated.unmount();
    expect(view({ date: "" }).container.querySelector("[data-leaf]")).toBeNull();
  });

  it("keeps the tabs' names to their words", () => {
    view({});
    expect(
      within(screen.getByRole("tablist"))
        .getAllByRole("tab")
        .map((t) => t.textContent)
    ).toEqual(["Marketplace", "Agenda", "On the day", "Proceedings", "Set up"]);
  });
});
