/**
 * The header between md and xl (768–1279 px: landscape phones, tablets, small
 * laptops). With the 64 px rail, a rigid 280 px search pill, the full XP bar
 * and the owner extras made the bar wider than the screen, so the page
 * scrolled sideways and help, theme, the account menu and Amr ended up past
 * the right edge (mobile audit 2026-11-08). jsdom has no layout, so these
 * pin the classes that keep it fitting; the real widths are checked on phone
 * emulation (scrollWidth <= clientWidth at 812x375 and 768x1024).
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import config from "../../tailwind.config";

const h = vi.hoisted(() => ({ owner: false }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/retro",
  useRouter: () => ({ push: () => {} }),
}));
vi.mock("@/lib/auth/use-is-owner", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/use-is-owner")>()),
  useIsOwner: () => h.owner,
}));
vi.mock("@/lib/auth/auth-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/auth-provider")>()),
  useAuth: () => ({ status: "anonymous", error: null }),
}));
vi.mock("@/components/gamification/xp-bar", () => ({
  XpBar: ({ onOpen }: { onOpen?: () => void }) => (
    <button type="button" onClick={onOpen}>
      Full XP bar
    </button>
  ),
}));
vi.mock("@/components/shared/sonification-toggle", () => ({
  SonificationToggle: () => <button type="button">Sound toggle</button>,
}));
vi.mock("@/components/ai/llm-status-chip", () => ({
  LlmStatusChip: () => <button type="button">AI chip</button>,
}));
vi.mock("@/lib/weather/widget", () => ({
  WeatherWidget: () => <div role="status">Cairo weather</div>,
}));
vi.mock("@/components/auth/user-menu", () => ({
  UserMenu: () => <button type="button" aria-label="Visitor menu" />,
}));
vi.mock("@/components/auth/visitor-data-merge-dialog", () => ({
  VisitorDataMergeDialog: () => null,
}));
vi.mock("@/lib/kudos/beacon/header-beacon", () => ({
  KudosHeaderBeacon: () => <button type="button" aria-label="Kudos beacon" />,
}));

import { Header } from "@/components/layout/header";
import { computeLevel } from "@/lib/gamification/xp-curve";
import { useVDnaStore } from "@/lib/stores/vdna-store";
import { useActivityUiStore } from "@/lib/stores/activity-ui-store";
import { activeAchievements } from "@/lib/gamification/achievements";

const classesOf = (el: Element | null) => (el?.getAttribute("class") ?? "").split(/\s+/);

/** Every element from `el` up to (not including) the header. */
function chainToHeader(el: Element): Element[] {
  const chain: Element[] = [];
  for (let n: Element | null = el; n && n.tagName !== "HEADER"; n = n.parentElement) {
    chain.push(n);
  }
  return chain;
}

/** Tailwind's width breakpoints, mobile-first ("" = no prefix). */
const BREAKPOINTS = ["", "xs", "sm", "md", "lg", "xl", "2xl"] as const;
const DISPLAY_UTILITIES = new Set([
  "hidden",
  "flex",
  "inline-flex",
  "block",
  "inline-block",
  "inline",
  "grid",
  "inline-grid",
  "list-item",
  "contents",
]);

/**
 * Whether `el`'s own classes leave it displayed at breakpoint `bp`: the last
 * display utility at or below `bp` wins (mobile-first). Other variants
 * (hover:, pointer-coarse:, [&>svg]:…) don't change display here.
 */
function displayedAt(el: Element, bp: (typeof BREAKPOINTS)[number]): boolean {
  let shown = true;
  for (const prefix of BREAKPOINTS.slice(0, BREAKPOINTS.indexOf(bp) + 1)) {
    for (const c of classesOf(el)) {
      const cut = c.lastIndexOf(":");
      const variant = cut === -1 ? "" : c.slice(0, cut);
      const utility = c.slice(cut + 1);
      if (variant === prefix && DISPLAY_UTILITIES.has(utility)) shown = utility !== "hidden";
    }
  }
  return shown;
}

/**
 * The bar's controls that take width at `bp`, outside the breadcrumb (which
 * is flex-1 min-w-0 and gives its width away), as short names.
 */
