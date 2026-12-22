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
