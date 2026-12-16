"use client";

import { useEffect } from "react";

/**
 * Registers /sw.js (offline support for visited pages) in production.
 * NEXT_PUBLIC_DISABLE_SW=1 is the kill switch: it unregisters any worker a
 * previous deploy installed, so a bad worker can be removed with an env
 * change and a redeploy.
 *
 * A page loaded before any worker controlled it (the first visit, before
 * the worker is registered; a reload that skips it) never passed through
 * the worker, so nothing saved it. Once the worker is active, this names
 * the page to it, with the site's static files the page has loaded, and the
 * worker saves it if it has no copy (public/sw.js, "Pages this worker never
 * saw").
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;

    if (process.env.NEXT_PUBLIC_DISABLE_SW === "1") {
      void navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
      return;
    }

    if (!navigator.serviceWorker.controller) {
      const url = window.location.href;
      void navigator.serviceWorker.ready
        .then((registration) => {
          registration.active?.postMessage({ type: "save-page", url, files: loadedFiles() });
        })
        .catch(() => {});
    }

    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        /* unsupported or blocked — the site works the same without it */
      });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);

  return null;
}

/** The site's own static files this page has loaded, as the browser lists them. */
function loadedFiles(): string[] {
  if (typeof performance === "undefined" || typeof performance.getEntriesByType !== "function") {
    return [];
  }
  const prefix = `${window.location.origin}/_next/static/`;
  return performance
    .getEntriesByType("resource")
    .map((entry) => entry.name)
    .filter((name) => name.startsWith(prefix));
}