function rigidControlsAt(container: HTMLElement, bp: "" | "md" | "lg"): string[] {
  const header = container.querySelector("header");
  if (!header) throw new Error("no header");
  return Array.from(header.querySelectorAll("button, a, [role='status']"))
    .filter((el) => !el.closest("nav[aria-label='breadcrumb']"))
    .filter((el) => chainToHeader(el).every((n) => displayedAt(n, bp)))
    .map((el) => (el.getAttribute("aria-label") ?? el.textContent ?? "").trim())
    .map((name) =>
      name.replace(/^Level \d+,.*$/, "Level chip").replace(/^Switch to .* theme.*$/, "Theme")
    );
}

beforeAll(() => {
  // Radix's popper measures its anchor with ResizeObserver (absent in jsdom).
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  h.owner = false;
  useVDnaStore.setState({
    xp: 250,
    prestige: 0,
    unlocked: activeAchievements.slice(0, 2).map((a) => a.id),
  });
  useActivityUiStore.setState({ activityOpen: false });
});

afterEach(() => {
  cleanup();
});

describe("the header's right cluster", () => {
  it("can give way (min-w-0, right-aligned) instead of being shrink-0", () => {
    const { container } = render(<Header onOpenSearch={() => {}} />);
    const cluster = container.querySelector("[data-header-actions]");
    expect(cluster).not.toBeNull();
    expect(classesOf(cluster)).toEqual(expect.arrayContaining(["min-w-0", "justify-end"]));
    expect(classesOf(cluster)).not.toContain("shrink-0");
  });

  it("keeps help, theme, kudos and the account menu on screen at every phone width", () => {
    render(<Header onOpenSearch={() => {}} />);
    for (const name of [
      "Ask Amr: find a tool or get help",
      /^Switch to /,
      "Kudos beacon",
      "Visitor menu",
    ]) {
      const control = screen.getByRole("button", { name });
      for (const el of chainToHeader(control)) {
        expect(classesOf(el), `${String(name)} sits in a hidden element`).not.toContain("hidden");
      }
    }
  });
});

describe("the XP bar between md and xl", () => {
  it("shows the full bar on sm and from xl, a compact level chip in between", () => {
    render(<Header onOpenSearch={() => {}} />);

    const full = screen.getByRole("button", { name: "Full XP bar" }).parentElement;
    expect(classesOf(full)).toEqual(expect.arrayContaining(["md:hidden", "xl:flex"]));

    const info = computeLevel(250, 0);
    const pct = Math.round(info.progress01 * 100);
    const chip = screen.getByRole("button", {
      name: `Level ${info.level}, ${pct}% to next level. 2 achievements. Open Activity.`,
    });
    expect(chip).toHaveTextContent(`L${info.level}`);
    expect(classesOf(chip.parentElement)).toEqual(
      expect.arrayContaining(["hidden", "md:flex", "xl:hidden"])
    );
    // Both live in one slot that, like before, starts at sm.
    expect(chip.parentElement?.parentElement).toBe(full?.parentElement);
    expect(classesOf(full?.parentElement ?? null)).toEqual(
      expect.arrayContaining(["hidden", "sm:flex"])
    );
  });

  it("opens the Activity panel from the chip, as the full bar does", () => {
    render(<Header onOpenSearch={() => {}} />);
    const chip = screen.getByRole("button", { name: /^Level \d+,/ });
    expect(chip).toHaveAttribute("data-activity-trigger");
    fireEvent.click(chip);
    expect(useActivityUiStore.getState().activityOpen).toBe(true);
  });

  it("shows prestige on the chip too", () => {
    useVDnaStore.setState({ prestige: 2 });
    render(<Header onOpenSearch={() => {}} />);
    expect(screen.getByRole("button", { name: /^Level \d+,/ })).toHaveTextContent(/^2L\d+$/);
  });
});

