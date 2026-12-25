import { afterEach, describe, expect, it, vi } from "vitest";
import { catchUpPrompt } from "@/lib/whiteboard/ai-actions";
import { CAIRO_NEW_YEAR, NEW_YORK_EVENING, inZone } from "../utils/in-zone";

/** "Catch me up" on the canvas: how old each change is, in the reader's days. */

afterEach(() => {
  vi.useRealTimers();
});

describe("the catch-up prompt", () => {
  it.each([
    ["Africa/Cairo", CAIRO_NEW_YEAR, "2027-01-01"],
    ["America/New_York", NEW_YORK_EVENING, "2026-12-24"],
  ])("dates a change over a week old by the clock in %s", (zone, at, day) =>
    inZone(zone, () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-20T12:00:00Z") });
      const event = { at: Date.parse(at), author: "Sara", kind: "added", summary: "2 stickies" };
      expect(catchUpPrompt([event], 0).prompt).toContain(`${day} • Sara added: 2 stickies`);
    })
  );
});
