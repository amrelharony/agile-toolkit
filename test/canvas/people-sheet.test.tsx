/**
 * A compact board's People sheet (from the top bar's presence stack):
 * each peer's Follow button.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { PeopleSheet } from "@/app/(tools)/canvas/components/people-sheet";
import { usePublishBoardPresence } from "@/app/(tools)/canvas/hooks/use-board-presence";

afterEach(cleanup);

const MEMBERS = [
  { id: "me", name: "Me", color: "#111" },
  { id: "sam", name: "Sam", color: "#f80" },
];

function publish(followUserId: string | null, setFollowUserId = vi.fn()) {
  renderHook(() =>
    usePublishBoardPresence({
      members: MEMBERS,
      selfId: "me",
      followUserId,
      setFollowUserId,
      camera: { x: 0, y: 0, zoom: 1 },
      size: { w: 800, h: 600 },
      broadcastFocus: vi.fn(),
      selectionBbox: null,
      selection: [],
      logActivity: vi.fn(),
    })
  );
  return setFollowUserId;
}

describe("the People sheet's Follow button", () => {
  it("is named for what it does next, with no pressed state to contradict it", () => {
    publish(null);
    render(<PeopleSheet open onClose={() => {}} />);
    const follow = screen.getByRole("button", { name: "Follow Sam" });
    expect(follow).not.toHaveAttribute("aria-pressed");
    expect(follow).toHaveTextContent("Follow");
  });

  it("while following, says Stop following, and stops on a press", () => {
    const setFollow = publish("sam");
    render(<PeopleSheet open onClose={() => {}} />);
    const stop = screen.getByRole("button", { name: "Stop following Sam" });
    // Not "Stop following Sam, toggle button, pressed".
    expect(stop).not.toHaveAttribute("aria-pressed");
    expect(stop).toHaveTextContent("Stop");
    fireEvent.click(stop);
    expect(setFollow).toHaveBeenCalledWith(null);
  });
});
