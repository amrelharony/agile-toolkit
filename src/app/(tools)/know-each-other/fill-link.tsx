"use client";

/**
 * "Copy fill-in link": a link (with a QR code when it fits) that lets each
 * person write their own entries on their own device. Its builder (the
 * fill-in links part) replaces this stub, keeping the props: the page
 * loads it with next/dynamic in the People panel.
 */

import type { KnowSettings } from "@/lib/know-each-other/state";

export interface FillLinkPanelProps {
  settings: KnowSettings;
  /** Log `link_made` with the parts the link asks for (never a name or text). */
  log: (action: string, payload?: Record<string, unknown>) => void;
}

export function FillLinkPanel(props: FillLinkPanelProps) {
  void props;
  return null;
}
