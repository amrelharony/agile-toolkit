"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { COMICS_ROUTE, comicHref } from "@/lib/comics/entry";
import { INTRO_ATTR, OVERLAY_ATTR } from "@/lib/comics/intro";
import { isSaveData } from "@/lib/holiday/save-data";

/**
 * Next 14.2's router.prefetch defaults to "full"; "auto" loads what a link
 * would, and reuses a copy already loaded.
 */
const AUTO = "auto" as PrefetchKind.AUTO;

/** The neighbours load by this long after the page, idle or not. */
const PREFETCH_IDLE_TIMEOUT_MS = 2000;

/** The idle callback, where the browser has one (Safari has none). */
type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

/**
 * Arrow keys belong to whatever is open or being typed in, not to the story.
 * An intro's overlay is always in a poster's page, shown only while it plays,
 * so it counts only while <html> says an intro is playing.
 */
function arrowsAreTaken(target: EventTarget | null): boolean {
  if (document.querySelector(`[role="dialog"]:not([${OVERLAY_ATTR}])`)) return true;
  if (document.documentElement.hasAttribute(INTRO_ATTR)) return true;
  return (
    target instanceof Element &&
    target.closest('input, textarea, select, [contenteditable="true"], [role="listbox"]') !== null
  );
}

interface StoryNavProps {
  prevEp: number | null;
  nextEp: number | null;
}

/**
 * Previous, next and all comics under a story. The arrow keys do the same.
 * The buttons say "Previous" and "Next"; a hidden "story" keeps their names
 * whole (the space before it stays outside, so every name keeps it). Once the page is idle the previous and next stories load ahead, so a turn is
 * instant, and again when the buttons come into view (Next forgets an "auto"
 * copy after five minutes). Not with Data Saver on.
 */
export function StoryNav({ prevEp, nextEp }: StoryNavProps) {
  const router = useRouter();
  // Held in a ref: the prefetch runs once per pair of neighbours, not per render.
  const routerRef = useRef(router);
  routerRef.current = router;
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (arrowsAreTaken(e.target)) return;
      if (e.key === "ArrowLeft" && prevEp !== null) router.push(comicHref(prevEp));
      else if (e.key === "ArrowRight" && nextEp !== null) router.push(comicHref(nextEp));
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [prevEp, nextEp, router]);

  useEffect(() => {
    const targets = [prevEp, nextEp].filter((n): n is number => n !== null);
    if (targets.length === 0 || isSaveData()) return;
    const run = () => {
      for (const n of targets) routerRef.current.prefetch?.(comicHref(n), { kind: AUTO });
    };
    let ready = false;
    const first = () => {
      ready = true;
      run();
    };
    const w = window as IdleWindow;
    let idleId: number | undefined;
    let timer: number | undefined;
    if (w.requestIdleCallback) {
      idleId = w.requestIdleCallback(first, { timeout: PREFETCH_IDLE_TIMEOUT_MS });
    } else {
      timer = window.setTimeout(first, 1);
    }
    const node = nav.current;
    const observer =
      node && typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver((entries) => {
            if (ready && entries[entries.length - 1]?.isIntersecting) run();
          })
        : null;
    if (node) observer?.observe(node);
    return () => {
      if (idleId !== undefined) w.cancelIdleCallback?.(idleId);
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [prevEp, nextEp]);

  return (
    <nav ref={nav} aria-label="Stories" className="flex flex-wrap items-center gap-2">
      {prevEp !== null ? (
        <Button asChild variant="outline">
          <Link href={comicHref(prevEp)} prefetch={false} rel="prev">
            <ArrowLeft aria-hidden="true" />
            Previous <span className="sr-only">story</span>
          </Link>
        </Button>
      ) : null}
      {nextEp !== null ? (
        <Button asChild variant="outline">
          <Link href={comicHref(nextEp)} prefetch={false} rel="next">
            Next <span className="sr-only">story</span>
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      ) : null}
      <Button asChild variant="ghost">
        <Link href={COMICS_ROUTE} prefetch={false}>
          All comics
        </Link>
      </Button>
    </nav>
  );
}
