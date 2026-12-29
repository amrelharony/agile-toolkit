"use client";

import { Sparkles, AlertTriangle } from "lucide-react";
import type { ClusterResult } from "@/lib/whiteboard/cluster-bridge";
import { nib } from "@/lib/ink/draft";
import type { BoardInsight } from "@/lib/analytics/board-insights";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { AiBrainstormSection } from "./ai-brainstorm-section";
import { AiClusterSummarize } from "./ai-cluster-summarize";
import { AiCatchupSection } from "./ai-catchup-section";
import { AiSelectionActions, type ActionItem } from "./ai-selection-actions";
import { AiMindMapSection, type MindMapTreeNode } from "./ai-mind-map-section";
import { CanvasSheet } from "./canvas-sheet";
import { clusterInk } from "../lib/cluster-ink";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import type { ToolPromptConfig } from "@/lib/ai-prompts/types";

interface Props {
  boardId: string;
  selection: readonly string[];
  clusters: readonly ClusterResult[];
  insights: readonly BoardInsight[];
  /** This board's live object list — used to resolve cluster member ids
   * to their texts when the user runs cluster summarisation, and what
   * Extract action items reads when nothing is selected. */
  objects: readonly WhiteboardObject[];
  onSelectCluster: (objectIds: string[]) => void;
  onClose: () => void;
  /** Called when the brainstorm action produces new sticky texts.
   * Parent creates the actual board objects (positions + ids). */
  onApplyStickies: (texts: string[]) => void;
  /** Called when cluster summarisation completes. The cluster carries
   * its bbox so the parent can drop the summary sticky at the right
   * position. */
  onApplyClusterSummary: (cluster: ClusterResult, text: string) => void;
  /** Called when translate/rewrite completes. Map keys are object ids,
   * values are the new text. Parent picks the right field per type
   * (sticky.content vs frame.label vs card.title etc.). */
  onApplyTextUpdates: (updates: Record<string, string>) => void;
  /** Called when extract-action-items completes. Parent drops a
   * column of cards on the canvas with these titles + owners. */
  onApplyActionItems: (items: readonly ActionItem[]) => void;
  /** Called when AI mind-map generation completes. Parent builds the
   * mindMapNode hierarchy + auto-layout. */
  onApplyMindMapTree: (root: MindMapTreeNode) => void;
  /** Move focus into the panel as it opens (it was asked for). False when
   * it opens by itself: restored on load, or turned on from another screen. */
  autoFocus?: boolean;
  /** The board as prompts to copy into any assistant (AI Prompts, at the panel's foot). */
  prompts?: ToolPromptConfig;
}

/** Three notes in the loop they have on the board. */
const LOOPED_NOTES =
  "M7.4 8.2L12.4 7.8L12.8 12.6L7.8 13ZM14.4 7L19 7.4L18.6 12L14 11.6ZM10.6 14.6L15.6 14.2L16 19L11 19.4Z";
const LOOP = nib(
  "M5.6 5.2Q13 1.6 20.4 4.6Q24.6 11.4 21 19.4Q13.4 25.6 5.4 21.4Q0.6 13 5.2 5.4Q8 2.6 12.4 2.2",
  2.8,
  3
);

function ClusterMark({ ink }: { ink: string }) {
  return (
    <svg viewBox="0 0 26 26" className="h-6 w-6 shrink-0" aria-hidden="true" focusable="false">
      <path d={LOOPED_NOTES} fill="var(--text)" fillOpacity={0.55} />
      <path d={LOOP} fill={ink} />
    </svg>
  );
}

