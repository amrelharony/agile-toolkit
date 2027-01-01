/**
 * On a page that scrolls: the storage warning stays at the top of the screen,
 * with the header under it, and what hangs from the header goes where the
 * app's notices have pushed it (layout/shell-notices).
 *
 * Before, both the warning and the header stuck at the screen's top, the
 * header drawn over the warning, so halfway down a page nothing said that
 * nothing was being saved. And the Activity panel, the messages at the top,
 * the moment chip and Amr in a top corner went by the header's height alone,
 * so with a notice up they stood over the header or the notice.
 *
 * jsdom has no layout, so `screenAt` below lays the page's column out from the
 * components' own classes. The real boxes were measured in Chrome at 375x667,
 * 768x1024 and 1366x768, from the top of a page to well down it.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/scrum-guide",
  useRouter: () => ({ push: () => {} }),
}));
vi.mock("@/lib/auth/auth-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/auth-provider")>()),
  useAuth: () => ({ status: "anonymous", error: null }),
}));
vi.mock("@/components/gamification/xp-bar", () => ({ XpBar: () => null }));
vi.mock("@/components/shared/sonification-toggle", () => ({ SonificationToggle: () => null }));
vi.mock("@/components/ai/llm-status-chip", () => ({ LlmStatusChip: () => null }));
vi.mock("@/lib/weather/widget", () => ({ WeatherWidget: () => null }));
vi.mock("@/components/auth/user-menu", () => ({ UserMenu: () => null }));
vi.mock("@/components/auth/visitor-data-merge-dialog", () => ({
  VisitorDataMergeDialog: () => null,
}));
vi.mock("@/lib/kudos/beacon/header-beacon", () => ({ KudosHeaderBeacon: () => null }));

import { NewerCopyBanner } from "@/components/data/newer-copy-banner";
import { StorageHealthBanner } from "@/components/data/storage-health-banner";
import { COMICS_OFFSET, SHEET_OFFSET } from "@/components/layout/app-toaster";
import { Header } from "@/components/layout/header";
import { ShellNotices } from "@/components/layout/shell-notices";
import { momentChipPosition } from "@/components/notify/moment-chip";
import { OWNER_SEEN_KEY } from "@/lib/auth/use-is-owner";
import {
  BELOW_HEADER,
  BELOW_HEADER_VAR,
  HEADER_TOP_VAR,
  SHELL_NOTICE_EVENT,
  SHELL_NOTICE_VAR,
  SHELL_STUCK_VAR,
} from "@/lib/layout/shell-notices";
import { useNewerCopy } from "@/lib/stores/newer-copy";
import { useStorageHealth } from "@/lib/stores/storage-health";
import { cssPx } from "./css-px";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const HEADER_H = 56;

/** The four values on <html>, as the CSS would read them. */
function onPage(): Record<string, string> {
  const { style } = document.documentElement;
  const vars: Record<string, string> = { "--header-h": `${HEADER_H}px` };
  for (const name of [SHELL_NOTICE_VAR, SHELL_STUCK_VAR, HEADER_TOP_VAR, BELOW_HEADER_VAR]) {
    const value = style.getPropertyValue(name);
    if (value) vars[name] = value;
  }
  return vars;
}
const at = (css: unknown) => cssPx(String(css), { vars: onPage() });
/** The toaster's own type lets an offset be one number for every side. */
const topOf = (offset: unknown) => (offset as { top: string }).top;

/** How tall each notice stands in Chrome at each width. */
const SCREENS = [
  { name: "375x667", w: 375, h: 667, storage: 177, newer: 157, sync: 50 },
  { name: "768x1024", w: 768, h: 1024, storage: 101, newer: 81, sync: 28 },
  { name: "1366x768", w: 1366, h: 768, storage: 61, newer: 61, sync: 28 },
];
type Screen = (typeof SCREENS)[number];
/** The room over the notice under the header (mt-2). */
const SYNC_GAP = 8;

const storageBox = () => screen.queryByRole("alert")?.parentElement ?? null;
const headerBox = () => document.querySelector("[data-chrome='header']")!;

