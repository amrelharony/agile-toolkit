/**
 * What Amr says beside himself: one short line at a time, sometimes with an
 * answer or two, in a balloon whose tail points at him; and his one offer to
 * feel the phone.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MascotBubble } from "@/components/agent/mascot/mascot-bubble";
import {
  MotionInvite,
  allowMotion,
  inviteMotion,
  shouldInviteMotion,
} from "@/components/agent/mascot/motion-invite";
import { BUBBLE_MS, bubbleMs, useBubbleStore } from "@/lib/agent/mascot/bubble";
import { MOTION_INVITE } from "@/lib/agent/mascot/lines";
import { MOTION_ASKED_KEY, useMascotStore, type MascotCorner } from "@/lib/agent/mascot/store";
import { useAgentStore } from "@/lib/agent/store";
import { collectBackup, parseBackup, restoreBackup, serializeBackup } from "@/lib/data/backup";
import { PHONE_MEDIA_QUERY } from "@/lib/layout/breakpoints";
import { useMomentStore } from "@/lib/notify/moment-scheduler";

function stubMedia(matching: (query: string) => boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: matching(query),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  useBubbleStore.setState({ current: null });
  useMascotStore.getState().reset();
  useMomentStore.setState({ current: null });
  useAgentStore.setState({ open: false });
  stubMedia(() => false);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  useBubbleStore.setState({ current: null });
  useMascotStore.getState().reset();
  useMomentStore.setState({ current: null });
  useAgentStore.setState({ open: false });
});

const bubble = () => document.querySelector<HTMLElement>("[data-amr-bubble]");
const region = () => document.querySelector<HTMLElement>("[data-amr-bubble-region]")!;
const status = () => screen.getByRole("status");

/** Put him at a corner as the assistant does: where he's drawn, and how far up. */
function placeAt(corner: MascotCorner, lift = 0) {
  act(() =>
    useMascotStore.getState().setPlacement(
      {
        side: corner.endsWith("Left") ? "left" : "right",
        edge: corner.startsWith("top") ? "top" : "bottom",
      },
      lift
    )
  );
}

