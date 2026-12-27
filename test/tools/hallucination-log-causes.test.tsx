import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Hallucination } from "@/lib/stores/workspace-types";

/**
 * AI-17: "By root cause" counted every incident ever logged, beside "Open by
 * severity", which counts open ones, and the guide says to fix the most
 * common cause. After eight retrieval misses were fixed their bar was still
 * the tallest, and with everything resolved both charts disappeared.
 */

const seen = vi.hoisted(() => ({ prompts: [] as { prompt: string }[] }));

vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: ({ config }: { config: { prompts: { prompt: string }[] } }) => {
    seen.prompts = config.prompts;
    return null;
  },
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: () => null,
}));

import "@/lib/actions/tools/hallucination-log";
import { HallucinationLogClient } from "@/app/(tools)/hallucination-log/hallucination-log-client";

const incidents = (
  rootCause: Hallucination["rootCause"],
  n: number,
  closed = false
): Hallucination[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${rootCause}-${i}`,
    input: `${rootCause} question ${i}`,
    actual: "A wrong answer.",
    severity: "high",
    rootCause,
    loggedAt: "2026-12-01T10:00:00.000Z",
    ...(closed ? { resolvedAt: "2026-12-10T10:00:00.000Z" } : {}),
  }));

const show = (hallucinations: Hallucination[]) => {
  useWorkspaceStore.setState({ hallucinations });
  return render(<HallucinationLogClient />);
};

beforeEach(() => {
  seen.prompts = [];
  useWorkspaceStore.setState({ hallucinations: [] });
});

describe("Hallucination Log: the cause chart is about open incidents (AI-17)", () => {
  it("leads with the cause of today's open ones, and gives both numbers in the table", async () => {
    show([...incidents("rag-miss", 8, true), ...incidents("prompt", 3), ...incidents("model", 1)]);
    const chart = screen.getByRole("figure", { name: "Open by root cause" });
    const summary = "Open: prompt 3, model 1. Closed: rag-miss 8.";
    expect(within(chart).getByText(summary)).toBeInTheDocument();
    expect(chart).toHaveAccessibleDescription(summary);
    fireEvent.click(within(chart).getByRole("button", { name: /table/i }));
    const rows = within(chart)
      .getAllByRole("row")
      .map((r) => Array.from(r.children, (c) => c.textContent));
    expect(rows).toEqual([
      ["Root cause", "Open", "Closed"],
      ["prompt", "3", "0"],
      ["model", "1", "0"],
      ["rag-miss", "0", "8"],
    ]);

    for (const p of seen.prompts) expect(p.prompt).toContain(`## By Root Cause\n\n${summary}`);
    const state = (await registry
      .get("tool.hallucination_log.list_state")!
      .handler({}, { userId: "u", source: "agent", squadProfileIds: [] } as never)) as {
      rootCauses: { cause: string; open: number; closed: number }[];
    };
    expect(state.rootCauses[0]).toEqual({ cause: "prompt", open: 3, closed: 0 });
  });

  it("closing an incident moves it to the closed count, and reopening moves it back", () => {
    show([...incidents("prompt", 2), ...incidents("model", 1)]);
    expect(screen.getByText("Open: prompt 2, model 1. None closed yet.")).toBeInTheDocument();
    const [first] = incidents("prompt", 1);
    const save = (x: Hallucination) =>
      act(() => useWorkspaceStore.getState().upsertHallucination(x));
    save({ ...first, resolvedAt: "2026-12-20T10:00:00.000Z" });
    expect(screen.getByText("Open: prompt 1, model 1. Closed: prompt 1.")).toBeInTheDocument();
    save(first);
    expect(screen.getByText("Open: prompt 2, model 1. None closed yet.")).toBeInTheDocument();
  });

  it("stays when nothing is open, and says so", () => {
    show([...incidents("rag-miss", 8, true), ...incidents("prompt", 3, true)]);
    const chart = screen.getByRole("figure", { name: "Closed by root cause" });
    expect(chart).toHaveTextContent("Nothing is open. Closed: rag-miss 8, prompt 3.");
    expect(screen.queryByText("Open by severity")).toBeNull();
    expect(screen.queryByText("Open by root cause")).toBeNull();
  });

  it("says the severity chart in words too, the worst first", () => {
    show([...incidents("prompt", 2), ...incidents("rag-miss", 1, true)]);
    const chart = screen.getByRole("figure", { name: "Open by severity" });
    expect(chart).toHaveAccessibleDescription(/^Open: \w+ 2\.$/);
    fireEvent.click(within(chart).getByRole("button", { name: /table/i }));
    const rows = within(chart).getAllByRole("row");
    expect(rows.map((r) => r.children[0].textContent)).toEqual([
      "Severity",
      "critical",
      "high",
      "medium",
      "low",
    ]);
  });

  it("shows no chart for an empty log", () => {
    show([]);
    expect(screen.queryByRole("figure")).toBeNull();
  });
});
