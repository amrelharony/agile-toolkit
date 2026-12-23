"use client";

import { EyeOff, Play, Sparkles, Timer, Vote } from "lucide-react";
import { cn } from "@/lib/utils";
import { keepBoardFocus } from "@/lib/whiteboard/keyboard";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { startingFrame } from "../lib/starting-frame";
import { useCanvasStore } from "../use-canvas-store";
import { useAiPanel } from "../hooks/use-ai-panel";
import type { BoardAction } from "../hooks/use-board-actions";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useOpenBoardPresence } from "../hooks/use-board-presence";
import { useIsFacilitator } from "../hooks/use-board-session";
import { openDotVoteSheet } from "../hooks/use-dot-vote";
import { openPrivateWritingSheet } from "../hooks/use-private-writing";
import type { VoiceInput } from "../hooks/use-voice-input";
import {
  BAR,
  BAR_BUTTON,
  BAR_WORDS,
  BarDivider,
  BarMenuButton,
  MenuRow,
  useAfterMenu,
} from "./bar-parts";
import { useBoardPortal } from "./board-portal-host";
import { PresenceStack } from "./board-top-bar";
import { VoiceTrigger } from "./voice-input-button";

/** Marks the Present button: focus comes back to it when the slides end (canvas-client). */
export const PRESENT_BUTTON_ATTR = "data-board-present";

/**
 * The session's card, top right on a wider board: who's here (the People
 * sheet: follow, bring everyone here, spotlight), the board's mic, the AI
 * insights and prompts, the Session menu (its facilitators': the timer,
 * the dot vote, private writing), Present and Share. A viewer or a
 * commenter gets the people and Present. In a narrow row the words go and
 * the icons stay.
 */
export function SessionBar({
  mode,
  voice,
  share,
}: {
  mode: "editor" | "commenter" | "viewer";
  /** The board's one dictation (Phase 33): its mic on this layout. */
  voice?: VoiceInput;
  share: BoardAction;
}) {
  const editor = mode === "editor";
  const presence = useOpenBoardPresence();
  const peers = presence?.snapshot.peers ?? [];
  const facilitator = useIsFacilitator();
  const { open: aiOpen, toggle: toggleAi } = useAiPanel();
  const setPresentationFrameIndex = useCanvasStore((s) => s.setPresentationFrameIndex);
  const openSheet = useBoardChromeStore((s) => s.openSheet);
  const portal = useBoardPortal();
  const { buttonRef, after, onCloseAutoFocus } = useAfterMenu();
  const ShareIcon = share.icon;

  return (
    <div
      role="group"
      aria-label="Session"
      className={cn(BAR, "shrink-0")}
      data-canvas-export-ignore="true"
      data-board-chrome="top"
    >
      {peers.length > 0 && (
        <>
          <PresenceStack peers={peers} onOpen={() => openSheet("people")} />
          <BarDivider />
        </>
      )}
      {editor && voice && <VoiceTrigger voice={voice} className={BAR_BUTTON} />}
      {editor && (
        <button
          type="button"
          onClick={toggleAi}
          onMouseDown={keepBoardFocus}
          aria-pressed={aiOpen}
          aria-label="AI insights and prompts"
          title="AI insights and prompts"
          className={cn(BAR_BUTTON, aiOpen && "bg-accent/20 text-accent")}
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      {editor && facilitator && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <BarMenuButton
              ref={buttonRef}
              icon={Timer}
              words="Session"
              title="A timer, a vote or private writing, for everyone on the board"
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={8}
            container={portal ?? undefined}
            className="w-[15.5rem] border-border bg-surface"
            onCloseAutoFocus={onCloseAutoFocus}
          >
            <MenuRow
              icon={Timer}
              title="One timer at the top of everyone's screen, wherever they are on the board"
              onSelect={after(() => openSheet("sessionTimer"))}
            >
              Session timer…
            </MenuRow>
            <MenuRow icon={Vote} onSelect={after(openDotVoteSheet)}>
              Dot vote…
            </MenuRow>
            <MenuRow icon={EyeOff} onSelect={after(openPrivateWritingSheet)}>
              Private writing…
            </MenuRow>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <button
        type="button"
        onClick={() => setPresentationFrameIndex(startingFrame())}
        onMouseDown={keepBoardFocus}
        aria-label="Present"
        title="Present the board's frames, one by one, from the one selected"
        className={cn(BAR_BUTTON, "px-2.5")}
        {...{ [PRESENT_BUTTON_ATTR]: "" }}
      >
        <Play className="h-4 w-4" aria-hidden="true" />
        <span className={BAR_WORDS}>Present</span>
      </button>
      {editor && (
        <button
          type="button"
          onClick={share.run}
          disabled={share.disabled}
          aria-label="Share"
          title={share.hint}
          className={cn(
            BAR_BUTTON,
            "ml-0.5 bg-accent px-2.5 font-semibold text-bg hover:bg-accent/90 hover:text-bg @[58rem]:px-3.5"
          )}
        >
          <ShareIcon className="h-4 w-4" aria-hidden="true" />
          <span className={BAR_WORDS}>Share</span>
        </button>
      )}
    </div>
  );
}
