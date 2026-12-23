"use client";

import { Frame, List, MessageCircle, SlidersHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCanvasStore } from "../use-canvas-store";
import { setShowAuthors, useIsBoardOwner, useShowAuthorsSetting } from "../hooks/use-board-session";
import { WHEEL_MODES, useWheelMode, type WheelMode } from "../lib/wheel-input";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { BAR_BUTTON, MenuRow, useAfterMenu } from "./bar-parts";
import { useBoardPortal } from "./board-portal-host";

/** A pick leaves the menu open: these are switches, and often more than one is wanted. */
const stay = (e: Event) => e.preventDefault();

/**
 * View, at the start of the bottom-right bar: how the board looks and
 * behaves for whoever is looking. The board as a list, its frames, its comments, snapping, the mini-map, who wrote the
 * stickies (the board owner's: everyone sees it), and what scrolling does.
 */
export function ViewMenu({ editor }: { editor: boolean }) {
  const snapToGrid = useCanvasStore((s) => s.snapToGrid);
  const setSnapToGrid = useCanvasStore((s) => s.setSnapToGrid);
  const snapToObjects = useCanvasStore((s) => s.snapToObjects);
  const setSnapToObjects = useCanvasStore((s) => s.setSnapToObjects);
  const miniMapOn = useCanvasStore((s) => s.miniMapOn);
  const setMiniMapOn = useCanvasStore((s) => s.setMiniMapOn);
  const lightBoard = useCanvasStore((s) => s.lightBoard);
  const setLightBoard = useCanvasStore((s) => s.setLightBoard);
  const wheelMode = useWheelMode((s) => s.mode);
  const setWheelMode = useWheelMode((s) => s.setMode);
  const boardOwner = useIsBoardOwner();
  const showAuthors = useShowAuthorsSetting();
  const openSheet = useBoardChromeStore((s) => s.openSheet);
  const portal = useBoardPortal();
  const { buttonRef, after, onCloseAutoFocus } = useAfterMenu();
  const row = "cursor-pointer text-text";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          ref={buttonRef}
          type="button"
          title="The board as a list, frames, comments, snapping, minimap and scrolling"
          className={`${BAR_BUTTON} px-2.5`}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          View
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="end"
        sideOffset={8}
        container={portal ?? undefined}
        className="w-[18rem] border-border bg-surface"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <MenuRow icon={List} onSelect={after(() => openSheet("list"))}>
          Board as a list…
        </MenuRow>
        <MenuRow icon={Frame} onSelect={after(() => openSheet("frames"))}>
          Frames…
        </MenuRow>
        <MenuRow icon={MessageCircle} onSelect={after(() => openSheet("commentList"))}>
          Comments…
        </MenuRow>
        <DropdownMenuSeparator />
        {editor && (
          <>
            <DropdownMenuCheckboxItem
              checked={snapToGrid}
              onCheckedChange={(on) => setSnapToGrid(on === true)}
              onSelect={stay}
              className={row}
            >
              Snap to grid
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={snapToObjects}
              onCheckedChange={(on) => setSnapToObjects(on === true)}
              onSelect={stay}
              className={row}
            >
              Snap to objects
            </DropdownMenuCheckboxItem>
          </>
        )}
        <DropdownMenuCheckboxItem
          checked={miniMapOn}
          onCheckedChange={(on) => setMiniMapOn(on === true)}
          onSelect={stay}
          className={row}
        >
          Minimap
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={lightBoard}
          onCheckedChange={(on) => setLightBoard(on === true)}
          onSelect={stay}
          title="Only how you see it: everyone picks their own"
          className={row}
        >
          Light board
        </DropdownMenuCheckboxItem>
        {/* The board session's setting: the owner's alone. */}
        {editor && boardOwner && (
          <DropdownMenuCheckboxItem
            checked={showAuthors}
            onCheckedChange={(on) => setShowAuthors(on === true)}
            onSelect={stay}
            className={row}
          >
            Show who wrote stickies
          </DropdownMenuCheckboxItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-normal text-sub">Scrolling</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={wheelMode}
          onValueChange={(mode) => setWheelMode(mode as WheelMode)}
          aria-label="Scrolling"
        >
          {WHEEL_MODES.map(({ mode, label }) => (
            <DropdownMenuRadioItem key={mode} value={mode} onSelect={stay} className={row}>
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
