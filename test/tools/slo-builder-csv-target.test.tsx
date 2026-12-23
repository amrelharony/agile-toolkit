import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * Audit V3 E08: the SLO CSV wrote Target as the stored ratio
 * (99.99 % came out as 0.9998999999999999) under a header with no unit.
 * It now says "Target (%)" and holds the percentage the page shows.
 */

const exported = vi.hoisted(() => ({
  csv: null as null | { headers: string[]; rows: unknown[][] },
}));

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (p: { csvData: { headers: string[]; rows: unknown[][] } }) => {
    exported.csv = p.csvData;
    return null;
  },
}));
vi.mock("@/components/shared/smart-input", () => ({
  SmartInput: () => null,
}));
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

import { SloBuilderClient } from "@/app/(tools)/slo-builder/slo-builder-client";

beforeEach(() => {
  exported.csv = null;
  useWorkspaceStore.setState({
    sloBuilders: [
      {
        id: "sloBuilder:current",
        slos: [
          // What Add SLO stores for 99.99: 99.99 / 100.
          { id: "s1", name: "pay", sliDescription: "2xx", target: 99.99 / 100, windowDays: 30 },
          { id: "s2", name: "auth", sliDescription: "2xx", target: 0.99999, windowDays: 30 },
        ],
        burns: [],
      },
    ] as never,
  });
});

describe("SLO builder CSV target (E08)", () => {
  it("exports Target as a labelled percentage", () => {
    render(<SloBuilderClient />);
    const { headers, rows } = exported.csv!;
    const col = headers.indexOf("Target (%)");
    expect(col).toBe(1);
    expect(rows[0][col]).toBe(99.99);
    // Five nines keeps its last digit rather than rounding to 100.
    expect(rows[1][col]).toBe(99.999);
  });
});
