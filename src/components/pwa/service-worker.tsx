"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/** Whether this page runs the worker: production, a browser with workers, not switched off. */
function workerWanted() {
  return (
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PUBLIC_DISABLE_SW !== "1" &&
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator
  );
}

/**
 * Registers /sw.js (offline support for visited pages) in production.
 * NEXT_PUBLIC_DISABLE_SW=1 is the kill switch: it unregisters any worker a
 * previous deploy installed, so a bad worker can be removed with an env
 * change and a redeploy.
 */
export function ServiceWorker() {
  // Whether a worker saw this page load, read as this renders: before the
  // effect below registers one, which then takes over the open page at once
  // (clients.claim in public/sw.js). On a slow phone that is before SavePages
  // has hydrated, so it can't tell by itself any more.
  const [seenByWorker] = useState(
    () => workerWanted() && Boolean(navigator.serviceWorker.controller)
  );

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

    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        /* unsupported or blocked — the site works the same without it */
      });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);

  // Its own boundary: useSearchParams on a static page renders up to the
  // nearest Suspense in the browser, and this one holds only SavePages.
  return (
    <Suspense fallback={null}>
      <SavePages seenByWorker={seenByWorker} />
    </Suspense>
  );
}

/**
 * Names pages the worker never saw, once it is active, with the site's static
 * files the page has loaded; the worker saves each one it has no copy of, or
 * only a week-old one (public/sw.js, "Pages this worker never saw"). Those
 * are the page loaded before any worker controlled it (the first visit, as
 * the worker is registered after load; a reload that skips it), and every
 * page reached by an in-app link, which arrives as an RSC fetch rather than
 * a page load. A
 * page the worker controlled as it loaded was saved then. The query counts
 * because stories are /comics?ep=N.
 */
function SavePages({ seenByWorker }: { seenByWorker: boolean }) {
  const pathname = usePathname() ?? "";
  const query = useSearchParams()?.toString() ?? "";
  const firstPage = useRef(true);

  useEffect(() => {
    const first = firstPage.current;
    firstPage.current = false;
    if (!workerWanted()) return;
    if (first && seenByWorker) return;
    const url = window.location.href;
    void navigator.serviceWorker.ready
      .then((registration) => {
        registration.active?.postMessage({ type: "save-page", url, files: loadedFiles() });
      })
      .catch(() => {});
  }, [pathname, query, seenByWorker]);

  return null;
}

/** Resource Timing only lists finished transfers. A script or stylesheet
 * already loading when the first worker claims the page falls between the
 * two sources: no timing entry yet, and no fetch event for the new worker. */
function loadedFiles(): string[] {
  const prefix = `${window.location.origin}/_next/static/`;
  const files = new Set<string>();
  if (typeof performance !== "undefined" && typeof performance.getEntriesByType === "function") {
    for (const { name } of performance.getEntriesByType("resource")) {
      if (name.startsWith(prefix)) files.add(name);
    }
  }
  document
    .querySelectorAll<
      HTMLScriptElement | HTMLLinkElement
    >('script[src], link[rel="stylesheet"][href], link[rel="preload"][href]')
    .forEach((tag) => {
      const url = tag instanceof HTMLScriptElement ? tag.src : tag.href;
      if (url.startsWith(prefix)) files.add(url);
    });
  return Array.from(files);
}