describe("the extras between md and xl", () => {
  it("move sound and AI into a More popover for visitors", () => {
    render(<Header onOpenSearch={() => {}} />);

    for (const name of ["Sound toggle", "AI chip"]) {
      const inline = screen.getByRole("button", { name }).parentElement;
      expect(classesOf(inline)).toEqual(
        expect.arrayContaining(["hidden", "sm:flex", "md:hidden", "xl:flex"])
      );
    }

    const more = screen.getByRole("button", { name: "More: sound and AI" });
    expect(classesOf(more)).toEqual(expect.arrayContaining(["hidden", "md:flex", "xl:hidden"]));
    expect(more).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(more);
    const panel = screen.getByRole("dialog", { name: "More: sound and AI" });
    expect(within(panel).getByRole("button", { name: "Sound toggle" })).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "AI chip" })).toBeInTheDocument();
    expect(within(panel).queryByText("Cairo weather")).toBeNull();
  });

  it("takes the owner's weather out of the bar until xl and into More", () => {
    h.owner = true;
    render(<Header onOpenSearch={() => {}} />);

    const inline = screen.getByText("Cairo weather").parentElement;
    expect(classesOf(inline)).toEqual(expect.arrayContaining(["hidden", "xl:flex"]));
    expect(classesOf(inline)).not.toContain("md:flex");

    fireEvent.click(screen.getByRole("button", { name: "More: sound, AI and weather" }));
    const panel = screen.getByRole("dialog", { name: "More: sound, AI and weather" });
    expect(within(panel).getByText("Cairo weather")).toBeInTheDocument();
  });

  it("closes More when the window leaves the md–xl range", () => {
    const RANGE = "(min-width: 768px) and (max-width: 1279.98px)";
    const listeners = new Set<() => void>();
    const range = {
      matches: true,
      media: RANGE,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: (_: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
      dispatchEvent: () => false,
    };
    const original = window.matchMedia;
    const matchMedia = vi.fn((query: string) =>
      query === RANGE ? (range as unknown as MediaQueryList) : original(query)
    );
    window.matchMedia = matchMedia;
    try {
      render(<Header onOpenSearch={() => {}} />);
      fireEvent.click(screen.getByRole("button", { name: "More: sound and AI" }));
      expect(screen.getByRole("dialog", { name: "More: sound and AI" })).toBeInTheDocument();
      expect(matchMedia).toHaveBeenCalledWith(RANGE);

      // Still in range: a change event alone doesn't close it.
      act(() => listeners.forEach((cb) => cb()));
      expect(screen.getByRole("dialog", { name: "More: sound and AI" })).toBeInTheDocument();

      // Resized past xl (or below md): it closes, and stops listening.
      range.matches = false;
      act(() => listeners.forEach((cb) => cb()));
      expect(screen.queryByRole("dialog", { name: "More: sound and AI" })).toBeNull();
      expect(listeners.size).toBe(0);
    } finally {
      window.matchMedia = original;
    }
  });
});

/*
 * A tripwire, not a layout check (jsdom has none). At 768 px with the 64 px
 * rail the bar has ~656 px of row; these controls take ~350 of it, so the
 * 44 px touch sizes fit, but a new inline control (or the full XP bar or the
 * weather coming back below xl) is how the page grew wider than the screen.
 * If you add one: check scrollWidth <= visualViewport.width at 768x1024 and
 * 812x375 (visitor and owner), move it into More if it doesn't fit, then
 * update the list here.
 */
describe("the controls taking width between md and xl", () => {
  const VISITOR = [
    "Search tools",
    "Level chip",
    "More: sound and AI",
    "Kudos beacon",
    "Ask Amr: find a tool or get help",
    "Theme",
    "Visitor menu",
  ];
  const OWNER = [
    "Search tools",
    "Level chip",
    "More: sound, AI and weather",
    "Kudos beacon",
    "Ask Amr: find a tool or get help",
    "Theme",
    "Visitor menu",
  ];

  it("are only the known compact set for a visitor", () => {
    const { container } = render(<Header onOpenSearch={() => {}} />);
    expect(rigidControlsAt(container, "md")).toEqual(VISITOR);
    expect(rigidControlsAt(container, "lg")).toEqual(VISITOR);
  });

  it("are only the known compact set for the owner (no inline weather)", () => {
    h.owner = true;
    const { container } = render(<Header onOpenSearch={() => {}} />);
    expect(rigidControlsAt(container, "md")).toEqual(OWNER);
    expect(rigidControlsAt(container, "lg")).toEqual(OWNER);
  });

  it("reads display classes mobile-first, so the tripwire itself can be trusted", () => {
    const el = document.createElement("div");
    el.className = "hidden md:flex xl:hidden pointer-coarse:block hover:hidden";
    expect(displayedAt(el, "sm")).toBe(false);
    expect(displayedAt(el, "md")).toBe(true);
    expect(displayedAt(el, "lg")).toBe(true);
    expect(displayedAt(el, "xl")).toBe(false);
  });
});

/*
 * The narrowest phone the site supports, 320 px, where Amr's panel opens as a
 * full-height sheet under this bar: the bar stays in view and in reach above
 * it (the controls that open a surface close the sheet first), so it must
 * still fit. Below xs only icon buttons stay inline, each a 44 px touch target.
 * A tripwire like the one above: a new phone control has to fit beside these,
 * or go into the account menu.
 */
