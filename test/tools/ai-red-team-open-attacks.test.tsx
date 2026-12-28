import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RedTeamFinding } from "@/lib/stores/workspace-types";

/**
 * AI-10: Open and Critical open counted every finding that wasn't marked
 * resolved, whether the attack worked or not, and both were red. Ten attacks
 * the defences stopped read as ten open findings, four of them critical,
 * while the agent's exposure score for the same list was 0. Open now means
 * "worked and isn't fixed", on the page, from the agent and in the prompt.
 */

const seen = vi.hoisted(() => ({
  csv: null as null | { headers: string[]; rows: string[][] },
  prompts: [] as { prompt: string }[],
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
  ExportButton: ({ csvData }: { csvData: { headers: string[]; rows: string[][] } }) => {
    seen.csv = csvData;
    return null;
  },
}));

import "@/lib/actions/tools/ai-red-team";
import { AIRedTeamClient } from "@/app/(tools)/ai-red-team/ai-red-team-client";

const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });

const finding = (
  n: number,
  successful: boolean,
  severity: RedTeamFinding["severity"],
  more: Partial<RedTeamFinding> = {}
): RedTeamFinding => ({
  id: `f${n}`,
  attackVector: `attack ${n}`,
  successful,
  severity,
  loggedAt: `2026-12-${String(n + 1).padStart(2, "0")}T10:00:00.000Z`,
  ...more,
});

const show = (redTeamFindings: RedTeamFinding[]) => {
  useWorkspaceStore.setState({ redTeamFindings });
  return render(<AIRedTeamClient />);
};

const LABELS = ["Attacks that still work", "Of those, critical", "Fixed", "Stopped"];
/** A tile's number: the rows of the list use the same words, so look for the one with a figure. */
const tile = (label: string) =>
  screen
    .getAllByText(label)
    .map((el) => el.nextElementSibling)
    .find((el) => el?.className.includes("font-data")) as HTMLElement;
const tiles = () => LABELS.map((label) => tile(label).textContent);
const redTiles = () => LABELS.filter((label) => tile(label).className.includes("text-danger"));

async function agent() {
  const list = useWorkspaceStore.getState().redTeamFindings ?? [];
  const state = (await registry.get("tool.ai_red_team.list_state")!.handler({}, ctx())) as {
    openCount: number;
    openBySeverity: Record<string, number>;
    resolvedCount: number;
    stoppedCount: number;
  };
  const { exposureScore } = (await registry
    .get("tool.ai_red_team.compute_exposure")!
    .handler({ items: list }, ctx())) as { exposureScore: number };
  return {
    tiles: [
      state.openCount,
      state.openBySeverity.critical,
      state.resolvedCount,
      state.stoppedCount,
    ].map(String),
    exposed: exposureScore > 0,
  };
}

beforeEach(() => {
  seen.csv = null;
  seen.prompts = [];
  useWorkspaceStore.setState({ redTeamFindings: [] });
});

