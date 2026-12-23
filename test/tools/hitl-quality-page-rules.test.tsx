import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * HITL Quality: the page's Log and the agent's record_review refuse the same
 * review, one naming no feature, reviewer or reason (lib/hitl/review), and
 * the agent's refusal says what the page asks for.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { HitlQualityClient } from "@/app/(tools)/hitl-quality/hitl-quality-client";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import "@/lib/actions/tools/hitl-quality";

const reviews = () => useWorkspaceStore.getState().hitlReviews ?? [];

beforeEach(() => useWorkspaceStore.setState({ hitlReviews: [] }));

describe("HITL Quality: a review names what was reviewed, on the page and for agents", () => {
  it("neither saves a review with only blank feature, reviewer and reason", async () => {
    render(<HitlQualityClient />);
    fireEvent.change(screen.getByLabelText("Feature"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: /^Log$/ }));
    expect(reviews()).toEqual([]);

    const action = registry.get("tool.hitl_quality.record_review")!;
    const r = await action.handler(
      action.paramsSchema.parse({ rating: 3, agreedWithModel: true, feature: "   " }),
      { userId: "u", source: "agent", squadProfileIds: [] }
    );
    expect(r).toMatchObject({ added: false, message: "Add a feature, reviewer or reason." });
    expect(reviews()).toEqual([]);
  });
});
