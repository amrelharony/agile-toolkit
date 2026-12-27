import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * An RFC's "day N" counts calendar days. In Cairo the clocks go forward on
 * 30 April 2027, so the midnights around it are an hour less than whole days
 * apart, and every RFC opened before it read one day short all summer.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { RfcTrackerClient } from "@/app/(tools)/rfc-tracker/rfc-tracker-client";

const TZ = process.env.TZ;

beforeEach(() => {
  process.env.TZ = "Africa/Cairo";
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
  if (TZ === undefined) delete process.env.TZ;
  else process.env.TZ = TZ;
});

describe("RFC Tracker: an RFC's age", () => {
  it.each([
    ["the day it was opened", "2027-04-20T09:00:00+02:00", 0],
    ["the day after the clocks went forward", "2027-05-01T00:30:00+03:00", 11],
    ["in summer", "2027-05-10T12:00:00+03:00", 20],
    ["after the clocks went back", "2027-10-30T12:00:00+02:00", 193],
  ])("counts the days: %s", async (_when, now, days) => {
    vi.setSystemTime(new Date(now));
    localStorage.setItem(
      "agile-toolkit:rfc-tracker",
      JSON.stringify([
        {
          id: "r1",
          title: "Adopt SSE",
          author: "Dev lead",
          status: "in_review",
          openedAt: "2027-04-20",
          reviewers: [],
          comments: [],
        },
      ])
    );
    render(<RfcTrackerClient />);
    expect(await screen.findByText(/opened 2027-04-20/)).toHaveTextContent(
      new RegExp(`day ${days}$`)
    );
  });
});