export function AIInsightsPanel({
  boardId,
  selection,
  clusters,
  insights,
  objects,
  onSelectCluster,
  onClose,
  onApplyStickies,
  onApplyClusterSummary,
  onApplyTextUpdates,
  onApplyActionItems,
  onApplyMindMapTree,
  autoFocus = true,
  prompts,
}: Props) {
  // Pre-build a Map<id, object> so each cluster's summarize button
  // can resolve its members in O(1) without re-walking the full
  // object list. Cheap; rebuilt only when objects identity changes.
  const objectsById = new Map<string, WhiteboardObject>();
  for (const o of objects) objectsById.set(o.id, o);
  return (
    // The board's panel on wider screens. On a phone, a half sheet that isn't modal: the
    // board stays in view and in use under it, so a cluster picked here can
    // be seen selected. It stays open beside the board, so Escape closes
    // it only from inside it (and never from its topic fields): one on the
    // board is the board's (cancel a gesture, clear the selection).
    <CanvasSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="half"
      modal={false}
      autoFocus={autoFocus}
      title={
        <>
          <Sparkles className="w-4 h-4 text-accent" aria-hidden="true" />
          AI Insights
        </>
      }
      closeLabel="Close AI insights"
      bodyClassName="p-3 space-y-4"
      data-testid="ai-insights-panel"
    >
      <AiCatchupSection key={boardId} boardId={boardId} />

      <AiSelectionActions
        selection={selection}
        objects={objects}
        onApplyTextUpdates={onApplyTextUpdates}
        onApplyActionItems={onApplyActionItems}
      />

      <AiBrainstormSection onApplyStickies={onApplyStickies} />

      <AiMindMapSection onApplyTree={onApplyMindMapTree} />

      <section>
        <h4 className="text-xs uppercase tracking-wider text-sub mb-2">Detected clusters</h4>
        {clusters.length === 0 ? (
          <p className="text-xs text-sub italic">
            Add at least 4 stickies to detect clusters automatically.
          </p>
        ) : (
          <ul className="space-y-2">
            {clusters.map((c) => {
              const memberObjects = c.objectIds
                .map((id) => objectsById.get(id))
                .filter((o): o is WhiteboardObject => !!o);
              return (
                <li key={c.id} className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectCluster(c.objectIds)}
                    className="w-full flex items-center justify-between p-2 rounded border border-border bg-surface-deep hover:bg-accent/5 text-left"
                  >
                    <span className="flex items-center gap-2">
                      <ClusterMark ink={clusterInk(c.id)} />
                      <span className="text-xs text-text font-medium">Cluster {c.id + 1}</span>
                    </span>
                    <span className="text-xs text-sub font-mono">
                      {c.objectIds.length} item{c.objectIds.length === 1 ? "" : "s"}
                    </span>
                  </button>
                  <AiClusterSummarize
                    cluster={c}
                    memberObjects={memberObjects}
                    onApplySummary={onApplyClusterSummary}
                  />
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-xs text-sub italic mt-2">
          Click a cluster to select its objects, or Summarize to distil it into a single sticky.
        </p>
      </section>

      <section>
        <h4 className="text-xs uppercase tracking-wider text-sub mb-2 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 text-warning" />
          Board hygiene
        </h4>
        {insights.length === 0 ? (
          <p className="text-xs text-success">No anti-patterns detected. Board is healthy.</p>
        ) : (
          <ul className="space-y-2">
            {insights.map((i) => (
              <li key={i.id} className="text-xs border border-border bg-surface-deep rounded p-2">
                <div className="flex items-baseline justify-between mb-1">
                  <span className="text-text font-medium">{i.title}</span>
                  <span
                    // Higher-contrast palette — see canvas-client for
                    // rationale. Was text-*-300 on bg-*-500/20.
                    className={`text-xs uppercase font-bold px-1 py-0.5 rounded ${
                      i.severity === "critical"
                        ? "bg-danger/10 text-danger"
                        : i.severity === "warn"
                          ? "bg-warning/10 text-warning"
                          : "bg-accent/10 text-accent"
                    }`}
                  >
                    {i.severity}
                  </span>
                </div>
                <p className="text-sub">{i.detail}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {prompts && (
        <section>
          <h4 className="text-xs uppercase tracking-wider text-sub mb-2">Use another assistant</h4>
          <p className="text-xs text-sub mb-2">
            Copy a prompt with this board in it, and paste it into the AI you use.
          </p>
          <AiPromptGenerator config={prompts} />
        </section>
      )}
    </CanvasSheet>
  );
}