/** Where a sticky box sticks: its own top-… class, worked out as it stands. */
function sticksAt(el: Element): number | null {
  if (!el.classList.contains("sticky")) return null;
  const top = Array.from(el.classList).find((c) => c.startsWith("top-"))!;
  return top === "top-0" ? 0 : at(/^top-\[(.*)\]$/.exec(top)![1]);
}

/** Lay the column out for this screen: each box under the one before, as far up as it's scrolled. */
function layOut(s: Screen) {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    let y = -window.scrollY;
    const column = document.querySelectorAll("[data-shell-notices] > *, [data-chrome='header']");
    for (const el of Array.from(column)) {
      const kind = el.getAttribute("data-chrome");
      const height =
        kind === "header"
          ? HEADER_H
          : kind === "newer-copy"
            ? s.newer
            : kind === "sync-notice"
              ? s.sync
              : s.storage;
      if (kind === "sync-notice") y += SYNC_GAP;
      if (el === this) {
        const top = Math.max(y, sticksAt(el) ?? -Infinity);
        return { top, bottom: top + height, height, left: 0, right: s.w, width: s.w } as DOMRect;
      }
      y += height;
    }
    return { top: 0, bottom: 0, height: 0, left: 0, right: 0, width: 0 } as DOMRect;
  });
}

function scrollTo(y: number) {
  Object.defineProperty(window, "scrollY", { configurable: true, value: y });
  act(() => void window.dispatchEvent(new Event("scroll")));
}

/** The ResizeObservers the notices made, told by the test. */
let resized: Array<() => void> = [];
const relayOut = () => act(() => resized.forEach((tell) => tell()));

interface Up {
  storage?: boolean;
  newer?: boolean;
  sync?: boolean;
}
function show(up: Up) {
  act(() => {
    useStorageHealth.setState({ writeFailed: !!up.storage, dismissed: false });
    useNewerCopy.setState({
      found: up.newer
        ? { key: "agile-toolkit:workspace", version: 99, keptAside: true, earlier: false }
        : null,
      dismissed: false,
    });
  });
}
async function renderShell(up: Up, s: Screen) {
  layOut(s);
  window.innerWidth = s.w;
  window.innerHeight = s.h;
  if (up.sync) localStorage.setItem(OWNER_SEEN_KEY, "1");
  show(up);
  const shell = render(
    <>
      <ShellNotices>
        <StorageHealthBanner />
        <NewerCopyBanner />
      </ShellNotices>
      <Header onOpenSearch={() => {}} />
    </>
  );
  // A notice that comes after the first paint is told of in a microtask.
  await act(async () => {});
  return shell;
}

/** What each of the things that hang from the header has above it, px from the screen's top. */
const hangs = () => ({
  "the messages at the top": at(topOf(COMICS_OFFSET)),
  "a phone's moment chip": at(momentChipPosition("topRight", true).top),
  "the moment chip": at(momentChipPosition("topRight", false).top),
  "Amr and the Activity panel": at(BELOW_HEADER),
});

