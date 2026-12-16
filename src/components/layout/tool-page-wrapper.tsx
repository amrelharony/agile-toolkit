"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ToolHistoryDrawer } from "@/components/history/tool-history-drawer";
import { UndoRedoControls } from "@/components/history/undo-redo-controls";
import { SavedChip } from "@/components/data/saved-chip";
import { HowItWorks } from "@/components/tool-frame/how-it-works";
import { RelatedTools } from "@/components/tool-frame/related-tools";
import { PresentButton } from "@/components/presentation/presentation-mode";
import { FavoriteButton } from "@/components/tool-frame/favorite-button";
import { InkArt } from "@/components/ink/ink-art";
import { useToolArt } from "@/components/ink/tool-art-context";
import type { InkDrawing } from "@/lib/ink/types";
import type { NextStepPage } from "@/components/tool-frame/next-step-page";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { growFrom } from "@/lib/motion/grow-from";
import { isFrameLanding, takeGrowSpot } from "@/lib/motion/page-transition";
import { cn } from "@/lib/utils";

// Only a tool's own page (toolId) shows these. The insight and next-step
// rules import most tools' stores between them: about 190 kB gzipped that a
// page without a toolId (the comics, the book, VIP) used to download and parse
// before it could respond. Both render nothing until this browser's workspace
// has loaded, so loading them on the client only leaves the server HTML as it
// was. "How this works" is in that HTML, so it stays static: server-rendered
// behind next/dynamic, hydration would leave it for later, and an early context
// update (auth settling) would swap it for an empty fallback until its chunk
// came, moving the tool up and back down. Its own code is small; the guide
// text reaches it as data from the tool's route layout, so it is in that HTML
// too (components/tool-frame/tool-guide.tsx).
const InsightsEngine = dynamic(
  () => import("@/components/shared/insights-engine").then((m) => m.InsightsEngine),
  { ssr: false }
);
const NextStepCard = dynamic(
  () => import("@/components/tool-frame/next-step").then((m) => m.NextStepCard),
  { ssr: false }
);

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The board layout on a compact board (`layout="board"`): no padding or
 * width cap (the board runs edge to edge under the app header), and no
 * rise. `!`: the container's own padding is a component class, and the
 * rise is a motion-safe animation.
 */
export const BOARD_LAYOUT_ROOT =
  "compact-board:!p-0 compact-board:!max-w-none compact-board:!animate-none";
/** What a compact board hides from the first paint (display: none). */
export const BOARD_LAYOUT_HIDDEN = "compact-board:!hidden";
/** The page's one heading on a compact board, for screen readers only. */
export const BOARD_LAYOUT_TITLE = "sr-only hidden compact-board:block";

/** The page layout's own markup; in the board layout, wrapped so a compact board can hide it. */
function BoardHidden({ board, children }: { board: boolean; children: React.ReactNode }) {
  if (!board) return <>{children}</>;
  return <div className={BOARD_LAYOUT_HIDDEN}>{children}</div>;
}

interface ToolPageWrapperProps {
  title: string;
  description: string;
  category?: string;
  toolId?: string;
  showInsights?: boolean;
  /** Hide the per-tool history drawer (defaults to on when toolId is set). */
  showHistory?: boolean;
  /**
   * The header's spot drawing (lib/ink/drawings). Defaults to the tool's own
   * drawing, which its route layout provides (components/ink/tool-art.tsx); a
   * page outside a tool's route (the comic, the book, VIP) passes its own.
   * `null` leaves the header without one.
   */
  art?: InkDrawing | null;
  /**
   * "board": the tool is a board that becomes the whole page on a phone
   * (the `compact-board:` variant: the canvas). There the page loses its
   * padding, its header panel (one sr-only h1 stays) and the cards around
   * the tool (How this works, insights, the next step, related tools),
   * which the board's own menu offers instead. Hidden by CSS for the
   * first paint, then not mounted at all once hydration knows. Wider
   * screens get the page layout as ever. "page" (the default) leaves
   * every other tool exactly as it was.
   */
  layout?: "page" | "board";
  /**
   * What the page shows that its next-step rule can't read from the
   * workspace (components/tool-frame/next-step-page): an example held in
   * the page's own state (`preview`), or the tool's own data for the rule
   * (`data`). Left out, the card shows the workspace's step as ever.
   */
  nextStep?: NextStepPage;
  children: React.ReactNode;
}

