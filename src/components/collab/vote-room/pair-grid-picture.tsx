"use client";

/**
 * The host's own picture for a "Pin on a picture" round (sheet id
 * `qv:pin:own`): a `blob:` address of a file the host picked, which only
 * this tab can show. Quick Vote's page holds it and wraps its vote panel
 * in the provider, so the host's grid, results and big screen draw it
 * behind the grid. Nothing sends it: phones never have it, and say to look
 * at the shared screen instead.
 *
 * Its own small module, so the page can wrap its panel without loading the
 * grid views (they load on first use).
 */

import { createContext, useContext, type ReactNode } from "react";

const PictureContext = createContext<string | null>(null);

export function PairGridPictureProvider({
  url,
  children,
}: {
  /** The picture's `blob:` address, or null with none picked. */
  url: string | null;
  children: ReactNode;
}) {
  return <PictureContext.Provider value={url}>{children}</PictureContext.Provider>;
}

/** The host's own picture in this tab, or null (always null on a phone). */
export function usePairGridPicture(): string | null {
  return useContext(PictureContext);
}
