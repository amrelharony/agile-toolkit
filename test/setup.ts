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
 * jsdom's ranges have no boxes (getClientRects, getBoundingClientRect).
 * Tiptap's focus scrolls the caret into view a frame later, and with the
 * caret in text ProseMirror measures it with a range: an editor still open
 * when that frame comes throws there, as an unhandled error that fails the
 * whole run though every test passed (CI on PR #282, sticky-chaining). A
 * browser's ranges have boxes; these are empty ones, for every file.
 */
if (typeof Range !== "undefined") {
  const rangeProto = Range.prototype as unknown as Record<string, unknown>;
  const none = { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 };
  if (typeof rangeProto.getClientRects !== "function") rangeProto.getClientRects = () => [];
  if (typeof rangeProto.getBoundingClientRect !== "function") {
    rangeProto.getBoundingClientRect = () => ({ ...none, toJSON: () => none });
  }
}

/**
 * The moment the new weekly editions replaced the old stories stays unset in
 * tests, whatever lib/comics/weekly-reset says once it is set: many tests seed
 * reading marks dated around November 2026 on the real clock, and would see
 * them retired. A test that needs the moment mocks the module itself.
 */
vi.mock("@/lib/comics/weekly-reset", () => ({ WEEKLY_RESET_AT: null }));

/**
 * Once a save of the workspace has taken 4 ms, the next waits for a pause
 * (lib/stores/paced-storage). On a busy machine any save takes that long, so
 * a test that changes the workspace and looks at the saved copy, or loads the
 * page again from it, failed now and then for the wait alone. Here a save
 * takes no time by the pacing's clock. The pacing's own tests pass theirs.
 */
vi.mock("@/lib/stores/paced-storage", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/stores/paced-storage")>();
  const pacedJSONStorage: typeof real.pacedJSONStorage = (getStorage, now = () => 0) =>
    real.pacedJSONStorage(getStorage, now);
  return { ...real, pacedJSONStorage };
});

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
