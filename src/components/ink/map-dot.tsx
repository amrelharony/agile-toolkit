import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A map's dot, as the map's own list and legend show it again: the same fill,
 * the same ink rim and, where the map writes one, the same number or initials.
 * Decorative: the words beside it say what it stands for.
 */
export function MapDot({
  children,
  className,
}: {
  /** What the map writes in the dot. Two characters at most. */
  children?: ReactNode;
  /** The dot's fill, as the map has it (theme tokens). */
  className?: string;
}) {
  const marked = children !== undefined && children !== null;
  return (
    <span
      className={cn(
        "ink-dot inline-flex shrink-0 items-center justify-center rounded-full",
        marked ? "h-7 w-7 font-data text-xs font-bold leading-none text-bg" : "h-3.5 w-3.5",
        className
      )}
      data-mark={marked ? "" : undefined}
      aria-hidden="true"
    >
      {children}
    </span>
  );
}
