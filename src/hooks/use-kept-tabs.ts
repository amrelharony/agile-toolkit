"use client";

import { useState } from "react";

/**
 * A page's tabs that keep what is typed in them: Radix takes a hidden tab
 * out of the page, and a half-filled form with it. Spread the result on
 * each TabsContent: nothing is added until the tab is first shown, and from
 * then on it stays mounted, hidden while another one shows.
 *
 *   const kept = useKeptTabs(tab);
 *   <TabsContent value="sessions" {...kept("sessions")}>…</TabsContent>
 */
export function useKeptTabs<T extends string>(
  tab: T
): (id: T) => { forceMount?: true; hidden?: boolean } {
  const [visited, setVisited] = useState<ReadonlySet<T>>(() => new Set([tab]));
  if (!visited.has(tab)) setVisited(new Set([...Array.from(visited), tab]));
  return (id) => (visited.has(id) ? { forceMount: true, hidden: tab !== id } : {});
}
