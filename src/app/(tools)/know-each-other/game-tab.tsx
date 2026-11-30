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
import type { KnowPageHandle, KnowStopRef } from "./know-handle";

export interface GameTabProps {
  /** Everyone here, read clean. */
  profiles: readonly KnowProfile[];
  settings: KnowSettings;
  handle: KnowPageHandle;
  /**
   * The game on everyone's phones: the people its deck holds while the room
   * is open, null when it closes. While it is open, the page keeps them from
   * Remove, and everyone from Remove everyone ("End the game first."), and
   * asks before Load example or Clear example, ending the room through
   * `endRoomRef` on yes.
   */
  onLiveChange: (live: { profileIds: readonly string[] } | null) => void;
  /** Set while the room is open to a function that ends it for every phone (signed). */
  endRoomRef: EndLiveRoomRef;
  /**
   * A game on this screen whose score would be lost, or not, reported each
   * time it starts and ends, on unmount too. While it runs, the page asks
   * "Stop the game?" before Load example or Clear example.
   */
  onPlayingChange: (playing: boolean) => void;
  /**
   * Set it while a game on this screen runs to a function that stops it,
   * dropping the score (then report `onPlayingChange(false)`); the page
   * calls it when the person confirms "Stop the game", before it goes on.
   */
  stopPlayRef: KnowStopRef;
}

export function GameTab(props: GameTabProps) {
  void props;
  return <p className="text-sm text-sub">{KNOW_GAME_NAME} is being built.</p>;
}
