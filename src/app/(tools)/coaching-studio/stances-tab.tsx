"use client";

/**
 * The Stances tab: where your time goes across the Scrum Master stances,
 * and the team's anonymous round (the tools plan's phase 3, P3.2's third
 * chain builds it). Until then it says what it will be. The page loads it
 * with next/dynamic, and keeps it mounted while its round is live.
 */

import { ChartPie } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import type { CoachingLog } from "./coaching-handle";

export interface StancesTabProps {
  /** The page's history log (the tab leaves examples out). */
  log: CoachingLog;
  /**
   * The team round opened (true) or closed (false): while it is live the
   * page keeps this tab mounted when another tab shows, so the room never
   * ends with a tab switch.
   */
  onLiveChange: (live: boolean) => void;
}

export function StancesTab(props: StancesTabProps) {
  void props;
  return (
    <EmptyState icon={ChartPie}>
      Spread 20 points over where your time went as a Scrum Master here. This part is still being
      built.
    </EmptyState>
  );
}
