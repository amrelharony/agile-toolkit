import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * Audit V3 T095: with nothing logged, the red-team page read "0%" for
 * attack success, as if attacks had been tried and all failed, and
 * list_state said successRate 0. list_state now says there is no rate yet;
 * the page has none at all since AI-10: it counts the attacks that still work.
 */

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: () => null,
}));

import "@/lib/actions/tools/ai-red-team";
import { AIRedTeamClient } from "@/app/(tools)/ai-red-team/ai-red-team-client";

const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });

beforeEach(() => {
  useWorkspaceStore.setState({ redTeamFindings: [] });
});

describe("AI Red-Team: success rate with nothing logged (T095)", () => {
  it("the page shows no percentage, and no colour that says it went well or badly", () => {
    render(<AIRedTeamClient />);
    expect(screen.queryByText(/%/)).toBeNull();
    const count = screen.getByText("Attacks that still work").nextElementSibling!;
    expect(count.textContent).toBe("0");
    expect(count).toHaveClass("text-text");
  });

  it("list_state has no success rate for an empty log", async () => {
    const r = (await registry.get("tool.ai_red_team.list_state")!.handler({}, ctx())) as {
      total: number;
      successRate: number | null;
    };
    expect(r.total).toBe(0);
    expect(r.successRate).toBeNull();
  });
});
