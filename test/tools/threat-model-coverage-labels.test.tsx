import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Threat } from "@/lib/stores/workspace-types";

/**
 * Audit V3 T063: one threat on a service (even a service typed with the
 * form's defaults, Spoofing at severity 3) counted it as "covered", and a
 * dash in the STRIDE matrix read as clean when it only means nothing is
 * logged. The tile now says "Services with threats", and the matrix says
 * what a dash means.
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

import { ThreatModelClient } from "@/app/(tools)/threat-model/threat-model-client";

const threat = (id: string, service: string): Threat => ({
  id,
  service,
  category: "spoofing",
  severity: 3,
  status: "open",
  raisedAt: "2026-12-01",
});

beforeEach(() => {
  useWorkspaceStore.setState({
    threatModels: [
      { id: "threatModel:current", threats: [threat("t1", "auth-api"), threat("t2", "billing")] },
    ],
  });
});

describe("Threat Model: what coverage means (T063)", () => {
  it("counts services with threats, and says a dash is not a review", () => {
    render(
      <TooltipProvider>
        <ThreatModelClient />
      </TooltipProvider>
    );
    expect(screen.queryByText("Services covered")).toBeNull();
    const label = screen.getByText("Services with threats");
    expect(label.parentElement!.nextElementSibling).toHaveTextContent("2");
    expect(
      screen.getByText(
        "A dash means no threat is logged in that category yet, not that it was reviewed and found clean."
      )
    ).toBeInTheDocument();
  });
});