describe("<MascotBubble />", () => {
  it("says a line beside him, then lets it go", () => {
    render(<MascotBubble />);
    expect(status()).toBeEmptyDOMElement();
    act(() => useBubbleStore.getState().show({ id: "hi", text: "Welcome back" }));
    expect(status()).toHaveTextContent("Welcome back");
    act(() => {
      vi.advanceTimersByTime(BUBBLE_MS + 10);
    });
    expect(bubble()).toBeNull();
    expect(status()).toBeEmptyDOMElement();
  });

  it("keeps a line while it's held, then lets it go", () => {
    const onIgnore = vi.fn();
    render(<MascotBubble />);
    act(() => useBubbleStore.getState().show({ id: "hi", text: "Welcome back", onIgnore }));
    fireEvent.pointerEnter(bubble()!);
    act(() => {
      vi.advanceTimersByTime(BUBBLE_MS * 3);
    });
    expect(bubble()).not.toBeNull();
    fireEvent.pointerLeave(bubble()!);
    act(() => {
      vi.advanceTimersByTime(BUBBLE_MS + 10);
    });
    expect(bubble()).toBeNull();
    expect(onIgnore).toHaveBeenCalledTimes(1);
  });

  it("waits for a question's answer with no clock, until his panel opens", () => {
    const onIgnore = vi.fn();
    expect(bubbleMs({ actions: [{ label: "Yes", run: () => {} }] })).toBeNull();
    expect(bubbleMs({})).toBe(BUBBLE_MS);
    render(<MascotBubble />);
    act(() =>
      useBubbleStore.getState().show({
        id: "q",
        text: "Need a hand?",
        actions: [{ label: "Yes", run: () => {} }],
        onIgnore,
      })
    );
    act(() => {
      vi.advanceTimersByTime(BUBBLE_MS * 30);
    });
    expect(bubble()).not.toBeNull();
    expect(onIgnore).not.toHaveBeenCalled();
    // The panel holds the same choice: the question goes, unanswered, and doesn't come back.
    act(() => useAgentStore.setState({ open: true }));
    expect(bubble()).toBeNull();
    expect(onIgnore).toHaveBeenCalledTimes(1);
    act(() => useAgentStore.setState({ open: false }));
    expect(bubble()).toBeNull();
    expect(useBubbleStore.getState().current).toBeNull();
  });

  it("runs the answer from the tap itself, and that isn't being ignored", () => {
    const run = vi.fn();
    const onIgnore = vi.fn();
    render(<MascotBubble />);
    act(() =>
      useBubbleStore.getState().show({
        id: "q",
        text: "Need a hand?",
        actions: [
          { label: "Yes", run },
          { label: "No thanks", run: () => {} },
        ],
        onIgnore,
      })
    );
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(bubble()).toBeNull();
    expect(onIgnore).not.toHaveBeenCalled();
  });

  it("lets a line with no answers be tapped", () => {
    const onTap = vi.fn();
    render(<MascotBubble />);
    act(() => useBubbleStore.getState().show({ id: "help", text: "Need a hand?", onTap }));
    const tap = screen.getByRole("button", { name: "Need a hand?" });
    // The whole balloon is the tap, outside the live line.
    expect(bubble()).toContainElement(tap);
    expect(status()).not.toContainElement(tap);
    fireEvent.click(tap);
    expect(onTap).toHaveBeenCalledTimes(1);
    expect(bubble()).toBeNull();
  });

  it("waits its turn behind a moment chip and his open panel, its clock too", () => {
    render(<MascotBubble />);
    act(() => useMomentStore.setState({ current: { id: "m" } as never }));
    act(() => useBubbleStore.getState().show({ id: "hi", text: "Welcome back" }));
    expect(bubble()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(BUBBLE_MS * 3);
    });
    act(() => useMomentStore.setState({ current: null }));
    expect(bubble()).not.toBeNull();
    act(() => useAgentStore.setState({ open: true }));
    expect(bubble()).toBeNull();
    act(() => useAgentStore.setState({ open: false }));
    expect(bubble()).not.toBeNull();
  });

  it("waits while a page field has a phone's keyboard, its clock too, losing nothing", () => {
    const view = render(<MascotBubble waiting />);
    act(() => useBubbleStore.getState().show({ id: "hi", text: "Welcome back" }));
    expect(bubble()).toBeNull();
    expect(status()).toBeEmptyDOMElement();
    act(() => {
      vi.advanceTimersByTime(BUBBLE_MS * 3);
    });
    // The field lets go: the line shows, its clock starting now.
    view.rerender(<MascotBubble waiting={false} />);
    expect(status()).toHaveTextContent("Welcome back");
    act(() => {
      vi.advanceTimersByTime(BUBBLE_MS - 100);
    });
    expect(status()).toHaveTextContent("Welcome back");
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(bubble()).toBeNull();
  });

  it("is held still during a page change, empty or not, and the hold isn't live", () => {
    // globals.css names it only while a view transition runs (html[data-vt]).
    render(<MascotBubble />);
    expect(region()).toHaveAttribute("data-vt-hold", "amr-bubble");
    act(() => useBubbleStore.getState().show({ id: "hi", text: "Welcome back" }));
    expect(region()).toHaveAttribute("data-vt-hold", "amr-bubble");
    expect(document.querySelectorAll("[data-vt-hold]")).toHaveLength(1);
    // The status line is inside the held region; the region itself says nothing.
    expect(region()).toContainElement(status());
    expect(region()).not.toHaveAttribute("role");
    expect(region()).not.toHaveAttribute("aria-live");
  });

  it("keeps only the words in the live line: the answers sit beside it", () => {
    render(<MascotBubble />);
    const live = status();
    act(() =>
      useBubbleStore.getState().show({
        id: "q",
        text: "Need a hand?",
        actions: [
          { label: "Yes", run: () => {} },
          { label: "No thanks", run: () => {} },
        ],
      })
    );
    // The same element as before the line came: a live region is read only when it was already there.
    expect(status()).toBe(live);
    expect(live).toHaveTextContent(/^Need a hand\?$/);
    expect(live.childElementCount).toBe(0);
    expect(within(live).queryAllByRole("button")).toHaveLength(0);
    const answers = screen.getAllByRole("button");
    expect(answers.map((b) => b.textContent)).toEqual(["Yes", "No thanks"]);
    for (const b of answers) {
      expect(bubble()).toContainElement(b);
      expect(b.closest("[aria-live]")).toBeNull();
    }
  });

  it("replaces the line showing with a new one, which counts as ignoring the old", () => {
    const onIgnore = vi.fn();
    render(<MascotBubble />);
    act(() => useBubbleStore.getState().show({ id: "a", text: "One", onIgnore }));
    act(() => useBubbleStore.getState().show({ id: "b", text: "Two" }));
    expect(status()).toHaveTextContent("Two");
    expect(onIgnore).toHaveBeenCalledTimes(1);
  });
});

