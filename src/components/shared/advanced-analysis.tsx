"use client";

import type { ReactNode } from "react";
import { ChevronDown, FlaskConical } from "lucide-react";
import { HeadingIcon } from "@/components/ink/heading-icon";
import { cn } from "@/lib/utils";

/**
 * Statistical extras (control charts, change points, forecasts from short
 * histories) behind a closed disclosure, so the headline result stays the
 * first thing a Scrum master reads.
 */
export function AdvancedAnalysis({
  summary = "Advanced analysis",
  children,
  className,
  onOpenChange,
}: {
  summary?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Opened or closed, for a child that shouldn't be worked out until it's looked at. */
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <details
      className={cn(
        // Folded, it says nothing on paper, and stood on a sheet of its own.
        "group rounded-lg border border-border bg-card print:[&:not([open])]:hidden",
        className
      )}
      onToggle={onOpenChange && ((e) => onOpenChange(e.currentTarget.open))}
    >
      <summary className="flex min-h-11 cursor-pointer select-none list-none items-center gap-2 px-4 py-2 text-sm text-text [&::-webkit-details-marker]:hidden">
        <HeadingIcon icon={FlaskConical} seed="Advanced analysis" className="text-sub" />
        <span className="font-medium">{summary}</span>
        <ChevronDown
          className="ml-auto h-4 w-4 shrink-0 text-sub transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="space-y-4 border-t border-border px-4 py-4">{children}</div>
    </details>
  );
}
