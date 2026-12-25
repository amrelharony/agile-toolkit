/**
 * A visitor's allowance (src/lib/visitor-ai/allowance.ts): the uses left now,
 * the window's own while busy hours last, and none left lasting only as long
 * as the Cairo day the route counted it in.
 */

import { describe, expect, it } from "vitest";
import type { VisitorQuota } from "@/lib/agent/store";
import { dayOver, messagesLeft, peakOver } from "@/lib/visitor-ai/allowance";

// Monday 9 November 2026, 15:00 in Singapore (07:00 UTC): inside 14:00-18:00.
const IN_PEAK = new Date("2026-11-09T07:00:00Z");

const quota = (over: Partial<VisitorQuota> = {}): VisitorQuota => ({
  remaining: 62,
  limit: 100,
  peak: false,
  peakRemaining: null,
  peakLimit: null,
  peakEndsAt: null,
  ...over,
});

describe("messagesLeft", () => {
  it("is null before the route has said, and the day's count outside busy hours", () => {
    expect(messagesLeft(null)).toBeNull();
    expect(messagesLeft(quota({ remaining: 7 }))).toBe(7);
  });

  it("is the window's count in busy hours when it is the smaller, until the window ends", () => {
    const ends = "2026-11-09T10:00:00Z";
    const busy = quota({
      remaining: 40,
      peak: true,
      peakRemaining: 2,
      peakLimit: 25,
      peakEndsAt: ends,
    });
    expect(messagesLeft(busy, IN_PEAK)).toBe(2);
    expect(messagesLeft(quota({ remaining: 1, peak: true, peakRemaining: 9 }), IN_PEAK)).toBe(1);
    // The window the route reported is over: its smaller allowance no longer applies.
    const after = new Date("2026-11-09T10:00:00Z");
    expect(peakOver(busy, after)).toBe(true);
    expect(messagesLeft(busy, after)).toBe(40);
    // An end the route didn't give keeps the window's count.
    expect(peakOver(quota({ peak: true, peakRemaining: 0 }), after)).toBe(false);
    expect(messagesLeft(quota({ peak: true, peakRemaining: 0 }), after)).toBe(0);
  });
});

describe("dayOver", () => {
  // Cairo is UTC+2 in November: 23:50 on Monday 16 November is 21:50 UTC.
  const LATE = Date.parse("2026-11-16T21:50:00Z");
  const none = quota({ remaining: 0, receivedAt: LATE });

  it("lets none left run out with its Cairo day: unknown again past midnight, so the next message asks", () => {
    const before = new Date("2026-11-16T21:55:00Z"); // 23:55 in Cairo
    const after = new Date("2026-11-16T22:05:00Z"); // 00:05 on the 17th
    expect(dayOver(none, before)).toBe(false);
    expect(messagesLeft(none, before)).toBe(0);
    expect(dayOver(none, after)).toBe(true);
    expect(messagesLeft(none, after)).toBeNull();
  });

  it("goes by Cairo's own calendar through daylight saving, not a fixed offset", () => {
    // Summer (UTC+3): 23:50 on 1 July, then 00:10 on the 2nd.
    const summer = quota({ remaining: 0, receivedAt: Date.parse("2026-07-01T20:50:00Z") });
    expect(dayOver(summer, new Date("2026-07-01T21:10:00Z"))).toBe(true);
    // Daylight saving ends at midnight on 29 October: 23:30 comes round twice,
    // an hour apart, and both are still the 29th.
    const fallBack = quota({ remaining: 0, receivedAt: Date.parse("2026-10-29T20:30:00Z") });
    expect(dayOver(fallBack, new Date("2026-10-29T21:30:00Z"))).toBe(false);
    expect(messagesLeft(fallBack, new Date("2026-10-29T21:30:00Z"))).toBe(0);
    expect(dayOver(fallBack, new Date("2026-10-29T22:30:00Z"))).toBe(true);
  });

  it("is never over with no allowance, or one with no time on it (it counts as just now)", () => {
    expect(dayOver(null, new Date())).toBe(false);
    expect(dayOver(quota({ remaining: 0 }), new Date("2030-01-01T00:00:00Z"))).toBe(false);
    expect(messagesLeft(quota({ remaining: 0 }), new Date("2030-01-01T00:00:00Z"))).toBe(0);
  });

  it("covers a day that ran out in busy hours: its count goes with it", () => {
    const yesterday = quota({
      remaining: 0,
      peak: true,
      peakRemaining: 0,
      peakLimit: 5,
      peakEndsAt: "2026-11-08T10:00:00Z",
      receivedAt: Date.parse("2026-11-08T08:00:00Z"),
    });
    expect(dayOver(yesterday, IN_PEAK)).toBe(true);
    expect(messagesLeft(yesterday, IN_PEAK)).toBeNull();
  });
});
