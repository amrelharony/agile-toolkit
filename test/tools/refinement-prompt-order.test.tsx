import { beforeAll, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import type { PromptDefinition } from "@/lib/ai-prompts/types";

/**
 * Refinement's AI prompts list 20 checked stories. The backlog grows at the
 * end, so the first 20 were the oldest checks; the latest are sent now, the
 * checks saved by name among them.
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

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

import { RefinementClient } from "@/app/(tools)/refinement/refinement-client";
import {
  DEFAULT_CRITERIA,
  useRefinementStore,
  type StorySave,
} from "@/app/(tools)/refinement/store";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Story } from "@/lib/stores/workspace-types";

const day = (i: number) => `2026-10-${String(i).padStart(2, "0")}`;

it("lists the latest checks first", () => {
  const stories = Array.from(
    { length: 22 },
    (_, k): Story => ({
      id: `s${k + 1}`,
      title: `Story ${k + 1}.`,
      status: "backlog",
      readiness: { checked: [], ready: false, updatedAt: `${day(k + 1)}T10:00:00.000Z` },
    })
  );
  const byName = (id: string, on: number): StorySave => ({
    id,
    storyName: `By name ${on}.`,
    date: day(on),
    checks: [],
    totalCriteria: 1,
    metCount: 0,
    passRate: 0,
  });
  useWorkspaceStore.setState({ stories, sprints: [] });
  // Stored newest first.
  useRefinementStore.setState({
    criteria: DEFAULT_CRITERIA,
    history: [byName("h2", 25), byName("h1", 2)],
  });
  render(
    <TooltipProvider>
      <RefinementClient />
    </TooltipProvider>
  );
  expect(seen.prompts.length).toBeGreaterThan(0);
  const { prompt } = seen.prompts[0];
  const names = Array.from(prompt.matchAll(/(Story|By name) (\d+)\./g), (m) => m[0]);
  expect(names).toEqual([
    "By name 25.",
    ...Array.from({ length: 19 }, (_, k) => `Story ${22 - k}.`),
  ]);
  expect(prompt).toContain("(Showing the latest 20 of 24 stories)");
});
