import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * Where a sent kudos flies when its person isn't on the page: the header's
 * beacon, or the top right corner when the header has no room for the beacon
 * (a phone at 200% text hides it) and it has no place of its own.
 */

const flown = vi.hoisted(() => [] as { x: number; y: number }[]);
vi.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
  motion: {
    div: ({ animate }: { animate: { x: number[]; y: number[] } }) => {
      flown.push({ x: animate.x.at(-1)!, y: animate.y.at(-1)! });
      return null;
    },
  },
}));

import { FlyingCardPortal } from "@/lib/kudos/beacon/flying-card";
import { __resetSignalBus, emitSignal } from "@/lib/signals/signal-bus";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/** The header's beacon, as wide as the header leaves it. */
function beacon(rect: DOMRect) {
  const el = document.createElement("button");
  el.id = "kudos-header-beacon";
  el.getBoundingClientRect = () => rect;
  document.body.append(el);
  return el;
}

async function send() {
  render(<FlyingCardPortal />);
  await act(async () => {
    emitSignal({
      kind: "kudos.sent",
      at: new Date().toISOString(),
      toolId: "kudos",
      payload: { id: "k1" },
    });
    await new Promise((resolve) => setTimeout(resolve, 32));
  });
}

beforeEach(() => {
  flown.length = 0;
  __resetSignalBus();
  useWorkspaceStore.setState({
    kudos: [
      {
        id: "k1",
        theme: "thank-you",
        toName: "Alice",
        fromName: "Bob",
        message: "Great demo",
        sentAt: new Date().toISOString(),
      },
    ],
  });
});

afterEach(() => {
  cleanup();
  document.getElementById("kudos-header-beacon")?.remove();
  useWorkspaceStore.setState({ kudos: [] });
});

describe("a kudos card's flight", () => {
  it("ends on the header's beacon", async () => {
    beacon(new DOMRect(200, 6, 44, 44));
    await send();
    expect(flown[0]).toEqual({ x: 222, y: 28 });
  });

  it("ends in the top right corner, not the top left, while the beacon is hidden", async () => {
    beacon(new DOMRect(0, 0, 0, 0));
    await send();
    expect(flown[0]).toEqual({ x: window.innerWidth - 40, y: 32 });
  });
});
