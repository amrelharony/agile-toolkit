/**
 * The app shell's header on phones (mobile audit 2026-11-08): the safe areas
 * around it, the size of its touch targets and the page title in the bar.
 * jsdom has no layout, so the sizes are pinned as classes and the CSS token;
 * the real boxes are checked on phone emulation (375x812 with a simulated
 * 47 px top inset, 812x375 with 47 px side insets).
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ pathname: "/", owner: false }));

vi.mock("next/navigation", () => ({
  usePathname: () => h.pathname,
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
vi.mock("@/components/gamification/xp-bar", () => ({ XpBar: () => null }));
vi.mock("@/components/shared/sonification-toggle", () => ({ SonificationToggle: () => null }));
vi.mock("@/components/ai/llm-status-chip", () => ({ LlmStatusChip: () => null }));
vi.mock("@/lib/weather/widget", () => ({ WeatherWidget: () => null }));
vi.mock("@/components/auth/user-menu", () => ({
  UserMenu: () => <button type="button" aria-label="Visitor menu" />,
}));
vi.mock("@/components/auth/visitor-data-merge-dialog", () => ({
  VisitorDataMergeDialog: () => null,
}));
vi.mock("@/lib/kudos/beacon/header-beacon", () => ({ KudosHeaderBeacon: () => null }));

import { Header } from "@/components/layout/header";
import { AMR_PANEL_ID, AMR_VISITOR_PURPOSE } from "@/components/agent/mascot/panel-ids";
import { LAUNCHER_LABEL } from "@/components/agent/mascot/panel-parts";
import { useAgentStore } from "@/lib/agent/store";
import { OWNER_SEEN_KEY } from "@/lib/auth/use-is-owner";
import { getSectionForTool } from "@/lib/constants/sections";
import { getToolById } from "@/lib/constants/tools";
import { SHELL_NOTICES_ATTR } from "@/lib/layout/shell-notices";
import { useOwnerSyncGateStore } from "@/lib/sync/owner-sync-gate";
import { VIP_TITLE } from "@/lib/vip/constants";

const ROOT = path.resolve(__dirname, "../..");
const classesOf = (el: Element | null) => (el?.getAttribute("class") ?? "").split(/\s+/);

beforeEach(() => {
  h.pathname = "/";
  h.owner = false;
});

afterEach(() => {
  cleanup();
  useAgentStore.getState().closeSheet();
});

describe("the header's box", () => {
  const header = () => {
    const { container } = render(<Header onOpenSearch={() => {}} />);
    const el = container.querySelector("header[data-chrome='header']");
    expect(el).not.toBeNull();
    return classesOf(el);
  };

  it("adds the top safe area to a 56 px row instead of taking it out of the row", () => {
    const cls = header();
    expect(cls).toEqual(expect.arrayContaining(["min-h-[var(--header-h)]", "pt-safe"]));
    // A fixed height with pt-safe (border-box) squeezed the row to 9 px
    // under a 47 px inset.
    expect(cls.filter((c) => /^([\w-]+:)*h-/.test(c))).toEqual([]);
  });

  it("keeps a gutter on both sides that never drops below the safe area", () => {
    const cls = header();
    expect(cls).toEqual(
      expect.arrayContaining([
        "pl-[max(0.75rem,env(safe-area-inset-left))]",
        "sm:pl-[max(1rem,env(safe-area-inset-left))]",
        "md:pl-6",
        "pr-[max(0.75rem,env(safe-area-inset-right))]",
        "sm:pr-[max(1rem,env(safe-area-inset-right))]",
        "md:pr-[max(1.5rem,env(safe-area-inset-right))]",
      ])
    );
    // A bare pr-safe (0 on most phones) beat px-3, and md:px-6 beat it on a
    // landscape iPhone: neither may come back.
    expect(cls).not.toContain("pr-safe");
    expect(cls.filter((c) => /^([\w-]+:)*px-/.test(c))).toEqual([]);
  });
});

describe("--header-h", () => {
  const css = readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");

  it("is the 56 px row plus the top safe area, so Amr's top corner clears the taller bar", () => {
    const decls = Array.from(css.matchAll(/([^{}]*)\{[^{}]*--header-h:\s*([^;]+);/g), (m) => ({
      where: m[1],
      height: m[2].trim(),
    }));
    // None at all while the canvas presents (its slides fill the window),
    // and no header over a phone's board, by its media before it has
    // mounted and by its mark from then: the top safe area alone.
    const [page, before, compact, presenting, ...others] = decls;
    expect(page.height).toBe("calc(3.5rem + env(safe-area-inset-top, 0px))");
    for (const board of [before, compact]) {
      expect(board.height).toBe("env(safe-area-inset-top, 0px)");
      expect(board.where).toMatch(/data-board-(page|compact)/);
    }
    expect(presenting.height).toBe("0px");
    expect(presenting.where).toContain("html[data-board-presenting]");
    expect(others).toEqual([]);
  });
});

describe("the main element's side safe areas", () => {
  const source = readFileSync(path.join(ROOT, "src/components/layout/app-shell.tsx"), "utf8");
  const mainClass = source.match(/<main[^>]*id="main-content"[^>]*className="([^"]+)"/)?.[1] ?? "";
  const cls = mainClass.split(/\s+/);

  it("keeps the right inset from md, where landscape iPhones are", () => {
    expect(cls).toEqual(expect.arrayContaining(["pl-safe", "pr-safe"]));
    expect(cls).not.toContain("md:pr-0");
  });

  it("leaves the left inset to the rail from md", () => {
    expect(cls).toContain("md:pl-0");
  });
});

describe("the header's icon buttons on touch", () => {
  const TOUCH = ["pointer-coarse:min-h-11", "pointer-coarse:min-w-11"];

  it.each([
    ["Open search", false],
    ["Ask Amr: find a tool or get help", false],
    ["Open agent chat", true],
    [/^Switch to .* theme/, false],
  ] as const)("%s is 44 px on touch and keeps its 36 px mouse size", (name, owner) => {
    h.owner = owner;
    render(<Header onOpenSearch={() => {}} />);
    const cls = classesOf(screen.getByRole("button", { name }));
    expect(cls).toEqual(expect.arrayContaining([...TOUCH, "w-9", "h-9"]));
    // Touch size by input, not by width (a landscape phone is wider than md):
    // no other minimum size, bar the search pill's own floors.
    const otherMins = cls.filter(
      (c) => /^([\w-]+:)*min-[hw]-/.test(c) && !c.startsWith("pointer-coarse:")
    );
    expect(otherMins).toEqual(name === "Open search" ? ["min-w-9", "lg:min-w-[10rem]"] : []);
  });

  it("leaves the search pill's desktop height to lg:h-auto", () => {
    render(<Header onOpenSearch={() => {}} />);
    expect(classesOf(screen.getByRole("button", { name: "Open search" }))).toContain("lg:h-auto");
  });
});

/**
 * The header's second way into Amr's panel (Amr's own button is the first).
 * It keeps its name (header-overflow pins it), says whether the panel is open
 * and which one it opens, and tells the panel how it was opened, so a key
 * press can move focus in where a pointer leaves it be.
 */
