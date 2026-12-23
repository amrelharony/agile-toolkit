"use client";

import type { ReactNode } from "react";
import { useHydrated } from "@/hooks/use-hydrated";
import { cn } from "@/lib/utils";

/**
 * Holds the fields inside it disabled until React has hydrated the page.
 *
 * A tool's form is in the server HTML, so it shows before the scripts
 * arrive. Text typed into it then has no React handler behind it:
 * hydration leaves the words in the field but never puts them into state,
 * and the next render (the sign-in check settling, saved data loading)
 * writes the empty state back, so what the user typed vanishes. A disabled
 * field can't take that typing, and the form keeps its exact size, so
 * nothing on the page moves when it comes alive (a "Loading…" card in its
 * place would shift the page when the form replaced it).
 *
 * Wrap the whole add form, its buttons included. Anything that mounts after
 * hydration (a client-side navigation, an editor) is enabled from its first
 * render (useHydrated).
 */
export function ReadyFieldset({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const hydrated = useHydrated();
  return (
    <fieldset disabled={!hydrated} className={cn("min-w-0", className)}>
      {children}
    </fieldset>
  );
}
