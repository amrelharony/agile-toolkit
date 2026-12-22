import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { HistoryEvent } from "@/lib/history/types";

/**
 * My activity (S13): it counts this browser's logged actions, by the
 * reader's own days. An event logged at 00:30 in Tokyo is that day's, not
 * the UTC day before.
 */

const history = vi.hoisted(() => ({ events: [] as unknown[] }));
vi.mock("@/lib/history/use-history", () => ({
  useHistory: () => ({ events: history.events }),
}));
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuth: () => ({ profile: null, status: "unauthenticated" }),
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));

import InsightsPage from "@/app/(meta)/insights/page";
import { todayLocalISO } from "@/lib/utils/formatters";

const zone = process.env.TZ;

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

beforeEach(() => {
  history.events = [];
});

afterEach(() => {
  cleanup();
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

const event = (occurredAt: string): HistoryEvent =>
  ({
    id: `e-${occurredAt}`,
    toolId: "capacity-planner",
    action: "member_added",
    occurredAt,
    isMilestone: false,
    payload: {},
  }) as unknown as HistoryEvent;

describe("My activity", () => {
  it("says it counts this browser's actions, not performance", () => {
    history.events = [event(new Date().toISOString())];
    render(<InsightsPage />);
    expect(
      screen.getByText(
        "What you've done across the tools in this browser, counted by day in your time zone. It counts actions, not performance."
      )
    ).toBeInTheDocument();
  });

  it("counts an event on the reader's own day, east of UTC", () => {
    process.env.TZ = "Asia/Tokyo";
    const now = new Date();
    // 00:30 today in Tokyo is 15:30 yesterday in UTC.
    const early = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 30);
    history.events = [event(early.toISOString())];
    render(<InsightsPage />);
    const today = todayLocalISO(now);
    expect(screen.getByText(`${today}: 1 event`)).toBeInTheDocument();
  });
});
