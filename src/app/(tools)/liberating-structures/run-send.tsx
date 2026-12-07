"use client";

/**
 * Sending a workshop run's lines on (P3.8 a2): "Send to…" on a line, on the
 * routes its section takes (How-Now-Wow's by the idea's colour), with Undo;
 * and How-Now-Wow's two batches, "Send the Now ideas to the backlog" and
 * "Test the Wow ideas", each one send with one Undo.
 *
 * The menu is off, with the reason beside it, on an example run and on a
 * line still holding a [placeholder]; a route that can't take the line yet
 * (a full Hypothesis Tracker) is greyed inside the menu with its own
 * reason. Every new item links back to the run (`sourceRef` with the run as
 * its doc), so the target's "From workshop run" opens it. The batch sender
 * and the hand-off registry load only when a batch is sent.
 */

import { SendToMenu } from "@/components/handoff/send-to-menu";
import type { HandoffLink, HandoffRouteId, HandoffSource } from "@/lib/handoffs/types";
import type { LsCaptureSectionDef } from "@/lib/liberating-structures/capture";
import type { WorkshopRun, WorkshopRunItem } from "@/lib/stores/workspace-types";

/** The tool a sent line links back to. */
const LS_TOOL = "liberating-structures";

/** Every route a workshop run sends on: ideas, steps, rules, questions and the Wow ideas. */
export const LS_SEND_ROUTES = [
  "backlog-story",
  "retro-action",
  "retro-topic",
  "agreement-rule",
  "hypothesis",
] as const satisfies readonly HandoffRouteId[];

/** What each route is called in a run's menu. */
export const LS_ROUTE_LABEL: Partial<Record<HandoffRouteId, string>> = {
  "backlog-story": "Backlog story",
  "retro-action": "Retro action",
  "retro-topic": "Retro topic",
  "agreement-rule": "Working Agreement rule",
  hypothesis: "Hypothesis to test",
};

/** A line as a hand-off: its words, its owner, where it came from, and the link back. */
export function lineSource(
  run: WorkshopRun,
  def: LsCaptureSectionDef,
  item: WorkshopRunItem,
  structureName: string
): HandoffSource {
  return {
    title: item.text.trim(),
    description: `From the ${structureName} run “${run.title}”: ${def.label}.`,
    ...(item.owner?.trim() ? { owner: item.owner.trim() } : {}),
    // A wicked question is something to talk over, not a concern.
    ...(def.id === "questions" ? { tone: "question" as const } : {}),
    sourceRef: { tool: LS_TOOL, id: item.id, doc: run.id },
  };
}

export function RunSendMenu({
  routes,
  source,
  sentTo,
  getLinks,
  onLinksChange,
  disabledReason,
  disabled,
}: {
  routes: readonly HandoffRouteId[];
  source: HandoffSource;
  sentTo: readonly HandoffLink[] | undefined;
  getLinks: () => readonly HandoffLink[] | undefined;
  onLinksChange: (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => void;
  /** Why the line can't be sent at all; shown beside the off trigger. */
  disabledReason?: string | null;
  /** Off without a reason of its own (a repeated row whose reason shows once elsewhere). */
  disabled?: boolean;
}) {
  if (routes.length === 0) return null;
  return (
    <SendToMenu
      routes={routes}
      item={source}
      sentTo={sentTo}
      getLinks={getLinks}
      onLinksChange={onLinksChange}
      itemLabels={LS_ROUTE_LABEL}
      disabledReason={disabledReason}
      disabled={disabled}
    />
  );
}

/** One line of a batch: the hand-off and its links in the run. */
export interface RunBatchItem {
  src: HandoffSource;
  getLinks: () => readonly HandoffLink[] | undefined;
  setLinks: (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => void;
}

/**
 * Send several lines on one route, with one toast and one Undo. Resolves
 * to how many went, or, when none could, the route's own reason (a full
 * Hypothesis Tracker) or null.
 */
export async function sendRunBatch(
  route: HandoffRouteId,
  items: readonly RunBatchItem[],
  label: string
): Promise<{ sent: number; problem: string | null }> {
  const [{ sendHandoffBatch }, { getHandoffRoute }] = await Promise.all([
    import("@/lib/handoffs/send"),
    import("@/lib/handoffs/registry"),
  ]);
  const links = sendHandoffBatch(
    route,
    items.map((i) => ({ src: i.src, links: { getLinks: i.getLinks, setLinks: i.setLinks } })),
    label
  );
  if (links.length > 0) return { sent: links.length, problem: null };
  const first = items[0];
  const problem = first ? (getHandoffRoute(route).problem?.(first.src)?.trim() ?? null) : null;
  return { sent: 0, problem: problem || null };
}
