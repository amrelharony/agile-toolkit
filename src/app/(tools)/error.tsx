"use client";

import { useEffect } from "react";
import Link from "@/components/motion/transition-link";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InkArt } from "@/components/ink/ink-art";
import { ERROR_SCENE } from "@/lib/ink/drawings/scenes/error";
import { showTrouble } from "@/lib/agent/mascot/companion";

/**
 * The page's own code didn't arrive (webpack's ChunkLoadError: a dropped
 * connection, or a deploy that replaced the file under an open tab). React
 * keeps a failed import for good, so only a new page load can get it.
 */
function notLoaded(error: Error): boolean {
  return error.name === "ChunkLoadError" || /Loading (CSS )?chunk/i.test(error.message ?? "");
}

/**
 * Error boundary for a single tool route.
 *
 * Without it a crash in one tool reached the shell-wide boundary, which
 * replaced the sidebar and header too and showed only the raw error. This
 * keeps the navigation in place and tells the user their data is safe —
 * tool state lives in this browser's storage, not in the crashed component.
 */
export default function ToolError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[tool error]", error);
  }, [error]);
  // While this shows, Amr keeps his light-hearted scenes (a shared chuckle) away.
  useEffect(() => {
    showTrouble(true);
    return () => showTrouble(false);
  }, []);

  const missing = notLoaded(error);
  return (
    <div className="container-tool py-12 sm:py-16" role="alert">
      <div className="max-w-xl">
        {/* A knocked-over ink bottle: something spilled, nothing's lost. */}
        <InkArt
          drawing={ERROR_SCENE}
          rich
          pace={1300}
          className="mb-6 aspect-[16/10] w-full max-w-xs"
        />
        <h1 className="font-display text-fluid-h3 font-bold text-text">
          {missing ? "This tool didn't finish loading" : "This tool hit a problem"}
        </h1>
        <p className="mt-3 text-fluid-body text-sub">
          {missing
            ? "Your work is still saved in this browser. Check your connection, then reload the page."
            : "Your work is still saved in this browser. Try loading the tool again; if it keeps happening, go back to the tool list and reopen it."}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            onClick={missing ? () => window.location.reload() : reset}
            className="gap-2"
          >
            <RotateCcw aria-hidden="true" />
            {missing ? "Reload the page" : "Try again"}
          </Button>
          <Link href="/" className="text-sm font-medium text-accent hover:underline">
            Back to all tools
          </Link>
        </div>
        {error.digest && <p className="mt-6 text-xs text-sub">Error reference: {error.digest}</p>}
      </div>
    </div>
  );
}
