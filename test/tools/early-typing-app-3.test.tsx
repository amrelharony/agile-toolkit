/**
 * Early typing, the whole app (part 3 of 3): every page under src/app/(tools)
 * and src/app/(meta), rendered to its server HTML as Next renders it (async
 * pages awaited, dynamic imports loaded, the VIP pages unlocked), has no
 * field that takes typing before hydration. Text typed into one then is
 * lost to the first render after hydration, so a form in the server HTML
 * sits in a ReadyFieldset (or a SectionCard with gateUntilHydrated). The
 * few fields allowed, each with its reason, are ALLOWED in
 * early-typing-harness.tsx. A new page joins the census by itself.
 */
import { describe, expect, it, vi } from "vitest";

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
vi.mock("next/dynamic", async () => (await import("./early-typing-dynamic")).nextDynamic);
// The server pages' own reads: the VIP pages unlocked, the comics with none released.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/vip/access", () => ({ hasVipAccess: async () => true }));
vi.mock("@/lib/comics/store", async (importOriginal) => {
  const { NO_EXTRAS } = await import("@/lib/comics/extras");
  const { NO_TOTALS } = await import("@/lib/comics/stats");
  return {
    ...(await importOriginal<typeof import("@/lib/comics/store")>()),
    getReleasedStory: async () => null,
    getStoryExtras: async () => NO_EXTRAS,
    getStoryTotals: async () => NO_TOTALS,
    listStoryTotals: async () => new Map(),
    listReleasedWeekly: async () => [],
    listReleasedEps: async () => [],
    listStudyCards: async () => [],
    listEarlyWeekly: async () => [],
    getEarlyStory: async () => ({ status: "none" }),
  };
});
vi.mock("@/lib/comics/guestbook-store", () => ({ listApprovedNotes: async () => [] }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { appPagesPart, typingFieldsInServerHtml } from "./early-typing-harness";

describe("early typing: every page's server HTML, part 3 of 3", () => {
  it.each(appPagesPart(3, 3))(
    "%s: no field in the server HTML takes typing",
    async (route) => {
      expect(await typingFieldsInServerHtml(route), "fields that take typing").toEqual([]);
    },
    30_000
  );
});
