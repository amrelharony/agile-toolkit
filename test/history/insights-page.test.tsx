import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { HistoryEvent } from "@/lib/history/types";

/**
 * My activity (S13): it counts a visitor's logged actions in this browser,
 * and a signed-in owner's from every browser on their account, by the
 * reader's own days. An event logged at 00:30 in Tokyo is that day's, not
 * the UTC day before, on the page and in the AI prompts.
 */

const history = vi.hoisted(() => ({ events: [] as unknown[] }));
const auth = vi.hoisted(() => ({
  status: "anonymous",
  user: null as { id: string } | null,
  error: null as string | null,
}));
vi.mock("@/lib/history/use-history", () => ({
  useHistory: () => ({ events: history.events }),
}));
vi.mock("@/lib/auth/auth-provider", () => {
  const read = () => ({ profile: null, status: auth.status, user: auth.user, error: auth.error });
  return { useAuth: read, useAuthOptional: read };
});
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));

import InsightsPage from "@/app/(meta)/insights/page";
import { generateHistoryInsightPrompts } from "@/lib/ai-prompts/history-insights";
import { OWNER_UNVERIFIED } from "@/lib/auth/owner-check";
import { todayLocalISO } from "@/lib/utils/formatters";
import { inZone } from "../utils/in-zone";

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
  auth.status = "anonymous";
  auth.user = null;
  auth.error = null;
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

const NEITHER =
  "What you've done across the tools, counted by day in your time zone. It counts actions, not performance.";

describe("My activity", () => {
  // S13 review: a signed-in owner's history is pulled from every browser on the account.
  it("tells a signed-in owner it counts their account's actions from every browser", () => {
    auth.status = "authenticated";
    auth.user = { id: "owner-1" };
    history.events = [event(new Date().toISOString())];
    render(<InsightsPage />);
    expect(
      screen.getByText(
        "What you've done across the tools on your account, from every browser you've signed in on, counted by day in your time zone. It counts actions, not performance."
      )
    ).toBeInTheDocument();
  });

  // S13 re-check: an owner awaiting the owner re-check may hold events synced
  // from other browsers, so "in this browser" would be wrong; so would the account.
  it("names neither this browser nor the account while the owner check is unanswered", () => {
    auth.status = "error";
    auth.error = OWNER_UNVERIFIED;
    history.events = [event(new Date().toISOString())];
    render(<InsightsPage />);
    expect(screen.getByText(NEITHER)).toBeInTheDocument();
    cleanup();
    // Nor does the empty state call it this browser's only.
    history.events = [];
    render(<InsightsPage />);
    expect(screen.queryByText(/saved in this browser only/)).toBeNull();
  });

  it("names neither while the session is loading", () => {
    auth.status = "loading";
    history.events = [event(new Date().toISOString())];
    render(<InsightsPage />);
    expect(screen.getByText(NEITHER)).toBeInTheDocument();
  });

  it("says it counts this browser's actions, not performance", () => {
    history.events = [event(new Date().toISOString())];
    render(<InsightsPage />);
    expect(
      screen.getByText(
        "What you've done across the tools in this browser, counted by day in your time zone. It counts actions, not performance."
      )
    ).toBeInTheDocument();
    cleanup();
    history.events = [];
    render(<InsightsPage />);
    expect(
      screen.getByText("Your history and insights are saved in this browser only.")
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

/** An event at local noon, some days before today. */
const daysAgo = (days: number): HistoryEvent => {
  const now = new Date();
  return event(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, 12).toISOString());
};

describe("the heatmap", () => {
  it("counts the oldest of its 35 days too", () => {
    history.events = [34, 34, 30, 29, 0].map(daysAgo);
    render(<InsightsPage />);
    const day = (days: number) => todayLocalISO(new Date(daysAgo(days).occurredAt));
    expect(screen.getByText(`${day(34)}: 2 events`)).toBeInTheDocument();
    expect(screen.getByText(`${day(33)}: 0 events`)).toBeInTheDocument();
    expect(screen.getByText(`${day(30)}: 1 event`)).toBeInTheDocument();
    expect(screen.getByText(`${day(29)}: 1 event`)).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Events per day" }).children).toHaveLength(35);
    // The hover text counts one event as one too.
    expect(screen.getByTitle(`${day(30)}: 1 event`)).toBeInTheDocument();
  });
});

describe("the busiest tool", () => {
  it("is named in full, on as many lines as it needs", () => {
    history.events = [{ ...daysAgo(0), toolId: "hitl-quality" }];
    render(<InsightsPage />);
    const card = screen.getByText("Busiest tool").parentElement!.parentElement!;
    expect(card.lastElementChild).not.toHaveClass("truncate");
  });
});

describe("the best streak", () => {
  const streak = () => screen.getByText("Best streak").parentElement?.parentElement?.textContent;

  it("remembers a run of days from before the last 30", () => {
    history.events = [...Array.from({ length: 12 }, (_, i) => daysAgo(36 + i)), daysAgo(0)];
    render(<InsightsPage />);
    expect(streak()).toContain("12d");
  });

  it("carries on through the night the clocks change", async () => {
    // Cairo went to summer time on 24 April 2026: that day began at 01:00.
    await inZone("Africa/Cairo", () => {
      history.events = ["2026-04-22", "2026-04-23", "2026-04-24", "2026-04-25"].map((day) =>
        event(new Date(`${day}T12:00:00`).toISOString())
      );
      render(<InsightsPage />);
      expect(streak()).toContain("4d");
    });
  });

  it("starts again after a day off, and counts a busy day once", () => {
    history.events = [9, 8, 8, 6, 5, 4, 1].map(daysAgo);
    render(<InsightsPage />);
    expect(streak()).toContain("3d");
  });
});

describe("the AI prompts' span", () => {
  // S13 review: the prompts named the UTC day, as the page did.
  it("names the reader's own day, east of UTC", () => {
    process.env.TZ = "Asia/Tokyo";
    const now = new Date();
    const early = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 30);
    const [digest] = generateHistoryInsightPrompts([event(early.toISOString())]).prompts;
    expect(digest.prompt).toContain(`across an Agile Toolkit on ${todayLocalISO(now)}.`);
  });
});
