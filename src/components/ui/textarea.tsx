import * as React from "react";

import { cn } from "@/lib/utils";
import { GROWS, GrowingTextarea } from "./growing-textarea";

const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<"textarea">>(
  ({ className, ...props }, ref) => {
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
          "flex min-h-[60px] w-full rounded-md border border-input bg-card px-3 py-2 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 pointer-fine:md:text-sm",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Textarea.displayName = "Textarea";

export { Textarea };
