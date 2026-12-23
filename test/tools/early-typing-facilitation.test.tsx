/**
 * Early typing, facilitation and reading: the census half of early-typing-hydration.test.tsx.
 *
 * The facilitation tools' set-up forms, and the reading pages' forms and filters.
 *
 * Each of these forms is in the server HTML, so it shows before the scripts
 * arrive; text typed into it then was wiped by the first render after
 * hydration (the sign-in check settling, the saved workspace loading). Now
 * the form sits in a ReadyFieldset: no field takes typing in the server
 * HTML, and every field does once the page has hydrated, with no hydration
 * error. Cases that type and keep the text are in early-typing-survival.
 */
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import type { ComponentType, ReactNode } from "react";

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
  expectReadyOnlyAfterHydration,
  page,
  resetWorld,
  unmountAll,
} from "./early-typing-harness";
import AudienceWallPage from "@/app/(tools)/audience-wall/page";
import CeremonyTimerPage from "@/app/(tools)/ceremony-timer/page";
import FacilitatorTimersPage from "@/app/(tools)/facilitator-timers/page";
import OodaLoopPage from "@/app/(tools)/ooda-loop/page";
import PlanningPokerPage from "@/app/(tools)/planning-poker/page";
import SixHatsPage from "@/app/(tools)/six-hats/page";
import ScrumGuidePage from "@/app/(tools)/scrum-guide/page";
import ComicsLicensePage from "@/app/(tools)/comics/license/page";
import { GuestbookForm } from "@/app/(tools)/comics/guestbook/guestbook-form";
import { MeetTheCastClient } from "@/app/(tools)/meet-the-cast/meet-the-cast-client";
import { SquadSessionClient } from "@/app/(tools)/squad-session/squad-session-client";
import { CAST } from "@/lib/vip/cast.generated";
import { BOOK_EPISODES } from "@/lib/comics/book-episodes";

/** [tool, its page]. The guestbook's page is async (it reads the notes), so its form stands alone. */
const TOOLS: [string, ComponentType][] = [
  ["audience-wall", AudienceWallPage],
  ["ceremony-timer", CeremonyTimerPage],
  ["facilitator-timers", FacilitatorTimersPage],
  ["ooda-loop", OodaLoopPage],
  ["planning-poker", PlanningPokerPage],
  ["six-hats", SixHatsPage],
  ["scrum-guide", ScrumGuidePage],
  ["comics/license", ComicsLicensePage],
  ["comics/guestbook", GuestbookForm],
  ["meet-the-cast", () => <MeetTheCastClient cast={CAST} />],
  ["squad-session", () => <SquadSessionClient episodes={BOOK_EPISODES} ep={BOOK_EPISODES[0].ep} />],
];

beforeEach(resetWorld);
afterEach(unmountAll);

describe("early typing: facilitation and reading", () => {
  it.each(TOOLS)(
    "%s: its form takes no typing before hydration, and all of it after",
    async (_tool, Tool) => {
      await expectReadyOnlyAfterHydration(page(Tool));
    },
    30_000
  );
});