let sheet: HTMLStyleElement;
beforeEach(() => {
  // What the class does in the browser, for getComputedStyle.
  sheet = document.createElement("style");
  sheet.textContent = ".sticky { position: sticky; }";
  document.head.append(sheet);
  resized = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(changed: () => void) {
        resized.push(changed);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  sessionStorage.clear();
  scrollTo(0);
});

afterEach(() => {
  sheet.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.removeItem(OWNER_SEEN_KEY);
  useNewerCopy.setState({ found: null, dismissed: false });
  useStorageHealth.setState({ writeFailed: false, dismissed: false });
  window.innerWidth = 1024;
  window.innerHeight = 768;
});

const SETS: Array<[string, Up]> = [
  ["the storage warning", { storage: true }],
  ["the newer copy", { newer: true }],
  ["signed out", { sync: true }],
  ["the storage warning and the newer copy", { storage: true, newer: true }],
  ["all three", { storage: true, newer: true, sync: true }],
];
const SCROLLS = [0, 30, 120, 400, 3000];

describe.each(SCREENS)("a page at $name", (s) => {
  it.each(SETS.filter(([, up]) => up.storage))(
    "with %s: the storage warning is whole on the screen wherever the page is, the header right under it or lower",
    async (_, up) => {
      await renderShell(up, s);
      for (const y of SCROLLS) {
        scrollTo(y);
        const warning = storageBox()!.getBoundingClientRect();
        const header = headerBox().getBoundingClientRect();
        expect(warning.top, `scrolled ${y}`).toBe(0);
        // The header is drawn over whatever it stands on.
        expect(header.top, `scrolled ${y}`).toBeGreaterThanOrEqual(warning.bottom);
        if (y >= 400) expect(header.top).toBe(warning.bottom);
      }
    }
  );

  it.each(SETS)(
    "with %s: nothing that hangs from the header stands over it or a notice",
    async (_, up) => {
      await renderShell(up, s);
      for (const y of SCROLLS) {
        scrollTo(y);
        const boxes = document.querySelectorAll("[data-shell-notices] > *, [data-chrome='header']");
        const end = Math.max(...Array.from(boxes, (el) => el.getBoundingClientRect().bottom));
        for (const [what, top] of Object.entries(hangs())) {
          expect(top, `${what}, scrolled ${y}`).toBeGreaterThanOrEqual(end);
          // And no lower than it needs: the chip's 24 px is the most any keeps.
          expect(top, `${what}, scrolled ${y}`).toBeLessThanOrEqual(end + 24);
        }
      }
    }
  );

  it("with none: everything is where it was", async () => {
    await renderShell({}, s);
    for (const y of SCROLLS) {
      scrollTo(y);
      expect(onPage()).toEqual({ "--header-h": "56px" });
      expect(headerBox().getBoundingClientRect().top).toBe(0);
      expect(hangs()).toEqual({
        "the messages at the top": 64,
        "a phone's moment chip": 64,
        "the moment chip": 80,
        "Amr and the Activity panel": 56,
      });
      expect(at(topOf(SHEET_OFFSET))).toBe(8);
    }
  });
});

describe("where the header is, on <html>", () => {
  const phone = SCREENS[0];

  it("goes with the notices: closed halfway down a page, nothing is left behind", async () => {
    await renderShell({ storage: true, newer: true }, phone);
    scrollTo(400);
    expect(onPage()).toMatchObject({
      [SHELL_NOTICE_VAR]: "334px",
      [SHELL_STUCK_VAR]: "177px",
      [HEADER_TOP_VAR]: "177px",
      [BELOW_HEADER_VAR]: "233px",
    });
    show({ newer: true });
    await act(async () => {});
    expect(onPage()).toEqual({
      "--header-h": "56px",
      [SHELL_NOTICE_VAR]: "157px",
      [HEADER_TOP_VAR]: "0px",
      [BELOW_HEADER_VAR]: "56px",
    });
    show({});
    await act(async () => {});
    expect(onPage()).toEqual({ "--header-h": "56px" });
    // And a page scrolled without one writes nothing.
    scrollTo(20);
    expect(onPage()).toEqual({ "--header-h": "56px" });
  });

  it("follows the page as it scrolls without telling Amr's open panel, which goes by the height", async () => {
    await renderShell({ newer: true }, phone);
    const told = vi.fn();
    document.addEventListener(SHELL_NOTICE_EVENT, told);
    try {
      scrollTo(100);
      expect(at(BELOW_HEADER)).toBe(113);
      scrollTo(400);
      expect(at(BELOW_HEADER)).toBe(56);
      expect(told).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener(SHELL_NOTICE_EVENT, told);
    }
  });

  it("is where a message over Amr's chat starts, so it never covers the warning", async () => {
    await renderShell({ storage: true }, phone);
    scrollTo(400);
    expect(at(topOf(SHEET_OFFSET))).toBe(177 + 8);
  });

  it("doesn't push the header on a page where nothing sticks (a board's)", async () => {
    sheet.textContent = ".sticky { position: relative; }";
    await renderShell({ storage: true }, phone);
    expect(onPage()[SHELL_NOTICE_VAR]).toBe("177px");
    expect(onPage()[SHELL_STUCK_VAR]).toBeUndefined();
  });

  it("is where the notices end while the header is hidden", async () => {
    await renderShell({ storage: true }, phone);
    // Presenting: display none (globals.css), so it has no box.
    headerBox().getBoundingClientRect = () => ({ top: 0, bottom: 0, height: 0 }) as DOMRect;
    relayOut();
    expect(onPage()).toMatchObject({ [HEADER_TOP_VAR]: "177px", [BELOW_HEADER_VAR]: "177px" });
  });

  it("leaves room for Amr on a small screen: the notice under the header gives way first, the header last", async () => {
    const place = async (h: number, storage: number, newer: number, sync: number) => {
      const { unmount } = await renderShell(
        { storage: true, newer: true, sync: true },
        { ...phone, h, storage, newer, sync }
      );
      const below = at(BELOW_HEADER);
      unmount();
      return below;
    };
    // An iPhone SE of 2016, and a phone on its side: under the header, over the notice there.
    expect(await place(568, 187, 177, 62)).toBe(187 + 177 + 56);
    expect(await place(375, 101, 101, 58)).toBe(101 + 101 + 56);
    // Text at 200%: the notices alone are taller than the screen, and Amr is still on it.
    expect(await place(667, 220, 665, 282)).toBe(667 - 96);
  });
});

describe("the storage warning's box", () => {
  it("lets no page show through, and keeps to a third of the screen", async () => {
    await renderShell({ storage: true }, SCREENS[0]);
    const box = storageBox()!;
    // The row's own tint is see-through: the page passes behind it now.
    expect(box).toHaveClass("sticky", "top-0", "bg-bg", "max-h-[33vh]", "overflow-y-auto");
    // Room for it whole at the usual text size, down to the smallest phones.
    for (const [h, tall] of [
      [667, 177],
      [568, 187],
      [375, 101],
    ])
      expect((h * 33) / 100, `${h} px`).toBeGreaterThanOrEqual(tall);
  });

  it("has no limit, and nothing scrolling in it, on a board page: the box around it has both", () => {
    const css = read("src/app/globals.css");
    const rule = /\nhtml:has\(\[data-board-page\]\) \[data-shell-notices\] > \* \{([^}]*)\}/.exec(
      css
    )!;
    expect(rule[1]).toMatch(/max-height: none;\s*overflow: visible;/);
  });
});

