/**
 * Early typing, played through: a cold start for a handful of tools, typing
 * into the form as soon as it takes typing, then the renders production runs
 * next (the app shell's rehydrates, the sign-in check settling). The text
 * stays, in the same field.
 *
 * Standup's entry form (shared with Async Standup), the Prioritizer's add
 * form, one tool from each other area of early-typing-*.test.tsx and the
 * home page's tool search are disabled in the server HTML. OKRs, Retro and
 * Story Mapper wait for the saved workspace and open their forms on a click,
 * so their server HTML has no field to type into at all; they are here as
 * the guard for that.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ComponentType, type ReactNode } from "react";

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(() => {}, {
    success: () => {},
    error: () => {},
    info: () => {},
    warning: () => {},
    message: () => {},
    dismiss: () => {},
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("next/dynamic", () => ({
  default: () =>
    function DynamicStub() {
      return null;
    },
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/x",
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, back: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/auth/auth-provider", async (importOriginal) => {
  const { useAuthDouble } = await import("./early-typing-auth");
  return {
    ...(await importOriginal<typeof import("@/lib/auth/auth-provider")>()),
    useAuth: useAuthDouble,
    useAuthOptional: useAuthDouble,
  };
});
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import {
  afterHydration,
  entryFields,
  hydrate,
  nameOf,
  page,
  rehydrateWorkspace,
  resetWorld,
  serverPaint,
  typeInto,
  unmountAll,
} from "./early-typing-harness";
import StandupPage from "@/app/(tools)/standup/page";
import PrioritizerPage from "@/app/(tools)/prioritizer/page";
import HallucinationLogPage from "@/app/(tools)/hallucination-log/page";
import IncidentCommanderPage from "@/app/(tools)/incident-commander/page";
import KudosPage from "@/app/(tools)/kudos/page";
import PlanningPokerPage from "@/app/(tools)/planning-poker/page";
import OkrsPage from "@/app/(tools)/okrs/page";
import RetroPage from "@/app/(tools)/retro/page";
import StoryMapperPage from "@/app/(tools)/story-mapper/page";
import { HomeSearch } from "@/components/home/home-search";

/** The first field that takes text, or the one whose name has `label` in it. */
function textField(c: HTMLElement, label?: string) {
  return entryFields(c).find(
    (f): f is HTMLInputElement | HTMLTextAreaElement =>
      (f instanceof HTMLTextAreaElement ||
        (f instanceof HTMLInputElement && /^(text|search|email|)$/.test(f.type))) &&
      (label === undefined || nameOf(f).includes(label))
  );
}

/** [tool, its page, the field typed into (default: the first that takes text)]. */
const IN_SERVER_HTML: [string, ComponentType, string | undefined][] = [
  ["Standup", StandupPage, "Today"],
  ["Prioritizer", PrioritizerPage, undefined],
  ["Hallucination Log", HallucinationLogPage, undefined],
  ["Incident Commander", IncidentCommanderPage, undefined],
  ["Kudos", KudosPage, undefined],
  ["Planning Poker", PlanningPokerPage, "Session name"],
  ["the home page's tool search", HomeSearch, "Search tools"],
];

/** [tool, its page, the button that opens its form]. */
const AFTER_LOAD: [string, ComponentType, string][] = [
  ["OKRs", OkrsPage, "New objective"],
  ["Retro", RetroPage, "Quick Start: Start / Stop / Continue"],
  ["Story Mapper", StoryMapperPage, "Add step"],
];

const button = (c: HTMLElement, text: string) =>
  Array.from(c.querySelectorAll("button")).find((b) => b.textContent?.trim() === text);

beforeEach(resetWorld);
afterEach(unmountAll);

describe("early typing, played through", () => {
  it("Incident Commander: a minute that ends between the server HTML and hydration changes nothing", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-23T10:14:59.900Z"));
    try {
      const ui = page(IncidentCommanderPage);
      const container = serverPaint(ui);
      clock.mockReturnValue(Date.parse("2026-12-23T10:15:00.100Z"));
      expect(await hydrate(container, ui)).toEqual([]);
      const started = container.querySelector('input[type="datetime-local"]')!;
      expect(started.getAttribute("max")).toMatch(/:15$/);
    } finally {
      clock.mockRestore();
    }
  });

  it.each(IN_SERVER_HTML)(
    "%s: the form is disabled until hydration, and text typed once it isn't stays",
    async (_tool, Tool, label) => {
      const ui = page(Tool);
      const container = serverPaint(ui);
      const early = textField(container, label)!;
      expect(early).toBeDefined();
      for (const f of entryFields(container)) expect(f).toBeDisabled();

      expect(await hydrate(container, ui)).toEqual([]);
      const field = textField(container, label)!;
      expect(field).toBe(early);
      expect(field).toBeEnabled();

      typeInto(field, "Typed first");
      await afterHydration();
      expect(textField(container, label)).toBe(field);
      expect(field.value).toBe("Typed first");
    },
    30_000
  );

  it.each(AFTER_LOAD)(
    "%s: the server HTML has no field to type into, and text typed once the form opens stays",
    async (_tool, Tool, opener) => {
      const ui = page(Tool);
      const container = serverPaint(ui);
      expect(entryFields(container).map(nameOf)).toEqual([]);

      expect(await hydrate(container, ui)).toEqual([]);
      // The page waits for the saved workspace before it offers anything.
      if (!button(container, opener)) await rehydrateWorkspace();
      await act(async () => button(container, opener)!.click());
      const field = textField(container)!;
      expect(field).toBeDefined();
      expect(field).toBeEnabled();

      typeInto(field, "Typed first");
      await afterHydration();
      expect(textField(container)).toBe(field);
      expect(field.value).toBe("Typed first");
    },
    30_000
  );
});