describe("the header's Amr opener", () => {
  // Audit V3 S05: a visitor's "?" was "Open help" and Amr's own button "Ask
  // Amr", for the same panel. Now both name Amr and say what it is for.
  it("tells a visitor it is Amr's panel and what it does, in Amr's button's words", () => {
    render(<Header onOpenSearch={() => {}} />);
    const opener = screen.getByRole("button", { name: /^Ask Amr/ });
    expect(opener).toHaveAccessibleName(`${LAUNCHER_LABEL}: ${AMR_VISITOR_PURPOSE}`);
    expect(opener).toHaveAccessibleName("Ask Amr: find a tool or get help");
    expect(screen.queryByRole("button", { name: "Open help" })).toBeNull();
  });

  it.each([
    ["Ask Amr: find a tool or get help", false],
    ["Open agent chat", true],
  ] as const)(
    "%s says whether Amr's panel is open, and names it only while it is",
    (name, owner) => {
      h.owner = owner;
      render(<Header onOpenSearch={() => {}} />);
      const opener = screen.getByRole("button", { name });
      expect(opener).toHaveAttribute("aria-expanded", "false");
      // Closed, the panel isn't in the page: no reference to an id that isn't there.
      expect(opener).not.toHaveAttribute("aria-controls");

      // Opened from anywhere (Amr's own button, Ctrl/Cmd+J), the opener follows.
      act(() => useAgentStore.getState().openSheet({ via: "pointer" }));
      expect(screen.getByRole("button", { name })).toBe(opener);
      expect(opener).toHaveAttribute("aria-expanded", "true");
      expect(opener).toHaveAttribute("aria-controls", AMR_PANEL_ID);

      act(() => useAgentStore.getState().closeSheet());
      expect(opener).toHaveAttribute("aria-expanded", "false");
      expect(opener).not.toHaveAttribute("aria-controls");
    }
  );

  it.each([
    ["a key press (a click with detail 0)", 0, "keyboard"],
    ["a mouse or finger", 1, "pointer"],
  ] as const)("opens the panel with %s and says so", (_label, detail, via) => {
    render(<Header onOpenSearch={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Ask Amr: find a tool or get help" }), {
      detail,
    });
    expect(useAgentStore.getState()).toMatchObject({ open: true, openedVia: via });
  });

  it("only opens: a press while the panel is open leaves it open", () => {
    h.owner = true;
    render(<Header onOpenSearch={() => {}} />);
    const opener = screen.getByRole("button", { name: "Open agent chat" });
    fireEvent.click(opener, { detail: 1 });
    const before = useAgentStore.getState().focusRequest;
    fireEvent.click(opener, { detail: 0 });
    expect(useAgentStore.getState()).toMatchObject({ open: true, openedVia: "keyboard" });
    expect(opener).toHaveAttribute("aria-expanded", "true");
    // Not a dead end: the key press asks the panel's focus owner to bring focus in.
    expect(useAgentStore.getState().focusRequest).toBe(before + 1);
  });

  it.each([
    ["Ask Amr: find a tool or get help", false, "Ask Amr: find a tool or get help"],
    ["Open agent chat", true, "Open agent"],
  ] as const)(
    "%s spells Amr's shortcut the way the search keycap spells its own",
    (name, owner, words) => {
      h.owner = owner;
      render(<Header onOpenSearch={() => {}} />);
      // jsdom is no Mac: Ctrl, with a space, as in the keycap's "Ctrl K" and Amr's panel.
      expect(screen.getByRole("button", { name })).toHaveAttribute("title", `${words} (Ctrl J)`);
      expect(screen.getByText("Ctrl K").tagName).toBe("KBD");
    }
  );

  it("says ⌘ for both shortcuts on a Mac once mounted", () => {
    const platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    try {
      h.owner = true;
      render(<Header onOpenSearch={() => {}} />);
      expect(screen.getByRole("button", { name: "Open agent chat" })).toHaveAttribute(
        "title",
        "Open agent (⌘J)"
      );
      expect(screen.getByText("⌘K").tagName).toBe("KBD");
    } finally {
      platform.mockRestore();
    }
  });
});

