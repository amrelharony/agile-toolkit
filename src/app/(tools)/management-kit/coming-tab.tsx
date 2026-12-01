"use client";

import { Hammer } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * A practice's tab while it is being built (the tools plan, phase 3): the
 * Motivators, Merit Money, Values and Celebration Grid tabs replace it.
 */
export function ComingTab() {
  return (
    <EmptyState icon={Hammer} padding="md">
      This part of the kit is being built. The Delegation tab works today.
    </EmptyState>
  );
}
