import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";

/**
 * The reaction bar and the band reactions rise through: six named buttons,
 * an emoji per reaction with no name, decorative and click-through, and
 * still (no rise) under reduced motion.
 */

import { ReactionBar, ReactionLayer, RoomReactions } from "@/components/collab/room-reactions";
import type { FloatingReaction } from "@/lib/realtime/room-reactions";
import type { RoomExtras } from "@/lib/realtime/use-room-extras";

const REACTIONS: FloatingReaction[] = [
  { key: "a", r: 0, lane: 0.25, at: 0 },
  { key: "b", r: 2, lane: 0.75, at: 0 },
];

function setReducedMotion(on: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: on && query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
}

afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("ReactionBar", () => {
  it("offers six reactions, each a named button sending its index", () => {
    const onReact = vi.fn();
    render(<ReactionBar onReact={onReact} />);
    const group = screen.getByRole("group", { name: "Send a reaction" });
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "React: Thumbs up",
      "React: Applause",
      "React: Laugh",
      "React: Wow",
      "React: Love it",
      "React: Hmm",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "React: Wow" }));
    expect(onReact).toHaveBeenCalledWith(3);
  });

  it("is disabled while the room isn't open", () => {
    render(<ReactionBar onReact={() => {}} disabled />);
    for (const b of screen.getAllByRole("button")) expect(b).toBeDisabled();
  });
});

describe("RoomReactions", () => {
  it("says whether a press went out, since the band is hidden from screen readers", () => {
    vi.useFakeTimers();
    try {
      let allowed = true;
      const extras: RoomExtras = {
        timer: null,
        setTimer: () => {},
        canSetTimer: false,
        reactions: [],
        react: () => allowed,
        live: true,
        role: "participant",
      };
      render(
        <LiveAnnouncerProvider>
          <RoomReactions extras={extras} />
        </LiveAnnouncerProvider>
      );
      const polite = screen.getByTestId("live-polite");
      fireEvent.click(screen.getByRole("button", { name: "React: Applause" }));
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(polite).toHaveTextContent("Sent: Applause");
      allowed = false;
      fireEvent.click(screen.getByRole("button", { name: "React: Applause" }));
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(polite).toHaveTextContent("Wait a moment before the next reaction");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("ReactionLayer", () => {
  it("draws each reaction as a sticker in a decorative, click-through band", () => {
    setReducedMotion(false);
    const { container } = render(<ReactionLayer reactions={REACTIONS} />);
    const band = container.querySelector("[data-reaction-layer]")!;
    expect(band).toHaveAttribute("aria-hidden", "true");
    expect(band).toHaveClass("pointer-events-none", "absolute", "overflow-hidden");
    // Drawn stickers, not the device's own emoji.
    const stickers = Array.from(band.querySelectorAll("[data-reaction] [data-sticker]"));
    expect(stickers.map((s) => s.getAttribute("data-sticker"))).toEqual(["thumbs-up", "laughing"]);
    expect(band.textContent).toBe("");
    const first = band.querySelector("[data-reaction]") as HTMLElement;
    expect(first.style.left).toBe("25%");
  });

  it("shows them still under reduced motion, spread up the band instead of rising", () => {
    setReducedMotion(true);
    const { container } = render(<ReactionLayer reactions={REACTIONS} />);
    const spans = Array.from(container.querySelectorAll("[data-reaction]")) as HTMLElement[];
    expect(spans).toHaveLength(2);
    expect(spans.map((s) => s.style.bottom)).toEqual(["13%", "38%"]);
    for (const s of spans) {
      expect(s.style.transform).toBe("");
      expect(s).toHaveClass("-translate-x-1/2");
    }
  });

  it("shows them still when asked (the big screen, while presenting)", () => {
    setReducedMotion(false);
    const { container } = render(<ReactionLayer reactions={REACTIONS} still />);
    const spans = Array.from(container.querySelectorAll("[data-reaction]")) as HTMLElement[];
    expect(spans.map((s) => s.style.bottom)).toEqual(["13%", "38%"]);
    for (const s of spans) expect(s.style.transform).toBe("");
  });
});
