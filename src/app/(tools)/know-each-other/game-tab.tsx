"use client";

/**
 * The Game tab: Guess the teammate, from the facts people gave for it, on
 * this screen or on everyone's phones (the base's quiz room, with no
 * `onSave`). Its builder (the Johari and game part) replaces this stub,
 * keeping the props: the page loads it with next/dynamic when the tab first
 * opens, and keeps it mounted from then on, so switching tabs never ends a
 * game.
 */

import type { EndLiveRoomRef } from "@/components/collab/vote-room/host-vote-room";
import type { KnowProfile } from "@/lib/stores/workspace-types";
import type { KnowSettings } from "@/lib/know-each-other/state";
import { KNOW_GAME_NAME } from "@/lib/know-each-other/credit";
import type { KnowPageHandle } from "./know-handle";

export interface GameTabProps {
  /** Everyone here, read clean. */
  profiles: readonly KnowProfile[];
  settings: KnowSettings;
  handle: KnowPageHandle;
  /**
   * The game on everyone's phones: the people its deck holds while the room
   * is open, null when it closes. While it is open, the page keeps them from
   * Remove ("End the game first.") and asks before Load example, Clear
   * example or Remove everyone, ending the room through `endRoomRef`.
   */
  onLiveChange: (live: { profileIds: readonly string[] } | null) => void;
  /** Set while the room is open to a function that ends it for every phone (signed). */
  endRoomRef: EndLiveRoomRef;
  /** A game on this screen whose score would be lost: the page asks before ending it. */
  onPlayingChange: (playing: boolean) => void;
}

export function GameTab(props: GameTabProps) {
  void props;
  return <p className="text-sm text-sub">{KNOW_GAME_NAME} is being built.</p>;
}