/** The page items in the bar's breadcrumb (BreadcrumbPage: aria-current="page"). */
function currentPages(container: HTMLElement): HTMLElement[] {
  const nav = container.querySelector("nav[aria-label='breadcrumb']");
  return Array.from(nav?.querySelectorAll<HTMLElement>("[aria-current='page']") ?? []);
}

describe("the bar's title on a page that isn't a tool", () => {
  it.each([
    ["/", "Home"],
    ["/history", "History"],
    ["/insights", "Your activity"],
    ["/team", "Team"],
    ["/more-tools", "More tools"],
    ["/privacy", "Privacy"],
    ["/vip", VIP_TITLE],
    ["/s", "Shared snapshot"],
    ["/settings/appearance", "Settings"],
    ["/settings/comics/import", "Settings"],
  ])("%s is called %s, as the only title below lg", (pathname, title) => {
    h.pathname = pathname;
    const { container } = render(<Header onOpenSearch={() => {}} />);
    const pages = currentPages(container);
    expect(pages.map((p) => p.textContent)).toEqual([title]);
    // Below lg only: from lg the Home link stands alone, as before.
    expect(classesOf(pages[0].closest("li"))).toContain("lg:hidden");
  });

  it.each(["/history", "/insights", "/vip", "/settings/squads"])(
    "%s is never called Home",
    (pathname) => {
      h.pathname = pathname;
      const { container } = render(<Header onOpenSearch={() => {}} />);
      expect(currentPages(container).map((p) => p.textContent)).not.toContain("Home");
    }
  );

  it("names nothing on an address it has no title for, rather than a wrong Home", () => {
    h.pathname = "/no-such-page";
    const { container } = render(<Header onOpenSearch={() => {}} />);
    expect(currentPages(container)).toEqual([]);
    // The desktop trail's Home link is still there (from lg).
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
  });

  it("does not match a page by prefix (only Settings groups its pages)", () => {
    h.pathname = "/history/extra";
    const { container } = render(<Header onOpenSearch={() => {}} />);
    expect(currentPages(container)).toEqual([]);
  });

  it.each(["/insights", "/more-tools", "/planning-poker"])(
    "%s: every box from the clipping wrapper down to the title can shrink, so it ends in an ellipsis",
    (pathname) => {
      // With 44 px touch buttons a 360 px bar leaves the title about 54 px.
      // A nav without min-w-0 kept the title's full width and the wrapper's
      // overflow-hidden cut it mid-letter instead of letting truncate work.
      h.pathname = pathname;
      const { container } = render(<Header onOpenSearch={() => {}} />);
      const nav = container.querySelector("nav[aria-label='breadcrumb']");
      expect(classesOf(nav?.parentElement ?? null)).toEqual(
        expect.arrayContaining(["min-w-0", "overflow-hidden"])
      );
      const [page] = currentPages(container);
      expect(page).toBeDefined();
      expect(classesOf(page)).toContain("truncate");
      for (let el = page.parentElement; el && el !== nav?.parentElement; el = el.parentElement) {
        expect(classesOf(el)).toContain("min-w-0");
      }
    }
  );

  it("still names a tool by itself", () => {
    const retro = getToolById("retro")!;
    h.pathname = retro.path;
    const { container } = render(<Header onOpenSearch={() => {}} />);
    expect(currentPages(container).map((p) => p.textContent)).toEqual([retro.name]);
  });
});

