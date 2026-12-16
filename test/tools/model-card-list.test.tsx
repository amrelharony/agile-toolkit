import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ModelCard } from "@/lib/stores/workspace-types";

/**
 * Model Card Builder's card list (audit V3 E14, T099): every card shows the
 * training data its downloads carry. The list showed Use, Eval, Limits and
 * License only, so training data could be reviewed nowhere on screen.
 */

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/lib/signals/signal-bus", () => ({ emitSignal: () => {} }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { ModelCardClient } from "@/app/(tools)/model-card/model-card-client";

/** Two revisions of one model, saved half a second apart (the audit's pair). */
const atlas = (
  id: string,
  updatedAt: string,
  evaluation: string,
  limitations: string
): ModelCard => ({
  id,
  updatedAt,
  modelName: "Atlas-B",
  intendedUse: "Test routing",
  trainingData: "Generated, demo only",
  evaluation,
  limitations,
  license: "Internal",
});
const A = atlas(
  "62f56714-e450-4e8a-81d8-71f2be9672b7",
  "2026-12-15T14:17:32.751Z",
  "84%",
  "Limited languages"
);
const B = atlas(
  "2234b47b-7160-4b09-9e44-ad75947f6df1",
  "2026-12-15T14:17:33.247Z",
  "85%",
  "Five languages"
);
/** Saved with a name only. */
const BARE: ModelCard = {
  id: "modelCard_Q7xK2mPz",
  modelName: "Cirrus",
  updatedAt: "2026-12-10T08:00:00.000Z",
};

const items = () => screen.getAllByRole("listitem");

beforeEach(() => {
  useWorkspaceStore.setState({ modelCards: [A, B, BARE] });
});

describe("Model Card Builder list", () => {
  it("shows each card's training data with its other sections", () => {
    render(<ModelCardClient />);
    const [first, second, bare] = items();
    for (const li of [first, second]) {
      const lines = within(li)
        .getAllByText(/^(Use|Training data|Eval|Limits|License):$/)
        .map((label) => label.parentElement?.textContent);
      expect(lines).toEqual([
        "Use: Test routing",
        "Training data: Generated, demo only",
        expect.stringMatching(/^Eval: 8[45]%$/),
        expect.stringMatching(/^Limits: /),
        "License: Internal",
      ]);
    }
    // A card with no training data has no empty line for it.
    expect(within(bare).queryByText("Training data:")).toBeNull();
  });
});
