"use client";

import { Sparkles, X } from "lucide-react";
import { AmrStill } from "@/components/shared/amr-still";
import { Button } from "@/components/ui/button";
import { keepFocusAfterClearing, keepFocusAfterLoading } from "./after-clear-example";
import { AMR_EXAMPLE_DATA } from "@/lib/mascot/pictures/example-data";

/**
 * Example data for empty tools.
 *
 * A first-time visitor used to land on an empty form with no idea what a
 * filled-in RICE table or retro looks like. Tools offer "Load an example"
 * in their empty state; the example rows carry ids starting with
 * `example-`, so the tool can show a notice while any are present and
 * remove exactly those rows (never the user's own) on "Clear example".
 */

// The id helpers live in a plain module so server code (agent actions) can call them.
export { EXAMPLE_ID_PREFIX, exampleId, hasExampleItems, isExampleId } from "@/lib/utils/example-id";

/** "Load an example" for a tool's empty state. */
export function LoadExampleButton({
  onLoad,
  label = "Load an example",
  className,
}: {
  onLoad: () => void;
  label?: string;
  className?: string;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      data-load-example=""
      onClick={(e) => {
        keepFocusAfterLoading(e.currentTarget);
        onLoad();
      }}
      className={className}
    >
      <Sparkles aria-hidden="true" />
      {label}
    </Button>
  );
}

/**
 * Shown while example rows are on screen; "Clear example" removes only them.
 * A read-only preview (nothing in it can be changed) is never offered for
 * editing: its notice says explore it or clear it, nothing more.
 */
export function ExampleNotice({
  onClear,
  readOnly = false,
}: {
  onClear: () => void;
  /** The example is a read-only preview: leave "edit it" out (default false). */
  readOnly?: boolean;
}) {
  return (
    <div
      role="status"
      data-example-notice=""
      tabIndex={-1}
      className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-info/30 bg-info/10 px-4 py-2.5 text-sm text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    >
      {/* Amr with a toy: this one is for playing with. */}
      <AmrStill picture={AMR_EXAMPLE_DATA} size="xs" aside decorative className="-my-1" />
      {/* A real basis: in a narrow card, Clear example wraps under the text rather than squeeze it. */}
      <p className="min-w-0 flex-1 basis-48">
        <span className="font-medium">Example data.</span>{" "}
        {readOnly
          ? "Explore it, or clear it and start with your own."
          : "Explore it, edit it, or clear it and start with your own."}
      </p>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => {
          keepFocusAfterClearing();
          onClear();
        }}
      >
        <X aria-hidden="true" />
        Clear example
      </Button>
    </div>
  );
}
