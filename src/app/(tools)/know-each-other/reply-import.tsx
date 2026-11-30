"use client";

/**
 * "Paste replies": the reply codes people send back from their fill-in
 * page, matched to a person here (or a new one) and brought in with Undo;
 * and `/know-each-other#reply=…`, offered the same way. Its builder (the
 * fill-in links part) replaces this stub, keeping the props: the page loads
 * it with next/dynamic in the People panel, mounted whenever the page is.
 */

import type { KnowProfile, TeamMember } from "@/lib/stores/workspace-types";
import type { KnowSettings } from "@/lib/know-each-other/state";
import type { KnowPageHandle } from "./know-handle";

export interface ReplyImportProps {
  /** Everyone here, read clean. */
  profiles: readonly KnowProfile[];
  roster: readonly TeamMember[];
  settings: KnowSettings;
  handle: KnowPageHandle;
  /**
   * A reply added a new person: their row, for the page to check as the add
   * form does, write with the Team page's spelling and member id (when the
   * name is on it; never the row's own), announce ("Added Maya.") and show
   * (unless a Johari round is running). Returns why it couldn't, or null.
   */
  onAdd: (profile: KnowProfile) => string | null;
}

export function ReplyImport(props: ReplyImportProps) {
  void props;
  return null;
}
