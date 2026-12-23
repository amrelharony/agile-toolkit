import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RedTeamFinding } from "@/lib/stores/workspace-types";

/**
 * Audit V3 T095: with nothing logged, the red-team page read "0%" for
 * attack success, as if attacks had been tried and all failed, and
 * list_state said successRate 0. Both now say there is no rate yet.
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

const rate = () => screen.getByText("Historical attack success").nextElementSibling!.textContent;

const finding = (id: string, successful: boolean): RedTeamFinding => ({
  id,
  attackVector: "prompt injection",
  severity: "high",
  successful,
  loggedAt: "2026-12-01T10:00:00.000Z",
});

beforeEach(() => {
  useWorkspaceStore.setState({ redTeamFindings: [] });
});

describe("AI Red-Team: success rate with nothing logged (T095)", () => {
  it("the page shows a dash, not 0%, until a finding is logged", () => {
    const { unmount } = render(<AIRedTeamClient />);
    expect(rate()).toBe("—");
    unmount();

    useWorkspaceStore.setState({
      redTeamFindings: [finding("a", true), finding("b", false), finding("c", false)],
    });
    render(<AIRedTeamClient />);
    expect(rate()).toBe("33%");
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