describe("his balloon's tail", () => {
  const CORNERS: MascotCorner[] = ["topLeft", "topRight", "bottomLeft", "bottomRight"];

  it.each(CORNERS)("points at him from the inside of his corner (%s)", (corner) => {
    render(<MascotBubble />);
    placeAt(corner);
    act(() => useBubbleStore.getState().show({ id: "hi", text: "Welcome back" }));
    const b = bubble()!;
    expect(b).toHaveClass("balloon");
    // Level with him, so the tail is on the edge facing him, counted from his screen edge.
    expect(b).toHaveAttribute("data-tail", corner.endsWith("Left") ? "left" : "right");
    expect(b).toHaveAttribute("data-tail-from", corner.startsWith("top") ? "top" : "bottom");
  });

  it.each(CORNERS)("points down at him, or up, on a phone (%s)", (corner) => {
    stubMedia((q) => q === PHONE_MEDIA_QUERY);
    render(<MascotBubble />);
    placeAt(corner);
    act(() => useBubbleStore.getState().show({ id: "hi", text: "Welcome back" }));
    const b = bubble()!;
    // Just past his band, so the tail points at him from the end on his side.
    expect(b).toHaveAttribute("data-tail", corner.startsWith("top") ? "up" : "down");
    expect(b).toHaveAttribute("data-tail-from", corner.endsWith("Left") ? "left" : "right");
  });

  it("follows him where he's drawn and as far as he's stepped up, not his chosen corner", () => {
    render(<MascotBubble />);
    act(() => useMascotStore.getState().setCorner("bottomRight"));
    act(() => useBubbleStore.getState().show({ id: "hi", text: "Welcome back" }));
    expect(region().style.right).toBe("156px");
    expect(region().style.bottom).toBe("24px");

    // Stepped aside to the other side and 48 px up: the bubble and its tail go too.
    placeAt("bottomLeft", 48);
    expect(region().style.left).toBe("calc(156px + var(--app-rail, 0px))");
    expect(region().style.right).toBe("");
    expect(region().style.bottom).toBe("72px");
    expect(bubble()).toHaveAttribute("data-tail", "left");

    // At the top he steps down from the header.
    placeAt("topLeft", 48);
    expect(region().style.top).toMatch(/var\(--header-h(?:,\s*56px)?\)/);
    expect(region().style.top).toContain("72px");
    expect(region().style.bottom).toBe("");
  });

  it("hides while he is carried: it would point at the spot he left", () => {
    // At his usual corner, bottom right: the tail on the balloon's right edge.
    render(<MascotBubble />);
    act(() => useBubbleStore.getState().show({ id: "hi", text: "Welcome back" }));
    expect(bubble()).toHaveAttribute("data-tail", "right");
    expect(bubble()).toHaveAttribute("data-tail-from", "bottom");

    act(() => useMascotStore.getState().setDrag(120));
    expect(bubble()).toHaveAttribute("data-tail", "none");
    expect(bubble()).not.toHaveAttribute("data-tail-from");
    expect(bubble()).toHaveClass("balloon");
    expect(status()).toHaveTextContent("Welcome back");

    // Dropped: it points at him again.
    act(() => useMascotStore.getState().setDrag(null));
    expect(bubble()).toHaveAttribute("data-tail", "right");
    expect(bubble()).toHaveAttribute("data-tail-from", "bottom");
  });

  it("follows a flip and a lift on a phone too", () => {
    stubMedia((q) => q === PHONE_MEDIA_QUERY);
    render(<MascotBubble />);
    act(() => useBubbleStore.getState().show({ id: "hi", text: "Welcome back" }));
    expect(region().style.right).toBe("16px");
    expect(region().style.bottom).toContain("8px");

    placeAt("bottomLeft", 144);
    expect(region().style.left).toBe("16px");
    expect(region().style.right).toBe("");
    expect(region().style.bottom).toContain("--amr-band-bottom");
    expect(region().style.bottom).toContain("152px");
    expect(bubble()).toHaveAttribute("data-tail", "down");
    expect(bubble()).toHaveAttribute("data-tail-from", "left");
  });
});