describe("the bar on a 320 px phone", () => {
  const PHONE_WIDTH = 320;
  const TOUCH_PX = 44;
  const PHONE_CONTROLS = [
    "Open navigation",
    "Search tools",
    "Kudos beacon",
    "Ask Amr: find a tool or get help",
    "Theme",
    "Visitor menu",
  ];

  /** The children of `el` that are displayed below xs. */
  const shownChildren = (el: Element) => Array.from(el.children).filter((c) => displayedAt(c, ""));

  it("keeps only the known touch controls inline", () => {
    const { container } = render(<Header onOpenSearch={() => {}} onOpenSidebar={() => {}} />);
    expect(rigidControlsAt(container, "")).toEqual(PHONE_CONTROLS);
  });

  it("fits them, their gaps and the side gutters, with room left for the page title", () => {
    const { container } = render(<Header onOpenSearch={() => {}} onOpenSidebar={() => {}} />);
    const header = container.querySelector("header")!;
    const cluster = container.querySelector("[data-header-actions]")!;
    // Below xs: 12 px gutters (more only under a wider notch), gap-1 between
    // the bar's items and gap-0.5 inside the right cluster.
    expect(classesOf(header)).toEqual(
      expect.arrayContaining([
        "gap-1",
        "pl-[max(0.75rem,env(safe-area-inset-left))]",
        "pr-[max(0.75rem,env(safe-area-inset-right))]",
      ])
    );
    expect(classesOf(cluster)).toContain("gap-0.5");
    // The bar's own controls are 44 px on touch (the beacon's and the account
    // menu's min-touch-coarse is pinned with their own components).
    for (const name of [
      "Open navigation",
      "Search tools",
      "Ask Amr: find a tool or get help",
      /^Switch to /,
    ]) {
      const cls = classesOf(screen.getByRole("button", { name }));
      expect(
        cls.includes("min-touch") || cls.includes("pointer-coarse:min-w-11"),
        String(name)
      ).toBe(true);
    }

    const gaps = (shownChildren(header).length - 1) * 4 + (shownChildren(cluster).length - 1) * 2;
    const used = PHONE_CONTROLS.length * TOUCH_PX + gaps + 2 * 12;
    expect(used).toBeLessThanOrEqual(PHONE_WIDTH);
    // The title (flex-1 min-w-0, truncating) gets what is left.
    const title = header.querySelector("nav[aria-label='breadcrumb']")?.parentElement;
    expect(classesOf(title ?? null)).toEqual(
      expect.arrayContaining(["flex-1", "min-w-0", "overflow-hidden"])
    );
  });
});

/*
 * A phone zoomed in or with its text enlarged to 200% leaves the bar about
 * 11rem. Its buttons can't shrink, so the right cluster spilled leftwards over
 * the menu and the search, and a tap on those opened Kudos and Amr. Checked on
 * phone emulation at 180, 206 and 412 px (200% text); here the arithmetic.
 */
