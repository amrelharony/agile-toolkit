import { beforeEach, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import type { PromptDefinition } from "@/lib/ai-prompts/types";

/**
 * Impediments' AI prompts list 20 rows. A team that resolved its first 20 and
 * has four open now used to send only the resolved ones, then ask which have
 * been open too long. The page passes its own order: the unresolved first.
 */

const seen = vi.hoisted(() => ({ prompts: [] as PromptDefinition[] }));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: ({ config }: { config: { prompts: PromptDefinition[] } }) => {
    seen.prompts = config.prompts;
    return null;
  },
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/app/(tools)/impediments/charts", () => ({ WeeklyImpedimentsChart: () => null }));

import { ImpedimentsClient } from "@/app/(tools)/impediments/impediments-client";
import { TooltipProvider } from "@/components/ui/tooltip";
import { addDays } from "@/lib/impediments/model";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Impediment } from "@/lib/stores/workspace-types";
import { todayLocalISO } from "@/lib/utils/formatters";

const ago = (n: number) => addDays(todayLocalISO(), -n);

const seed = (resolved: number, open: number): Impediment[] => [
  ...Array.from({ length: resolved }, (_, i) => ({
    id: `r${i}`,
    title: `Cleared ${i}.`,
    severity: "low" as const,
    raisedAt: ago(90 - i),
    resolvedAt: ago(60 - i),
    source: "manual" as const,
  })),
  ...Array.from({ length: open }, (_, i) => ({
    id: `o${i}`,
    title: `Still open ${i}.`,
    severity: "critical" as const,
    raisedAt: ago(4 - i),
    source: "manual" as const,
  })),
];

const renderWith = (impediments: Impediment[]) => {
  useWorkspaceStore.setState({ impediments });
  render(
    <TooltipProvider>
      <ImpedimentsClient />
    </TooltipProvider>
  );
  return (id: string) => seen.prompts.find((p) => p.id === id)!.prompt;
};

beforeEach(() => {
  seen.prompts = [];
});

it("lists every open one first in the pattern and root-cause prompts", () => {
  const prompt = renderWith(seed(20, 4));
  for (const id of ["impediment-patterns", "impediment-rootcause"]) {
    const rows = prompt(id)
      .split("\n")
      .filter((l) => /^\| (Cleared|Still open) /.test(l))
      .map((l) => l.split(" | ")[0].slice(2));
    expect(rows).toHaveLength(20);
    expect(rows.slice(0, 4)).toEqual([0, 1, 2, 3].map((i) => `Still open ${i}.`));
    // Then the latest resolved.
    expect(rows[4]).toBe("Cleared 19.");
    expect(prompt(id)).toContain("(Showing 20 of 24 impediments, the unresolved ones first)");
  }
});
