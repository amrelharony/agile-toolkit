/**
 * The open board's presence (usePublishBoardPresence / useOpenBoardPresence)
 * and live-region text (useBoardAnnouncer): what WhiteboardCanvas shares
 * with controls rendered outside it, without a second realtime channel.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import {
  bringPeersToView,
  spotlightForPeers,
  useOpenBoardPresence,
  usePublishBoardPresence,
} from "@/app/(tools)/canvas/hooks/use-board-presence";
import { announceOnBoard, useBoardAnnouncer } from "@/app/(tools)/canvas/hooks/use-board-announcer";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { stickyFixture } from "./object-fixtures";

afterEach(cleanup);

type Member = { id: string; name: string; color: string; cursor?: { x: number; y: number } };

function publishParams(members: Member[], extra: Record<string, unknown> = {}) {
  return {
    members,
    selfId: "me",
    followUserId: null as string | null,
    setFollowUserId: vi.fn(),
    camera: { x: 10, y: 20, zoom: 2 },
    size: { w: 800, h: 600 },
    broadcastFocus: vi.fn(),
    selectionBbox: null,
    selection: [] as string[],
    logActivity: vi.fn(),
    ...extra,
  };
}

describe("board presence", () => {
  it("bringPeersToView sends this view, and waits for a measured viewport", () => {
    const broadcast = vi.fn();
    const log = vi.fn();
    bringPeersToView({ x: 10, y: 20, zoom: 2 }, { w: 0, h: 600 }, broadcast, log);
    expect(broadcast).not.toHaveBeenCalled();
    bringPeersToView({ x: 10, y: 20, zoom: 2 }, { w: 800, h: 600 }, broadcast, log);
    expect(broadcast).toHaveBeenCalledWith("snap", { x: 10, y: 20, w: 400, h: 300 });
    expect(log).toHaveBeenCalledWith("focus", "Brought peers to my view");
  });

  it("spotlightForPeers sends the selection, or this view when nothing is selected", () => {
    const broadcast = vi.fn();
    const log = vi.fn();
    const cam = { x: 0, y: 0, zoom: 1 };
    const bbox = { x: 1, y: 2, w: 3, h: 4 };
    spotlightForPeers(cam, { w: 100, h: 50 }, bbox, 2, broadcast, log);
    expect(broadcast).toHaveBeenLastCalledWith("spotlight", bbox);
    expect(log).toHaveBeenLastCalledWith("spotlight", "Spotlighted 2 objects");
    spotlightForPeers(cam, { w: 100, h: 50 }, bbox, 1, broadcast, log);
    expect(log).toHaveBeenLastCalledWith("spotlight", "Spotlighted 1 object");
    spotlightForPeers(cam, { w: 100, h: 50 }, null, 0, broadcast, log);
    expect(broadcast).toHaveBeenLastCalledWith("spotlight", { x: 0, y: 0, w: 100, h: 50 });
    expect(log).toHaveBeenLastCalledWith("spotlight", "Spotlighted my view");
  });

  it("publishes the peers (not this tab) while mounted, and clears on unmount", () => {
    const reader = renderHook(() => useOpenBoardPresence());
    expect(reader.result.current).toBeNull();
    const members = [
      { id: "me", name: "Me", color: "#111" },
      { id: "p1", name: "Pat", color: "#222", cursor: { x: 1, y: 1 } },
    ];
    const board = renderHook((p: ReturnType<typeof publishParams>) => usePublishBoardPresence(p), {
      initialProps: publishParams(members),
    });
    expect(reader.result.current?.snapshot).toEqual({
      peers: [{ id: "p1", name: "Pat", color: "#222" }],
      selfId: "me",
      followUserId: null,
    });
    board.unmount();
    expect(reader.result.current).toBeNull();
  });

  it("a cursor move doesn't republish; a join does", () => {
    const reader = renderHook(() => useOpenBoardPresence());
    const p1 = { id: "p1", name: "Pat", color: "#222", cursor: { x: 1, y: 1 } };
    const board = renderHook((p: ReturnType<typeof publishParams>) => usePublishBoardPresence(p), {
      initialProps: publishParams([p1]),
    });
    const first = reader.result.current;
    board.rerender(publishParams([{ ...p1, cursor: { x: 9, y: 9 } }]));
    expect(reader.result.current).toBe(first);
    board.rerender(publishParams([p1, { id: "p2", name: "Sam", color: "#333" }]));
    expect(reader.result.current).not.toBe(first);
    expect(reader.result.current?.snapshot.peers.map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(reader.result.current?.actions).toBe(first?.actions);
    board.unmount();
  });

  it("its actions follow a peer and read the latest camera when run", () => {
    const reader = renderHook(() => useOpenBoardPresence());
    const params = publishParams([{ id: "p1", name: "Pat", color: "#222" }]);
    const board = renderHook((p: ReturnType<typeof publishParams>) => usePublishBoardPresence(p), {
      initialProps: params,
    });
    act(() => reader.result.current?.actions.follow("p1"));
    expect(params.setFollowUserId).toHaveBeenCalledWith("p1");

    const moved = { ...params, camera: { x: 0, y: 0, zoom: 1 } };
    board.rerender(moved);
    act(() => reader.result.current?.actions.bringAllHere());
    expect(params.broadcastFocus).toHaveBeenLastCalledWith("snap", { x: 0, y: 0, w: 800, h: 600 });
    act(() => reader.result.current?.actions.spotlight());
    expect(params.broadcastFocus).toHaveBeenLastCalledWith("spotlight", {
      x: 0,
      y: 0,
      w: 800,
      h: 600,
    });
    board.unmount();
  });

  it("an older board unmounting leaves the newer board's presence", () => {
    const reader = renderHook(() => useOpenBoardPresence());
    const older = renderHook(() =>
      usePublishBoardPresence(publishParams([{ id: "a", name: "A", color: "#1" }]))
    );
    const newer = renderHook(() =>
      usePublishBoardPresence(publishParams([{ id: "b", name: "B", color: "#2" }]))
    );
    older.unmount();
    expect(reader.result.current?.snapshot.peers.map((p) => p.id)).toEqual(["b"]);
    newer.unmount();
    expect(reader.result.current).toBeNull();
  });
});

describe("useBoardAnnouncer", () => {
  const sticky = stickyFixture({ id: "s1" }) as WhiteboardObject;
  const byId = new Map<string, WhiteboardObject>([[sticky.id, sticky]]);

  it("says what is selected, and nothing with no selection", () => {
    const { result, rerender } = renderHook(
      ({ sel }: { sel: string[] }) => useBoardAnnouncer(sel, byId),
      { initialProps: { sel: [] as string[] } }
    );
    expect(result.current).toBe("");
    rerender({ sel: ["s1"] });
    expect(result.current).not.toBe("");
  });

  it("a message reads until the selection next changes", () => {
    const { result, rerender } = renderHook(
      ({ sel }: { sel: string[] }) => useBoardAnnouncer(sel, byId),
      { initialProps: { sel: ["s1"] } }
    );
    const selected = result.current;
    act(() => announceOnBoard("Pen armed"));
    expect(result.current).toBe("Pen armed");
    rerender({ sel: ["s1"] });
    expect(result.current).toBe("Pen armed");
    rerender({ sel: [] });
    expect(result.current).toBe("");
    rerender({ sel: ["s1"] });
    expect(result.current).toBe(selected);
  });
});
