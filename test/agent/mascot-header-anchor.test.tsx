import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

/**
 * Dragged to a top corner, Amr hangs from the header's bottom edge, read from
 * --header-h. That token now includes the top safe area (globals.css), so he
 * clears a header made taller by a notch without the mascot knowing about
 * insets (mobile audit 2026-11-08). Larger screens too: the sticky header
 * stacks above him, so measured from the screen's top it hid his head and its
 * buttons took the taps meant for him (2026-12-08).
 */

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/lib/agent/client", () => ({ abortInFlight: vi.fn() }));
vi.mock("@/lib/actions/register-all", () => ({}));
vi.mock("@/components/agent/mascot/mascot-sprite", () => ({
  default: () => <div data-testid="mascot-sprite" />,
}));

import { MascotAssistant } from "@/components/agent/mascot/mascot-assistant";
import { useAgentStore } from "@/lib/agent/store";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { cssPx } from "../layout/css-px";

/** A phone (the max-width query matches) or a desktop (nothing does). */
function stubScreen(phone: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: phone && query.includes("max-width"),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
}

beforeEach(() => {
  useAgentStore.setState({ open: false });
  useMascotStore.setState({ ready: false });
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.style.removeProperty("--amr-band-top");
  document.documentElement.style.removeProperty("--amr-band-bottom");
});

for (const s of [
  { name: "a phone", phone: true },
  { name: "a desktop", phone: false },
]) {
  describe(`Amr in a top corner on ${s.name}`, () => {
    it("is placed below the header by --header-h", () => {
      stubScreen(s.phone);
      render(<MascotAssistant />);
      const button = screen.getByRole("button", { name: "Ask Amr" });
      expect(button.style.top).toBe("");

      // Drag him to the top-left of the screen and let go.
      act(() => {
        fireEvent.pointerDown(button, { button: 0, clientX: 300, clientY: 600 });
      });
      act(() => {
        fireEvent.pointerMove(document, { clientX: 20, clientY: 20 });
      });
      act(() => {
        fireEvent.pointerUp(document, { clientX: 20, clientY: 20 });
      });

      const placed = screen.getByRole("button", { name: "Ask Amr" });
      // With or without the 56px fallback the Amr placement fix adds.
      expect(placed.style.top).toMatch(/var\(--header-h(?:,\s*56px)?\)/);
      expect(placed.style.bottom).toBe("");
      // Where the app's notices have pushed the header, he goes too, as far
      // below it as without one: he stood over it, his head under the notice.
      const top = (vars: Record<string, string>) =>
        cssPx(placed.style.top, { vars: { "--header-h": "56px", ...vars } });
      expect(top({ "--below-header": "233px" }) - top({})).toBe(233 - 56);
      expect(top({})).toBeGreaterThanOrEqual(56);
    });
  });
}
