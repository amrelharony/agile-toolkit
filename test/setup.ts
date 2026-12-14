import "@testing-library/jest-dom/vitest";
import { afterAll, beforeEach, vi } from "vitest";
import { forgetPen } from "@/app/(tools)/canvas/lib/palm-rejection";

/**
 * Global test setup.
 *
 * jsdom doesn't implement window.matchMedia; several components and
 * hooks (next-themes, tsparticles, useMediaQuery) call it during import.
 * Stub it with a sensible default so module loads don't blow up.
 */
if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
}

/**
 * The moment the new weekly editions replaced the old stories stays unset in
 * tests, whatever lib/comics/weekly-reset says once it is set: many tests seed
 * reading marks dated around November 2026 on the real clock, and would see
 * them retired. A test that needs the moment mocks the module itself.
 */
vi.mock("@/lib/comics/weekly-reset", () => ({ WEEKLY_RESET_AT: null }));

/**
 * Loading workspace-store in a browser-like environment starts a
 * fire-and-forget import of the sync registry. A quick test file can finish
 * before that import does, and Vitest then fails the whole run with an
 * EnvironmentTeardownError ("Cannot load ... after the environment was torn
 * down") although every test passed. Let in-flight imports finish first.
 */
afterAll(async () => {
  await vi.dynamicImportSettled();
});

/**
 * The board's palm rejection remembers a pen for as long as the page lives
 * (lib/palm-rejection): each test starts as a fresh page, no pen seen.
 */
beforeEach(() => {
  forgetPen();
});
