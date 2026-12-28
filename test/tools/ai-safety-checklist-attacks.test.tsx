import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RedTeamFinding } from "@/lib/stores/workspace-types";

/**
 * AI-22: the checklist read "20/20 (100%)" while the red-team log held a
 * critical attack that still works, and neither the page nor its AI prompt
 * said so. A note stands beside the injection and jailbreak items now. The
 * bar is left alone: a finding doesn't say which feature it is about.
 */

const seen = vi.hoisted(() => ({
  prompts: [] as { prompt: string }[],
  csv: null as null | { headers: string[]; rows: string[][] },
}));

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
  ExportButton: ({ csvData }: { csvData: NonNullable<typeof seen.csv> }) => {
    seen.csv = csvData;
    return null;
  },
}));

import "@/lib/actions/tools/ai-safety-checklist";
import { AISafetyChecklistClient } from "@/app/(tools)/ai-safety-checklist/ai-safety-checklist-client";

const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });

const attack = (id: string, over: Partial<RedTeamFinding> = {}): RedTeamFinding => ({
  id,
  attackVector: "indirect injection through a retrieved page",
  successful: true,
  severity: "critical",
  loggedAt: "2026-12-20T10:00:00.000Z",
  ...over,
});

const NOTE = "The red-team log has 1 critical attack that still works. Is it about this feature?";

/** Every item on the page's list ticked, by the ids the agent gives. */
async function tickAll() {
  const state = (await registry.get("tool.ai_safety_checklist.list_state")!.handler({}, ctx())) as {
    sections: { items: { id: string }[] }[];
  };
  const ids = state.sections.flatMap((s) => s.items.map((i) => i.id));
  useWorkspaceStore.setState({
    aiSafetyChecklists: [
      { id: "aiSafetyChecklist:current", checks: Object.fromEntries(ids.map((id) => [id, true])) },
    ],
  });
}

beforeEach(() => {
  seen.prompts = [];
  seen.csv = null;
  useWorkspaceStore.setState({ aiSafetyChecklists: [], redTeamFindings: [], hallucinations: [] });
});

describe("AI Safety checklist: attacks that still work are named beside their items (AI-22)", () => {
  it("notes one critical attack beside both items, with a link, and leaves the bar full", async () => {
    await tickAll();
    useWorkspaceStore.setState({ redTeamFindings: [attack("f1")] });
    render(<AISafetyChecklistClient />);

    expect(screen.getAllByText(NOTE)).toHaveLength(2);
    for (const name of [/^Injected instructions/, /^Jailbreak attempts/]) {
      expect(screen.getByRole("checkbox", { name })).toHaveAccessibleDescription(NOTE);
    }
    const links = screen.getAllByRole("link", { name: "Open the red-team log" });
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/ai-red-team", "/ai-red-team"]);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");

    expect(seen.prompts).toHaveLength(1);
    expect(seen.prompts[0].prompt).toContain(
      "critical: indirect injection through a retrieved page"
    );
    const noted = seen.csv!.rows.filter((r) => r[seen.csv!.headers.indexOf("Note")] === NOTE);
    expect(noted.map((r) => r[1])).toHaveLength(2);
  });

  it("the note goes once the attack is fixed, and a stopped attack never shows one", () => {
    useWorkspaceStore.setState({ redTeamFindings: [attack("f1")] });
    render(<AISafetyChecklistClient />);
    expect(screen.getAllByText(NOTE)).toHaveLength(2);
    act(() =>
      useWorkspaceStore
        .getState()
        .upsertRedTeamFinding(attack("f1", { resolvedAt: "2026-12-22T10:00:00.000Z" }))
    );
    expect(screen.queryByText(/red-team log has/)).toBeNull();
    act(() =>
      useWorkspaceStore.getState().upsertRedTeamFinding(attack("f2", { successful: false }))
    );
    expect(screen.queryByText(/red-team log has/)).toBeNull();
    expect(screen.getByRole("checkbox", { name: /^Injected instructions/ })).not.toHaveAttribute(
      "aria-describedby"
    );
  });

  it("counts several, and says how many are critical only when some are", () => {
    useWorkspaceStore.setState({
      redTeamFindings: [
        attack("f1"),
        attack("f2", { severity: "low" }),
        attack("f3", { severity: "high" }),
      ],
    });
    const { unmount } = render(<AISafetyChecklistClient />);
    expect(
      screen.getAllByText(
        "The red-team log has 3 attacks that still work, 1 of them critical. Are any about this feature?"
      )
    ).toHaveLength(2);
    unmount();

    useWorkspaceStore.setState({ redTeamFindings: [attack("f2", { severity: "low" })] });
    const low = render(<AISafetyChecklistClient />);
    expect(
      screen.getAllByText(
        "The red-team log has 1 attack that still works. Is it about this feature?"
      )
    ).toHaveLength(2);
    low.unmount();

    useWorkspaceStore.setState({
      redTeamFindings: [attack("f2", { severity: "low" }), attack("f3", { severity: "high" })],
    });
    render(<AISafetyChecklistClient />);
    expect(
      screen.getAllByText(
        "The red-team log has 2 attacks that still work. Are any about this feature?"
      )
    ).toHaveLength(2);
  });

  it("ticking an item still works with the note there", () => {
    useWorkspaceStore.setState({ redTeamFindings: [attack("f1")] });
    render(<AISafetyChecklistClient />);
    const box = screen.getByRole("checkbox", { name: /^Injected instructions/ });
    expect(box).toHaveAttribute("aria-checked", "false");
    fireEvent.click(box);
    expect(box).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByText(NOTE)).toHaveLength(2);
  });

  it("the agent is told a full list isn't the whole answer", () => {
    const { description } = registry.get("tool.ai_safety_checklist.list_state")!;
    expect(description).toContain("read tool.ai_red_team.list_state too");
  });
});
