import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { GuestProfileProvider } from "@/lib/auth/guest-profile-provider";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { fakeRealtime } from "../realtime/fake-realtime";
import { fakeVoteCrypto } from "../realtime/vote-room-fixtures";

/**
 * The Mood Tracker's pulse sits under "Anonymous pulse": only how many
 * picked each face is kept, never who, from 3 answers. A show of hands
 * lets the room see everyone's mood, so the card and each way to count the
 * pulse ask for paper slips and never say "count hands": with live rounds
 * off, for a squad guest, and on the One screen card and its count entry
 * when live rounds are available.
 */

const h = vi.hoisted(() => ({ realtime: true, crypto: null as VoteCrypto | null }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/realtime/supabase-client", async () => {
  const { fakeRealtime: fake } = await import("../realtime/fake-realtime");
  return { isRealtimeAvailable: () => h.realtime, getSupabaseClient: () => fake.client };
});
// The page passes no crypto: this browser "can encrypt" with the tests' fake.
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
vi.mock("@/app/(tools)/mood-tracker/charts", () => ({ DailyMoodChart: () => null }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { MoodTrackerClient } from "@/app/(tools)/mood-tracker/mood-tracker-client";

const HANDS = /count hands|show of hands/i;
const SLIPS = "Collect paper slips, so nobody's answer is seen, count them, then";

function renderPage(wrap: (n: ReactNode) => ReactNode = (n) => n) {
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>{wrap(<MoodTrackerClient />)}</TooltipProvider>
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

/** The count entry's opening line, above its boxes. */
function tallyIntro(): string {
  const form = screen.getByRole("button", { name: "Show totals" }).closest("form");
  return form?.querySelector("p")?.textContent ?? "";
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
  h.realtime = true;
  h.crypto = fakeVoteCrypto();
  fakeRealtime.reset();
  window.sessionStorage.clear();
  useWorkspaceStore.setState({
    teamMembers: [],
    moodEntries: [],
    moodPulses: [],
    moodTrackerDocs: [],
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("Mood Tracker's anonymous pulse counts from paper slips, never a show of hands", () => {
  it("the card says a face is picked on a phone or a paper slip", async () => {
    renderPage();
    expect(
      await screen.findByText(
        /^Everyone picks a face on their own phone, or on a paper slip you count\. Only how many picked each face is kept, from 3 answers\.$/
      )
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(HANDS);
  });

  it("with live rounds off, the reason and the count entry ask for paper slips", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "");
    renderPage();
    expect(
      await screen.findByText(
        "Live rounds are off on this site, so collect paper slips, count them and enter the totals here."
      )
    ).toBeInTheDocument();
    // The count boxes show on their own, under that line.
    expect(tallyIntro()).toMatch(/^Enter how many people chose each answer\./);
    expect(tallyIntro()).toContain("Results show from 3 answers.");
    expect(document.body.textContent).not.toMatch(HANDS);
  });

  it("a squad guest is asked for paper slips", async () => {
    renderPage(asGuest);
    expect(
      await screen.findByText(
        "Guests can't host live rounds. Collect paper slips, count them and enter the totals here."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show totals" })).toBeInTheDocument();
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
    renderPage();
    expect(await screen.findByRole("button", { name: "Show totals" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(HANDS);
  });

  it("with live rounds available, the One screen card and its count entry ask for paper slips", async () => {
    renderPage();
    const choice = await screen.findByRole("group", { name: "How will you run it?" });
    expect(within(choice).getByRole("button", { name: "Run a live round" })).toBeInTheDocument();
    const one = within(choice).getByRole("group", { name: "One screen" });
    expect(one).toHaveTextContent(`${SLIPS} enter the totals here.`);
    expect(document.body.textContent).not.toMatch(HANDS);

    fireEvent.click(within(one).getByRole("button", { name: "Enter counts" }));
    expect(tallyIntro().startsWith(`${SLIPS} enter how many people chose each answer.`)).toBe(true);
    expect(tallyIntro()).toContain("Results show from 3 answers.");
    expect(document.body.textContent).not.toMatch(HANDS);
  });
});
