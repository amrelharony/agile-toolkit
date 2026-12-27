"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A native select at the phone size, shrinking only for a mouse at md+. */
export const SELECT_CLASS =
  "flex h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring pointer-fine:md:h-9 pointer-fine:md:text-sm";

/** A small label beside a row's title: its model, kind, who it is for or its status. A long name wraps. */
export function Chip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-0 max-w-full items-center rounded-md border border-border bg-card px-2 py-0.5 text-xs text-sub",
        className
      )}
    >
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </span>
  );
}

/** A card with a heading that keyboard focus can land on (after a delete empties its list). */
export function Panel({
  id,
  title,
  headingRef,
  actions,
  children,
  className,
}: {
  id: string;
  title: ReactNode;
  headingRef?: React.Ref<HTMLHeadingElement>;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn("min-w-0 space-y-3 rounded-lg border border-border bg-card p-4", className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id={id}
          ref={headingRef}
          tabIndex={-1}
          className="min-w-0 text-base font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {title}
        </h2>
        {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}