describe("the header under it", () => {
  it("moves at once, only its colours slowly: easing its place, it stood over the warning coming up", async () => {
    await renderShell({ storage: true }, SCREENS[0]);
    expect(headerBox()).toHaveClass("sticky", "transition-colors");
    expect(headerBox()).not.toHaveClass("transition-all");
  });
});

describe("what goes by the header on a page", () => {
  const vars = { [SHELL_STUCK_VAR]: "61px", "--header-h": "56px" };
  const css = read("src/app/globals.css");

  it("a part jumped to stops under the header too, and as before without a warning", () => {
    expect(css).toMatch(/\nhtml \{\s*scroll-padding-top: calc\(var\(--header-h\) \+ var\(--shell-stuck-h, 0px\)\);\s*\}/);
    // On phones with Amr's band, which has its own.
    expect(css).toMatch(
      /scroll-padding-top: calc\(var\(--header-h\) \+ var\(--shell-stuck-h, 0px\) \+ var\(--amr-band-top, 0px\)\);/
    );
  });

  it.each([
    ["the Scrum Guide's contents", "src/app/(tools)/scrum-guide/guide-reader.tsx", "", 80],
    ["the Sprint Goal's preview", "src/app/(tools)/sprint-goal/sprint-goal-client.tsx", "lg:", 24],
  ])("%s stay as far below it", (_, file, from, before) => {
    const top = new RegExp(`${from}sticky ${from}top-\\[(calc\\([^\\]]*)\\]`).exec(read(file))![1];
    const spaced = top.replace(/\+/g, " + ");
    expect(cssPx(spaced)).toBe(before);
    expect(cssPx(spaced, { vars })).toBe(before + 61);
  });

  it("the Guide's contents end on the screen", () => {
    const reader = read("src/app/(tools)/scrum-guide/guide-reader.tsx");
    const max = /sticky top-\S+ hidden max-h-\[(calc\([^\]]*)\]/.exec(reader)![1];
    const spaced = max.replace(/-(?=6rem|var)/g, " - ");
    expect(cssPx(spaced, { vh: 768 })).toBe(768 - 96);
    expect(cssPx(spaced, { vh: 768, vars }) + 80 + 61).toBeLessThanOrEqual(768);
  });
});
