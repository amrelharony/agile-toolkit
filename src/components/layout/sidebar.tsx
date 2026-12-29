"use client";

import { useEffect, useRef, useCallback, useState } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";
import Link from "@/components/motion/transition-link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { navPathname } from "@/lib/comics/entry";
import { usePersisted } from "@/lib/utils/use-persisted";
import { APP_RAIL_EVENT, APP_RAIL_VAR } from "@/lib/layout/amr-sheet";
import { getToolById, getToolByPath, type ToolDefinition } from "@/lib/constants/tools";
import { isVipHidden } from "@/lib/tools/catalog";
import { useToolVisibility } from "@/lib/tools/use-visible-tools";
import { useVipHint } from "@/lib/vip/use-vip-hint";
import { SECTIONS, getSectionForTool } from "@/lib/constants/sections";
import { SECTION_TONE } from "@/lib/ink/drawings/section-tone";
import { HeadingIcon, paintedIn } from "@/components/ink/heading-icon";
import { PRIVACY_PATH, PRIVACY_TITLE, SITE_OWNER } from "@/lib/site/owner";
import { TOUCH_LINK } from "@/components/ui/touch-target";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import {
  Archive,
  ChevronDown,
  Compass,
  ChevronLeft,
  History,
  Activity,
  Star,
  Clock,
  Users,
} from "lucide-react";
import { useSwipeToClose } from "@/hooks/use-swipe-to-close";
import { emit as sonify } from "@/lib/sonification/emit";
import { useToolPrefs } from "@/lib/tools/tool-prefs";
import { afterPageTransition, isPageTransitionRunning } from "@/lib/motion/page-transition";

/**
 * The section headings (and Favorites / Recent) are 32 px rows for a mouse,
 * stacked with no gap; on touch (the phone drawer, or a tablet with the
 * sidebar pinned open) they grow to 44 px so each is an easy tap.
 */
const SECTION_TRIGGER_TOUCH = "pointer-coarse:min-h-11";

/** Which sections are open. All lower case: the account refuses a key with a capital in it. */
const OPEN_SECTIONS_KEY = "agile-toolkit:sidebar:open-sections";
/** Its name before, which had one, so it never synced and stopped every restore of a backup. */
const OLD_OPEN_SECTIONS_KEY = "agile-toolkit:sidebar:openCategories:v2";

/** Carry what this browser (or an older backup restored to it) holds under the old name over. */
function moveOpenSections(): void {
  try {
    const saved = window.localStorage.getItem(OLD_OPEN_SECTIONS_KEY);
    if (saved === null) return;
    if (window.localStorage.getItem(OPEN_SECTIONS_KEY) === null) {
      window.localStorage.setItem(OPEN_SECTIONS_KEY, saved);
    }
    window.localStorage.removeItem(OLD_OPEN_SECTIONS_KEY);
  } catch {
    /* storage full or blocked: it stays under the old name for the next load */
  }
}

interface SidebarProps {
  /** Mobile drawer open state (parent-controlled). */
  mobileOpen?: boolean;
  /** Invoked when user triggers a close action. */
  onClose?: () => void;
}

/**
 * Single tool row in the sidebar — used by category sections AND the
 * Favorites / Recent sections. Extracted so the link styling, active
 * state, shimmer, and badge logic stay in one place.
 */
function SidebarToolLink({
  tool,
  isActive,
  expanded,
  onNavClick,
}: {
  tool: ToolDefinition;
  isActive: boolean;
  expanded: boolean;
  onNavClick: () => void;
}) {
  const Icon = tool.icon;
  return (
    <Link
      href={tool.path}
      onClick={onNavClick}
      data-no-sound="true"
      title={!expanded ? tool.name : undefined}
      className={cn(
        "group flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition-all duration-default ease-spring relative overflow-hidden min-h-[40px] pointer-coarse:min-h-11",
        !expanded && "md:justify-center md:px-0 md:gap-0",
        isActive ? "bg-accent/10 text-accent" : "text-sub hover:text-text hover:bg-accent/5"
      )}
      aria-current={isActive ? "page" : undefined}
    >
      <Icon
        className={cn(
          "w-4 h-4 flex-shrink-0 relative z-[1] transition-transform duration-default ease-spring",
          isActive ? "text-accent" : "text-sub group-hover:text-text group-hover:scale-110"
        )}
        aria-hidden="true"
      />
      {expanded && (
        <>
          <span className="truncate relative z-[1] font-medium">{tool.name}</span>
          {tool.badge && (
            <Badge
              variant="outline"
              className={cn(
                "ml-auto text-xs px-1 py-0 relative z-[1]",
                tool.badge === "new"
                  ? "border-accent-green text-accent-green"
                  : "border-accent-amber text-accent-amber"
              )}
            >
              {tool.badge}
            </Badge>
          )}
        </>
      )}
      {/* Rail mode shows only the icon; keep the link named (a `title`
          alone is not a reliable accessible name). */}
      {!expanded && <span className="sr-only">{tool.name}</span>}
      {isActive && (
        <div
          className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-accent"
          aria-hidden="true"
        />
      )}
    </Link>
  );
}