/**
 * Universal wrapper for every tool page.
 *
 * Mobile-first layout decisions:
 *
 *   - Container: `.container-tool` provides fluid padding (12 → 16 → 24 →
 *     32 px) and a 1280-px max width so the hero never sits oddly
 *     centred on ultrawide monitors.
 *   - Heading: uses Tailwind's fluid clamp() scale (`text-fluid-h2`) so
 *     the title scales smoothly between mobile and desktop without
 *     dragging in three separate breakpoint utilities.
 *   - Toolbar: stacks below the title and description on viewports
 *     narrower than 64em, and from there up floats to the right of the
 *     title. The toolbar never shrinks: star, Present, the saved chip and
 *     History are about 420 px for a visitor. Beside the title from 640 px
 *     (`sm:`), it left the title 36 to 92 px on a tablet, so the title ran
 *     under the toolbar and the description went one word per line.
 *     The breakpoint is in em, not `lg:`'s 1024px. An em in a media query
 *     is the browser's default text size, so 64em is 1024 px at the usual
 *     16 px and 2048 px when a reader doubles their text, as the toolbar
 *     itself doubles. A px breakpoint put a toolbar twice as wide beside
 *     the title and laid the page out wider than the screen.
 *   - Description: capped at `max-w-prose` (≈ 65ch) so wide monitors get
 *     readable line lengths instead of single 200-char lines.
 *   - Entrance: a CSS translate-only rise. It used to be a framer-motion
 *     fade from `opacity: 0`, which the server rendered into the HTML, so
 *     every tool page stayed invisible until the JS bundle hydrated. The
 *     rise leaves no transform behind once it ends (fill `backwards`, see
 *     tailwind.config.ts): a leftover transform made this div the
 *     containing block for every `position: fixed` element inside a tool,
 *     so on a scrolled page drag overlays drew off-screen and drops missed.
 *     Don't add a transform, filter or `will-change` to this div for the
 *     same reason.
 *   - Art: a hand-inked spot drawing (components/ink) beside the title, in a
 *     fixed box (44 → 64 → 80 px) that's in the server HTML, so nothing moves
 *     when it inks itself in. The header is its `.ink-host`: hovering it with
 *     a mouse makes the line boil.
 *   - Large text: stacked (below 64em), a title left less than 8rem beside
 *     the drawing moves under it, and a word wider than its line breaks.
 *     At 200% text on a phone the drawing took 40% of the row and nearly
 *     every tool's title had a word that ran off the screen. At 100% the
 *     title always has the room and no word is that wide, so neither ever
 *     happens; beside the toolbar (64em up) words stay whole as before.
 *   - Layering: `isolate` keeps the stacking context the leftover transform
 *     used to give this div, without making it a containing block for fixed
 *     elements. A tool's own z-indexes (the canvas's pins, selection handles
 *     and property panel sit at 9990-10000) stay inside the page, under the
 *     sticky header, Amr, and dialogs and menus portalled to <body>.
 *   - Arrival from a card (lib/motion/page-transition.ts): the header is the
 *     `data-vt-target` a tapped card's frame grows into. When that frame
 *     lands, it is the entrance, so the root leaves the rise out (decided
 *     once, on the first render; a later render never brings it back, or the
 *     page would jump after the frame landed). When no view transition
 *     carried the frame, the header grows from the card's spot instead
 *     (lib/motion/grow-from.ts), alongside the rise. The server render is
 *     unchanged.
 *   - Board layout (`layout="board"`, see the prop): on a compact board the
 *     root also drops the rise, so no transform runs while the board, the
 *     whole page there, lays out its fixed sheets and measures itself.
 */
