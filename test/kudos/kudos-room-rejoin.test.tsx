import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Kudos } from "@/lib/stores/workspace-types";
import type { FakeMember } from "../realtime/fake-realtime";

/**
 * A guest's kudos wall is page state: a refresh or a second tab starts empty
 * and has only the owner's page to fill it. The owner used to send the wall
 * again only when the NUMBER of people changed, so a guest back within ten
 * seconds sat on an empty wall.
 */

vi.mock("@/lib/realtime/supabase-client", async () => {
  const { fakeRealtime } = await import("../realtime/fake-realtime");
  return { isRealtimeAvailable: () => true, getSupabaseClient: () => fakeRealtime.client };
});
vi.mock("@/lib/realtime/use-realtime-allowed", () => ({ useRealtimeAllowed: () => true }));

import { useKudosRoom, type KudosRole } from "@/app/(tools)/kudos/use-kudos-room";
import { fakeRealtime } from "../realtime/fake-realtime";

const kudos = (n: number): Kudos => ({
  id: `kud_${String(n).padStart(16, "0")}`,
  theme: "thank-you",
  toName: "Sara",
  fromName: "Mia",
  message: `Thanks ${n}`,
  sentAt: new Date(Date.UTC(2026, 11, 1, 9, n)).toISOString(),
});

const HOST: FakeMember = { id: "owner", name: "Owner", joinedAt: "2026-12-01T09:00:00.000Z" };
const guest = (id: string, minute: number): FakeMember => ({
  id,
  name: id,
  joinedAt: `2026-12-01T09:${String(minute).padStart(2, "0")}:00.000Z`,
});

function host() {
  renderHook(() =>
    useKudosRoom({
      isHost: true,
      roomKey: "room-key-0123456789",
      persistence: "workspace",
      role: "editor",
    })
  );
  const channel = fakeRealtime.last();
  act(() => channel.connect());
  return {
    channel,
    here: (...guests: FakeMember[]) => act(() => channel.setPresence([HOST, ...guests])),
    tick: (ms = 10_000) => act(() => vi.advanceTimersByTime(ms)),
    snapshots: () => channel.sent("kudos:snapshot") as { kudos: Kudos[] }[],
  };
}

function guestRoom(role: KudosRole = "editor") {
  const view = renderHook(() =>
    useKudosRoom({ isHost: false, roomKey: "room-key-0123456789", persistence: "ephemeral", role })
  );
  const channel = fakeRealtime.last();
  act(() => channel.connect());
  return { ...view, channel };
}

beforeEach(() => {
  vi.useFakeTimers();
  fakeRealtime.reset();
  useWorkspaceStore.setState({ kudos: [kudos(1), kudos(2), kudos(3)] });
});
afterEach(() => vi.useRealTimers());

describe("the owner's kudos room", () => {
  it("sends the wall again to a guest who reloaded between two checks", () => {
    const room = host();
    room.here(guest("ana", 1));
    room.tick();
    expect(room.snapshots()).toHaveLength(1);
    room.here();
    room.here(guest("ana", 2));
    room.tick();
    expect(room.snapshots()).toHaveLength(2);
    expect(room.snapshots()[1].kudos).toHaveLength(3);
  });

  it("sends it when one guest leaves and another joins between two checks", () => {
    const room = host();
    room.here(guest("ana", 1));
    room.tick();
    room.here(guest("ben", 2));
    room.tick();
    expect(room.snapshots()).toHaveLength(2);
  });

  it("stays quiet while the same people sit there and nothing is sent", () => {
    const room = host();
    room.here(guest("ana", 1), guest("ben", 1));
    room.tick();
    room.here(guest("ben", 1), guest("ana", 1));
    room.tick(120_000);
    expect(room.snapshots()).toHaveLength(1);
  });

  it("answers a guest who asks at once, even one it can't see, like a second tab", () => {
    const room = host();
    room.here(guest("ana", 1));
    room.tick();
    act(() => {
      room.channel.deliver("kudos:request", { by: "ana" });
      room.channel.deliver("kudos:request", { by: "ben" });
    });
    room.tick(1_000);
    // One answer for both: everyone in the room receives it.
    expect(room.snapshots()).toHaveLength(2);
    act(() => room.channel.deliver("kudos:request", { by: "ana" }));
    room.tick(1_000);
    expect(room.snapshots()).toHaveLength(3);
  });

  it("has nothing to say about an empty wall, or one with only the example on it", () => {
    useWorkspaceStore.setState({ kudos: [{ ...kudos(1), id: "example-kudos-1" }] });
    const room = host();
    act(() => room.channel.deliver("kudos:request", { by: "ana" }));
    room.tick(1_000);
    expect(room.snapshots()).toHaveLength(0);
  });
});

describe("a guest's kudos room", () => {
  it.each<KudosRole>(["editor", "viewer"])("asks for the wall on connecting (%s)", (role) => {
    const { channel, result } = guestRoom(role);
    expect(channel.sent("kudos:request")).toHaveLength(1);
    act(() => channel.deliver("kudos:snapshot", { kudos: [kudos(1), kudos(2)], by: "owner" }));
    expect(result.current.kudos.map((k) => k.message)).toEqual(["Thanks 1", "Thanks 2"]);
  });

  it("still sends no kudos for a viewer", () => {
    const { channel, result } = guestRoom("viewer");
    act(() => result.current.sendKudos(kudos(9)));
    expect(channel.sent("kudos:created")).toEqual([]);
  });
});
