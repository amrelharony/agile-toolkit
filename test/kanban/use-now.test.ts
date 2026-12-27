import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useNow } from "@/app/(tools)/kanban/use-now";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(new Date(2026, 11, 31, 22, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

// Kanban and the Epic Roadmap count days from this time. It ticks hourly, and
// a phone stops the timers of a tab that sleeps.
it("catches up at once when somebody comes back to a tab that slept", () => {
  const { result } = renderHook(() => useNow());
  vi.setSystemTime(new Date(2027, 0, 1, 9, 2));
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(result.current).toEqual(new Date(2027, 0, 1, 9, 2));
});
