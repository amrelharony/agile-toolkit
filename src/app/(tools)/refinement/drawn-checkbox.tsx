import type { ComponentProps } from "react";
import { TickBox } from "@/components/ink/tick-box";

/**
 * A checkbox drawn with the pen. The browser's own box lies over the drawing,
 * unseen: it keeps the name, the keyboard and the touch.
 */
export function DrawnCheckbox(props: Omit<ComponentProps<"input">, "type" | "className">) {
  return (
    <span className="relative -my-0.5 inline-flex h-6 w-6 shrink-0">
      <input
        type="checkbox"
        {...props}
        className="peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0"
      />
      <TickBox state={props.checked ? "done" : "open"} className="h-full w-full" />
      <span className="pointer-events-none absolute -inset-0.5 rounded-md peer-focus-visible:ring-2 peer-focus-visible:ring-accent" />
    </span>
  );
}
