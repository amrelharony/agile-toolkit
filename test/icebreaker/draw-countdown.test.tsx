import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";

/**
 * Guess the Drawing's turn countdown (P3.9 B2): the page's own clock, said
 * once at 10 seconds and once at time's up, resting at zero after; the
 * activity's docked timer is never touched.
 */

const announce = vi.hoisted(() => vi.fn());
vi.mock("@/components/a11y/live-announcer", () => ({ useAnnounce: () => announce }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));

import { DrawGame } from "@/app/(tools)/icebreaker/games/draw";
import type { GameApi } from "@/app/(tools)/icebreaker/games/types";
import { icebreakers } from "@/lib/constants/icebreakers";
import { GAMES_INITIAL } from "@/lib/icebreaker/games-state";
import { useIcebreakerGames } from "@/lib/icebreaker/games-store";
import { useDockTimer } from "@/lib/timer/dock-timer";

const api = (): GameApi => ({
  session: {
    game: "draw",
    activityId: "g-3",
    startedAt: "2026-12-01T10:00:00.000Z",
    mode: "one-screen",
    players: ["Ana", "Ben"],
    scores: [0, 0],
    turn: 0,
    log: [],
    bag: ["draw:ib_dw_e01"],
    turnSeconds: 60,
  },
  activity: icebreakers.find((x) => x.id === "g-3")!,
  people: null,
  roomOpen: false,
  liveGame: null,
  refreshLive: () => {},
  update: () => {},
  playHere: () => {},
  playLive: () => {},
  saveRound: () => {},
  backToSetup: () => {},
  takeFocus: () => false,
});

beforeEach(() => {
  vi.useFakeTimers();
  announce.mockReset();
  useDockTimer.setState({ timer: null });
  useIcebreakerGames.setState({ ...GAMES_INITIAL });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the drawing turn's countdown", () => {
  it("is said once at 10 seconds and once at time's up, and leaves the dock alone", () => {
    render(
      <TooltipProvider>
        <DrawGame {...api()} />
      </TooltipProvider>
    );
    expect(screen.getByRole("heading", { name: "Ana draws" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start the 60-second turn" }));
    expect(screen.getByText("1:00")).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(49_000));
    expect(screen.getByText("0:11")).toBeInTheDocument();
    expect(announce).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(2_000));
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenLastCalledWith("10 seconds left.");
    act(() => vi.advanceTimersByTime(5_000));
    expect(announce).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(5_000));
    expect(announce).toHaveBeenCalledTimes(2);
    expect(announce).toHaveBeenLastCalledWith("Time's up.");
    expect(screen.getByText("Time's up")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(10_000));
    expect(announce).toHaveBeenCalledTimes(2);
    expect(useDockTimer.getState().timer).toBeNull();
  });
});