export function ToolPageWrapper({
  title,
  description,
  toolId,
  showInsights = true,
  showHistory = true,
  art,
  layout = "page",
  nextStep,
  children,
}: ToolPageWrapperProps) {
  const board = layout === "board";
  // After hydration only (false on the server and the first render): the
  // cards around a compact board are unmounted then; CSS hid them till now.
  const compact = useCompactBoard();
  const pageCards = !(board && compact);
  const showToolbar = showHistory && Boolean(toolId);
  const toolArt = useToolArt();
  const drawing = art === undefined ? toolArt : (art ?? undefined);
  const headerRef = useRef<HTMLElement>(null);
  const [frameLanded] = useState(isFrameLanding);

  useIsomorphicLayoutEffect(() => {
    let live = true;
    // Next puts the new page's scroll in place later in this same commit (its
    // scroll handler wraps the page, so it runs after this effect). A
    // microtask runs once the commit is done and before the first paint, and
    // never waits for a frame, which a held page change would pause.
    queueMicrotask(() => {
      const header = headerRef.current;
      if (!live || !header) return;
      const spot = takeGrowSpot();
      if (spot) growFrom(header, spot);
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <div
      className={cn(
        "container-tool isolate",
        !frameLanded && "motion-safe:animate-rise",
        board && BOARD_LAYOUT_ROOT
      )}
    >
      {/* A compact board's only heading: its header panel is hidden. */}
      {board && <h1 className={BOARD_LAYOUT_TITLE}>{title}</h1>}
      {/* Header row — title + toolbar */}
      <header
        ref={headerRef}
        data-vt-target=""
        className={cn(
          "panel ink-host mb-4 sm:mb-6 flex flex-col [@media(min-width:64em)]:flex-row [@media(min-width:64em)]:items-start gap-3 sm:gap-4 px-4 py-4 sm:px-6 sm:py-5",
          board && BOARD_LAYOUT_HIDDEN
        )}
      >
        {/* Large text: see the doc comment. */}
        <div className="flex flex-1 min-w-0 items-start gap-3 sm:gap-4 [@media_not_all_and_(min-width:64em)]:flex-wrap">
          {drawing && (
            <InkArt
              drawing={drawing}
              boil
              className="h-11 w-11 shrink-0 sm:h-16 sm:w-16 lg:h-20 lg:w-20"
            />
          )}
          <div className="flex-1 min-w-0 [@media_not_all_and_(min-width:64em)]:min-w-[min(8rem,100%)] [@media_not_all_and_(min-width:64em)]:break-words">
            <h1 className="font-display font-bold text-text leading-tight text-fluid-h2 mb-1 sm:mb-2">
              {title}
            </h1>
            <p className="text-fluid-body text-sub max-w-prose">{description}</p>
          </div>
        </div>
        {toolId && (
          <div data-chrome="tool-toolbar" className="shrink-0 flex items-center gap-2 flex-wrap">
            <FavoriteButton toolId={toolId} toolName={title} />
            <PresentButton />
            {/* Where this tool's data lives, and the way to back it up. */}
            <SavedChip />
            {showToolbar && (
              <div
                className="flex items-center gap-2"
                // "group", not "toolbar": a toolbar promises arrow-key movement
                // between its controls, which this row doesn't implement.
                role="group"
                aria-label="Tool history controls"
              >
                <UndoRedoControls toolId={toolId} />
                <ToolHistoryDrawer toolId={toolId} />
              </div>
            )}
          </div>
        )}
      </header>

      {pageCards && toolId && (
        <BoardHidden board={board}>
          <HowItWorks toolId={toolId} />
        </BoardHidden>
      )}
      {pageCards && showInsights && toolId && (
        <div data-chrome="insights" className={board ? BOARD_LAYOUT_HIDDEN : undefined}>
          <InsightsEngine toolId={toolId} limit={2} />
        </div>
      )}
      {children}
      {pageCards && toolId && (
        <BoardHidden board={board}>
          <NextStepCard toolId={toolId} page={nextStep} />
        </BoardHidden>
      )}
      {pageCards && toolId && (
        <BoardHidden board={board}>
          <RelatedTools toolId={toolId} />
        </BoardHidden>
      )}
    </div>
  );
}
