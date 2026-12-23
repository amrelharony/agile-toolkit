import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRef, type ReactNode } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { EndLiveRoomRef } from "@/components/collab/vote-room";
import { GuestProfileProvider } from "@/lib/auth/guest-profile-provider";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import { COMMUNITY_PULSE_LINE } from "@/lib/site/community-disclosure";
import { GUIDES } from "@/lib/tools/guides/team";
import type { PracticeCommunity } from "@/lib/stores/workspace-types";
import { fakeRealtime } from "../realtime/fake-realtime";
import { fakeVoteCrypto } from "../realtime/vote-room-fixtures";

/**
 * The Community of Practice Kit says before its pulse that "Answers stay
 * anonymous". A show of hands lets the room see everyone's answer, so each
 * way to count the pulse asks for paper slips and never says "count
 * hands": with live rounds off, for a squad guest, in a browser that can't
 * encrypt, and on the One screen card and its count entry when live rounds
 * are available.
 */

const h = vi.hoisted(() => ({ realtime: true }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/realtime/supabase-client", async () => {
  const { fakeRealtime: fake } = await import("../realtime/fake-realtime");
  return { isRealtimeAvailable: () => h.realtime, getSupabaseClient: () => fake.client };
});
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() }),
}));

import { PulseRoom } from "@/app/(tools)/community-of-practice/pulse-room";

const HANDS = /count hands|show of hands/i;
const SLIPS = "Collect paper slips, so nobody's answer is seen, count them, then";

const AT = "2026-11-01T09:00:00.000Z";
const COMMUNITY: PracticeCommunity = {
  id: "cop_1",
  name: "Testing guild",
  kind: "guild",
  status: "active",
  sections: {},
  createdAt: AT,
  updatedAt: AT,
};

function renderRoom(
  crypto: VoteCrypto | null = fakeVoteCrypto(),
  wrap: (n: ReactNode) => ReactNode = (n) => n
) {
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        {wrap(
          <PulseRoom
            community={COMMUNITY}
            savePulse={() => () => {}}
            onLiveChange={() => {}}
            endRoomRef={createRef() as EndLiveRoomRef}
            crypto={crypto}
          />
        )}
      </TooltipProvider>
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
  fakeRealtime.reset();
  window.sessionStorage.clear();
});
afterEach(() => vi.unstubAllEnvs());

describe("the community pulse counts from paper slips, never a show of hands", () => {
  it("is promised anonymous before it is taken, and the guide asks for paper slips", () => {
    expect(COMMUNITY_PULSE_LINE).toMatch(/Answers stay anonymous/);
    const step = GUIDES.find((g) => g.toolId === "community-of-practice")?.steps.find((s) =>
      s.startsWith("Take the pulse")
    );
    expect(step).toMatch(/collect paper slips \(never a show of hands: answers stay anonymous\)/);
  });

  it("with live rounds off, the reason and the count entry ask for paper slips", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "");
    renderRoom();
    expect(
      await screen.findByText(
        "Live rounds are off on this site, so collect paper slips, count them and enter the totals here."
      )
    ).toBeInTheDocument();
    expect(tallyIntro()).toMatch(/^Enter how many people chose each answer\./);
    expect(tallyIntro()).toContain("Results show from 3 answers.");
    expect(document.body.textContent).not.toMatch(HANDS);
  });

  it("a squad guest is asked for paper slips", async () => {
    renderRoom(fakeVoteCrypto(), asGuest);
    expect(
      await screen.findByText(
        "Guests can't host live rounds. Collect paper slips, count them and enter the totals here."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show totals" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(HANDS);
  });

  it("a browser that can't encrypt never suggests a show of hands", async () => {
    renderRoom(null);
    expect(await screen.findByRole("button", { name: "Show totals" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(HANDS);
  });

  it("with live rounds available, the One screen card and its count entry ask for paper slips", async () => {
    renderRoom();
    const choice = await screen.findByRole("group", { name: "How will you run it?" });
    expect(within(choice).getByRole("button", { name: "Run a live round" })).toBeInTheDocument();
    const one = within(choice).getByRole("group", { name: "One screen" });
    expect(one).toHaveTextContent(`${SLIPS} enter the totals here.`);
    expect(document.body.textContent).not.toMatch(HANDS);

    fireEvent.click(within(one).getByRole("button", { name: "Enter counts" }));
    expect(tallyIntro().startsWith(`${SLIPS} enter how many people chose each answer.`)).toBe(true);
    expect(document.body.textContent).not.toMatch(HANDS);
  });
});
