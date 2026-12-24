/**
 * The day a page works with (hooks/use-today, hooks/use-client-today): it
 * follows the clock past midnight, also in a phone tab that slept, and a date
 * box that starts on today moves on with it until somebody picks a day.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { useClientToday } from "@/hooks/use-client-today";
import { useDayClock, useDayPick, useDraftDay, useToday } from "@/hooks/use-today";
import { useItemForm } from "@/components/shared/item-form";

const EVENING = new Date(2026, 11, 31, 23, 50);
const MORNING = new Date(2027, 0, 1, 9, 2);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(EVENING);
});
afterEach(() => {
  vi.useRealTimers();
});

/** The tab sleeps till the next morning: no timer runs, then somebody opens it. */
function wake(event: "visibilitychange" | "focus" | "pageshow" = "visibilitychange") {
  vi.setSystemTime(MORNING);
  act(() => {
    (event === "visibilitychange" ? document : window).dispatchEvent(new Event(event));
  });
}

describe.each([
  ["useToday", useToday],
  ["useClientToday", useClientToday],
])("%s", (_name, useDay) => {
  it("moves on within a minute of midnight", () => {
    const { result } = renderHook(() => useDay());
    expect(result.current).toBe("2026-12-31");
    act(() => {
      vi.advanceTimersByTime(9 * 60_000);
    });
    expect(result.current).toBe("2026-12-31");
    act(() => {
      vi.advanceTimersByTime(2 * 60_000);
    });
    expect(result.current).toBe("2027-01-01");
  });

  it("notices within seconds when a laptop wakes with the page on screen", () => {
    const { result } = renderHook(() => useDay());
    vi.setSystemTime(MORNING);
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(result.current).toBe("2027-01-01");
  });

  it.each(["visibilitychange", "focus", "pageshow"] as const)(
    "catches up at once when a tab that slept is opened again (%s)",
    (event) => {
      const { result } = renderHook(() => useDay());
      wake(event);
      expect(result.current).toBe("2027-01-01");
    }
  );

  it("lets go of the clock when the page is left", () => {
    const { unmount } = renderHook(() => useDay());
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("the first HTML", () => {
  it("says no day where hydrating could find another", () => {
    const Client = () => <p>{useClientToday()}</p>;
    const Real = () => <p>{useToday()}</p>;
    expect(renderToString(<Client />)).toBe("<p></p>");
    expect(renderToString(<Real />)).toBe("<p>2026-12-31</p>");
  });
});

describe("useDayClock", () => {
  it("keeps one time through the day and takes a new one on the next", () => {
    const { result, rerender } = renderHook(() => useDayClock());
    const first = result.current;
    vi.setSystemTime(new Date(2026, 11, 31, 23, 58));
    rerender();
    expect(result.current).toBe(first);
    wake();
    expect(result.current).toEqual(MORNING);
  });
});

describe("a date box that starts on today", () => {
  it("useDayPick: moves on until a day is picked", () => {
    const { result } = renderHook(() => useDayPick(useToday()));
    wake();
    expect(result.current[0]).toBe("2027-01-01");
    act(() => result.current[1]("2026-12-28"));
    vi.setSystemTime(new Date(2027, 0, 2, 9, 0));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(result.current[0]).toBe("2026-12-28");
  });

  function DayForm({ edits = false, day }: { edits?: boolean; day?: string }) {
    const live = useToday();
    const today = day ?? live;
    const form = useItemForm({
      initial: () => ({ on: edits ? "2026-12-31" : today, note: "" }),
      validate: (d) => ({ ok: true, values: d }) as const,
      onSave: () => {},
    });
    useDraftDay(form, edits ? null : "on", today);
    return (
      <form>
        <input
          aria-label="Day"
          value={form.draft.on}
          onChange={(e) => form.update({ on: e.target.value })}
        />
        <input
          aria-label="Note"
          value={form.draft.note}
          onChange={(e) => form.update({ note: e.target.value })}
        />
      </form>
    );
  }
  const box = () => screen.getByLabelText("Day");

  it("useDraftDay: moves on in a half-filled form, and keeps what was typed", () => {
    render(<DayForm />);
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "half a thought" } });
    wake();
    expect(box()).toHaveValue("2027-01-01");
    expect(screen.getByLabelText("Note")).toHaveValue("half a thought");
  });

  it("useDraftDay: a day changed by hand stays, and so does one that was cleared", () => {
    render(<DayForm />);
    fireEvent.change(box(), { target: { value: "2026-12-28" } });
    wake();
    expect(box()).toHaveValue("2026-12-28");
    fireEvent.change(box(), { target: { value: "" } });
    vi.setSystemTime(new Date(2027, 0, 2, 9, 0));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(box()).toHaveValue("");
  });

  it("useDraftDay: a saved day being edited is never moved", () => {
    render(<DayForm edits />);
    wake();
    expect(box()).toHaveValue("2026-12-31");
  });

  it("useDraftDay: fills the box once the day is known", () => {
    const { rerender } = render(<DayForm day="" />);
    expect(box()).toHaveValue("");
    rerender(<DayForm day="2026-12-31" />);
    expect(box()).toHaveValue("2026-12-31");
  });
});
