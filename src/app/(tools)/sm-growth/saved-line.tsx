"use client";

import { useOwnerState } from "@/lib/auth/use-is-owner";
import { SM_GROWTH_SAVED_LINE } from "@/lib/site/learning-disclosure";

/**
 * Where the audits and the plan are saved, on the Audit and Plan tabs: "in
 * this browser only" for a visitor, "in this browser and synced to your own
 * account" for the owner. Nothing until auth has settled (or while the
 * owner is unverified), so it is hydration-safe. The Check tab has the
 * self-check form's own line, so no screen shows two.
 */
export function SmGrowthSavedLine() {
  const { settled, isOwner, visitor } = useOwnerState();
  if (!settled) return null;
  const text = isOwner ? SM_GROWTH_SAVED_LINE.owner : visitor ? SM_GROWTH_SAVED_LINE.visitor : null;
  if (!text) return null;
  return <p className="text-xs text-sub">{text}</p>;
}
