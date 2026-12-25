/**
 * What a view inside Amr's panel may ask of the panel around it.
 *
 *   layout                how the panel sits: a card beside Amr ("float"), the
 *                         phone's full-height sheet ("sheet") or the short
 *                         landscape panel down one side ("side")
 *   onNavigate            a link in the view was followed: close the panel the
 *                         way a page change closes it (no focus restore)
 *   replaceOnNavigate     the panel's own Back marker is the newest history
 *                         entry, so a link should replace it, not stack on it
 *
 * Runtime-free on purpose: React only, no store or agent code, so every view
 * and the mascot chunk can read it at no cost. Without a provider a view gets
 * the safe default below: a floating panel whose onNavigate does nothing. The
 * shell (mascot-assistant) gives the real panel's:
 * its layout, its close for a link, and replaceOnNavigate from the phone
 * sheet's Back (lib/agent/mascot/use-back-closes).
 *
 * It also holds the class names a view uses to follow the panel's compact
 * mode and the docked Amr (below), read off the panel's own attributes.
 */

import { createContext, useContext } from "react";

export type AmrPanelLayout = "float" | "sheet" | "side";

export interface AmrPanelContextValue {
  layout: AmrPanelLayout;
  onNavigate(): void;
  replaceOnNavigate: boolean;
}

const nothing = () => {};

/** No panel around the view: a floating card, and onNavigate does nothing. */
export const NO_AMR_PANEL: AmrPanelContextValue = Object.freeze({
  layout: "float",
  onNavigate: nothing,
  replaceOnNavigate: false,
});

export const AmrPanelContext = createContext<AmrPanelContextValue>(NO_AMR_PANEL);
AmrPanelContext.displayName = "AmrPanelContext";

/** The panel around this view, or the safe default when there is none. */
export function useAmrPanel(): AmrPanelContextValue {
  return useContext(AmrPanelContext);
}

/*
 * What the views read off the panel's root (a `group/amr`), as class names, so
 * a keyboard rising never re-renders a view:
 *   data-amr-compact  compact mode (a phone's keyboard is up, or little room),
 *                     written by the shell's viewport reading
 *   data-amr-dock     the side Amr is docked on in the phone's sheet; the
 *                     root's --amr-dock-footer says how much room he needs,
 *                     from the inner frame's bottom edge
 * And what the views mark for the shell's sheet CSS (globals.css "AMR SHEET"):
 *   data-amr-scroll   a scroller: in the sheet it pans up and down (and
 *                     pinch-zooms, as the whole sheet does) and keeps its
 *                     scrolling to itself
 */

/**
 * Chrome that waits while the panel is compact: status lines and the header's
 * subtitle line. Never a control: the header's icons, More and Close all stay
 * in its one row.
 */
export const COMPACT_HIDDEN = "group-data-[amr-compact]/amr:hidden";

/**
 * A scroller that runs to the panel's bottom, as a flex item that may shrink:
 * while Amr is docked it ends above him, so the band beside him is empty and
 * no row, tile or focused control ever scrolls under him. Its own padding still ends the list.
 */
export const DOCK_END = "group-data-[amr-dock]/amr:mb-[var(--amr-dock-footer)]";

/** DOCK_END for a scroller sized h-full (a margin wouldn't shrink it): its height gives way instead. */
export const DOCK_END_FULL = "group-data-[amr-dock]/amr:h-[calc(100%-var(--amr-dock-footer))]";