describe("his offer to feel the phone", () => {
  let ask: ReturnType<typeof vi.fn>;

  /** A phone that asks before it sends motion (as iOS does). */
  function askingPhone(answer: "granted" | "denied" = "granted") {
    ask = vi.fn(async () => answer);
    stubMedia((q) => q.includes("pointer: coarse"));
    vi.stubGlobal(
      "DeviceOrientationEvent",
      class {
        static requestPermission = ask;
      }
    );
    useMascotStore.getState().setReady(true);
  }

  it("is made once, on a phone that needs asking", () => {
    askingPhone();
    expect(shouldInviteMotion()).toBe(true);
    const panel = render(<MotionInvite onAllow={() => void allowMotion()} pending={false} />);
    expect(screen.getByRole("group", { name: MOTION_INVITE.text })).toBeInTheDocument();
    expect(useBubbleStore.getState().current).toBeNull();
    expect(ask).not.toHaveBeenCalled(); // only a tap may raise the browser's prompt
    // Left alone or answered, he doesn't ask again: not now, not on another visit.
    panel.unmount();
    expect(inviteMotion()).toBe(false);
    useMascotStore.getState().reset();
    useMascotStore.getState().hydrateAppearance();
    useMascotStore.getState().setReady(true);
    expect(useMascotStore.getState().motionAsked).toBe(true);
    expect(inviteMotion()).toBe(false);
  });

  it("notes that he asked under a key of its own, not in his appearance", () => {
    askingPhone();
    expect(inviteMotion()).toBe(true);
    expect(localStorage.getItem(MOTION_ASKED_KEY)).not.toBeNull();
    // His answer, saved later, doesn't write the mark into it either.
    useMascotStore.getState().setFeelPhone(true);
    expect(JSON.parse(localStorage.getItem("mascot_appearance")!)).toEqual({ feelPhone: true });
  });

  it("still knows he asked on a phone that noted it the old way, inside his appearance", () => {
    localStorage.setItem(
      "mascot_appearance",
      JSON.stringify({ auraColor: null, feelPhone: null, motionAsked: true })
    );
    askingPhone();
    useMascotStore.getState().hydrateAppearance();
    expect(useMascotStore.getState().motionAsked).toBe(true);
    expect(inviteMotion()).toBe(false);
    // Moved across once: the mark has its own key, and his appearance no longer carries it.
    expect(localStorage.getItem(MOTION_ASKED_KEY)).not.toBeNull();
    expect(JSON.parse(localStorage.getItem("mascot_appearance")!)).toEqual({ feelPhone: null });
  });

  describe("on a phone restored from another phone's backup", () => {
    /** Wipe this "phone", restore the file into it, and load the page again. */
    function restoreOnAnotherPhone(file: string) {
      localStorage.clear();
      useBubbleStore.setState({ current: null });
      const parsed = parseBackup(file);
      if (!parsed.ok) throw new Error(parsed.error);
      restoreBackup(parsed.backup, localStorage);
      useMascotStore.getState().reset();
      useMascotStore.getState().hydrateAppearance();
      askingPhone();
    }

    it("is still made, though the first phone was asked", () => {
      askingPhone();
      expect(inviteMotion()).toBe(true); // asked, and the bubble left alone
      const file = serializeBackup(collectBackup(localStorage));
      expect(file).not.toMatch(/motion-?asked/i);

      restoreOnAnotherPhone(file);
      expect(useMascotStore.getState().motionAsked).toBe(false);
      expect(shouldInviteMotion()).toBe(true);
      expect(inviteMotion()).toBe(true);
    });

    it("is still made from an older backup that carries the mark inside his appearance", () => {
      const file = JSON.stringify({
        format: "agile-toolkit-backup",
        version: 1,
        createdAt: "2026-11-09T10:00:00.000Z",
        keys: {
          mascot_appearance: JSON.stringify({ feelPhone: null, motionAsked: true }),
          [MOTION_ASKED_KEY]: "1", // a hand-edited file can't bring the new mark in either
        },
      });

      restoreOnAnotherPhone(file);
      expect(localStorage.getItem(MOTION_ASKED_KEY)).toBeNull();
      expect(JSON.parse(localStorage.getItem("mascot_appearance")!)).toEqual({ feelPhone: null });
      expect(shouldInviteMotion()).toBe(true);
    });

    it("isn't made again on the same phone, which keeps its own mark through a restore", () => {
      askingPhone();
      expect(inviteMotion()).toBe(true);
      const file = serializeBackup(collectBackup(localStorage));

      // The same phone: nothing wiped, the backup restored over what's there.
      const parsed = parseBackup(file);
      if (!parsed.ok) throw new Error(parsed.error);
      restoreBackup(parsed.backup, localStorage);
      useBubbleStore.setState({ current: null });
      useMascotStore.getState().reset();
      useMascotStore.getState().hydrateAppearance();
      askingPhone();
      expect(shouldInviteMotion()).toBe(false);
    });

    it("isn't made when the backup carries an answer: a choice travels", () => {
      askingPhone();
      useMascotStore.getState().setFeelPhone(false); // "No thanks", or the switch in his panel
      const file = serializeBackup(collectBackup(localStorage));

      restoreOnAnotherPhone(file);
      expect(useMascotStore.getState().feelPhone).toBe(false);
      expect(shouldInviteMotion()).toBe(false);
    });
  });

  it("asks on Android too, skips desktop and respects reduced motion", () => {
    stubMedia((q) => q.includes("pointer: coarse"));
    vi.stubGlobal("DeviceOrientationEvent", class {});
    useMascotStore.getState().setReady(true);
    expect(shouldInviteMotion()).toBe(true);

    askingPhone();
    stubMedia(() => false); // a mouse
    expect(shouldInviteMotion()).toBe(false);

    stubMedia(() => true); // coarse, and reduced motion too
    expect(shouldInviteMotion()).toBe(false);

    askingPhone();
    useMascotStore.getState().setFeelPhone(false); // already answered in the panel
    expect(shouldInviteMotion()).toBe(false);
  });

  it("raises the browser's prompt on Allow and keeps the answer", async () => {
    askingPhone("granted");
    render(<MotionInvite onAllow={() => void allowMotion()} pending={false} />);
    fireEvent.click(screen.getByRole("button", { name: MOTION_INVITE.allow }));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(bubble()).toBeNull();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(useMascotStore.getState().feelPhone).toBe(true);
    expect(useMascotStore.getState().reactionQueue).toEqual(["thumbsUp"]);
    expect(JSON.parse(localStorage.getItem("mascot_appearance")!)).toEqual({ feelPhone: true });
    expect(localStorage.getItem(MOTION_ASKED_KEY)).not.toBeNull();
  });

  it("takes Not now for an answer", () => {
    askingPhone();
    render(<MotionInvite onAllow={() => void allowMotion()} pending={false} />);
    fireEvent.click(screen.getByRole("button", { name: MOTION_INVITE.decline }));
    expect(ask).not.toHaveBeenCalled();
    expect(useMascotStore.getState().feelPhone).toBe(false);
    expect(bubble()).toBeNull();
  });

  it("keeps a refusal at the browser's prompt as a no", async () => {
    askingPhone("denied");
    render(<MotionInvite onAllow={() => void allowMotion()} pending={false} />);
    fireEvent.click(screen.getByRole("button", { name: MOTION_INVITE.allow }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(useMascotStore.getState().feelPhone).toBe(false);
    expect(useMascotStore.getState().reactionQueue).toEqual([]);
  });
});
