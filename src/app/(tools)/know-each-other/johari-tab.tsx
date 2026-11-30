"use client";

/**
 * The Johari tab: a person picks their own words, then the team's picks on
 * a passed phone or counted from paper, and the window's four panes. Its
 * builder (the Johari and game part) replaces this stub, keeping the props:
 * the page loads it with next/dynamic when the tab first opens.
 */

import type { KnowProfile } from "@/lib/stores/workspace-types";
import type { KnowSettings } from "@/lib/know-each-other/state";
import type { KnowPageHandle } from "./know-handle";

export interface JohariTabProps {
  /** Everyone here, read clean. */
  profiles: readonly KnowProfile[];
  /** The person shown (shared with the manuals and maps), or null. */
  personId: string | null;
  onPersonChange: (profileId: string) => void;
  settings: KnowSettings;
  handle: KnowPageHandle;
  /**
   * A tally in progress (picks not saved yet), or not: while it is, the page
   * asks "Stop this round?" before anything would end it (another person,
   * Load example, Clear example, Remove everyone).
   */
  onTallyChange: (busy: boolean) => void;
}

export function JohariTab(props: JohariTabProps) {
  void props;
  return <p className="text-sm text-sub">The Johari window is being built.</p>;
}
