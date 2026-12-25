"use client";

import { useState, useSyncExternalStore, type ComponentType } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * A part of the page in a script of its own (a chart, a tab, a dialog), that
 * may not arrive: the connection drops, the page is a saved copy opened
 * offline, or a deploy has replaced the file under a tab left open. next/dynamic
 * alone then throws, the tool's error screen takes the whole page, and its "Try
 * again" can't help, because React keeps a failed import for good. Adding the
 * first item to WSJF offline lost the whole tool to its 2 KB chart that way.
 *
 * Wrap the loader, and only the part itself says it's missing:
 *
 *   const Chart = dynamic(part(() => import("./charts").then((m) => m.Chart)), { ssr: false });
 *
 * It keeps `import()` inside the dynamic() call, where Next's compiler looks for
 * it. test/ui/page-part-coverage.test.ts holds every dynamic() to it.
 */
export function part<T>(load: () => Promise<T>, { quiet = false }: PartOptions = {}) {
  return (): Promise<T> =>
    load().catch((error: unknown) => {
      // A fault in the part's own code lands here too, so it is never silent.
      console.error("[part] didn't load", error);
      return { default: standIn(load, quiet) } as T;
    });
}

interface PartOptions {
  /** For a part the page doesn't need (artwork, sounds, a tip): show nothing, and try again once online. */
  quiet?: boolean;
}

type AnyComponent = ComponentType<Record<string, unknown>>;

/** What next/dynamic accepts from a loader: the component, or a module with it as default. */
function componentOf(loaded: unknown): AnyComponent {
  return loaded && typeof loaded === "object" && "default" in loaded
    ? (loaded as { default: AnyComponent }).default
    : (loaded as AnyComponent);
}

/** Stands where the part belongs until it loads, then draws it in place, with the same props. */
function standIn(load: () => Promise<unknown>, quiet: boolean): AnyComponent {
  let found: AnyComponent | null = null;
  let loading: Promise<boolean> | null = null;
  const listeners = new Set<() => void>();

  const tryAgain = () =>
    (loading ??= load()
      .then(
        (loaded) => {
          found = componentOf(loaded);
          listeners.forEach((listener) => listener());
          return true;
        },
        () => false
      )
      .finally(() => {
        loading = null;
      }));
  const onOnline = () => void tryAgain();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (listeners.size === 1) window.addEventListener("online", onOnline);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) window.removeEventListener("online", onOnline);
    };
  };

  return function PartStandIn(props) {
    const Part = useSyncExternalStore(
      subscribe,
      () => found,
      () => null
    );
    const [trying, setTrying] = useState(false);
    const [failedAgain, setFailedAgain] = useState(false);
    if (Part) return <Part {...props} />;
    if (quiet) return null;
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    return (
      <div
        role="status"
        className="flex min-h-24 w-full flex-col items-center justify-center gap-2 rounded-md border border-dashed border-rule p-3 text-center text-sm text-sub"
      >
        <p>
          {offline
            ? "This part isn't saved on this device yet. It comes in by itself once you're back online."
            : failedAgain
              ? "This part still didn't load. Reload the page to get it; your work is saved."
              : "This part didn't load. The rest of the page works, and your work is saved."}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={trying}
          onClick={() => {
            if (failedAgain && !offline) {
              window.location.reload();
              return;
            }
            setTrying(true);
            void tryAgain().then((ok) => {
              setTrying(false);
              if (!ok) setFailedAgain(true);
            });
          }}
        >
          <RotateCcw aria-hidden="true" />
          {failedAgain && !offline ? "Reload the page" : trying ? "Trying…" : "Try again"}
        </Button>
      </div>
    );
  };
}
