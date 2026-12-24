import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import newYear from "@/lib/holiday/themes/new-year";

/** The year the banner is drawn with, before any animation has touched it. */
function drawnYear(): string | null | undefined {
  const box = document.createElement("div");
  box.innerHTML = newYear.overlay!.svg;
  return box.querySelector("[data-ny-year]")?.textContent;
}

describe("the New Year banner", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is drawn with the year it is, with no animation to write it", () => {
    vi.setSystemTime(new Date("2027-01-01T10:00:00+02:00"));
    expect(drawnYear()).toBe("2027");
  });

  it("counts the year in Cairo, as the holiday itself is counted", () => {
    // 22:30 on 31 December in UTC is already half past midnight in Cairo.
    vi.setSystemTime(new Date("2026-12-31T22:30:00Z"));
    expect(drawnYear()).toBe("2027");
  });

  it("follows the year in a tab that had the theme loaded the year before", () => {
    vi.setSystemTime(new Date("2026-12-31T12:00:00+02:00"));
    expect(drawnYear()).toBe("2026");
    vi.setSystemTime(new Date("2027-01-01T00:01:00+02:00"));
    expect(drawnYear()).toBe("2027");
    vi.setSystemTime(new Date("2028-01-01T09:00:00+02:00"));
    expect(drawnYear()).toBe("2028");
  });
});
