import type { CSSProperties, ReactNode } from "react";
import { PIGMENT_VAR, type InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/**
 * Words somebody says or hears: a quote, a question to ask, a message to send.
 * The balloon is a frame; its words are the caller's own markup. Its tail points
 * down at the speaker, or up with `up`, near the left or the right end.
 */
export function Balloon({
  children,
  tail = "left",
  up = false,
  tone,
  className,
}: {
  children: ReactNode;
  /** Which end the speaker is at; "none" for a caption's box. */
  tail?: "left" | "right" | "none";
  /** The speaker is over it, not under it. */
  up?: boolean;
  /** A thin coat of paint inside, light enough to read on. */
  tone?: InkTone;
  className?: string;
}) {
  return (
    <div
      className={cn("ink-balloon", className)}
      data-tail={tail === "none" ? undefined : tail}
      data-up={(up && tail !== "none") || undefined}
      style={tone && ({ "--note": PIGMENT_VAR[tone] } as CSSProperties)}
    >
      {children}
    </div>
  );
}