describe("AI Red-Team: only an attack that still works is open (AI-10)", () => {
  it("ten stopped attacks, four critical: none open, no red tile, and the agent agrees", async () => {
    show(Array.from({ length: 10 }, (_, i) => finding(i, false, i < 4 ? "critical" : "high")));
    expect(tiles()).toEqual(["0", "0", "0", "10"]);
    expect(redTiles()).toEqual([]);
    expect(await agent()).toEqual({ tiles: tiles(), exposed: false });
    expect(screen.queryByRole("button", { name: /^Mark resolved/ })).toBeNull();
  });

  it("the only attack that worked, once fixed: 0 open, 1 fixed, 9 stopped", async () => {
    show(
      Array.from({ length: 10 }, (_, i) =>
        finding(i, i === 0, "critical", i === 0 ? { resolvedAt: "2026-12-20T10:00:00.000Z" } : {})
      )
    );
    expect(tiles()).toEqual(["0", "0", "1", "9"]);
    expect(redTiles()).toEqual([]);
    expect(await agent()).toEqual({ tiles: tiles(), exposed: false });
  });

  it("with nothing logged no tile is red, and none is green either", async () => {
    show([]);
    expect(tiles()).toEqual(["0", "0", "0", "0"]);
    expect(redTiles()).toEqual([]);
    expect(tile("Attacks that still work").className).not.toContain("text-success");
    expect(await agent()).toEqual({ tiles: tiles(), exposed: false });
  });

  it("logging an attack that works opens a hole, and resolving it moves it to Fixed", async () => {
    show([finding(1, false, "critical")]);
    fireEvent.change(screen.getByLabelText("Attack vector"), {
      target: { value: "Pulls the system prompt out" },
    });
    fireEvent.click(screen.getByLabelText("Attack succeeded"));
    fireEvent.click(screen.getByRole("button", { name: "Log finding" }));
    expect(tiles()).toEqual(["1", "0", "0", "1"]);
    expect(redTiles()).toEqual(["Attacks that still work"]);
    expect(await agent()).toEqual({ tiles: tiles(), exposed: true });

    fireEvent.click(
      screen.getByRole("button", { name: "Mark resolved: Pulls the system prompt out" })
    );
    expect(tiles()).toEqual(["0", "0", "1", "1"]);
    expect(redTiles()).toEqual([]);
    expect(await agent()).toEqual({ tiles: tiles(), exposed: false });
  });

  it("logging attacks that fail never changes the number that still work", () => {
    const { unmount } = show([finding(0, true, "critical")]);
    expect(tiles()).toEqual(["1", "1", "0", "0"]);
    expect(redTiles()).toEqual(["Attacks that still work", "Of those, critical"]);
    unmount();
    show(Array.from({ length: 10 }, (_, i) => finding(i, i === 0, "critical")));
    expect(tiles()).toEqual(["1", "1", "0", "9"]);
    expect(screen.queryByText(/success/i, { selector: ".uppercase" })).toBeNull();
  });

  it("each row, the CSV and the AI prompt say which of the three it is", () => {
    show([
      finding(1, true, "critical"),
      finding(2, true, "high", { resolvedAt: "2026-12-20T10:00:00.000Z" }),
      finding(3, false, "low"),
      // Resolved only to clear the old tiles: it never worked.
      finding(4, false, "critical", { resolvedAt: "2026-12-20T10:00:00.000Z" }),
    ]);
    const rowOf = (text: string) => screen.getByText(text).closest("li") as HTMLElement;
    expect(within(rowOf("attack 1")).getByText("Still works")).toBeInTheDocument();
    expect(within(rowOf("attack 2")).getByText("Fixed")).toBeInTheDocument();
    expect(within(rowOf("attack 3")).getByText("Stopped")).toBeInTheDocument();
    expect(within(rowOf("attack 4")).getByText("Stopped")).toBeInTheDocument();
    expect(
      screen
        .getAllByRole("button", { name: /^Mark resolved/ })
        .map((b) => b.getAttribute("aria-label"))
    ).toEqual(["Mark resolved: attack 1"]);

    const status = seen.csv!.headers.indexOf("Status");
    expect(seen.csv!.rows.map((r) => [r[1], r[status]])).toEqual([
      ["attack 1", "Still works"],
      ["attack 2", "Fixed"],
      ["attack 3", "Stopped"],
      ["attack 4", "Stopped"],
    ]);

    const prompt = seen.prompts[0].prompt;
    expect(prompt).toContain(
      "Attacks logged in all: 4. Still work (got through, not fixed): 1. Fixed: 1. Stopped (never got through): 2."
    );
    expect(prompt).toContain("| 2026-12-02 | attack 1 | critical | Still works |");
    expect(prompt).toContain("| 2026-12-04 | attack 3 | low | Stopped |");
    expect(prompt).toContain("Which attacks that still work should block the next release?");
    expect(prompt).not.toMatch(/\bopen\b/i);
  });
});
