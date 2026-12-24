import { beforeEach, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import type { PromptDefinition } from "@/lib/ai-prompts/types";

/**
 * The Vulnerability and Accessibility trackers keep their newest entries first
 * and their prompts list 25. The one overdue the longest is the oldest, so it
 * used to be cut while the prompt asked which ones are in breach. The pages
 * pass their own order: the most urgent first.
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
vi.mock("@/app/(tools)/vuln-burndown/charts", () => ({ OpenVulnsChart: () => null }));
vi.mock("@/app/(tools)/a11y-tracker/charts", () => ({ A11yOpenIssuesChart: () => null }));

import { A11yTrackerClient } from "@/app/(tools)/a11y-tracker/a11y-tracker-client";
import { VulnBurndownClient } from "@/app/(tools)/vuln-burndown/vuln-burndown-client";
import { TooltipProvider } from "@/components/ui/tooltip";
import { addDays } from "@/lib/impediments/model";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { todayLocalISO } from "@/lib/utils/formatters";

const ago = (n: number) => addDays(todayLocalISO(), -n);
/** Newest first, as the pages add them: 29 done, then the first one, still open. */
const rows = Array.from({ length: 30 }, (_, i) => ({
  id: `x${i}`,
  description: `Row ${i + 1}.`,
  severity: "critical" as const,
  status: i === 29 ? ("open" as const) : ("resolved" as const),
  openedAt: ago(i + 10),
  ...(i === 29 ? {} : { resolvedAt: ago(i + 5) }),
}));

const listed = (page: ReactNode) => {
  render(<TooltipProvider>{page}</TooltipProvider>);
  return seen.prompts.map(({ prompt }) => ({
    prompt,
    rows: Array.from(prompt.matchAll(/Row (\d+)\./g), (m) => Number(m[1])),
  }));
};

beforeEach(() => {
  seen.prompts = [];
});

it("Vulnerability Burn-Down: the open, overdue one leads the prompts' table", () => {
  useWorkspaceStore.setState({
    vulnBurndowns: [
      { id: "vulnBurndown:current", vulns: rows.map((r) => ({ ...r, slaTargetDays: 7 })) },
    ],
  });
  const prompts = listed(<VulnBurndownClient />);
  expect(prompts).toHaveLength(2);
  for (const p of prompts) {
    expect(p.rows).toHaveLength(25);
    expect(p.rows[0]).toBe(30);
    expect(p.prompt).toContain("(Showing 25 of 30 vulnerabilities, the most urgent first)");
  }
});

it("Accessibility Audit Tracker: the open one leads the prompts' table", () => {
  useWorkspaceStore.setState({
    a11yTrackers: [
      {
        id: "a11yTracker:current",
        issues: rows.map((r) => ({ ...r, component: "Button", wcagCriterion: "1.1.1" })),
      },
    ],
  });
  const prompts = listed(<A11yTrackerClient />);
  expect(prompts).toHaveLength(2);
  for (const p of prompts) {
    expect(p.rows).toHaveLength(25);
    expect(p.rows[0]).toBe(30);
    expect(p.prompt).toContain("(Showing 25 of 30 issues, the most urgent first)");
  }
});
