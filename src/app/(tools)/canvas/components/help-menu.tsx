"use client";

import { BookOpen, CircleHelp, Compass, Keyboard, Star } from "lucide-react";
import dynamic from "next/dynamic";
import { part } from "@/components/shared/page-part";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { HowItWorks } from "@/components/tool-frame/how-it-works";
import { RelatedTools } from "@/components/tool-frame/related-tools";
import { useToolPrefs } from "@/lib/tools/tool-prefs";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { BAR_BUTTON, MenuRow, useAfterMenu } from "./bar-parts";
import { useBoardPortal } from "./board-portal-host";
import { CanvasSheet } from "./canvas-sheet";

// Client-only, as in ToolPageWrapper: they import most tools' stores.
const InsightsEngine = dynamic(
  part(() => import("@/components/shared/insights-engine").then((m) => m.InsightsEngine), {
    quiet: true,
  }),
  { ssr: false }
);
const NextStepCard = dynamic(
  part(() => import("@/components/tool-frame/next-step").then((m) => m.NextStepCard), {
    quiet: true,
  }),
  { ssr: false }
);

/**
 * Help, at the end of the bottom-right bar: what a tool's page shows around
 * it (How this works, the next step, related tools, the star), for a board
 * that is the whole page. The two panels it opens are the board's sheets
 * "howItWorks" and "nextStep" (HelpSheets).
 */
export function HelpMenu() {
  const openSheet = useBoardChromeStore((s) => s.openSheet);
  const { isFavorite, toggleFavorite } = useToolPrefs();
  const favorite = isFavorite("canvas");
  const portal = useBoardPortal();
  const { buttonRef, after, onCloseAutoFocus } = useAfterMenu();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button ref={buttonRef} type="button" aria-label="Help" title="Help" className={BAR_BUTTON}>
          <CircleHelp className="h-4 w-4" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="end"
        sideOffset={8}
        container={portal ?? undefined}
        className="w-[16rem] border-border bg-surface"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <MenuRow icon={BookOpen} onSelect={after(() => openSheet("howItWorks"))}>
          How Canvas works
        </MenuRow>
        <MenuRow
          icon={Keyboard}
          onSelect={after(() => openSheet("shortcuts"))}
          end={<DropdownMenuShortcut>?</DropdownMenuShortcut>}
        >
          Keyboard shortcuts
        </MenuRow>
        <MenuRow icon={Compass} onSelect={after(() => openSheet("nextStep"))}>
          Next step and related tools
        </MenuRow>
        <MenuRow icon={Star} onSelect={() => toggleFavorite("canvas")}>
          {favorite ? "Remove from favorites" : "Add to favorites"}
        </MenuRow>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The panels Help opens. */
export function HelpSheets() {
  const sheet = useBoardChromeStore((s) => s.sheet);
  const closeSheet = useBoardChromeStore((s) => s.closeSheet);
  if (sheet === "howItWorks") {
    return (
      <CanvasSheet
        open
        onOpenChange={(open) => {
          if (!open) closeSheet("howItWorks");
        }}
        size="full"
        title={
          <>
            <BookOpen className="h-4 w-4 text-accent" aria-hidden="true" />
            How Canvas works
          </>
        }
        label="How Canvas works"
        closeLabel="Close how Canvas works"
        escapeAnywhere
        panelClassName="w-[min(24rem,calc(100vw-1.5rem))]"
        bodyClassName="p-4"
        data-testid="how-it-works-sheet"
      >
        <HowItWorks toolId="canvas" plain />
      </CanvasSheet>
    );
  }
  if (sheet === "nextStep") {
    return (
      <CanvasSheet
        open
        onOpenChange={(open) => {
          if (!open) closeSheet("nextStep");
        }}
        size="full"
        title={
          <>
            <Compass className="h-4 w-4 text-accent" aria-hidden="true" />
            Next step and related tools
          </>
        }
        label="Next step and related tools"
        closeLabel="Close next step and related tools"
        escapeAnywhere
        panelClassName="w-[min(24rem,calc(100vw-1.5rem))]"
        bodyClassName="space-y-4 p-3"
        data-testid="next-step-sheet"
      >
        <InsightsEngine toolId="canvas" limit={2} />
        <NextStepCard toolId="canvas" />
        <RelatedTools toolId="canvas" stacked />
      </CanvasSheet>
    );
  }
  return null;
}
