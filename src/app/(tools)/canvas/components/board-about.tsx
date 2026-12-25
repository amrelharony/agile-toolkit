"use client";

import dynamic from "next/dynamic";
import { part } from "@/components/shared/page-part";
import { HowItWorks } from "@/components/tool-frame/how-it-works";
import { RelatedTools } from "@/components/tool-frame/related-tools";
import type { BoardInsight } from "@/lib/analytics/board-insights";
import { BoardInsightsList } from "./board-insights-list";

// Client-only, as in ToolPageWrapper: they import most tools' stores.
const InsightsEngine = dynamic(
  part(() => import("@/components/shared/insights-engine").then((m) => m.InsightsEngine), {
    quiet: true,
  }),
  { ssr: false }
);
const NextStepCard = dynamic(
  part(() => import("@/components/tool-frame/next-step").then((m) => m.NextStepCard), {
    quiet: true,
  }),
  { ssr: false }
);

/**
 * What a tool page shows around the tool (How this works, the insights,
 * the next step, related tools) and the board's own insights, for a
 * compact board, where the board is the whole page and these live in its
 * Board menu's About instead (ToolPageWrapper's `layout="board"`).
 */
export function BoardAbout({
  toolId,
  insights,
}: {
  toolId: string;
  insights: readonly BoardInsight[];
}) {
  return (
    <div className="space-y-4" data-testid="board-about">
      <HowItWorks toolId={toolId} />
      <BoardInsightsList insights={insights} />
      <InsightsEngine toolId={toolId} limit={2} />
      <NextStepCard toolId={toolId} />
      <RelatedTools toolId={toolId} />
    </div>
  );
}
