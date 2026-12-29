import * as React from "react";

import { cn } from "@/lib/utils";
import { GROWS, GrowingTextarea } from "./growing-textarea";

/**
 * `field-sizing` takes the height from the words, so `rows` would no longer count: it
 * becomes the least height instead (that many lines, the padding and the border). A box
 * with a small floor of its own (`min-h-9`) keeps it.
 */
function leastHeight(rows: number | undefined, className: string | undefined) {
  if (!rows || rows < 2 || (rows < 3 && /(^|\s)min-h-/.test(className ?? ""))) return undefined;
  return `max(60px, calc(${rows}lh + 1.125rem))`;
}

const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<"textarea">>(
  ({ className, rows, style, ...props }, ref) => {
    const Box = className?.includes(GROWS) ? GrowingTextarea : "textarea";
    return (
      <Box
        // Arabic starts at the right, as in Input.
        dir="auto"
        className={cn(
          // 16 px text unless a mouse or trackpad is at md+: iOS zooms the
          // page when a focused field is under 16 px, and a landscape phone
          // is wider than md. Override the desktop size with the same
          // `pointer-fine:md:` prefix so tailwind-merge drops this one.
          // `bg-card`: a field paints its own flat paper, so the page grain
          // never shows behind what is typed (DNA-SPEC section 1).
          // It grows with its words up to 24 rem, where the browser can: the
          // last line of a longer note was cut through by the bottom edge.
          "flex max-h-96 min-h-[60px] w-full rounded-md border border-input bg-card px-3 py-2 text-base [field-sizing:content] placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 pointer-fine:md:text-sm print:max-h-none",
          className
        )}
        ref={ref}
        rows={rows}
        style={{ minHeight: leastHeight(rows, className), ...style }}
        {...props}
      />
    );
  }
);
Textarea.displayName = "Textarea";

export { Textarea };