export function Sidebar({ mobileOpen = false, onClose }: SidebarProps) {
  const pathname = navPathname(usePathname());
  // Persist sidebar prefs so a user who collapses the rail or closes a
  // category section keeps that layout across page loads. Without this,
  // every refresh resets the sidebar back to fully-expanded, which is
  // disruptive for power users who work with the sidebar collapsed.
  // Auto-hide: the sidebar lives in a thin icon rail by default and
  // temporarily expands on pointer hover. The collapsed state itself is
  // persisted so the user can pin it open by clicking the chevron at the
  // bottom — but on first visit (and after this storage-key change) the
  // sidebar starts in rail mode and reveals on hover.
  //
  // Storage key bumped to ":v2" so existing users who had `collapsed: false`
  // (pinned-open) inherit the new auto-hide default. They can re-pin via
  // the chevron in one click.
  const [collapsed, setCollapsed] = usePersisted<boolean>(
    "agile-toolkit:sidebar:collapsed:v2",
    true
  );
  // Transient hover-expand. Layered on top of `collapsed`: when the rail is
  // collapsed and the pointer enters the aside, we render the full-width
  // tree as an overlay; leaving collapses back to the rail without changing
  // the persisted state.
  const [hoverExpanded, setHoverExpanded] = useState(false);
  // Whether a pointer is over the rail, and a collapse waiting for a page
  // change to end. During a change the rail holds its width: collapsing
  // under the held picture would swap a wide rail for a thin one mid-fade.
  const hoveredRef = useRef(false);
  const pendingCollapseRef = useRef<(() => void) | null>(null);
  // The visual "expanded?" state — pinned-open OR hovering-over-collapsed.
  // On mobile, the drawer is always full-width (80vw) when open, so the
  // persisted `collapsed` preference must be ignored — otherwise the wide
  // drawer renders rail-mode contents (icons only, no labels/triggers).
  const expanded = mobileOpen || !collapsed || hoverExpanded;
  // Sections (lib/constants/sections) start collapsed, except the one
  // holding the current tool. Sections the user opens or closes are
  // persisted. The value predates sections: old entries are category names,
  // which no section id matches, so they are simply ignored.
  // Before the hook, whose own effect reads the key.
  useEffect(moveOpenSections, []);
  const [openCategories, setOpenCategories] = usePersisted<Record<string, boolean>>(
    OPEN_SECTIONS_KEY,
    {}
  );
  const asideRef = useRef<HTMLElement>(null);

  // Favorites + Recent — sourced from the same cloud-synced blob the
  // ToolCard star toggle writes to. Sentinel keys '__favorites__' and
  // '__recent__' reuse the openCategories persistence map so they remember
  // their open/closed state alongside category sections.
  const { favorites, recent } = useToolPrefs();
  const vip = useVipHint();
  const favoriteTools = favorites
    .map((id) => getToolById(id))
    .filter((t): t is ToolDefinition => !!t && !isVipHidden(t, vip));
  const recentTools = recent
    .map((r) => getToolById(r.id))
    .filter((t): t is ToolDefinition => !!t && !isVipHidden(t, vip));

  const handleClose = useCallback(() => onClose?.(), [onClose]);

  useSwipeToClose(asideRef, {
    direction: "left",
    enabled: mobileOpen,
    onClose: handleClose,
  });

  // `isOpen` is what's on screen: the current tool's section opens by
  // itself, so toggling flips the displayed state, not the stored one.
  const toggleCategory = (category: string, isOpen = !!openCategories[category]) => {
    // Use dedicated sidebar palette entries — `category-open` /
    // `category-close` are piano tones (step 3 P5 → step 0 root) instead
    // of the generic `toggle-on/off` so the sidebar plays as a small
    // musical phrase. The default `click-generic` from the global
    // event-router is suppressed via `data-no-sound="true"` on the
    // trigger so we don't double-emit.
    const next = !isOpen;
    sonify("ui", next ? "category-open" : "category-close");
    setOpenCategories((prev) => ({ ...prev, [category]: next }));
  };

  // The section holding the page you're on opens and is marked current.
  const activeSectionId = getSectionForTool(getToolByPath(pathname ?? "")?.id ?? "")?.id;
  // Shelved tools ("More tools") are left out until the visitor shows them.
  const { byId: visibleTools, shelfCount, showAll: showAllTools } = useToolVisibility();

  // Single handler shared by every Link in the sidebar (brand, meta
  // links, tool links). Emits the piano `sidebar-nav` tone — step 2
  // (maj3) of the pentatonic, sitting harmonically between the
  // category-open (P5) and category-close (root) tones. Combined,
  // clicking around the sidebar plays a small musical sequence rather
  // than the generic synth clicks. Pairs with `data-no-sound="true"`
  // on the Link to suppress the global click router's contribution.
  const handleNavClick = useCallback(() => {
    sonify("ui", "sidebar-nav");
    onClose?.();
  }, [onClose]);

  // A collapse still waiting for a page change is dropped with the rail.
  useEffect(() => () => pendingCollapseRef.current?.(), []);

  const collapseUnlessHovered = useCallback(() => {
    pendingCollapseRef.current = null;
    // The browser's own hover state too: a leave during the hold may have no
    // matching enter if the pointer never moved.
    let hovered = hoveredRef.current;
    try {
      hovered ||= asideRef.current?.matches(":hover") === true;
    } catch {
      // A browser that cannot answer: the tracked state stands.
    }
    if (!hovered) setHoverExpanded(false);
  }, []);

  // Close the mobile drawer on route change.
  useEffect(() => {
    if (mobileOpen) onClose?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // BUG-C2: counter-based body-scroll lock. The prior pattern
  // snapshotted `document.body.style.overflow` on open and restored
  // it on close — but Radix dialogs/sheets ALSO mutate body.overflow
  // for their own scroll-lock. A sidebar→dialog→close-sidebar sequence
  // would have the sidebar's cleanup restore the pre-sidebar "", then
  // the dialog's later restore writes the wrong cached value. Use a
  // shared counter on window so every scroll-lock owner adds/removes
  // a refcount, and the live lock state is `count > 0`.
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!mobileOpen) return;
    type W = Window & {
      __scrollLockCount?: number;
      __scrollLockPrev?: string;
    };
    const w = window as W;
    if ((w.__scrollLockCount ?? 0) === 0) {
      w.__scrollLockPrev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    w.__scrollLockCount = (w.__scrollLockCount ?? 0) + 1;
    return () => {
      w.__scrollLockCount = Math.max(0, (w.__scrollLockCount ?? 1) - 1);
      if (w.__scrollLockCount === 0) {
        document.body.style.overflow = w.__scrollLockPrev ?? "";
        delete w.__scrollLockPrev;
      }
    };
  }, [mobileOpen]);

  // Escape key closes the mobile drawer.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen, onClose]);

  // BUG-C3: mobile drawer focus management. On open, capture the
  // trigger (whatever was focused before — the hamburger button) and
  // move focus into the drawer. While the drawer is open, trap Tab
  // inside it. On close, restore focus to the original trigger.
  // Without this, keyboard / SR users tab past the drawer into the
  // backdrop DOM, and closing leaves focus on `<body>` (WCAG 2.4.3
  // failure).
  // Below md the closed drawer is only translated off-screen, so its
  // ~100 links stayed in the tab order and the accessibility tree ahead of
  // the page (also at 400% desktop zoom). `inert` removes them while it's
  // closed. React 18 has no boolean `inert` prop, so set the attribute.
  const isDesktop = useMediaQuery("(min-width: 768px)");
  useEffect(() => {
    const aside = asideRef.current;
    if (!aside) return;
    if (!isDesktop && !mobileOpen) aside.setAttribute("inert", "");
    else aside.removeAttribute("inert");
  }, [isDesktop, mobileOpen]);

  // From md Amr stands clear of the rail on his left: its right edge goes on
  // <html> as it pins, widens on hover or meets a notch (lib/layout/amr-sheet).
  useEffect(() => {
    const aside = asideRef.current;
    if (!isDesktop || !aside || typeof ResizeObserver !== "function") return;
    const root = document.documentElement.style;
    const ro = new ResizeObserver(() => {
      const { right, width } = aside.getBoundingClientRect();
      // Not drawn (presentation mode hides it): no rail.
      if (width) root.setProperty(APP_RAIL_VAR, `${right}px`);
      else root.removeProperty(APP_RAIL_VAR);
      document.dispatchEvent(new Event(APP_RAIL_EVENT));
    });
    ro.observe(aside, { box: "border-box" });
    return () => {
      ro.disconnect();
      root.removeProperty(APP_RAIL_VAR);
    };
  }, [isDesktop]);

  useEffect(() => {
    if (!mobileOpen) return;
    if (typeof document === "undefined") return;
    const aside = asideRef.current;
    if (!aside) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    // Defer one frame so the drawer is painted before we move focus,
    // matching the focus-trap hook's convention.
    const raf = requestAnimationFrame(() => {
      const focusable = aside.querySelectorAll<HTMLElement>(
        'a[href],button:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex="-1"])'
      );
      const first = focusable[0];
      if (first) first.focus();
      else {
        aside.setAttribute("tabindex", "-1");
        aside.focus();
      }
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const focusable = Array.from(
        aside.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);
      if (focusable.length === 0) {
        e.preventDefault();
        aside.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey) {
        if (active === first || !aside.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (active === last || !aside.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey, true);
      if (
        previouslyFocused &&
        document.contains(previouslyFocused) &&
        typeof previouslyFocused.focus === "function"
      ) {
        previouslyFocused.focus();
      }
    };
  }, [mobileOpen]);

  return (
    <>
      {/* Mobile backdrop — a mouse/touch shortcut for closing the drawer;
          keyboard users have Escape and the close button, so it stays out
          of the accessibility tree. */}
      <div
        role="presentation"
        data-sidebar-scrim=""
        className={cn(
          "md:hidden fixed inset-0 z-[101] bg-bg/70 transition-opacity duration-medium",
          mobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        ref={asideRef}
        data-chrome="sidebar"
        aria-label="Primary navigation"
        // The open phone menu changes pages instantly (lib/motion/page-transition).
        data-vt-instant={mobileOpen ? "" : undefined}
        // A page can open the drawer from md too, where it has the screen to
        // itself (a landscape phone's Canvas board: globals.css).
        data-drawer-open={mobileOpen ? "" : undefined}
        // Auto-hide reveal: when the persisted state is collapsed (rail
        // mode), hovering the rail temporarily expands the tree as an
        // overlay. Leaving the area collapses back to the rail. We don't
        // change `collapsed` itself so the user's pinned preference is
        // preserved. Touch users get no hover effect — they can pin via
        // the chevron at the bottom, or use the mobile drawer flow. Not
        // with a button held either: a mouse carrying something past the
        // rail (Amr in a drag, a text selection) leaves it still, so Amr is
        // never carried under it and lands clear of it.
        onPointerEnter={(e) => {
          hoveredRef.current = true;
          if (e.pointerType === "mouse" && !e.buttons && collapsed) setHoverExpanded(true);
        }}
        onPointerLeave={() => {
          hoveredRef.current = false;
          // While a page change runs, collapse once it ends, and only if the
          // pointer has not come back by then.
          if (!isPageTransitionRunning()) setHoverExpanded(false);
          else pendingCollapseRef.current ??= afterPageTransition(collapseUnlessHovered);
        }}
        className={cn(
          // Shared layout: solid paper, one ink line down the edge.
          "flex flex-col bg-bg2 border-r border-border transition-all duration-slow ease-spring overflow-hidden overscroll-contain-strict",
          // Mobile portrait: off-canvas fixed drawer; 80 vw with a 18 rem
          // (288 px) cap so the user can still see the underlying page
          // edge and tap to dismiss.
          // Above the sticky header (z-100), which would show through the open drawer.
          "fixed top-0 left-0 bottom-0 z-[102] w-[80vw] max-w-[18rem] pl-safe",
          // Mobile landscape: shrink to 60 vw / 14 rem so a 568 × 320 px
          // device still leaves usable content area when the drawer is
          // open. Without this, the user could only see ~64 px of content.
          "[@media(max-width:767px)_and_(orientation:landscape)]:w-[55vw]",
          "[@media(max-width:767px)_and_(orientation:landscape)]:max-w-[14rem]",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
          // Desktop: inline, sticky, reveal. Width swaps between rail
          // (64 px) and full (256 px) — the `transition-all` on the
          // shared layout above smooths the swap. Hover-expand uses the
          // same width change so the page content stays in step.
          // It keeps `pl-safe` from md and grows by that inset: md covers
          // every landscape iPhone, whose notch would otherwise sit over
          // the rail's icons (the inset is 0 everywhere else). The drawer's
          // 18 rem cap goes at md: it would clamp the pinned-open width
          // (256 px + a 47-59 px inset) and squeeze the labels beside the
          // notch. (The md widths alone never reached 18 rem.)
          "md:static md:translate-x-0 md:top-0 md:h-screen md:sticky md:max-w-none",
          expanded
            ? "md:w-[calc(16rem+env(safe-area-inset-left))]"
            : "md:w-[calc(4rem+env(safe-area-inset-left))]"
        )}
      >
        {/* Brand */}
        <div className="flex items-center gap-3 px-4 py-4 md:py-5 border-b border-border pt-[max(1rem,env(safe-area-inset-top))]">
          <Link
            href="/"
            onClick={handleNavClick}
            data-no-sound="true"
            className="flex items-center gap-3 min-w-0 pointer-coarse:min-h-11"
          >
            <div
              data-sidebar-logo="true"
              className="flex-shrink-0 w-8 h-8 rounded-xl overflow-hidden"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/AT.svg"
                // Expanded, the visible wordmark names the link; a matching
                // alt would make it read "Agile Toolkit Agile Toolkit".
                alt={expanded ? "" : "Agile Toolkit"}
                width={32}
                height={32}
                className="w-full h-full object-cover"
              />
            </div>
            {expanded && (
              <span className="text-base md:text-lg font-bold text-text whitespace-nowrap animate-fade-in">
                Agile Toolkit
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            data-no-sound="true"
            // From md too while it's open as a drawer (a phone's board on its side).
            className={cn(
              "ml-auto w-11 h-11 rounded-lg flex items-center justify-center text-sub hover:text-text hover:bg-accent/5",
              !mobileOpen && "md:hidden"
            )}
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-3 px-2 overscroll-contain">
          {/* Activity meta links — always visible, above categories */}
          <div className="space-y-0.5 mb-3 pb-3 border-b border-border">
            {[
              { href: "/sprint", label: "Sprint", icon: Compass },
              { href: "/history", label: "History", icon: History },
              { href: "/insights", label: "My activity", icon: Activity },
              { href: "/team", label: "Team", icon: Users },
            ].map(({ href, label, icon: Icon }) => {
              const isActive = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={handleNavClick}
                  data-no-sound="true"
                  className={cn(
                    "group flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition-all duration-default ease-spring relative overflow-hidden min-h-[40px] pointer-coarse:min-h-11",
                    isActive
                      ? "bg-accent/10 text-accent"
                      : "text-sub hover:text-text hover:bg-accent/5",
                    !expanded && "md:justify-center"
                  )}
                  aria-current={isActive ? "page" : undefined}
                >
                  <Icon
                    className={cn(
                      "w-4 h-4 flex-shrink-0",
                      isActive ? "text-accent" : "text-sub group-hover:text-text"
                    )}
                    aria-hidden="true"
                  />
                  {expanded ? (
                    <span className="truncate font-medium">{label}</span>
                  ) : (
                    // Rail mode: icon only, so name the link for assistive tech.
                    <span className="sr-only">{label}</span>
                  )}
                  {isActive && (
                    <div
                      className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-accent"
                      aria-hidden="true"
                    />
                  )}
                </Link>
              );
            })}
          </div>
          {/* Favorites + Recent — only render when non-empty so an unsigned-in
              first-visit doesn't show two empty rails. Each is a Collapsible
              that piggybacks on the same openCategories map for persistence
              via the '__favorites__' / '__recent__' sentinel keys. In rail
              mode (md+, collapsed) the trigger hides and the tools always
              show as icons, matching the category sections. */}
          {(favoriteTools.length > 0 || recentTools.length > 0) && (
            <div className="space-y-0.5 mb-3 pb-3 border-b border-border">
              {favoriteTools.length > 0 && (
                <Collapsible
                  open={!expanded || !!openCategories["__favorites__"]}
                  onOpenChange={() => toggleCategory("__favorites__")}
                  data-no-sound="true"
                >
                  {expanded && (
                    <CollapsibleTrigger
                      data-no-sound="true"
                      className={cn(
                        "flex items-center w-full px-3 py-2 text-xs font-semibold text-sub hover:text-text transition-colors rounded-lg gap-2",
                        SECTION_TRIGGER_TOUCH
                      )}
                    >
                      <Star className="w-3 h-3 text-accent-amber" aria-hidden="true" />
                      <span className="truncate">Favorites</span>
                      <ChevronDown
                        className={cn(
                          "ml-auto w-3 h-3 transition-transform duration-default",
                          openCategories["__favorites__"] ? "rotate-180" : "rotate-0"
                        )}
                        aria-hidden="true"
                      />
                    </CollapsibleTrigger>
                  )}
                  <CollapsibleContent className="space-y-0.5">
                    {favoriteTools.map((tool) => (
                      <SidebarToolLink
                        key={tool.id}
                        tool={tool}
                        isActive={pathname === tool.path}
                        expanded={expanded}
                        onNavClick={handleNavClick}
                      />
                    ))}
                  </CollapsibleContent>
                </Collapsible>
              )}
              {recentTools.length > 0 && (
                <Collapsible
                  open={!expanded || !!openCategories["__recent__"]}
                  onOpenChange={() => toggleCategory("__recent__")}
                  data-no-sound="true"
                >
                  {expanded && (
                    <CollapsibleTrigger
                      data-no-sound="true"
                      className={cn(
                        "flex items-center w-full px-3 py-2 text-xs font-semibold text-sub hover:text-text transition-colors rounded-lg gap-2",
                        SECTION_TRIGGER_TOUCH
                      )}
                    >
                      <Clock className="w-3 h-3 text-accent" aria-hidden="true" />
                      <span className="truncate">Recent</span>
                      <ChevronDown
                        className={cn(
                          "ml-auto w-3 h-3 transition-transform duration-default",
                          openCategories["__recent__"] ? "rotate-180" : "rotate-0"
                        )}
                        aria-hidden="true"
                      />
                    </CollapsibleTrigger>
                  )}
                  <CollapsibleContent className="space-y-0.5">
                    {recentTools.map((tool) => (
                      <SidebarToolLink
                        key={tool.id}
                        tool={tool}
                        isActive={pathname === tool.path}
                        expanded={expanded}
                        onNavClick={handleNavClick}
                      />
                    ))}
                  </CollapsibleContent>
                </Collapsible>
              )}
            </div>
          )}
          {SECTIONS.map((section) => {
            const sectionTools = section.toolIds.flatMap((id) => visibleTools.get(id) ?? []);
            if (sectionTools.length === 0) return null;
            const isActiveSection = section.id === activeSectionId;

            // Rail mode: one icon per job instead of all 110 tool icons.
            // Clicking pins the sidebar open on that section.
            if (!expanded) {
              return (
                <button
                  key={section.id}
                  type="button"
                  data-no-sound="true"
                  onClick={() => {
                    setOpenCategories((prev) => ({ ...prev, [section.id]: true }));
                    setCollapsed(false);
                  }}
                  aria-label={`${section.label}, ${sectionTools.length} tools`}
                  aria-current={isActiveSection ? "true" : undefined}
                  title={section.label}
                  className={cn(
                    "flex w-full items-center justify-center rounded-lg py-2.5 pointer-coarse:min-h-11 transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                    isActiveSection
                      ? "bg-accent/10 text-accent"
                      : "text-sub hover:bg-accent/10 hover:text-text"
                  )}
                >
                  <span className="flex" style={paintedIn(SECTION_TONE[section.id])}>
                    <HeadingIcon icon={section.icon} seed={section.id} className="text-current" />
                  </span>
                </button>
              );
            }

            const isOpen = openCategories[section.id] ?? isActiveSection;
            return (
              <Collapsible
                key={section.id}
                open={isOpen}
                onOpenChange={() => toggleCategory(section.id, isOpen)}
                // CRITICAL: the global event-router has a MutationObserver
                // on [data-state] attribute changes that emits `state-open`
                // / `state-close` (a chord at default velocity 1.0). Radix
                // flips data-state on BOTH the trigger AND the
                // CollapsibleContent, and `data-no-sound` on the trigger
                // alone doesn't suppress the Content's mutation (Content
                // is a sibling of the trigger, so isSuppressed's parent
                // walk never reaches it). Putting the attribute on the
                // Root catches both — Radix forwards arbitrary data-*
                // props to the rendered div, so the isSuppressed walk
                // from either child finds it.
                data-no-sound="true"
              >
                <CollapsibleTrigger
                  // Suppress the loud `click-generic` sound that the
                  // global event-router would otherwise emit. The
                  // toggleCategory handler emits the piano category-open
                  // / category-close tones instead.
                  data-no-sound="true"
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors",
                    SECTION_TRIGGER_TOUCH,
                    isActiveSection ? "text-accent" : "text-sub hover:text-text"
                  )}
                >
                  <span className="flex shrink-0" style={paintedIn(SECTION_TONE[section.id])}>
                    <HeadingIcon
                      icon={section.icon}
                      seed={section.id}
                      className="h-3.5 w-3.5 text-current"
                    />
                  </span>
                  <span className="truncate">{section.label}</span>
                  <ChevronDown
                    className={cn(
                      // Rotate the chevron 180° when the section is open
                      // so users get a visual confirmation that clicking
                      // toggled the state.
                      "ml-auto h-3 w-3 transition-transform duration-default",
                      isOpen ? "rotate-180" : "rotate-0"
                    )}
                    aria-hidden="true"
                  />
                </CollapsibleTrigger>
                <CollapsibleContent className="space-y-0.5">
                  {sectionTools.map((tool) => (
                    <SidebarToolLink
                      key={tool.id}
                      tool={tool}
                      isActive={pathname === tool.path}
                      expanded={expanded}
                      onNavClick={handleNavClick}
                    />
                  ))}
                </CollapsibleContent>
              </Collapsible>
            );
          })}
          {/* The "More tools" shelf (lib/tools/catalog): off-audience tools,
              reachable here and switchable back into the lists. */}
          {shelfCount > 0 && (
            <Link
              href="/more-tools"
              onClick={handleNavClick}
              data-no-sound="true"
              aria-current={pathname === "/more-tools" ? "page" : undefined}
              title={expanded ? undefined : "More tools"}
              className={cn(
                "mt-3 flex min-h-[40px] pointer-coarse:min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-colors",
                !expanded && "justify-center",
                pathname === "/more-tools"
                  ? "bg-accent/10 text-accent"
                  : "text-sub hover:bg-accent/5 hover:text-text"
              )}
            >
              <Archive className="h-4 w-4 shrink-0" aria-hidden="true" />
              {expanded ? (
                <span className="truncate">
                  {showAllTools ? "All tools shown" : `More tools (${shelfCount})`}
                </span>
              ) : (
                <span className="sr-only">More tools</span>
              )}
            </Link>
          )}
        </nav>

        {/* Collapse toggle — desktop only, and not on the drawer */}
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          data-no-sound="true"
          className={cn(
            "hidden items-center justify-center",
            "w-full py-3 pointer-coarse:min-h-11 border-t border-border",
            "text-sub hover:text-accent",
            "transition-all duration-default ease-spring",
            !mobileOpen && "md:flex"
          )}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <ChevronLeft
            className={cn(
              "w-4 h-4 transition-transform duration-medium ease-spring",
              collapsed && "rotate-180"
            )}
            aria-hidden="true"
          />
        </button>

        {/* Footer */}
        {expanded && (
          <div className="px-4 pb-3 pt-2 pb-safe border-t border-border md:border-t-0 md:pb-3">
            <p className="text-xs text-sub text-center">
              Built by{" "}
              <a
                href={SITE_OWNER.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent hover:underline"
              >
                {SITE_OWNER.name}
              </a>
            </p>
            {/* What leaves a visitor's browser, and how to get in touch. It stands
                alone on its line, so it gets the 44px touch height. */}
            <p className="text-xs text-center">
              <Link
                href={PRIVACY_PATH}
                onClick={handleNavClick}
                data-no-sound="true"
                aria-current={pathname === PRIVACY_PATH ? "page" : undefined}
                className={cn("text-accent hover:underline", TOUCH_LINK)}
              >
                {PRIVACY_TITLE}
              </Link>
            </p>
          </div>
        )}
      </aside>
    </>
  );
}