describe("the bar at 200% zoom or text on a phone", () => {
  const TOUCH_REM = 2.75;

  /** The bar's own width, in rem, at and under which `el` is not shown. */
  function goneAt(el: Element): number {
    const widths = chainToHeader(el)
      .flatMap(classesOf)
      .map((c) => /^\[@container_\(max-width:([\d.]+)rem\)\]:hidden$/.exec(c)?.[1])
      .filter((w): w is string => w !== undefined);
    return Math.max(0, ...widths.map(Number));
  }

  it("always has room for the menu and the search, whichever buttons are left", () => {
    const { container } = render(<Header onOpenSearch={() => {}} onOpenSidebar={() => {}} />);
    const header = container.querySelector("header")!;
    expect(classesOf(header)).toContain("@container");
    const button = (name: string | RegExp) => screen.getByRole("button", { name });
    const gone = {
      kudos: goneAt(button("Kudos beacon")),
      theme: goneAt(button(/^Switch to /)),
      amr: goneAt(button("Ask Amr: find a tool or get help")),
    };
    expect(gone.kudos).toBeGreaterThan(gone.theme);
    expect(gone.theme).toBeGreaterThan(gone.amr);
    for (const name of ["Open navigation", "Search tools", "Visitor menu"]) {
      expect(goneAt(button(name)), name).toBe(0);
    }
    // Just wider than each step, everything still shown fits side by side
    // (below 440 px the bar has no gaps, editorial.css).
    expect(gone.kudos).toBeGreaterThanOrEqual(6 * TOUCH_REM);
    expect(gone.theme).toBeGreaterThanOrEqual(5 * TOUCH_REM);
    expect(gone.amr).toBeGreaterThanOrEqual(4 * TOUCH_REM);
    // At normal size even a 320 px phone, less its 12 px gutters, has them all.
    expect(gone.kudos).toBeLessThan((320 - 24) / 16);
  });

  it("keeps a high level's XP bar off the search on a small phone held sideways", () => {
    // At 640 to 690 px a level 20 XP bar covered the search at normal size,
    // and with larger text the menu too. Measured in a browser; the arithmetic:
    useVDnaStore.setState({ xp: 98765, prestige: 2 });
    render(<Header onOpenSearch={() => {}} onOpenSidebar={() => {}} />);
    const button = (name: string | RegExp) => screen.getByRole("button", { name });
    const full = goneAt(button("Full XP bar"));
    const extras = goneAt(button("Sound toggle"));
    const chip = goneAt(button(/^Level \d+,/));
    const more = goneAt(button("More: sound and AI"));
    expect(goneAt(button("AI chip"))).toBe(extras);
    // Menu, search, Kudos, Amr, theme and account, with sm's gaps: 0.5rem
    // between the bar's items, 0.25rem between the cluster's.
    const need = (barGaps: number, cluster: number[]) =>
      2 * TOUCH_REM +
      barGaps * 0.5 +
      cluster.reduce((sum, width) => sum + width) +
      (cluster.length - 1) * 0.25;
    const FOUR = [TOUCH_REM, TOUCH_REM, TOUCH_REM, TOUCH_REM];
    const SOUND_AND_AI = [TOUCH_REM, TOUCH_REM];
    // The widths of level 20, prestige 2 and "98,765" at normal size.
    const [FULL, CHIP] = [265 / 16, 97 / 16];
    expect(full).toBeGreaterThanOrEqual(need(3, [FULL, ...SOUND_AND_AI, ...FOUR]));
    expect(extras).toBeGreaterThanOrEqual(need(3, [CHIP, ...SOUND_AND_AI, ...FOUR]));
    expect(chip).toBeGreaterThanOrEqual(need(3, [CHIP, ...FOUR]));
    // From md the menu is gone and "More" stands for sound and AI.
    expect(more).toBeGreaterThanOrEqual(need(2, FOUR));
    // The chip takes over where the full bar goes.
    const chipSlot = button(/^Level \d+,/).parentElement;
    expect(classesOf(chipSlot)).toContain(
      `[@container_(min-width:${(chip + 0.01).toFixed(2)}rem)_and_(max-width:${full}rem)]:flex`
    );
  });

  it("emits the rule for each step", async () => {
    // A `max-[…rem]:` variant would emit nothing here: the breakpoints are px.
    const { css } = await postcss([
      tailwindcss({
        ...config,
        content: [
          { raw: '<i class="flex [@container_(max-width:11rem)]:hidden">', extension: "html" },
        ],
        corePlugins: { ...(config.corePlugins as object), preflight: false },
      }),
    ]).process("@tailwind utilities;", { from: undefined });
    expect(css).toMatch(/@container \(max-width: ?11rem\)\s*\{[^{]*\{\s*display: none/);
    // After the plain utility, so it wins.
    expect(css.indexOf("display: flex")).toBeLessThan(css.indexOf("display: none"));
  });
});

describe("the header search", () => {
  it("is an icon below lg and, from lg, a pill that can give width back", () => {
    const { container } = render(<Header onOpenSearch={() => {}} />);
    const search = container.querySelector("[data-header-search]");
    expect(search).toBe(screen.getByRole("button", { name: "Search tools" }));

    const cls = classesOf(search);
    expect(cls).not.toContain("shrink-0");
    expect(cls).toEqual(
      expect.arrayContaining(["w-9", "min-w-9", "lg:w-[280px]", "lg:min-w-[10rem]"])
    );
    // No md: pill any more — at 768–1023 px it stays the icon.
    expect(cls.filter((c) => c.startsWith("md:"))).toEqual([]);
    expect(classesOf(screen.getByText("Search tools..."))).toEqual(
      expect.arrayContaining(["hidden", "lg:inline"])
    );
  });
});
