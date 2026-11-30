"use client";

/**
 * The Johari tab: a person picks their own words, then the team's picks on
 * a passed phone or counted from paper, and the window's four panes. Its
 * builder (the Johari and game part) replaces this stub, keeping the props:
 * the page loads it with next/dynamic when the tab first opens, and
 * unmounts it when another tab is shown.
 */

import type { KnowProfile } from "@/lib/stores/workspace-types";
import type { KnowSettings } from "@/lib/know-each-other/state";
import type { KnowPageHandle, KnowStopRef } from "./know-handle";

export interface JohariTabProps {
  /** Everyone here, read clean. */
  profiles: readonly KnowProfile[];
  /**
   * The person shown (shared with the manuals and maps), or null for the
   * first person here. While a round runs it is the round's subject: the
   * page sets it to the person shown when `onTallyChange(true)` arrives and
   * changes it only after asking and stopping the round. So during a round
   * an id no profile has means the subject's entries were removed meanwhile
   * (a sync or Amr): say `KNOW_GONE`, never switch to someone else.
   */
  personId: string | null;
  /** Show another person. While a round runs the page asks first, and stops it on yes. */
  onPersonChange: (profileId: string) => void;
  settings: KnowSettings;
  handle: KnowPageHandle;
  /**
   * A round in progress (picks not saved yet), or not, reported each time
   * it starts and ends, on unmount too. While it runs, the page asks "Stop
   * this round?" before anything that would end it: another person (the
   * People panel, a link, this tab's own picker), another tab (a tab or a
   * `?tab=` link), Load example, Clear example, removing the subject and
   * Remove everyone. A person added meanwhile is added without being shown.
   */
  onTallyChange: (busy: boolean) => void;
  /**
   * Set it while a round runs to a function that drops the picks and ends
   * the round (then report `onTallyChange(false)`); the page calls it when
   * the person confirms "Stop the round", before it goes on.
   */
  stopTallyRef: KnowStopRef;
}

export function JohariTab(props: JohariTabProps) {
  void props;
  return <p className="text-sm text-sub">The Johari window is being built.</p>;
}
