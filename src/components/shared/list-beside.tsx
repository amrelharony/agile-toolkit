import type { ReactNode } from "react";

/**
 * A tool's list of saved things, with the open one beside it: the list first,
 * then the open thing. One under the other when there's no room for both.
 *
 * It goes by its own width and not the window's: on a small laptop with the
 * site's menu open, a third of the window is the menu.
 */
export function ListBeside({ children }: { children: ReactNode }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 @[52rem]:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
        {children}
      </div>
    </div>
  );
}
