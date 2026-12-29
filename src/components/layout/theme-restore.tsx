"use client";

import { useEffect } from "react";
import {
  applyStoredTheme,
  getThemePreference,
  printInLight,
  setThemePreference,
} from "@/lib/theme/theme";

/**
 * Puts the visitor's theme back once the app is in the browser. On a normal
 * page the boot script already did and this changes nothing; on a page the
 * server couldn't render, nothing else would. Re-check after a history restore.
 * It also has a page printed in the light colours, then puts the theme back.
 */
export function ThemeRestore() {
  useEffect(() => {
    applyStoredTheme();
    const select = (event: Event) => {
      const value = (event as CustomEvent).detail?.theme;
      // A returning tab can receive a change from another site. Keep this
      // toolkit’s accessibility setting, and don't reissue the shared cookie.
      if (getThemePreference() === "hc") return;
      if (value === "auto") setThemePreference("system", false);
      if (value === "light" || value === "dark") setThemePreference(value, false);
    };
    window.addEventListener("amr:theme", select);
    window.addEventListener("pageshow", applyStoredTheme);
    const screenAgain = printInLight();
    return () => {
      screenAgain();
      window.removeEventListener("amr:theme", select);
      window.removeEventListener("pageshow", applyStoredTheme);
    };
  }, []);

  return null;
}
