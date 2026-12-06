"use client";

/**
 * The host's own picture for a "Pin on a picture" round (sheet id
 * `qv:pin:own`): a `blob:` address of a file the host picked, which only
 * this tab can show. Quick Vote's page holds it and wraps its vote panel
 * in the provider, so the host's grid, results and big screen draw it
 * behind the grid. Nothing sends it: phones never have it, and say to look
 * at the shared screen instead.
 *
 * The provider also says the views are on the host's own screen, picture
 * or not: the page wraps its saved results in it with no picture (the
 * picture is never kept), so a saved round on the host's own picture says
 * it wasn't saved rather than telling the host to look at a shared screen.
 *
 * Its own small module, so the page can wrap its panel without loading the
 * grid views (they load on first use).
 */

import { createContext, useContext, useMemo, type ReactNode } from "react";

interface PictureValue {
  url: string | null;
  host: boolean;
}

const PictureContext = createContext<PictureValue | null>(null);

export function PairGridPictureProvider({
  url,
  host = true,
  children,
}: {
  /** The picture's `blob:` address, or null with none picked (or none kept). */
  url: string | null;
  /** Whether these views are on the host's own screen (the default: only the host's page wraps them). */
  host?: boolean;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ url, host }), [url, host]);
  return <PictureContext.Provider value={value}>{children}</PictureContext.Provider>;
}

/** The host's own picture in this tab, or null (always null on a phone). */
export function usePairGridPicture(): string | null {
  return useContext(PictureContext)?.url ?? null;
}

/** Whether these views are on the host's own screen (false on a phone, or with no provider). */
export function usePairGridOnHost(): boolean {
  return useContext(PictureContext)?.host ?? false;
}
