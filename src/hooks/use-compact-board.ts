"use client";

import { useEffect, useState } from "react";
import {
  COMPACT_BOARD_MEDIA,
  FORCE_COMPACT_ATTR,
  FORCE_COMPACT_STORAGE_KEY,
} from "@/lib/layout/breakpoints";
import { useMediaQuery } from "./use-media-query";

/** Mounted users of the override, so the last one out takes the attribute off. */
let forcedUsers = 0;

/** The development override from localStorage. Always off in production. */
function readForceCompact(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  try {
    return window.localStorage.getItem(FORCE_COMPACT_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Whether the board takes the compact (phone) layout, for behaviour that
 * CSS can't express. Layout itself belongs to the `compact-board:` variant:
 * like useMediaQuery this is false on the server and through hydration, so
 * markup that depended on it would paint the desktop layout first.
 *
 * In development, `localStorage["canvas:force-compact"] = "1"` turns it on
 * at any size and marks <html> so the variant follows (see
 * COMPACT_BOARD_MEDIA). The mark comes off when the last board unmounts.
 */
export function useCompactBoard(): boolean {
  const matches = useMediaQuery(COMPACT_BOARD_MEDIA);
  const [forced, setForced] = useState(false);
  useEffect(() => {
    if (!readForceCompact()) return;
    setForced(true);
    const root = document.documentElement;
    forcedUsers += 1;
    root.setAttribute(FORCE_COMPACT_ATTR, "");
    return () => {
      forcedUsers -= 1;
      if (forcedUsers === 0) root.removeAttribute(FORCE_COMPACT_ATTR);
    };
  }, []);
  return matches || forced;
}
