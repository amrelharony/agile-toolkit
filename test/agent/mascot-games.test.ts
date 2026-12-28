/**
 * Small games with Amr (lib/agent/mascot/games.ts): rock, paper, scissors played fair, a
 * bubble that doesn't outstay the game, and what a tap means while he's in the middle of one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBubbleStore } from "@/lib/agent/mascot/bubble";
import {
  AGAIN_MS,
  HANDS,
  HANDS_GAME,
  HANDS_WAIT_MS,
  gameAsks,
  gameTap,
  outcomeOf,
  playHands,
  watchGames,
} from "@/lib/agent/mascot/games";
import { useMascotStore, type MascotReaction } from "@/lib/agent/mascot/store";
import { useNotificationPrefsStore } from "@/lib/stores/notification-prefs-store";

const bubble = () => useBubbleStore.getState().current;
const answer = (label: RegExp) => {
  const action = bubble()!.actions!.find((a) => label.test(a.label))!;
  const { id } = bubble()!;
  action.run();
  // As the bubble does once a question is answered.
  useBubbleStore.getState().dismiss(id, true);
};

beforeEach(() => {
  vi.useFakeTimers();
  useMascotStore.getState().reset();
  useMascotStore.getState().setReady(true);
  useBubbleStore.setState({ current: null });
});
afterEach(() => {
  vi.useRealTimers();
  useBubbleStore.setState({ current: null });
  useMascotStore.getState().reset();
});

describe("rock, paper, scissors", () => {
  it("is won by the hand that beats the other", () => {
    expect(HANDS.map((his) => outcomeOf("rock", his))).toEqual(["draw", "his", "yours"]);
    expect(HANDS.map((his) => outcomeOf("scissors", his))).toEqual(["his", "yours", "draw"]);
  });

  it("asks with a hand behind his back, throws, says who won and offers another go", () => {
    playHands(() => 0); // his is rock
    expect(useMascotStore.getState().holds).toContain(`scene:${HANDS_GAME}`);
    expect(bubble()!.actions).toHaveLength(3);
    answer(/paper/i);
    expect(useMascotStore.getState().holds).toEqual([]);
    expect(useMascotStore.getState().reactionQueue).toEqual([
      "scene:a186.rock",
      "scene:a187.yours",
    ]);
    vi.advanceTimersByTime(2000);
    expect(bubble()!.actions).toHaveLength(1);
    answer(/again/i);
    expect(bubble()!.actions).toHaveLength(3);
    // And his hand is behind his back again, this round as the last.
    expect(useMascotStore.getState().holds).toContain(`scene:${HANDS_GAME}`);
  });

  it("leaves the word on it up while the keyboard is on it", () => {
    playHands(() => 0);
    answer(/rock/i);
    vi.advanceTimersByTime(2000);
    const box = document.createElement("div");
    box.dataset.amrBubble = bubble()!.id;
    const again = box.appendChild(document.createElement("button"));
    document.body.append(box);
    again.focus();
    vi.advanceTimersByTime(AGAIN_MS * 3);
    expect(bubble()).not.toBeNull();
    again.blur();
    vi.advanceTimersByTime(3000);
    expect(bubble()).toBeNull();
    box.remove();
  });

  it("puts his hand away when nobody answers, and takes the result down too", () => {
    playHands(() => 0);
    vi.advanceTimersByTime(HANDS_WAIT_MS);
    expect(bubble()).toBeNull();
    expect(useMascotStore.getState().holds).toEqual([]);
    playHands(() => 0);
    answer(/rock/i);
    vi.advanceTimersByTime(2000);
    expect(bubble()).not.toBeNull();
    vi.advanceTimersByTime(AGAIN_MS);
    expect(bubble()).toBeNull();
  });

  it("is over when he's picked up, before the answer or after it", () => {
    for (const rounds of [0, 1]) {
      playHands(() => 0);
      if (rounds) {
        answer(/rock/i);
        vi.advanceTimersByTime(2000);
      }
      expect(bubble()).not.toBeNull();
      useMascotStore.getState().setDrag(0);
      expect(bubble()).toBeNull();
      useMascotStore.getState().setDrag(null);
    }
  });
});

describe("how it's played", () => {
  const acting = (r: MascotReaction) => useMascotStore.getState().setActing(r);

  it("is said when he starts one, and with Quiet on only when it was asked for", () => {
    const stop = watchGames();
    acting("scene:a189");
    expect(bubble()?.text).toMatch(/left or right/i);
    expect(gameAsks()).toBe(true);
    acting("wave");
    expect(gameAsks()).toBe(false);
    useNotificationPrefsStore.setState({ celebrationLevel: "quiet" });
    acting("scene:a189");
    expect(bubble()).toBeNull();
    acting("wave");
    useMascotStore.getState().playNow("scene:a189");
    acting("scene:a189");
    expect(bubble()?.text).toMatch(/left or right/i);
    // One of his own afterwards is his own again.
    acting("wave");
    acting("scene:a189");
    expect(bubble()).toBeNull();
    useNotificationPrefsStore.setState({ celebrationLevel: "balanced" });
    stop();
  });
});

describe("a tap in the middle of a game", () => {
  it("is the visitor's move, for the games that take one", () => {
    expect(gameTap("a188", "left", () => 0.2)).toBe("a188.left");
    expect(gameTap("a188", "left", () => 0.8)).toBe("a188.right");
    expect(gameTap("a189", "left")).toBe("a189.save");
    expect(gameTap("a189", "right")).toBe("a189.miss");
    expect(gameTap("a190", "right")).toBe("a190.found");
    expect(gameTap("a181", "right")).toBeNull();
  });
});
