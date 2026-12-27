/**
 * "Results" and its one-sentence verdict, with Amr opening the curtain on them
 * where a round was just revealed (`amr`), or guarding the chest when every
 * question kept its answers back. Off by default: saved rounds, previews and
 * a room that has closed show the words alone.
 */

import type { ReactNode } from "react";
import { AmrBeside } from "@/components/shared/amr-still";
import { AMR_KEPT_PRIVATE } from "@/lib/mascot/pictures/kept-private";
import { AMR_RESULTS_ARE_IN } from "@/lib/mascot/pictures/results-are-in";

export function ResultsIntro({
  amr,
  withheld = false,
  children,
}: {
  amr: boolean;
  /** Nothing had enough answers to show. */
  withheld?: boolean;
  children: ReactNode;
}) {
  const words = <div className="space-y-1">{children}</div>;
  if (!amr) return words;
  return <AmrBeside picture={withheld ? AMR_KEPT_PRIVATE : AMR_RESULTS_ARE_IN}>{words}</AmrBeside>;
}
