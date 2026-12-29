import type { CSSProperties, ReactNode } from "react";
import { PIGMENT_VAR, type InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/**
 * Where the wheel's answer goes: a dashed place while it is awaited, then a note
 * taped there in the paint of the slice it came from. The same size either way,
 * so nothing under it moves. Its words stay the caller's.
 */
export function NameCard({
  tone,
  className,
  children,
}: {
  /** The winning slice's wash, once the wheel stopped on it. */
  tone: InkTone | null;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "mx-auto flex min-h-16 w-full max-w-xs items-center justify-center px-4 py-2 text-center",
        tone ? "ink-note taped" : "rounded-md border-[1.5px] border-dashed border-border",
        className
      )}
      style={tone ? ({ "--note": PIGMENT_VAR[tone] } as CSSProperties) : undefined}
      data-landed={tone ? "" : undefined}
    >
      {children}
    </div>
  );
}