describe("the bar's middle crumb on a tool (from lg)", () => {
  /** The trail's items as they read: Home, the middle crumb, the tool. */
  const trail = (container: HTMLElement) =>
    Array.from(container.querySelectorAll("nav[aria-label='breadcrumb'] li"))
      .filter((li) => li.getAttribute("role") !== "presentation")
      .map((li) => li.textContent);

  it.each([
    ["retro", "Retrospect & improve"],
    ["planning-poker", "Plan the sprint"],
    ["audience-wall", "Run the sprint"],
  ])("%s is under its section, %s, the name home and More in use", (id, label) => {
    const tool = getToolById(id)!;
    expect(getSectionForTool(id)?.label).toBe(label);
    h.pathname = tool.path;
    const { container } = render(<Header onOpenSearch={() => {}} />);
    expect(trail(container)).toEqual(["Home", label, tool.name]);
    // The category is no longer the crumb.
    if (tool.category !== label) expect(screen.queryByText(tool.category)).toBeNull();
  });

  it("keeps the crumb from lg only, beside a title that can still be cut", () => {
    h.pathname = getToolById("retro")!.path;
    render(<Header onOpenSearch={() => {}} />);
    const crumb = screen.getByText("Retrospect & improve");
    expect(classesOf(crumb)).toEqual(expect.arrayContaining(["truncate", "max-w-[14rem]"]));
    expect(classesOf(crumb.closest("li"))).toContain("lg:list-item");
  });
});

describe("the notice under the bar", () => {
  beforeEach(() => {
    localStorage.setItem(OWNER_SEEN_KEY, "1");
    sessionStorage.clear();
  });
  afterEach(() => {
    localStorage.removeItem(OWNER_SEEN_KEY);
    act(() => useOwnerSyncGateStore.setState({ decision: "unchecked", promptOpen: false }));
  });

  /**
   * Counted with the app's notices above the header (layout/shell-notices): on
   * the canvas it pushed the board, and its bottom bar off the screen, and
   * every press on the board landed that much too low.
   */
  function expectCounted(container: HTMLElement, words: RegExp) {
    const notice = screen.getByText(words).closest("[role='status']")!;
    const around = notice.parentElement!;
    expect(around).toHaveAttribute(SHELL_NOTICES_ATTR);
    expect(container.querySelector("header")!.nextElementSibling).toBe(around);
    // Off the shared screen while presenting (globals.css).
    expect(notice).toHaveAttribute("data-chrome");
  }

  it("has its room on the canvas when it says the owner is signed out", () => {
    const { container } = render(<Header onOpenSearch={() => {}} />);
    expectCounted(container, /^Signed out/);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(container.querySelector(`[${SHELL_NOTICES_ATTR}]`)).toBeEmptyDOMElement();
  });

  it("has it when it says sync is paused", () => {
    h.owner = true;
    act(() => useOwnerSyncGateStore.setState({ decision: "pending", promptOpen: false }));
    const { container } = render(<Header onOpenSearch={() => {}} />);
    expectCounted(container, /^Cloud sync is paused/);
  });
});
