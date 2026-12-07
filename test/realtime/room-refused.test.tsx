import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { ROOM_REFUSED_COPY, signedRoomClosedCopy } from "@/components/collab/room-closed-panel";
import { fakeRealtime } from "./fake-realtime";
import { CODE, NOW, fakeVoteCrypto } from "./vote-room-fixtures";

/**
 * A room the server turns away (private rooms on, the channel refused before
 * it joined) ends as "unavailable" with the reason "refused", for the signed
 * rooms and the vote rounds alike, so a phone is told the room can't open
 * rather than that its browser is at fault. A browser that can't run a room
 * at all keeps the browser wording.
 */

vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/realtime/supabase-client", async () => {
  const { fakeRealtime: fake } = await import("./fake-realtime");
  return { isRealtimeAvailable: () => true, getSupabaseClient: () => fake.client };
});
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));
vi.mock("@/lib/utils/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { useShowRoom } from "@/lib/realtime/show-room/use-show-room";
import { useVoteRoom } from "@/lib/realtime/vote-room/use-vote-room";
import { VoteJoinRoom } from "@/components/collab/vote-room/vote-join-room";

const A = { id: "alice_0000000000", name: "Alex" };

async function flush() {
  await act(async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
  });
}

/** The server refuses the newest channel before it joined. */
function refuse() {
  const ch = fakeRealtime.last();
  const calls = ch.subscribe.mock.calls as unknown as [(s: string) => void][];
  act(() => calls[0][0]("CHANNEL_ERROR"));
}

beforeEach(() => {
  vi.useFakeTimers({
    now: NOW,
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
  vi.stubEnv("NEXT_PUBLIC_PRIVATE_ROOMS", "1");
  fakeRealtime.reset();
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("a refused room", () => {
  it("ends a signed room as unavailable, refused", async () => {
    const crypto = fakeVoteCrypto();
    const keys = await crypto.createHostKeys();
    const { result } = renderHook(() =>
      useShowRoom({
        role: "participant",
        tool: "picker",
        code: CODE,
        identity: A,
        hostFingerprint: keys.fingerprint,
        crypto,
      })
    );
    await flush();
    refuse();
    await flush();
    expect(result.current.status).toBe("unavailable");
    expect(result.current.endReason).toBe("refused");
    expect(signedRoomClosedCopy(result.current.status, result.current.endReason)).toEqual(
      ROOM_REFUSED_COPY
    );
  });

  it("ends a vote round's room as unavailable, refused", async () => {
    const crypto = fakeVoteCrypto();
    const keys = await crypto.createHostKeys();
    const { result } = renderHook(() =>
      useVoteRoom({
        role: "participant",
        tool: "health-check",
        code: CODE,
        identity: A,
        hostFingerprint: keys.fingerprint,
        crypto,
      })
    );
    await flush();
    refuse();
    await flush();
    expect(result.current.status).toBe("unavailable");
    expect(result.current.endReason).toBe("refused");
  });
});

describe("the vote join page", () => {
  beforeEach(() => {
    // The page's own timers run for real here.
    vi.useRealTimers();
  });

  afterEach(() => {
    window.history.replaceState(null, "", window.location.pathname);
  });

  it("tells a refused phone the room can't open, not to try another browser", async () => {
    const crypto = fakeVoteCrypto();
    const keys = await crypto.createHostKeys();
    window.history.replaceState(null, "", `#k=${keys.fingerprint}`);
    render(
      <LiveAnnouncerProvider>
        <VoteJoinRoom
          tool="health-check"
          code={CODE}
          identity={A}
          onLeave={() => {}}
          crypto={crypto}
        />
      </LiveAnnouncerProvider>
    );
    await waitFor(() => expect(fakeRealtime.client.channel).toHaveBeenCalledTimes(1));
    refuse();
    expect(
      await screen.findByRole("heading", { name: ROOM_REFUSED_COPY.title })
    ).toBeInTheDocument();
    expect(screen.getByText(ROOM_REFUSED_COPY.body)).toBeInTheDocument();
    expect(screen.queryByText(/Try another browser/)).toBeNull();
  });
});

describe("the closed room's copy", () => {
  it("never blames the browser for a refusal", () => {
    const copy = signedRoomClosedCopy("unavailable", "refused");
    expect(copy).toEqual(ROOM_REFUSED_COPY);
    expect(`${copy.title} ${copy.body}`).not.toMatch(/browser/i);
  });

  it("keeps the browser wording when the browser can't run a room", () => {
    expect(signedRoomClosedCopy("unavailable", null).title).toBe("This browser can't take part");
  });
});
