import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import path from "node:path";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import loadConfig from "tailwindcss/loadConfig";
import {
  COMPACT_BOARD_MEDIA,
  FORCE_COMPACT_ATTR,
  FORCE_COMPACT_STORAGE_KEY,
  isCompactBoardViewport,
} from "@/lib/layout/breakpoints";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { BOARD_SHORT_REM } from "@/app/(tools)/canvas/lib/thumb-dock-layout";

/**
 * The compact board gate: one media query, shared by the Tailwind variant
 * (first paint) and the JS hook (behaviour after hydration), plus a
 * development override that turns both on at any size.
 */

const ROOT = path.resolve(__dirname, "../..");
const realMatchMedia = window.matchMedia;

/** matchMedia where only `matching` matches. */
function mockMedia(matching: string | null) {
  window.matchMedia = ((query: string) => ({
    matches: query === matching,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

afterEach(() => {
  window.matchMedia = realMatchMedia;
  localStorage.clear();
  document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
});

describe("COMPACT_BOARD_MEDIA", () => {
  it("is phones in portrait (any pointer) and short touch screens (landscape phones)", () => {
    expect(COMPACT_BOARD_MEDIA).toBe(
      "(max-width: 639px), (pointer: coarse) and (max-height: 540px)"
    );
  });
});

describe("the compact-board variant", () => {
  let css = "";

  beforeAll(async () => {
    // Tailwind's own loader (jiti), as the Next build uses it: the config
    // imports the query from src/lib/layout/breakpoints by relative path.
    const config = loadConfig(path.join(ROOT, "tailwind.config.ts"));
    const result = await postcss([
      tailwindcss({
        ...config,
        content: [
          {
            raw: '<div class="hidden compact-board:flex compact-board:!hidden board-short:hidden"></div>',
            extension: "html",
          },
        ],
        corePlugins: { ...(config.corePlugins as object), preflight: false },
      }),
    ]).process("@tailwind utilities;", { from: undefined });
    css = result.css;
  }, 60_000);

  it("emits its classes under the shared media query", () => {
    const at = css.indexOf(`@media ${COMPACT_BOARD_MEDIA} {`);
    expect(at).toBeGreaterThanOrEqual(0);
    const block = css.slice(at, css.indexOf("}\n}", at));
    expect(block).toMatch(/\.compact-board\\:flex \{\s*display: flex/);
    expect(block).toMatch(/\.compact-board\\:\\!hidden \{\s*display: none !important/);
  });

  it("also emits them under the development override on <html>", () => {
    expect(css).toMatch(/html\[data-force-compact\] \.compact-board\\:flex \{\s*display: flex/);
  });

  // Mobile-first Canvas PR 14: a short board drops the dock column's and
  // the edit bar's names. In rem, so it follows the text size, as the
  // column's slots do; held upright, 20.625rem is 660 px at 200% text,
  // taller than a phone's board, so only a landscape board counts.
  it("has board-short: for a landscape board BOARD_SHORT_REM tall or less", () => {
    expect(BOARD_SHORT_REM).toBe(20.625);
    expect(css).toContain(
      `@container board (max-height: ${BOARD_SHORT_REM}rem) and (orientation: landscape)`
    );
    expect(css).toMatch(/\.board-short\\:hidden \{\s*display: none/);
  });
});

describe("isCompactBoardViewport", () => {
  it("follows the media query", () => {
    mockMedia(COMPACT_BOARD_MEDIA);
    expect(isCompactBoardViewport()).toBe(true);
    mockMedia(null);
    expect(isCompactBoardViewport()).toBe(false);
  });

  it("is on whenever the override marks <html>", () => {
    mockMedia(null);
    document.documentElement.setAttribute(FORCE_COMPACT_ATTR, "");
    expect(isCompactBoardViewport()).toBe(true);
  });
});

describe("useCompactBoard", () => {
  it("follows the media query", () => {
    mockMedia(COMPACT_BOARD_MEDIA);
    expect(renderHook(() => useCompactBoard()).result.current).toBe(true);
    mockMedia(null);
    expect(renderHook(() => useCompactBoard()).result.current).toBe(false);
  });

  it("turns on with the localStorage flag, marks <html>, and unmarks it when the last board goes", () => {
    mockMedia(null);
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    const first = renderHook(() => useCompactBoard());
    const second = renderHook(() => useCompactBoard());
    expect(first.result.current).toBe(true);
    expect(document.documentElement.hasAttribute(FORCE_COMPACT_ATTR)).toBe(true);
    first.unmount();
    expect(document.documentElement.hasAttribute(FORCE_COMPACT_ATTR)).toBe(true);
    second.unmount();
    expect(document.documentElement.hasAttribute(FORCE_COMPACT_ATTR)).toBe(false);
  });

  it("ignores the flag in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      mockMedia(null);
      localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
      expect(renderHook(() => useCompactBoard()).result.current).toBe(false);
      expect(document.documentElement.hasAttribute(FORCE_COMPACT_ATTR)).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
