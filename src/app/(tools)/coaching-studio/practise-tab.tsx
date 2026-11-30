"use client";

/**
 * The Practise tab: rehearse a hard conversation and keep what helps (the
 * tools plan's phase 3, P3.2's second chain builds it). Until then it says
 * what it will be. The page loads it with next/dynamic.
 */

import { Drama } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import type { CoachingLog } from "./coaching-handle";

export interface PractiseTabProps {
  /** A plan to open (`?practice=<id>`), or null. */
  openId: string | null;
  /** Called once the tab has opened `openId`. */
  onOpened: () => void;
  /** The page's history log (the tab leaves examples out). */
  log: CoachingLog;
}

export function PractiseTab(props: PractiseTabProps) {
  void props;
  return (
    <EmptyState icon={Drama}>
      Practise a hard conversation here before you have it. This part is still being built.
    </EmptyState>
  );
}
