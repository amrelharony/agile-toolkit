"use client";

import { create } from "zustand";

/**
 * A visitor's allowance with Amr's AI (the tools' Ask Amr buttons), from the
 * visitor route's x-visitor-ai-* headers (see VISITOR_HEADERS in
 * lib/visitor-ai/contract).
 */
export interface VisitorQuota {
  /** AI uses left today. */
  remaining: number;
  /** The daily limit. */
  limit: number;
  /** Z.AI's busy hours are on: a smaller allowance applies until they end. */
  peak: boolean;
  /** AI uses left in this busy-hours window (null outside it). */
  peakRemaining: number | null;
  /** The limit for one busy-hours window, as configured (null if the route didn't say). */
  peakLimit: number | null;
  /** When this busy-hours window ends, ISO 8601 (null outside it). */
  peakEndsAt: string | null;
  /** When the route sent this (ms since 1970); left out, it counts as just now. */
  receivedAt?: number;
}

/**
 * How someone opened the panel: a key ("keyboard": Enter or Space on Amr or
 * the header's opener, which click with `detail === 0`, or Ctrl/Cmd+J) or a
 * mouse, pen or finger ("pointer"). Where focus goes on open depends on it.
 */
export type PanelOpenVia = "keyboard" | "pointer";

/** What an open request says about itself (nothing, when code opens the panel). */
export interface OpenSheetOptions {
  via?: PanelOpenVia;
}

/** Amr's panel (open or shut, and how), and what a visitor has left of his AI. */
interface AgentState {
  open: boolean;
  /**
   * How the latest open request came in, for the panel's focus owner: set by
   * openSheet and toggleSheet's opening branch, null while the panel is
   * closed and when code opened it without saying (a bubble's tap, a test).
   */
  openedVia: PanelOpenVia | null;
  /**
   * Bumped when a keyboard open request (the header's opener, pressed with a
   * key) arrives while the panel is already open: the focus owner watches it
   * and brings focus into the panel, so the press is never a dead end.
   */
  focusRequest: number;
  /** A visitor's allowance (null until the visitor route answers once). */
  visitorQuota: VisitorQuota | null;
}

interface AgentActions {
  /**
   * Open the panel, noting how (`via`) for the focus owner. Opening it again
   * while it is open records the newer request's way in and, for a keyboard
   * request, bumps `focusRequest` so focus moves into the panel.
   */
  openSheet(opts?: OpenSheetOptions): void;
  closeSheet(): void;
  /** Open the panel the way openSheet does (with `via`), or close it. */
  toggleSheet(opts?: OpenSheetOptions): void;
  setVisitorQuota(q: VisitorQuota | null): void;
}

export const useAgentStore = create<AgentState & AgentActions>()((set, get) => ({
  open: false,
  openedVia: null,
  focusRequest: 0,
  visitorQuota: null,

  openSheet: ({ via }: OpenSheetOptions = {}) =>
    set((s) => ({
      open: true,
      openedVia: via ?? null,
      focusRequest: s.open && via === "keyboard" ? s.focusRequest + 1 : s.focusRequest,
    })),
  closeSheet: () => set({ open: false, openedVia: null }),
  toggleSheet: (opts) => (get().open ? get().closeSheet() : get().openSheet(opts)),
  setVisitorQuota: (q) => set({ visitorQuota: q }),
}));
