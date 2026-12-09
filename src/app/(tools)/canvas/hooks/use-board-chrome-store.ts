"use client";

import { create } from "zustand";

/**
 * Modes the board's touch chrome switches, apart from the canvas store:
 * that one is persisted and synced across devices, and none of these
 * should outlive the session or follow the user to another screen.
 *
 *  - `selectMore` — each pressed object joins the selection (a selected
 *    one leaves it on a tap) instead of replacing it: Shift for a finger.
 *    Turned on from the board's long-press menu; the stage pill's Done
 *    turns it off. The board resets it on a board switch and whenever the
 *    tool leaves Select.
 *  - `keepToolLocked` / `keepProportions` — held for the touch dock and
 *    the resize handles in later PRs; nothing reads them yet.
 */
interface BoardChromeState {
  selectMore: boolean;
  keepToolLocked: boolean;
  keepProportions: boolean;
  setSelectMore: (v: boolean) => void;
  setKeepToolLocked: (v: boolean) => void;
  setKeepProportions: (v: boolean) => void;
}

export const useBoardChromeStore = create<BoardChromeState>()((set) => ({
  selectMore: false,
  keepToolLocked: false,
  keepProportions: false,
  setSelectMore: (v) => set({ selectMore: v }),
  setKeepToolLocked: (v) => set({ keepToolLocked: v }),
  setKeepProportions: (v) => set({ keepProportions: v }),
}));
