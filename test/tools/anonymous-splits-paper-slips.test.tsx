import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { GuestProfileProvider } from "@/lib/auth/guest-profile-provider";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  BUY_A_FEATURE_ID,
  type BuyAFeatureGame,
  type PrioritizationItem,
} from "@/lib/stores/workspace-types";
import { fakeRealtime } from "../realtime/fake-realtime";
import { fakeVoteCrypto } from "../realtime/vote-room-fixtures";

/**
 * Three rounds that aren't on one scale promise anonymity on their pages:
 * the Kano survey ("Each person answers ... anonymously"), the $100 Test
 * ("Everyone splits their own $100 ... anonymously") and Buy-a-Feature
 * ("Each player splits their share ..., anonymously"). Their count entries
 * already ask for paper answers or paper splits, but the line above them
 * (with live rounds off on the site, and for a squad guest) came from the
 * vote kit's default and said "count hands or collect paper answers": a
 * show of hands lets the room see every answer, and a split can't even be
 * shown by hands. Each now asks for paper slips on every count path.
 */

const h = vi.hoisted(() => ({ realtime: true, crypto: null as VoteCrypto | null }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/realtime/supabase-client", async () => {
  const { fakeRealtime: fake } = await import("../realtime/fake-realtime");
  return { isRealtimeAvailable: () => h.realtime, getSupabaseClient: () => fake.client };
});
// The pages pass no crypto: this browser "can encrypt" with the tests' fake.
vi.mock("@/lib/realtime/vote-room/crypto", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/realtime/vote-room/crypto")>();
  return { ...real, webVoteCrypto: () => h.crypto };
});
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() }),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { KanoModelClient } from "@/app/(tools)/kano-model/kano-model-client";
import { HundredDollarTestClient } from "@/app/(tools)/hundred-dollar-test/hundred-dollar-test-client";
import { BuyAFeatureClient } from "@/app/(tools)/buy-a-feature/buy-a-feature-client";

const HANDS = /count hands|show of hands/i;
const LIVE_OFF =
  "Live rounds are off on this site, so collect paper slips, count them and enter the totals here.";
const GUEST =
  "Guests can't host live rounds. Collect paper slips, count them and enter the totals here.";

const item = (
  framework: PrioritizationItem["framework"],
  id: string,
  title: string,
  fields: PrioritizationItem["fields"] = {}
): PrioritizationItem => ({
  id,
  framework,
  title,
  fields,
  status: "open",
  updatedAt: "2026-10-01T09:00:00.000Z",
});

const GAME: BuyAFeatureGame = {
  id: BUY_A_FEATURE_ID,
  players: 5,
  budgetPerPlayer: 30,
  updatedAt: "2026-10-01T09:00:00.000Z",
};

interface Page {
  name: string;
  Client: () => ReactNode;
  seed: () => void;
  /** The count entry the page's round shows under the reason. */
  countEntry: () => Promise<HTMLElement>;
}

const PAGES: Page[] = [
  {
    name: "Kano survey",
    Client: KanoModelClient,
    seed: () =>
      useWorkspaceStore.setState({
        prioritizations: [item("kano", "dm", "Dark mode"), item("kano", "sso", "SSO")],
      }),
    countEntry: () => screen.findByRole("button", { name: "Show totals" }),
  },
  {
    name: "$100 Test",
    Client: HundredDollarTestClient,
    seed: () =>
      useWorkspaceStore.setState({
        prioritizations: [
          item("hundred-dollar", "a", "Search"),
          item("hundred-dollar", "b", "Exports"),
        ],
        allocationRounds: [],
      }),
    countEntry: () => screen.findByRole("button", { name: "Paper splits" }),
  },
  {
    name: "Buy-a-Feature",
    Client: BuyAFeatureClient,
    // Prices $220 in all, more than the pool's 5 × $30, so a round can run.
    seed: () =>
      useWorkspaceStore.setState({
        prioritizations: [
          item("buy-feature", "a", "Search", { price: 60, raised: 0 }),
          item("buy-feature", "b", "Exports", { price: 40, raised: 0 }),
          item("buy-feature", "c", "SSO", { price: 120, raised: 0 }),
        ],
        buyAFeatureGames: [GAME],
        allocationRounds: [],
        stories: [],
        teamMembers: [],
      }),
    countEntry: () => screen.findByRole("button", { name: "Paper splits" }),
  },
];

function renderPage(page: Page, wrap: (n: ReactNode) => ReactNode = (n) => n) {
  const { Client } = page;
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>{wrap(<Client />)}</TooltipProvider>
    </LiveAnnouncerProvider>
  );
}

const asGuest = (n: ReactNode) => (
  <GuestProfileProvider
    profile={{ id: "g1", displayName: "Gus", color: "#00f0ff", squadId: "s1", squadOwnerId: "o1" }}
  >
    {n}
  </GuestProfileProvider>
);

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
  h.realtime = true;
  h.crypto = fakeVoteCrypto();
  fakeRealtime.reset();
  window.sessionStorage.clear();
  useWorkspaceStore.setState({
    prioritizations: [],
    allocationRounds: [],
    buyAFeatureGames: [],
    stories: [],
    teamMembers: [],
    backlogItems: [],
  });
});
afterEach(() => vi.unstubAllEnvs());

describe.each(PAGES)("$name: an anonymous round is counted from paper, never hands", (page) => {
  it("with live rounds off, the reason asks for paper slips above the count entry", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "");
    page.seed();
    renderPage(page);
    expect(await screen.findByText(LIVE_OFF)).toBeInTheDocument();
    expect(await page.countEntry()).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(HANDS);
  });

  it("a squad guest is asked for paper slips", async () => {
    page.seed();
    renderPage(page, asGuest);
    expect(await screen.findByText(GUEST)).toBeInTheDocument();
    expect(await page.countEntry()).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(HANDS);
  });

  it.each([
    [
      "a browser that can't encrypt",
      () => {
        h.crypto = null;
      },
    ],
    [
      "a site with no realtime service",
      () => {
        h.realtime = false;
      },
    ],
  ])("%s never suggests a show of hands", async (_where, setUp) => {
    setUp();
    page.seed();
    renderPage(page);
    expect(await page.countEntry()).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(HANDS);
  });

  it("with live rounds available, the One screen card asks for paper answers", async () => {
    page.seed();
    renderPage(page);
    const choice = await screen.findByRole("group", { name: "How will you run it?" });
    expect(within(choice).getByRole("button", { name: "Run a live round" })).toBeInTheDocument();
    expect(within(choice).getByRole("group", { name: "One screen" })).toHaveTextContent(
      "Collect paper answers, then enter them here."
    );
    expect(document.body.textContent).not.toMatch(HANDS);
  });
});
