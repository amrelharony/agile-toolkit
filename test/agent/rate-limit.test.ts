/**
 * The visitor route's x-visitor-ai-* headers as the allowance the Ask Amr
 * buttons show. Pure; no network.
 */

import { describe, expect, it } from "vitest";
import { parseVisitorQuota } from "@/lib/agent/rate-limit";
import { VISITOR_HEADERS as H } from "@/lib/visitor-ai/contract";

const NOW = Date.parse("2026-12-25T10:00:00Z");
const quota = (entries: Record<string, string>) => parseVisitorQuota(new Headers(entries), NOW);

describe("parseVisitorQuota", () => {
  it("reads the day's allowance outside the busy hours", () => {
    expect(quota({ [H.remaining]: "42", [H.limit]: "100", [H.peakLimit]: "25" })).toEqual({
      remaining: 42,
      limit: 100,
      peak: false,
      peakRemaining: null,
      peakLimit: 25,
      peakEndsAt: null,
      receivedAt: NOW,
    });
  });

  it("reads what is left in the busy hours, and when they end, only while they are on", () => {
    const busy = {
      [H.remaining]: "42",
      [H.limit]: "100",
      [H.peakRemaining]: "7",
      [H.peakLimit]: "25",
      [H.peakEnds]: "2026-12-25T10:30:00.000Z",
    };
    expect(quota({ ...busy, [H.peak]: "1" })).toMatchObject({
      peak: true,
      peakRemaining: 7,
      peakEndsAt: "2026-12-25T10:30:00.000Z",
    });
    expect(quota({ ...busy, [H.peak]: "0" })).toMatchObject({
      peak: false,
      peakRemaining: null,
      peakLimit: 25,
      peakEndsAt: null,
    });
  });

  it("is null without a readable daily pair: a refusal that came before the meter", () => {
    expect(quota({})).toBeNull();
    expect(quota({ [H.remaining]: "42" })).toBeNull();
    expect(quota({ [H.remaining]: "x", [H.limit]: "100" })).toBeNull();
    expect(quota({ [H.remaining]: "-1", [H.limit]: "100" })).toBeNull();
    expect(quota({ [H.remaining]: " ", [H.limit]: "100" })).toBeNull();
  });

  it("drops an end time that isn't a date, and whole numbers only", () => {
    const got = quota({
      [H.remaining]: "3.9",
      [H.limit]: "100",
      [H.peak]: "1",
      [H.peakEnds]: "soon",
    });
    expect(got).toMatchObject({ remaining: 3, peak: true, peakEndsAt: null });
  });
});
